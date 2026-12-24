#include "BoatPawn.h"
#include "WaterActor.h"
#include "HullData.h"
#include "Camera/CameraComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Engine/StaticMesh.h"
#include "Engine/Canvas.h"
#include "Engine/Engine.h"
#include "EngineUtils.h"
#include "UObject/ConstructorHelpers.h"
#include "GameFramework/PlayerController.h"
#include "UnrealClient.h"
#include "RenderTimer.h"
#include "RHI.h"
#include "HAL/IConsoleManager.h"
#include "DynamicRHI.h"
#include "Misc/CommandLine.h"
#include "Misc/Parse.h"
#include "Misc/FileHelper.h"
#include "Misc/Paths.h"
#include "InputCoreTypes.h"
#include "Engine/Font.h"

static const FVector COM(-1.0, 0, .50), PropAt(-3.52, 0, -.20), Inertia(820, 3300, 3700);        // roll, pitch, yaw
static constexpr double RHO = 1000, G = 9.81;

ABoatPawn::ABoatPawn()
{
	PrimaryActorTick.bCanEverTick = true; RootComponent = CreateDefaultSubobject<USceneComponent>(TEXT("Root")); AutoPossessPlayer = EAutoReceiveInput::Player0;
	auto Mk = [&](const TCHAR* N, USceneComponent* P) { UStaticMeshComponent* C = CreateDefaultSubobject<UStaticMeshComponent>(N); C->SetupAttachment(P); C->SetCollisionEnabled(ECollisionEnabled::NoCollision); return C; };
	Body = Mk(TEXT("Body"), RootComponent); Motor = Mk(TEXT("Motor"), RootComponent); Prop = Mk(TEXT("Prop"), Motor); Wheel = Mk(TEXT("Wheel"), RootComponent);
	Motor->SetRelativeLocation(FVector(-292, 0, 70)); Prop->SetRelativeLocation(FVector(0, 60, -90)); Body->SetRelativeRotation(FRotator(0, 90, 0)); Wheel->SetRelativeLocation(FVector(34.5, 42, 88));
	static ConstructorHelpers::FObjectFinder<UStaticMesh> FBody(TEXT("/Game/Boat/SM_BoatBody/StaticMeshes/SM_BoatBody.SM_BoatBody")); Body->SetStaticMesh(FBody.Object);
	static ConstructorHelpers::FObjectFinder<UStaticMesh> FMotor(TEXT("/Game/Boat/SM_Outboard/StaticMeshes/SM_Outboard.SM_Outboard")); Motor->SetStaticMesh(FMotor.Object);
	static ConstructorHelpers::FObjectFinder<UStaticMesh> FProp(TEXT("/Game/Boat/SM_Propeller/StaticMeshes/SM_Propeller.SM_Propeller")); Prop->SetStaticMesh(FProp.Object);
	static ConstructorHelpers::FObjectFinder<UStaticMesh> FWheel(TEXT("/Game/Boat/SM_SteeringWheel/StaticMeshes/SM_SteeringWheel.SM_SteeringWheel")); Wheel->SetStaticMesh(FWheel.Object);
	Camera = CreateDefaultSubobject<UCameraComponent>(TEXT("Camera")); Camera->SetupAttachment(RootComponent); Camera->SetUsingAbsoluteLocation(true); Camera->SetUsingAbsoluteRotation(true);
}
void ABoatPawn::BeginPlay()
{
	Super::BeginPlay(); for (TActorIterator<AWaterActor> It(GetWorld()); It; ++It) Water = *It; if (!Water) Water = GetWorld()->SpawnActor<AWaterActor>();
	Water->Setup(); const FQuat Start(FVector::UpVector, FMath::DegreesToRadians(GetActorRotation().Yaw)); Q = Start; Pos = GetActorLocation() / 100 + Q.RotateVector(COM);   // begin where the boat was placed
	for (const auto& v : GHullV) HV.Add(FVector(v[0], v[1], v[2]) - COM);
	double Vol = 0; for (const auto& t : GHullT) Vol += HV[t[0]] | (HV[t[1]] ^ HV[t[2]]);
	for (const auto& t : GHullT) { FTri T{ { t[0], t[1], t[2] } }; T.N = ((HV[t[1]] - HV[t[0]]) ^ (HV[t[2]] - HV[t[0]])).GetSafeNormal() * (Vol > 0 ? 1 : -1); T.bStern = T.N.X < -.95; HT.Add(T); }
	UE_LOG(LogTemp, Display, TEXT("BOAT body %s bounds %s"), *GetNameSafe(Body->GetStaticMesh()), *Body->Bounds.ToString());
	HP = HV; Dep.SetNumZeroed(HV.Num()); WVel = WakeNow = WakeSelf = Dep; Reset();
	// scripted test drives: -BoatScript="time,throttle,steer,yaw,pitch,dist,sea,shot;..."
	FString S; if (FParse::Value(FCommandLine::Get(), TEXT("BoatScript="), S, false)) { TArray<FString> L; S.ParseIntoArray(L, TEXT(";")); for (const FString& R : L) { TArray<FString> F; R.ParseIntoArray(F, TEXT(","), false); if (F.Num() >= 8) Script.Add({ FCString::Atof(*F[0]), FCString::Atof(*F[1]), FCString::Atof(*F[2]), FCString::Atof(*F[3]), FCString::Atof(*F[4]), FCString::Atof(*F[5]), FCString::Atoi(*F[6]), F[7] }); } }
	FParse::Value(FCommandLine::Get(), TEXT("BoatHP="), Horsepower); ApplyPicture();
}
static void SetVar(const TCHAR* Name, float V) { if (IConsoleVariable* C = IConsoleManager::Get().FindConsoleVariable(Name)) C->Set(V, ECVF_SetByCode); }
void ABoatPawn::ApplyPicture()
{
	SetVar(TEXT("r.DynamicGlobalIlluminationMethod"), bLumen ? 1 : 0); SetVar(TEXT("r.ReflectionMethod"), bLumen ? 1 : 2); if (GetWorld()->WorldType == EWorldType::Game) SetVar(TEXT("r.ScreenPercentage"), Detail);
}
void ABoatPawn::KeepSmooth(float Dt)
{
	// Always outputs every pixel of the display; only the detail Unreal rebuilds that picture from changes
	if (GetWorld()->WorldType != EWorldType::Game || Clock < 2 || FParse::Param(FCommandLine::Get(), TEXT("fixeddetail"))) return; SlowAvg += (Dt - SlowAvg) * .05f; SinceChange += Dt; if (SinceChange < .7f) return;
	const float Want = 1 / TargetFPS, Old = Detail; if (SlowAvg > Want * 1.08f) Detail *= FMath::Clamp(FMath::Sqrt(Want / SlowAvg), .85f, 1.f); else if (SlowAvg < Want * .90f) Detail *= 1.04f;
	Detail = FMath::Clamp(Detail, 45.f, 100.f); if (FMath::Abs(Detail - Old) > .5f) { SetVar(TEXT("r.ScreenPercentage"), Detail); SinceChange = 0; }
}
void ABoatPawn::Reset()
{
	float v; Pos.Z = .55 + Water->Sim.Height(FVector2f(Pos.X, Pos.Y), 1, v); Vel = W = FVector::ZeroVector; Q = FQuat(FVector::UpVector, FMath::DegreesToRadians(Q.Rotator().Yaw)); Throttle = 0;
}
void ABoatPawn::ReadInput(float Dt)
{
	if (Script.Num())
	{
		while (Key < Script.Num() && Clock >= Script[Key].T)
		{
			const FCue& K = Script[Key++]; InT = K.Thr; InS = K.St; bHelm = K.Shot.StartsWith(TEXT("helm")) || (bHelm && K.Shot.IsEmpty()); OrbYaw = K.Yaw; OrbPitch = K.Pitch; OrbDist = K.Dist; Idle = -1e9; Water->Sim.SetSea(K.Sea);
			if (K.Shot == TEXT("quit")) { FFileHelper::SaveStringToFile(Csv, *(FPaths::ProjectSavedDir() / (FString(TEXT("BoatTest")) + FString::Printf(TEXT("%d.csv"), FMath::RoundToInt(Horsepower))))); FPlatformMisc::RequestExit(false); }
			else if (!K.Shot.IsEmpty()) FScreenshotRequest::RequestScreenshot(FPaths::ProjectSavedDir() / TEXT("Shots") / K.Shot + TEXT(".png"), false, false);
		}
		return;
	}
	APlayerController* PC = Cast<APlayerController>(GetController()); if (!PC) return;
	auto K = [PC](const FKey& A, const FKey& B) { return PC->IsInputKeyDown(A) || PC->IsInputKeyDown(B) ? 1.f : 0.f; };
	InT = K(EKeys::W, EKeys::Up) - K(EKeys::S, EKeys::Down); InS = K(EKeys::A, EKeys::Left) - K(EKeys::D, EKeys::Right);
	float mx = 0, my = 0; PC->GetInputMouseDelta(mx, my); if (FMath::Abs(mx) + FMath::Abs(my) > .01f) { OrbYaw += mx * 2.5f; OrbPitch = FMath::Clamp(OrbPitch - my * 2.f, bHelm ? -35.f : -2.f, 80.f); Idle = 0; }
	if (PC->WasInputKeyJustPressed(EKeys::MouseScrollUp)) OrbDist = FMath::Max(4.5f, OrbDist * .9f); if (PC->WasInputKeyJustPressed(EKeys::MouseScrollDown)) OrbDist = FMath::Min(45.f, OrbDist * 1.1f);
	if (PC->WasInputKeyJustPressed(EKeys::C)) { bHelm = !bHelm; OrbYaw = 0; OrbPitch = bHelm ? 4 : 12; } if (PC->WasInputKeyJustPressed(EKeys::R)) Reset();
	const FKey Num[4] = { EKeys::One, EKeys::Two, EKeys::Three, EKeys::Four }; for (int32 i = 0; i < 4; i++) if (PC->WasInputKeyJustPressed(Num[i])) Water->Sim.SetSea(i);
	if (PC->WasInputKeyJustPressed(EKeys::L)) { bLumen = !bLumen; ApplyPicture(); }
	if (PC->WasInputKeyJustPressed(EKeys::Escape)) PC->ConsoleCommand(TEXT("quit"));
	if (PC->WasInputKeyJustPressed(EKeys::Equals)) Horsepower = FMath::Min(600.f, Horsepower + 50); if (PC->WasInputKeyJustPressed(EKeys::Hyphen)) Horsepower = FMath::Max(50.f, Horsepower - 50);
}

