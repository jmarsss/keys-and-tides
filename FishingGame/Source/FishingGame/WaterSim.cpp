#include "WaterSim.h"
#include "WaterThreads.h"
#include "Async/TaskGraphInterfaces.h"

static constexpr float G = 9.81f, TAU = 6.28318530718f;
const FSeaState GSeaStates[4] = { { TEXT("Glassy"), 2.6f, 1200.f }, { TEXT("Lake"), 5.2f, 5000.f }, { TEXT("Choppy"), 8.5f, 16000.f }, { TEXT("Rough"), 12.5f, 60000.f } };

// ------------------------------------------------------------------ FFT
void FFastFFT::Init(int32 InN)
{
	N = InN; const int32 Bits = FMath::FloorLog2(N); Rev.SetNum(N); Cos.SetNum(N); Sin.SetNum(N);
	for (int32 i = 0; i < N; i++) { int32 r = 0; for (int32 b = 0; b < Bits; b++) if (i >> b & 1) r |= 1 << (Bits - 1 - b); Rev[i] = r; Cos[i] = FMath::Cos(TAU * i / N); Sin[i] = FMath::Sin(TAU * i / N); }
}
static constexpr int32 StripW = 16;
/** Transforms 16 columns and writes them out as 16 rows. Working in a small local copy keeps everything in the fastest cache. */
void FFastFFT::Pass(const float* SR, const float* SI, float* DR, float* DI, float Sign, int32 x0) const
{
	alignas(64) float R[512 * StripW], I[512 * StripW]; const int32* Rv = Rev.GetData(); const float* Cs = Cos.GetData(); const float* Sn = Sin.GetData(); const int32 n = N;
	for (int32 i = 0; i < n; i++) { FMemory::Memcpy(R + i * StripW, SR + Rv[i] * n + x0, StripW * 4); FMemory::Memcpy(I + i * StripW, SI + Rv[i] * n + x0, StripW * 4); }
	int32 s = 1; const bool bOdd = FMath::FloorLog2(n) & 1;
	if (bOdd) { for (int32 i = 0; i < n; i += 2) { float* RESTRICT ar = R + i * StripW; float* RESTRICT ai = I + i * StripW; float* RESTRICT br = ar + StripW; float* RESTRICT bi = ai + StripW; for (int32 x = 0; x < StripW; x++) { const float r = br[x], q = bi[x]; br[x] = ar[x] - r; bi[x] = ai[x] - q; ar[x] += r; ai[x] += q; } } s = 2; }
	for (; s < n; s *= 4)                                             // two levels at a time
	{
		const int32 St = n / (4 * s);
		for (int32 j = 0; j < s; j++)
		{
			const float c1 = Cs[2 * j * St], s1 = Sn[2 * j * St] * Sign, c2 = Cs[j * St], s2 = Sn[j * St] * Sign, c3 = c1 * c2 - s1 * s2, s3 = c1 * s2 + s1 * c2;
			for (int32 i = j; i < n; i += 4 * s)
			{
				float* RESTRICT ar = R + i * StripW; float* RESTRICT ai = I + i * StripW; float* RESTRICT br = ar + s * StripW; float* RESTRICT bi = ai + s * StripW; float* RESTRICT cr = br + s * StripW; float* RESTRICT ci = bi + s * StripW; float* RESTRICT dr = cr + s * StripW; float* RESTRICT di = ci + s * StripW;
				for (int32 x = 0; x < StripW; x++)
				{
					const float Br = br[x] * c1 - bi[x] * s1, Bi = br[x] * s1 + bi[x] * c1, Cr = cr[x] * c2 - ci[x] * s2, Ci = cr[x] * s2 + ci[x] * c2, Dr = dr[x] * c3 - di[x] * s3, Di = dr[x] * s3 + di[x] * c3;
					const float pr = ar[x] + Br, pi = ai[x] + Bi, qr = ar[x] - Br, qi = ai[x] - Bi, ur = Cr + Dr, ui = Ci + Di, vr = -(Ci - Di) * Sign, vi = (Cr - Dr) * Sign;
					ar[x] = pr + ur; ai[x] = pi + ui; cr[x] = pr - ur; ci[x] = pi - ui; br[x] = qr + vr; bi[x] = qi + vi; dr[x] = qr - vr; di[x] = qi - vi;
				}
			}
		}
	}
	for (int32 i0 = 0; i0 < n; i0 += 16) for (int32 x = 0; x < StripW; x++) { float* RESTRICT r = DR + (x0 + x) * n; float* RESTRICT q = DI + (x0 + x) * n; for (int32 i = i0; i < i0 + 16; i++) { r[i] = R[i * StripW + x]; q[i] = I[i * StripW + x]; } }
}
void FFastFFT::Run(float* R, float* I, float Sign, bool bParallel) const
{
	thread_local TArray<float> TR, TI; TR.SetNumUninitialized(N * N, EAllowShrinking::No); TI.SetNumUninitialized(N * N, EAllowShrinking::No); float *A = TR.GetData(), *B = TI.GetData(); const int32 n = N / StripW;
	if (bParallel) { WaterFor(8, [&](int32 k) { for (int32 i = k * n / 8; i < (k + 1) * n / 8; i++) Pass(R, I, A, B, Sign, i * StripW); }); WaterFor(8, [&](int32 k) { for (int32 i = k * n / 8; i < (k + 1) * n / 8; i++) Pass(A, B, R, I, Sign, i * StripW); }); }
	else { for (int32 i = 0; i < n; i++) Pass(R, I, A, B, Sign, i * StripW); for (int32 i = 0; i < n; i++) Pass(A, B, R, I, Sign, i * StripW); }
}

