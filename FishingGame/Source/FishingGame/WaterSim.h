// The water simulation, with no Unreal rendering in it. Everything is in metres on the XY plane.
#pragma once
#include "CoreMinimal.h"

/** In-place 2D FFT of N x N complex fields stored as separate real / imaginary arrays. Multithreaded. */
class FFastFFT
{
public:
	void Init(int32 InN);
	/** Whole transform. bParallel spreads it over the cores; otherwise it stays on this thread (best when several run side by side) */
	void Run(float* R, float* I, float Sign, bool bParallel) const;
	int32 N = 0;
private:
	void Pass(const float* SR, const float* SI, float* DR, float* DI, float Sign, int32 x0) const;
	TArray<int32> Rev; TArray<float> Cos, Sin;
};

struct FSeaState { const TCHAR* Name; float Wind, Fetch; };
extern const FSeaState GSeaStates[4];

/** One band of wind waves (JONSWAP spectrum) */
struct FCascade
{
	static constexpr int32 N = 256;
	float L = 0, KMin = 0, KMax = 0, FoamThreshold = -9, SlopeVar = 0;
	TArray<float> Gauss, Amp, AmpFrom, AmpTo, Omega;
	TArray<float> H0[4], Ux, Uy, Kx, Ky, C, S, RotC, RotS;   // C, S: where each wave is in its cycle; Rot: how far it turns per step
	TArray<FVector2f> K;
	TArray<float> R[4], I[4];
	TArray<float> H, HPrev, Dx, Dy;                 // what the boat floats on
	TArray<FVector4f> Disp, Slope;                  // what gets drawn: (dx, dy, height, foam) and (hx, hy, dxx, dyy)
};

class FWaterSim
{
public:
	static constexpr int32 WN = 512, FN = 1024;     // wake grid, foam grid
	static constexpr float WL = 80.f;               // size of the live patch around the boat, metres

	void Init(int32 SeaState);
	void SetSea(int32 SeaState);
	void Update(float Dt, FVector2f Centre);
	/** height and vertical speed of the water. Alpha: 0 = previous frame, 1 = now */
	float Height(FVector2f P, float Alpha, float& OutVel, bool bWake = false) const;
	float WakeHeight(FVector2f P) const;

	/** push down on the water with Force newtons at P */
	void Press(FVector2f P, float Force);
	/** add white water: fresh (r), lingering lace (g), bubbles still under the surface (b) */
	void Foam(FVector2f P, float Radius, float Fresh, float Lace, float Bubbles);
	void Churn(FVector2f P, float Radius, float Strength);

	FCascade Casc[3];
	TArray<FVector4f> WakeDisp, WakeSlope, FoamMap;
	FVector2f Centre = FVector2f::ZeroVector;
	int32 Sea = 1; double Time = 0; double Ms[4] = { 0, 0, 0, 0 };   // running cost: waves, wake, foam
private:
	void Compute(FCascade& C, const FSeaState& S, TArray<float>& Out) const; void ApplyAmp(FCascade& C);
	void UpdateWaves(float Dt); void UpdateWake(float Dt); void UpdateFoam(float Dt);
	void SetStep(float Dt); float StepDt = 0; struct FProp { float C, A, B, D; }; TArray<FProp> Prop;   // wake propagation for one step
	TArray<uint8> Active; TArray<uint8> NextActive;               // 32 x 32 blocks of the foam map that hold any foam
	FFastFFT FO, FW; float Blend = 1, LastDt = 1.f / 60; uint32 Seed = 1;
	TArray<float> WH, WPhi, WDx, WDy, Pressure; TArray<FVector4f> FoamTmp;
};