void ABoatPawn::Tick(float RawDt)
{
	Super::Tick(RawDt); const float Dt = FMath::Clamp(RawDt, 1.f / 240, 1.f / 20); const double T0 = FPlatformTime::Seconds(); Water->Finish(); Clock += Dt; KeepSmooth(RawDt); ReadInput(Dt);
	double t = T0, L[4]; int32 n = 0; auto Lap = [&]() { const double u = FPlatformTime::Seconds(); L[n++] = (u - t) * 1000; t = u; };
	Lap(); Physics(Dt); MakeFoam(Dt); MoveCamera(Dt); const FVector Cam = Camera->GetComponentLocation(); Lap();
	Water->TickSpray(Dt, Cam, GetActorTransform()); Lap(); Water->Present(Cam, GetActorTransform()); Lap(); Water->Step(Dt, FVector2f(Pos.X, Pos.Y));
	if (Script.Num() && Frames % 120 == 119) UE_LOG(LogTemp, Display, TEXT("COST waiting %.1f (waves %.1f wake %.1f foam %.1f pack %.1f) boat %.1f spray %.1f upload %.1f"), L[0], Water->Sim.Ms[0], Water->Sim.Ms[1], Water->Sim.Ms[2], Water->Sim.Ms[3], L[1], L[2], L[3]);
	if (Script.Num() && Frames % 120 == 119) UE_LOG(LogTemp, Display, TEXT("COST detail %.0f%% game %.1f render %.1f gpu %.1f ms"), Detail, FPlatformTime::ToMilliseconds(GGameThreadTime), FPlatformTime::ToMilliseconds(GRenderThreadTime), FPlatformTime::ToMilliseconds(RHIGetGPUFrameCycles()));
	SimMs += (FPlatformTime::Seconds() - T0) * 1000; Frames++;
	if (Script.Num()) Csv += FString::Printf(TEXT("%.3f,%.2f,%.2f,%.3f,%.3f,%.3f,%.3f,%d,%.2f,%.1f\n"), Clock, Speed * 1.944, Q.Rotator().Pitch, Q.GetUpVector().Z, Pos.X, Pos.Y, Pos.Z, Water->NumSpray(), SimMs / Frames, RawDt * 1000);
}