// ------------------------------------------------------------------ wind waves
static float SpreadD(float Theta, float s)
{
	s = FMath::RoundToFloat(s * 4) / 4; static TMap<int32, float> Norm; const int32 Key = FMath::RoundToInt(s * 4); float* n = Norm.Find(Key);
	if (!n) { float a = 0; for (int32 i = 0; i < 256; i++) a += FMath::Pow(FMath::Abs(FMath::Cos((i / 256.f * TAU - PI) / 2)), 2 * s) * TAU / 256; n = &Norm.Add(Key, 1 / a); }
	return *n * FMath::Pow(FMath::Abs(FMath::Cos(Theta / 2)), 2 * s);
}
static float Spectrum(float kx, float ky, const FSeaState& S)
{
	const float k = FMath::Sqrt(kx * kx + ky * ky), w = FMath::Sqrt(G * k), wp = 22 * FMath::Pow(G * G / (S.Wind * S.Fetch), 1.f / 3), al = .076f * FMath::Pow(S.Wind * S.Wind / (S.Fetch * G), .22f);
	const float sg = w <= wp ? .07f : .09f, r = FMath::Exp(-FMath::Square(w - wp) / (2 * sg * sg * wp * wp)), q = w / wp;
	const float E = al * G * G / FMath::Pow(w, 5) * FMath::Exp(-1.25f * FMath::Pow(1 / q, 4)) * FMath::Pow(3.3f, r);
	const float s = FMath::Max(.75f, q < 1 ? 6.97f * FMath::Pow(q, 4.06f) : 9.77f * FMath::Pow(q, -2.3f));
	return E * SpreadD(FMath::UnwindRadians(FMath::Atan2(ky, kx) - .7f), s) * (G / (2 * w)) / k;
}
void FWaterSim::Compute(FCascade& C, const FSeaState& S, TArray<float>& Out) const
{
	const int32 N = FCascade::N; Out.SetNumZeroed(N * N); const float dk = TAU / C.L;
	for (int32 i = 0; i < N * N; i++) { const FVector2f k = C.K[i]; const float l = k.Size(); Out[i] = 0; if (l < C.KMin || l >= C.KMax || l < 1e-6f || i % N == N / 2 || i / N == N / 2) continue; Out[i] = .5f * FMath::Sqrt(Spectrum(k.X, k.Y, S)) * dk; }
}
void FWaterSim::ApplyAmp(FCascade& C)
{
	const int32 N = FCascade::N; C.SlopeVar = 0;
	for (int32 y = 0; y < N; y++) for (int32 x = 0; x < N; x++)
	{
		const int32 o = y * N + x, q = ((N - y) % N) * N + (N - x) % N;
		C.H0[0][o] = C.Gauss[2 * o] * C.Amp[o]; C.H0[1][o] = C.Gauss[2 * o + 1] * C.Amp[o]; C.H0[2][o] = C.Gauss[2 * q] * C.Amp[q]; C.H0[3][o] = C.Gauss[2 * q + 1] * C.Amp[q];
		C.SlopeVar += 4 * C.Amp[o] * C.Amp[o] * C.K[o].SizeSquared();
	}
}
void FWaterSim::Init(int32 SeaState)
{
	Sea = SeaState; FO.Init(FCascade::N); FW.Init(WN); const int32 N = FCascade::N;
	const float Ls[3] = { 256, 37, 5.3f }, Ks[4] = { 0, TAU / 8, TAU / .6f, TAU / .055f }, Th[3] = { .84f, .57f, -9 };
	for (int32 c = 0; c < 3; c++)
	{
		FCascade& C = Casc[c]; C.L = Ls[c]; C.KMin = Ks[c]; C.KMax = Ks[c + 1]; C.FoamThreshold = Th[c]; FRandomStream Rnd(1234 + 77 * c);
		C.Gauss.SetNum(2 * N * N); for (int32 i = 0; i < 2 * N * N; i += 2) { const float m = FMath::Sqrt(-2 * FMath::Loge(1 - FMath::Min(Rnd.GetFraction(), .999999f))), p = TAU * Rnd.GetFraction(); C.Gauss[i] = m * FMath::Cos(p); C.Gauss[i + 1] = m * FMath::Sin(p); }
		C.K.SetNum(N * N); C.Omega.SetNum(N * N); for (TArray<float>* A : { &C.Ux, &C.Uy, &C.Kx, &C.Ky, &C.S, &C.RotC, &C.RotS, &C.H0[0], &C.H0[1], &C.H0[2], &C.H0[3] }) A->SetNumZeroed(N * N); C.C.Init(1, N * N);
		for (int32 i = 0; i < N * N; i++) { const int32 x = i % N, y = i / N; C.K[i] = FVector2f(x < N / 2 ? x : x - N, y < N / 2 ? y : y - N) * (TAU / C.L); const float l = C.K[i].Size(); C.Omega[i] = FMath::Sqrt(G * l); C.Kx[i] = C.K[i].X; C.Ky[i] = C.K[i].Y; if (l > 0) { C.Ux[i] = C.K[i].X / l; C.Uy[i] = C.K[i].Y / l; } }
		for (int32 f = 0; f < 4; f++) { C.R[f].SetNumZeroed(N * N); C.I[f].SetNumZeroed(N * N); }
		C.H.SetNumZeroed(N * N); C.HPrev.SetNumZeroed(N * N); C.Dx.SetNumZeroed(N * N); C.Dy.SetNumZeroed(N * N); C.Disp.SetNumZeroed(N * N); C.Slope.SetNumZeroed(N * N);
		Compute(C, GSeaStates[Sea], C.Amp); ApplyAmp(C);
	}
	WH.SetNumZeroed(WN * WN); WPhi.SetNumZeroed(WN * WN); WDx.SetNumZeroed(WN * WN); WDy.SetNumZeroed(WN * WN); Pressure.SetNumZeroed(WN * WN); WakeDisp.SetNumZeroed(WN * WN); WakeSlope.SetNumZeroed(WN * WN); FoamMap.SetNumZeroed(FN * FN); FoamTmp.SetNumZeroed(FN * FN);
	Active.SetNumZeroed(1024); NextActive.SetNumZeroed(1024); Prop.SetNumZeroed(WN * WN);
	Update(1.f / 60, FVector2f::ZeroVector); Update(1.f / 60, FVector2f::ZeroVector);
}
void FWaterSim::SetSea(int32 S) { if (S == Sea) return; Sea = S; Blend = 0; for (FCascade& C : Casc) { C.AmpFrom = C.Amp; Compute(C, GSeaStates[S], C.AmpTo); } }