void ABoatPawn::Physics(float Dt)
{
	Throttle += FMath::Clamp(InT - Throttle, -1.6f * Dt, 1.1f * Dt); const float Sp = Vel.Size(), Lim = FMath::Lerp(.52f, .21f, FMath::Clamp(Sp / 18, 0.f, 1.f)) * (1 - .55f * FMath::Clamp((Sp - 18) / 22, 0.f, 1.f)); Steer += FMath::Clamp(InS * Lim - Steer, -1.1f * Dt, 1.1f * Dt);
	// Feel other wakes, not our own: the hull's own dent and bow wave are steady in the boat's frame, so anything that changes quickly is a wake we are crossing.
	const float k = 1 - FMath::Exp(-Dt / 1.1f); for (int32 i = 0; i < HV.Num(); i++) { const FVector p = Pos + Q.RotateVector(HV[i]); const float w = Water->Sim.WakeHeight(FVector2f(p.X, p.Y)); WakeSelf[i] += (w - WakeSelf[i]) * k; WakeNow[i] = (w - WakeSelf[i]) * WakeFeel; }
	const int32 n = FMath::Clamp(FMath::CeilToInt(Dt * 180), 1, 9); Segs.Reset(); Lift = 0; for (int32 i = 0; i < n; i++) Step(Dt / n, float(i + 1) / n, 1.f / n);
	if (!FMath::IsFinite(Pos.X + Pos.Y + Pos.Z + Q.X)) { Pos = FVector::ZeroVector; Q = FQuat::Identity; Reset(); }
	SetActorLocationAndRotation((Pos - Q.RotateVector(COM)) * 100, Q); Speed = Vel | Q.GetForwardVector();
	Motor->SetRelativeRotation(FRotator(0, 90 + FMath::RadiansToDegrees(Steer), 0)); PropSpin = FMath::Fmod(PropSpin + Throttle * 2400 * Dt, 360.f); Prop->SetRelativeRotation(FRotator(PropSpin, 0, 0));
	Wheel->SetRelativeRotation(FQuat(FVector::RightVector, -FMath::DegreesToRadians(62)) * FQuat(FVector::UpVector, HALF_PI - Steer * 6));
}

void ABoatPawn::Step(float H, float Alpha, float Share)
{
	const bool bLast = Alpha > .999f; const FVector Fw = Q.GetForwardVector(), Rt = Q.GetRightVector(), Up = Q.GetUpVector(); FVector F(0, 0, -Mass * G), Tq(0, 0, 0); const double Vf = Vel | Fw, Vent = 1 - FMath::SmoothStep(2.5, 6.0, Vf); double Fz = 0;
	for (int32 i = 0; i < HV.Num(); i++) { HP[i] = Q.RotateVector(HV[i]); const FVector2f p(Pos.X + HP[i].X, Pos.Y + HP[i].Y); float v; Dep[i] = Water->Sim.Height(p, Alpha, v) + WakeNow[i] - (Pos.Z + HP[i].Z); WVel[i] = v; }
	auto Tri = [&](const FVector& a, const FVector& b, const FVector& c, float da, float db, float dc, const FVector& n, float wv, bool bStern)
	{
		const double A = ((b - a) ^ (c - a)).Size() * .5; if (A < 1e-6) return; const FVector m = (a + b + c) / 3; FVector r = Vel + (W ^ m); r.Z -= wv; const double s = r.Size(), vn = r | n;
		double p = vn > 0 ? .5 * RHO * .82 * (s + 1.6) * vn : FMath::Max(-3000., .5 * RHO * .35 * (s + 1.6) * vn); p += RHO * G * (da + db + dc) / 3; if (bStern) p *= Vent;
		const FVector f = n * (-p * A) - (r - n * vn) * ((.5 * RHO * .0042 * s + 5) * A); F += f; Tq += m ^ f; Fz += f.Z;
		if (f.Z > 0) Water->Sim.Press(FVector2f(Pos.X + m.X, Pos.Y + m.Y), FMath::Min(f.Z, 2.5e4) * Share);       // equal and opposite: the water feels exactly this push
	};
	for (const FTri& T : HT)
	{
		const int32 i = T.V[0], j = T.V[1], k = T.V[2]; const bool a = Dep[i] > 0, b = Dep[j] > 0, c = Dep[k] > 0; const int32 cnt = a + b + c; if (!cnt) continue; const FVector n = Q.RotateVector(T.N); const float wv = (WVel[i] + WVel[j] + WVel[k]) / 3;
		if (cnt == 3) { Tri(HP[i], HP[j], HP[k], Dep[i], Dep[j], Dep[k], n, wv, T.bStern); continue; }
		const int32 o = cnt == 1 ? (a ? 0 : b ? 1 : 2) : (!a ? 0 : !b ? 1 : 2), A = T.V[o], B = T.V[(o + 1) % 3], C = T.V[(o + 2) % 3];
		const FVector m1 = FMath::Lerp(HP[A], HP[B], Dep[A] / (Dep[A] - Dep[B])), m2 = FMath::Lerp(HP[A], HP[C], Dep[A] / (Dep[A] - Dep[C]));
		if (cnt == 1) Tri(HP[A], m1, m2, Dep[A], 0, 0, n, wv, T.bStern); else { Tri(m1, HP[B], HP[C], 0, Dep[B], Dep[C], n, wv, T.bStern); Tri(m1, HP[C], m2, 0, Dep[C], 0, n, wv, T.bStern); }
		if (bLast && !T.bStern) { FVector r = Vel + (W ^ ((m1 + m2) * .5)); r.Z -= wv; Segs.Add({ Pos + m1, Pos + m2, n, float(r | n), float(r.Size()) }); }   // the real waterline
	}
	const FVector r = Q.RotateVector(PropAt - COM); float wv; PropDepth = Water->Sim.Height(FVector2f(Pos.X + r.X, Pos.Y + r.Y), Alpha, wv) - (Pos.Z + r.Z); const double Wet = FMath::Clamp((PropDepth + .12) / .28, 0., 1.);
	const FVector Dir = Q.RotateVector(FVector(FMath::Cos(Steer), FMath::Sin(Steer), .06)).GetSafeNormal(), Side = Q.RotateVector(FVector(-FMath::Sin(Steer), FMath::Cos(Steer), 0)), v = Vel + (W ^ r); const double s = v.Size(), hp = Horsepower / 150;
	const double T = Throttle >= 0 ? Throttle * 7600 * FMath::Pow(hp, .6) * FMath::Max(0., 1 - (v | Dir) / (31 * FMath::Sqrt(hp))) : Throttle * 2300; Thrust = T * Wet;
	const double Lm = .5 * RHO * .085 * 1.1 * s * s + 60, L = FMath::Clamp(-.5 * RHO * .085 * 2.9 * (s + .3) * (v | Side), -Lm, Lm) * Wet; const FVector f = Dir * T * Wet + Side * L - v * (.5 * RHO * .010 * s * Wet); F += f; Tq += r ^ f;
	if (Vf > 9 && Fz > 0 && Up.Z > .3)                                // automatic trim tabs hold the bow near 3 degrees and calm the roll
	{
		const double g = FMath::Min(Vf - 9, 12.) / 12, Pitch = FMath::Asin(FMath::Clamp(Fw.Z, -1., 1.)), Rate = -(W | Rt);        // positive = bow rising
		Tq -= Rt * (g * FMath::Clamp(-(Pitch - .05) * 42 * Vf * Vf - Rate * 620 * Vf, -14000., 14000.)); Tq -= Fw * (g * (W | Fw) * 110 * Vf);
	}
	F -= Vel * (1.15 * Vel.Size()); Vel += F * (H / Mass); FVector w = Q.UnrotateVector(W), t = Q.UnrotateVector(Tq); t -= w ^ (w * Inertia); w += t / Inertia * H; w *= FMath::Exp(-(Fz > 100 ? .9 : .1) * H); W = Q.RotateVector(w.GetClampedToMaxSize(8));
	Pos += Vel * H; const double a = W.Size(); if (a > 1e-8) { Q = FQuat(W / a, a * H) * Q; Q.Normalize(); } Lift += Fz * Share;
}