void FWaterSim::SetStep(float Dt)
{
	// Sines and cosines are only redone when the frame time really changes; a steady frame rate reuses them
	if (FMath::Abs(Dt - StepDt) < StepDt * .04f) return; StepDt = Dt; const int32 N = FCascade::N;
	WaterFor(3 * N, [&](int32 j) { FCascade& C = Casc[j / N]; for (int32 i = (j % N) * N, e = i + N; i < e; i++) { const float a = FMath::Fmod(C.Omega[i] * Dt, TAU); C.RotC[i] = FMath::Cos(a); C.RotS[i] = FMath::Sin(a); } });
	WaterFor(WN, [&](int32 y) { for (int32 x = 0; x < WN; x++)
	{
		const float kx = (x < WN / 2 ? x : x - WN) * (TAU / WL), ky = (y < WN / 2 ? y : y - WN) * (TAU / WL), k = FMath::Sqrt(kx * kx + ky * ky); FProp& P = Prop[y * WN + x]; if (k < 1e-5f || x == WN / 2 || y == WN / 2) { P = { 0, 0, 0, 0 }; continue; }
		const float w = FMath::Sqrt(G * k); float s, c; FMath::SinCos(&s, &c, w * Dt); P = { c, k / w * s, G / w * s, FMath::Exp(-(.05f + .0018f * k * k) * Dt) / (WN * WN) };
	} });
}
void FWaterSim::UpdateWaves(float Dt)
{
	SetStep(Dt); Dt = StepDt;
	const int32 N = FCascade::N, B = 32, NB = N / B; for (FCascade& C : Casc) Swap(C.H, C.HPrev);
	WaterFor(3 * NB, [&](int32 Job)
	{
		FCascade& C = Casc[Job / NB]; const int32 o = (Job % NB) * B * N, M = B * N;
		const float *RESTRICT a0 = C.H0[0].GetData() + o, *RESTRICT a1 = C.H0[1].GetData() + o, *RESTRICT a2 = C.H0[2].GetData() + o, *RESTRICT a3 = C.H0[3].GetData() + o, *RESTRICT Ux = C.Ux.GetData() + o, *RESTRICT Uy = C.Uy.GetData() + o, *RESTRICT Kx = C.Kx.GetData() + o, *RESTRICT Ky = C.Ky.GetData() + o, *RESTRICT Rc = C.RotC.GetData() + o, *RESTRICT Rs = C.RotS.GetData() + o;
		float *RESTRICT Pc = C.C.GetData() + o, *RESTRICT Ps = C.S.GetData() + o, *RESTRICT R0 = C.R[0].GetData() + o, *RESTRICT I0 = C.I[0].GetData() + o, *RESTRICT R1 = C.R[1].GetData() + o, *RESTRICT I1 = C.I[1].GetData() + o, *RESTRICT R2 = C.R[2].GetData() + o, *RESTRICT I2 = C.I[2].GetData() + o, *RESTRICT R3 = C.R[3].GetData() + o, *RESTRICT I3 = C.I[3].GetData() + o;
		for (int32 i = 0; i < M; i++)
		{
			float c = Pc[i] * Rc[i] - Ps[i] * Rs[i], s = Ps[i] * Rc[i] + Pc[i] * Rs[i]; const float g = 1.5f - .5f * (c * c + s * s); c *= g; s *= g; Pc[i] = c; Ps[i] = s;
			const float hr = (a0[i] + a2[i]) * c + (a1[i] + a3[i]) * s, hi = (a1[i] - a3[i]) * c - (a0[i] - a2[i]) * s, ux = Ux[i], uy = Uy[i], kx = Kx[i], ky = Ky[i];
			// pairs of real fields packed in one complex transform: h + i dx, dy + i dxy, hx + i hy, dxx + i dyy
			R0[i] = hr - ux * hr; I0[i] = hi - ux * hi; R1[i] = -uy * hi + kx * uy * hi; I1[i] = uy * hr - kx * uy * hr;
			R2[i] = -kx * hi - ky * hr; I2[i] = kx * hr - ky * hi; R3[i] = -kx * ux * hr + ky * uy * hi; I3[i] = -kx * ux * hi - ky * uy * hr;
		}
	});
	// ripples (last band) are too small to move the boat or the mesh, so they only need slopes
	static const int32 Jobs[10][2] = { { 0, 0 }, { 0, 1 }, { 0, 2 }, { 0, 3 }, { 1, 0 }, { 1, 1 }, { 1, 2 }, { 1, 3 }, { 2, 2 }, { 2, 3 } };
	WaterFor(10, [&](int32 j) { FCascade& C = Casc[Jobs[j][0]]; FO.Run(C.R[Jobs[j][1]].GetData(), C.I[Jobs[j][1]].GetData(), 1, false); });
	const float Decay = FMath::Exp(-Dt / 2.8f);
	WaterFor(3 * NB, [&](int32 Job)
	{
		FCascade& C = Casc[Job / NB]; const bool bHeights = Job / NB < 2; const int32 q = Job % NB; const float Th = C.FoamThreshold; FVector4f *Di = C.Disp.GetData(), *Sl = C.Slope.GetData(); float *H = C.H.GetData(), *X = C.Dx.GetData(), *Y = C.Dy.GetData();
		const float *R0 = C.R[0].GetData(), *I0 = C.I[0].GetData(), *R1 = C.R[1].GetData(), *I1 = C.I[1].GetData(), *R2 = C.R[2].GetData(), *I2 = C.I[2].GetData(), *R3 = C.R[3].GetData(), *I3 = C.I[3].GetData();
		for (int32 i = q * B * N; i < (q + 1) * B * N; i++)
		{
			const float a = R3[i], b = I3[i]; Sl[i] = FVector4f(R2[i], I2[i], a, b); if (!bHeights) continue;
			const float J = (1 + a) * (1 + b) - I1[i] * I1[i]; H[i] = R0[i]; X[i] = I0[i]; Y[i] = R1[i];               // J < 1: surface bunching up, crest about to break
			Di[i] = FVector4f(I0[i], R1[i], R0[i], FMath::Max(Di[i].W * Decay, FMath::Clamp((Th - J) * 9, 0.f, 1.f)));
		}
	});
}