void ABoatPawn::MakeFoam(float Dt)
{
	FWaterSim& S = Water->Sim; const float K = Dt * 60; const FVector Fw = Q.GetForwardVector(), Rt = Q.GetRightVector(); const float Vf = Vel | Fw;
	// 1. along the line where hull meets water: the harder a panel shoves the water, the more air it traps
	for (const FSeg& s : Segs)
	{
		if (s.Vn < .12f) continue; const double Len = (s.B - s.A).Size2D(); const float E = FMath::Clamp(s.Vn * s.Vel / 14, 0.f, 1.f), Rad = .05f + .05f * FMath::Min(s.Vn, 3.f); const FVector Out = FVector(s.N.X, s.N.Y, 0).GetSafeNormal(); const int32 n = FMath::Clamp(FMath::CeilToInt(Len / .07), 1, 24);
		for (int32 i = 0; i < n; i++) { const FVector p = FMath::Lerp(s.A, s.B, (i + FMath::FRand()) / n) + Out * (Rad * FMath::FRandRange(.2f, 1.f)); const float j = E * FMath::FRandRange(.1f, 1.f) * K; S.Foam(FVector2f(p.X, p.Y), Rad * FMath::FRandRange(.7f, 1.3f), .42f * j, .12f * j, .12f * j); }
		if (s.Vn < .5f || s.N.Z > .3) continue;                          // 2. and sheets of spray peel off the same line
		const float X = FMath::Min(40.f, Len * s.Vn * s.Vel * 130 * Dt); for (int32 i = FMath::FloorToInt(X + FMath::FRand()); i > 0; i--)
		{
			const float o = (.55f + .85f * FMath::FRand()) * FMath::Min(s.Vn * 1.5f + s.Vel * .17f, 9.f), u = (.15f + .5f * FMath::FRand() * FMath::FRand() * 1.6f) * FMath::Min(s.Vn * 1.2f + s.Vel * .11f, 6.5f); const float Pick = FMath::FRand(); const ESpray Kind = Pick < .03f ? ESpray::Mist : Pick < .19f ? ESpray::Sheet : ESpray::Drop; const bool bMist = Kind == ESpray::Mist; const FVector p = FMath::Lerp(s.A, s.B, FMath::FRand()) + Out * (bMist ? .22 : .04), v = Out * o + Vel * .32 + FVector(FMath::FRandRange(-.4f, .4f), FMath::FRandRange(-.4f, .4f), u); Water->AddSpray(FVector3f(p), FVector3f(v), Kind);
		}
	}
	const float Pw = FMath::Abs(Thrust) / 7600; const bool bWet = Lift > 200;
	// 3. the propeller mixes bubbles in deep; they surface about half a second later, further astern
	if (PropDepth > -.05f && Pw > .01f) { const FVector c = Pos + Q.RotateVector(PropAt - COM); const int32 n = 5 + FMath::CeilToInt(Vf * .5f); for (int32 i = 0; i < n; i++) { const FVector p = c - Vel * (Dt * FMath::FRand()) + Rt * FMath::FRandRange(-.32f, .32f) - Fw * FMath::FRandRange(0.f, .5f); S.Foam(FVector2f(p.X, p.Y), FMath::FRandRange(.12f, .30f), 0, 0, .13f * FMath::Min(Pw * 1.6f, 1.2f) * K * 5 / n); } S.Churn(FVector2f(c.X - Fw.X * .5, c.Y - Fw.Y * .5), .55f, .05f * Pw * FMath::Sqrt(K)); }
	// 4. behind the transom the water is left hollow; it falls shut a moment later and that is where it turns white
	if (bWet && Vf > 2.2f) { const float d = FMath::Clamp(.30f - Vf * .008f, .10f, .28f), Fall = Vf * FMath::Sqrt(2 * d / 9.81f), E = FMath::Clamp((Vf - 2.2f) / 9, 0.f, 1.f); const FVector c = Pos + Q.RotateVector(FVector(-2.8, 0, .1) - COM); for (int32 i = 0; i < 9; i++) { const float y = FMath::FRandRange(-.85f, .85f), b = Fall * (.55f + .55f * FMath::Abs(y) * -.6f + .5f * FMath::FRand()); const FVector p = c - Fw * b + Rt * y; S.Foam(FVector2f(p.X, p.Y), FMath::FRandRange(.10f, .24f), .16f * E * K, .05f * E * K, .10f * E * K); } }
	const float X = FMath::Min(16.f, (Pw * 60 + FMath::Clamp(Vf - 5, 0.f, 12.f) * 9 * (PropDepth > -.1f ? 1 : 0)) * Dt * 1.7f); for (int32 i = FMath::FloorToInt(X + FMath::FRand()); i > 0; i--) { FVector p = Pos + Q.RotateVector(FVector(-3.3 - FMath::FRand() * .9, FMath::FRandRange(-.45f, .45f), 0) - COM); float v; p.Z = S.Height(FVector2f(p.X, p.Y), 1, v, true) + .02; Water->AddSpray(FVector3f(p), FVector3f(Vel * .22) + FVector3f(FMath::FRandRange(-.8f, .8f), FMath::FRandRange(-.8f, .8f), .5f + FMath::FRand() * (1 + FMath::Min(Vf, 14.f) * .16f)), FMath::FRand() < .12f ? ESpray::Mist : FMath::FRand() < .28f ? ESpray::Sheet : ESpray::Drop); }
}

void ABoatPawn::MoveCamera(float Dt)
{
	const float Yaw = Q.Rotator().Yaw; if (bFirst) { Heading = Yaw; FocusZ = Pos.Z; bFirst = false; } Heading += FMath::FindDeltaAngleDegrees(Heading, Yaw) * (1 - FMath::Exp(-Dt * 2.4f)); Idle += Dt; if (Idle > 3 && FMath::Abs(Speed) > 3) OrbYaw *= FMath::Exp(-Dt * 1.2f);
	if (bHelm) { Camera->SetWorldLocationAndRotation(GetActorLocation() + Q.RotateVector(FVector(-42, 42, 152)), Q * FRotator(-OrbPitch, OrbYaw, 0).Quaternion()); Camera->SetFieldOfView(90); return; }
	FocusZ += (Pos.Z - FocusZ) * (1 - FMath::Exp(-Dt * 4)); const FVector F(Pos.X, Pos.Y, FocusZ); const float R = OrbDist + FMath::Clamp(Speed, 0.f, 22.f) * .10f; FVector E = F - FRotator(-OrbPitch, Heading + OrbYaw, 0).Vector() * R; E.Z += .55; float v; E.Z = FMath::Max(E.Z, (double)Water->Sim.Height(FVector2f(E.X, E.Y), 1, v, true) + .45);
	Camera->SetWorldLocationAndRotation(E * 100, (F + FVector(0, 0, .75) - E).Rotation()); Camera->SetFieldOfView(75 + FMath::Clamp(Speed, 0.f, 25.f) * .4f);
}