// ------------------------------------------------------------------ the boat's own waves
static FORCEINLINE float Wrap(float d) { return d - FWaterSim::WL * FMath::FloorToFloat(d / FWaterSim::WL + .5f); }
static FORCEINLINE float EdgeFade(float dx, float dy) { return 1 - FMath::SmoothStep(.37f, .47f, FMath::Max(FMath::Abs(dx), FMath::Abs(dy)) / FWaterSim::WL); }

void FWaterSim::Press(FVector2f P, float Force)
{
	const float Cell = WL / WN; const int32 cx = FMath::FloorToInt(P.X / Cell), cy = FMath::FloorToInt(P.Y / Cell), R = 4, M = WN - 1; constexpr float S2 = 2 * .20f * .20f;
	float W[81], Sum = 0; int32 n = 0;
	for (int32 y = -R; y <= R; y++) for (int32 x = -R; x <= R; x++) { const float w = FMath::Exp(-(FMath::Square((cx + x) * Cell - P.X) + FMath::Square((cy + y) * Cell - P.Y)) / S2); W[n++] = w; Sum += w; }
	const float Q = Force / 1000.f / (Sum * Cell * Cell); n = 0;                                           // pressure / density
	for (int32 y = -R; y <= R; y++) for (int32 x = -R; x <= R; x++) Pressure[((cy + y) & M) * WN + ((cx + x) & M)] += W[n++] * Q;
}
void FWaterSim::Churn(FVector2f P, float Radius, float Strength)
{
	const float Cell = WL / WN; const int32 cx = FMath::FloorToInt(P.X / Cell), cy = FMath::FloorToInt(P.Y / Cell), R = FMath::CeilToInt(Radius / Cell), M = WN - 1;
	for (int32 y = -R; y <= R; y++) for (int32 x = -R; x <= R; x++) { const float d = 1 - (x * x + y * y) * Cell * Cell / (Radius * Radius); if (d > 0) { Seed = Seed * 1664525u + 1013904223u; WPhi[((cy + y) & M) * WN + ((cx + x) & M)] += ((Seed >> 8) / 16777216.f - .5f) * Strength * d; } }
}
void FWaterSim::UpdateWake(float Dt)
{
	const int32 N = WN; const float Cell = WL / N; float *pWH = this->WH.GetData(), *pWPhi = this->WPhi.GetData(), *pWDx = this->WDx.GetData(), *pWDy = this->WDy.GetData(), *pPressure = this->Pressure.GetData(); FVector4f *pFoamTmp = this->FoamTmp.GetData(), *pWakeDisp = this->WakeDisp.GetData(), *pWakeSlope = this->WakeSlope.GetData();
	auto Rows = [N](auto&& F) { WaterFor(N / 32, [&](int32 b) { for (int32 y = b * 32; y < b * 32 + 32; y++) F(y); }); };
	Rows([&](int32 y) { for (int32 x = 0; x < N; x++) { const int32 i = y * N + x; const float e = EdgeFade(Wrap(x * Cell - Centre.X), Wrap(y * Cell - Centre.Y)), f = FMath::Lerp(FMath::Exp(-6 * Dt), 1.f, e); pWPhi[i] = (pWPhi[i] - pPressure[i] * Dt) * f; pWH[i] *= f; pPressure[i] = 0; } });
	FW.Run(pWH, pWPhi, -1, true);                                             // height and velocity potential share one complex transform
	const FProp* pProp = Prop.GetData();
	auto KOf = [N](int32 m) { return (m < N / 2 ? m : m - N) * (TAU / WL); };
	Rows([&](int32 y) { for (int32 x = 0; x < N; x++)
	{
		const int32 i = y * N + x, j = ((N - y) % N) * N + (N - x) % N; const float kx = KOf(x), ky = KOf(y), k = FMath::Sqrt(kx * kx + ky * ky);
		const FProp& Q = pProp[i]; if (Q.D == 0) { pFoamTmp[i] = FVector4f(0, 0, 0, 0); continue; }
		const float hr = .5f * (pWH[i] + pWH[j]), hi = .5f * (pWPhi[i] - pWPhi[j]), pr = .5f * (pWPhi[i] + pWPhi[j]), pi = -.5f * (pWH[i] - pWH[j]);
		const float c = Q.C, a = Q.A, b = Q.B, D = Q.D, Hr = (hr * c + pr * a) * D, Hi = (hi * c + pi * a) * D, Pr = (pr * c - hr * b) * D, Pi = (pi * c - hi * b) * D, ux = kx / k * .8f, uy = ky / k * .8f;
		pFoamTmp[i] = FVector4f(Hr - Pi, Hi + Pr, -ux * Hi - uy * Hr, ux * Hr - uy * Hi);
	} });
	Rows([&](int32 y) { for (int32 i = y * N; i < y * N + N; i++) { const FVector4f& v = pFoamTmp[i]; pWH[i] = v.X; pWPhi[i] = v.Y; pWDx[i] = v.Z; pWDy[i] = v.W; } });
	WaterFor(2, [&](int32 i) { if (i) FW.Run(pWDx, pWDy, 1, false); else FW.Run(pWH, pWPhi, 1, false); });
	Rows([&](int32 y) { const int32 M = N - 1, u = ((y + 1) & M) * N, d = ((y - 1) & M) * N; const float g = .5f / Cell; for (int32 x = 0; x < N; x++)
	{
		const int32 i = y * N + x, r = y * N + ((x + 1) & M), l = y * N + ((x - 1) & M); const float e = EdgeFade(Wrap(x * Cell - Centre.X), Wrap(y * Cell - Centre.Y));
		pWakeDisp[i] = FVector4f(pWDx[i], pWDy[i], pWH[i], pWPhi[i]) * e; pWakeSlope[i] = FVector4f(pWH[r] - pWH[l], pWH[u + x] - pWH[d + x], pWDx[r] - pWDx[l], pWDy[u + x] - pWDy[d + x]) * (g * e);
	} });
}