void ABoatHUD::DrawHUD()
{
	Super::DrawHUD(); const ABoatPawn* B = Cast<ABoatPawn>(GetOwningPawn()); if (!B || !Canvas || FParse::Param(FCommandLine::Get(), TEXT("nohud"))) return; const float U = Canvas->SizeY / 1080.f, Y = Canvas->SizeY - 150 * U; UFont* F = GEngine->GetLargeFont();
	DrawText(FString::Printf(TEXT("%d knots"), FMath::RoundToInt(FMath::Abs(B->Speed) * 1.944f)), FLinearColor::White, 40 * U, Y, F, 2.6f * U); DrawText(FString::Printf(TEXT("%d hp"), FMath::RoundToInt(B->Horsepower)), FLinearColor(1, 1, 1, .8f), 40 * U, Y + 62 * U, F, 1.4f * U);
	DrawRect(FLinearColor(1, 1, 1, .25f), 40 * U, Y + 100 * U, 220 * U, 5 * U); DrawRect(B->Throttle < 0 ? FLinearColor(1, .5f, .15f) : FLinearColor::White, 40 * U, Y + 100 * U, 220 * U * FMath::Abs(B->Throttle), 5 * U);
	if (GetWorld()->GetTimeSeconds() < 14) DrawText(TEXT("W/S throttle   A/D steer   Mouse look   Scroll zoom   C helm   R reset   1-4 water   -/= engine power   L lighting   Esc quit"), FLinearColor(1, 1, 1, .85f), 40 * U, Y + 116 * U, F, 1.1f * U);
}
AFishingGameMode::AFishingGameMode() { DefaultPawnClass = ABoatPawn::StaticClass(); HUDClass = ABoatHUD::StaticClass(); }