// ------------------------------------------------------------------ foam
void FWaterSim::Foam(FVector2f P, float Radius, float Fresh, float Lace, float Bub)
{
	const float Cell = WL / FN; Radius = FMath::Max(Radius, Cell); const int32 cx = FMath::FloorToInt(P.X / Cell), cy = FMath::FloorToInt(P.Y / Cell), R = FMath::CeilToInt(Radius / Cell), M = FN - 1;
	for (int32 y = -R; y <= R; y++) for (int32 x = -R; x <= R; x++) { float d = 1 - (FMath::Square((cx + x) * Cell - P.X) + FMath::Square((cy + y) * Cell - P.Y)) / (Radius * Radius); if (d <= 0) continue; d *= d; const int32 gx = (cx + x) & M, gy = (cy + y) & M; Active[(gy >> 5) * 32 + (gx >> 5)] = 1; FVector4f& f = FoamMap[gy * FN + gx]; f.X += Fresh * d; f.Y += Lace * d; f.Z += Bub * d; }
}
void FWaterSim::UpdateFoam(float Dt)
{
	const int32 N = FN, M = N - 1; const float Cell = WL / N, dF = FMath::Exp(-Dt / .85f), dL = FMath::Exp(-Dt / 5.f), dB = FMath::Exp(-Dt / 3.f), Mix = FMath::Min(1.f, Dt * 60) * .10f, Rise = 1 - FMath::Exp(-Dt / .55f);
	const FVector4f *pFoamMap = this->FoamMap.GetData(), *pWakeDisp = this->WakeDisp.GetData(), *pWakeSlope = this->WakeSlope.GetData(); FVector4f* pFoamTmp = this->FoamTmp.GetData();
	const uint8* Act = Active.GetData(); uint8* Nxt = NextActive.GetData();
	WaterFor(32, [&](int32 Bl) { for (int32 Bx = 0; Bx < 32; Bx++)
	{
		bool bRun = false; for (int32 oy = -1; oy <= 1; oy++) for (int32 ox = -1; ox <= 1; ox++) bRun |= Act[((Bl + oy) & 31) * 32 + ((Bx + ox) & 31)] != 0;
		if (!bRun) for (int32 y = Bl * 16; y < Bl * 16 + 16 && !bRun; y += 2) for (int32 x = Bx * 16; x < Bx * 16 + 16; x += 2) { const FVector4f& q = pWakeSlope[y * WN + x]; if ((1 + q.Z) * (1 + q.W) < .62f) { bRun = true; break; } }
		if (!bRun) { for (int32 y = Bl * 32; y < Bl * 32 + 32; y++) FMemory::Memzero(pFoamTmp + y * N + Bx * 32, 32 * 16); Nxt[Bl * 32 + Bx] = 0; continue; }
		float Most = 0; for (int32 y = Bl * 32; y < Bl * 32 + 32; y++)
	{
		const float Wy = Wrap(y * Cell - Centre.Y); const int32 wy = y / 2;
		for (int32 x = Bx * 32; x < Bx * 32 + 32; x++)
		{
			const int32 i = y * N + x; const float e = EdgeFade(Wrap(x * Cell - Centre.X), Wy); if (e <= 0) { pFoamTmp[i] = FVector4f(0, 0, 0, 0); continue; }
			// carried along by the horizontal speed of the water (gradient of the velocity potential)
			const int32 wx = x / 2, WM = WN - 1; const float g = WN / WL * .5f, vx = FMath::Clamp((pWakeDisp[wy * WN + ((wx + 1) & WM)].W - pWakeDisp[wy * WN + ((wx - 1) & WM)].W) * g, -3.f, 3.f), vy = FMath::Clamp((pWakeDisp[((wy + 1) & WM) * WN + wx].W - pWakeDisp[((wy - 1) & WM) * WN + wx].W) * g, -3.f, 3.f);
			const float sx = x - vx * Dt / Cell, sy = y - vy * Dt / Cell; const int32 ix = FMath::FloorToInt(sx), iy = FMath::FloorToInt(sy); const float fx = sx - ix, fy = sy - iy;
			const FVector4f &a = pFoamMap[(iy & M) * N + (ix & M)], &b = pFoamMap[(iy & M) * N + ((ix + 1) & M)], &c = pFoamMap[((iy + 1) & M) * N + (ix & M)], &d = pFoamMap[((iy + 1) & M) * N + ((ix + 1) & M)];
			FVector4f f = (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy; const FVector4f Av = (a + b + c + d) * .25f; f = f * (1 - Mix) + Av * Mix;
			const FVector4f& s = pWakeSlope[wy * WN + wx]; const float Br = FMath::Clamp((.58f - (1 + s.Z) * (1 + s.W)) * 4, 0.f, 1.f) * Dt * 6;   // our own waves breaking
			const float Up = f.Z * Rise;                                                                      // bubbles reaching the surface turn white
			f.X = FMath::Min(f.X * dF + Up * .55f + Br, 1.3f); f.Y = FMath::Min(f.Y * dL + f.X * .40f * Dt + Up * .25f, 1.f); f.Z = FMath::Min(f.Z * dB - Up * .35f, 1.5f); f.Z = FMath::Max(f.Z, 0.f); f.W = 1;
			pFoamTmp[i] = f * e; Most = FMath::Max(Most, f.X + f.Y + f.Z);
		}
	} Nxt[Bl * 32 + Bx] = Most > .004f; } });
	Swap(Active, NextActive);
	Swap(this->FoamMap, this->FoamTmp);
}
void FWaterSim::Update(float Dt, FVector2f C)
{
	Centre = C; Time += Dt; LastDt = FMath::Max(Dt, 1e-3f);
	if (Blend < 1) { Blend = FMath::Min(1.f, Blend + Dt / 4); const float t = FMath::SmoothStep(0.f, 1.f, Blend); for (FCascade& Q : Casc) { for (int32 i = 0; i < Q.Amp.Num(); i++) Q.Amp[i] = FMath::Lerp(Q.AmpFrom[i], Q.AmpTo[i], t); ApplyAmp(Q); } }
	double t0 = FPlatformTime::Seconds(); auto Lap = [&](int32 i) { const double t = FPlatformTime::Seconds(); Ms[i] = FMath::Lerp(Ms[i], (t - t0) * 1000, .05); t0 = t; };
	UpdateWaves(Dt); Lap(0);
	UpdateWake(Dt); Lap(1); UpdateFoam(Dt); Lap(2);
}

// ------------------------------------------------------------------ sampling for physics
struct FBil { int32 a, b, c, d; float fx, fy; };
static FORCEINLINE FBil Bil(FVector2f P, float L, int32 N) { const float x = P.X / L * N, y = P.Y / L * N; const int32 ix = FMath::FloorToInt(x), iy = FMath::FloorToInt(y), M = N - 1; return { (iy & M) * N + (ix & M), (iy & M) * N + ((ix + 1) & M), ((iy + 1) & M) * N + (ix & M), ((iy + 1) & M) * N + ((ix + 1) & M), x - ix, y - iy }; }
static FORCEINLINE float At(const TArray<float>& A, const FBil& b) { return FMath::Lerp(FMath::Lerp(A[b.a], A[b.b], b.fx), FMath::Lerp(A[b.c], A[b.d], b.fx), b.fy); }
float FWaterSim::WakeHeight(FVector2f P) const { if (FMath::Max(FMath::Abs(P.X - Centre.X), FMath::Abs(P.Y - Centre.Y)) > WL * .45f) return 0; return At(WH, Bil(P, WL, WN)); }
float FWaterSim::Height(FVector2f P, float Alpha, float& Vel, bool bWake) const
{
	FVector2f Q = P;
	for (int32 k = 0; k < 2; k++) { FVector2f D(0, 0); for (int32 c = 0; c < 2; c++) { const FBil b = Bil(Q, Casc[c].L, FCascade::N); D += FVector2f(At(Casc[c].Dx, b), At(Casc[c].Dy, b)); } Q = P - D; }   // undo the sideways part of the waves
	float H = 0, H0 = 0; for (int32 c = 0; c < 2; c++) { const FBil b = Bil(Q, Casc[c].L, FCascade::N); H += At(Casc[c].H, b); H0 += At(Casc[c].HPrev, b); }
	Vel = (H - H0) / LastDt; return FMath::Lerp(H0, H, Alpha) + (bWake ? WakeHeight(P) : 0);
}
