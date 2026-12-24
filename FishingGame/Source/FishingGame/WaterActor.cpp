#include "WaterActor.h"
#include "BoatPawn.h"
#include "EngineUtils.h"
#include "EditorSupportDelegates.h"
#include "Engine/World.h"
#include "Engine/DirectionalLight.h"
#include "ProceduralMeshComponent.h"
#include "Components/InstancedStaticMeshComponent.h"
#include "Engine/Texture2D.h"
#include "Engine/StaticMesh.h"
#include "TextureResource.h"
#include "RenderingThread.h"
#include "RHICommandList.h"
#include "Materials/MaterialInstanceDynamic.h"

static constexpr int32 GridM = 128, NumLevels = 14, NumBed = 10, MaxDrops = 9000, MaxMist = 1800; static constexpr float Cell0 = .10f, BedCell0 = .5f;
static double CellOf(int32 l) { return l < NumLevels ? Cell0 * (1 << l) : BedCell0 * (1 << (l - NumLevels)); }

AWaterActor::AWaterActor() { PrimaryActorTick.bCanEverTick = false; RootComponent = CreateDefaultSubobject<USceneComponent>(TEXT("Root")); }

UTexture2D* AWaterActor::MakeTexture(int32 N)
{
	UTexture2D* T = UTexture2D::CreateTransient(N, N, PF_FloatRGBA); T->SRGB = false; T->Filter = TF_Trilinear; T->AddressX = T->AddressY = TA_Wrap; T->NeverStream = true;
	auto Clear = [](FTexture2DMipMap& M, int32 n) { void* D = M.BulkData.Lock(LOCK_READ_WRITE); FMemory::Memzero(M.BulkData.Realloc(n * n * 8), n * n * 8); M.BulkData.Unlock(); };
	Clear(T->GetPlatformData()->Mips[0], N);
	for (int32 n = N / 2; n >= 1; n /= 2) { FTexture2DMipMap* M = new FTexture2DMipMap(n, n, 1); Clear(*M, n); T->GetPlatformData()->Mips.Add(M); }
	T->UpdateResource(); return T;
}
static int32 SizeOf(int32 i) { return i < 6 ? FCascade::N : i < 8 ? FWaterSim::WN : FWaterSim::FN; }
const TArray<FVector4f>& AWaterActor::Source(int32 i) const { return i < 3 ? Sim.Casc[i].Disp : i < 6 ? Sim.Casc[i - 3].Slope : i == 6 ? Sim.WakeDisp : i == 7 ? Sim.WakeSlope : Sim.FoamMap; }
static int32 Kind(int32 i) { return i < 6 ? 0 : i < 8 ? 1 : 2; }
void AWaterActor::PackAll()
{
	static const int32 Order[8] = { 8, 6, 7, 0, 1, 3, 4, 5 }; constexpr int32 Rows = 64; struct FPart { int32 t, m, n, y, Off; }; static TArray<FPart> Parts[2], Small; // the big levels are cut into strips so all threads finish together
	if (!Small.Num()) for (int32 t : Order) { int32 Off = 0, m = 0; for (int32 n = SizeOf(t); n >= 1; n /= 2, m++) { if (m < 2) for (int32 y = 0; y < n; y += Rows) Parts[m].Add({ t, m, n, y, Off }); else if (m == 2) Small.Add({ t, m, n, 0, Off }); Off += n * n; } }
	for (int32 t : Order)
	{
		const int32 N = SizeOf(t); for (int32 n = N / 2, m = 1; n >= 1; n /= 2, m++) Mip[t][m - 1].SetNumUninitialized(n * n, EAllowShrinking::No);
		if (!Packed[t]) { FScopeLock L(&Spare->Lock); if (Spare->Free[Kind(t)].Num()) Packed[t] = Spare->Free[Kind(t)].Pop(EAllowShrinking::No); }
		if (!Packed[t]) { int32 Total = 0; for (int32 n = N; n >= 1; n /= 2) Total += n * n; Packed[t] = (uint16*)FMemory::Malloc(Total * 8, 16); }
	}
	auto Level = [this](int32 t, int32 m, int32 n, int32 y0, int32 y1, int32 Off)
	{
		const FVector4f* Src = Source(t).GetData();
		if (m)                                                        // average down so distant water stays smooth instead of sparkling
		{
			const FVector4f* S = m == 1 ? Src : Mip[t][m - 2].GetData(); FVector4f* D = Mip[t][m - 1].GetData(); const int32 p = n * 2; const VectorRegister4Float Q = VectorSetFloat1(.25f);
			for (int32 y = y0; y < y1; y++) for (int32 x = 0; x < n; x++) { const FVector4f* q = S + 2 * y * p + 2 * x; VectorStore(VectorMultiply(VectorAdd(VectorAdd(VectorLoad(&q[0].X), VectorLoad(&q[1].X)), VectorAdd(VectorLoad(&q[p].X), VectorLoad(&q[p + 1].X))), Q), &D[y * n + x].X); }
			Src = D;
		}
		uint16* O = Packed[t] + Off * 4; for (int32 i = y0 * n; i < y1 * n; i++) FPlatformMath::VectorStoreHalf(O + 4 * i, &Src[i].X);
	};
	for (const TArray<FPart>& P : Parts) WaterFor(P.Num(), [&](int32 i) { const FPart& q = P[i]; Level(q.t, q.m, q.n, q.y, FMath::Min(q.y + Rows, q.n), q.Off); });
	WaterFor(Small.Num(), [&](int32 i) { const FPart& q = Small[i]; int32 Off = q.Off; for (int32 n = q.n, m = q.m; n >= 1; n /= 2, m++) { Level(q.t, m, n, 0, n, Off); Off += n * n; } });
}
void AWaterActor::Submit(int32 t)
{
	FTextureResource* Res = Tex[t]->GetResource(); uint16* Out = Packed[t]; if (!Res || !Out) return; Packed[t] = nullptr; const int32 N = SizeOf(t), K = Kind(t);
	ENQUEUE_RENDER_COMMAND(WaterUpload)([Res, Out, N, K, Keep = Spare](FRHICommandListImmediate& Cmd)
	{
		if (FRHITexture* RT = Res->TextureRHI) { int32 o = 0, m = 0; for (int32 n = N; n >= 1; n /= 2, m++) { Cmd.UpdateTexture2D(RT, m, FUpdateTextureRegion2D(0, 0, 0, 0, n, n), n * 8, (const uint8*)(Out + o * 4)); o += n * n; } }
		FScopeLock L(&Keep->Lock); Keep->Free[K].Add(Out);
	});
}
void AWaterActor::Setup()
{
	if (bReady) return; Finish(); bReady = true; Sim.Init(FMath::Clamp(SeaState, 0, 3)); constexpr EObjectFlags Temp = RF_Transient | RF_DuplicateTransient;   // rebuilt every time, never saved in the level
	for (int32 i = 0; i < 9; i++) Tex.Add(MakeTexture(SizeOf(i)));
	UMaterialInterface* Mat = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/Water/M_Water.M_Water"));
	UMaterialInterface* BedMat = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/Water/M_Seabed.M_Seabed"));
	TArray<FVector> V; TArray<int32> I; TArray<FVector> Nm; TArray<FVector2D> UV; const int32 n = GridM + 1;
	for (int32 y = 0; y < n; y++) for (int32 x = 0; x < n; x++) { const FVector2D g(x - GridM / 2, y - GridM / 2); V.Add(FVector(g.X, g.Y, 0)); Nm.Add(FVector::UpVector); UV.Add(g); }
	for (int32 y = 0; y < GridM; y++) for (int32 x = 0; x < GridM; x++) { const int32 a = y * n + x; if ((x + y) & 1) I.Append({ a, a + n, a + 1, a + 1, a + n, a + n + 1 }); else I.Append({ a, a + n, a + n + 1, a, a + n + 1, a + 1 }); }
	const TCHAR* Names[9] = { TEXT("Disp0"), TEXT("Disp1"), TEXT("Disp2"), TEXT("Slope0"), TEXT("Slope1"), TEXT("Slope2"), TEXT("WakeDisp"), TEXT("WakeSlope"), TEXT("FoamMap") };
	for (int32 l = 0; l < NumLevels + NumBed; l++)
	{
		const bool bBed = l >= NumLevels; UProceduralMeshComponent* P = NewObject<UProceduralMeshComponent>(this, NAME_None, Temp); P->SetupAttachment(RootComponent); P->SetCollisionEnabled(ECollisionEnabled::NoCollision); P->SetCastShadow(false);
#if WITH_EDITORONLY_DATA
		P->bSelectable = false;                                       // so clicks land on the boat, not the endless water
#endif
		P->RegisterComponent();
		P->CreateMeshSection(0, V, I, Nm, UV, TArray<FColor>(), TArray<FProcMeshTangent>(), false); P->SetBoundsScale(3); const float s = CellOf(l) * 100; P->SetWorldScale3D(FVector(s, s, 100));
		UMaterialInstanceDynamic* D = UMaterialInstanceDynamic::Create(bBed ? BedMat : Mat, this); for (int32 i = 0; i < 9; i++) D->SetTextureParameterValue(Names[i], Tex[i]);
		D->SetScalarParameterValue(TEXT("Cell"), CellOf(l)); D->SetScalarParameterValue(TEXT("Finest"), l == 0 || l == NumLevels ? 1 : 0); P->SetMaterial(0, D); Levels.Add(P); Mats.Add(D);
	}
	auto MakeInst = [&](const TCHAR* Mesh, const TCHAR* M, int32 Num, TArray<FTransform>& X)
	{
		UInstancedStaticMeshComponent* C = NewObject<UInstancedStaticMeshComponent>(this, NAME_None, Temp); C->SetupAttachment(RootComponent); C->SetStaticMesh(LoadObject<UStaticMesh>(nullptr, Mesh)); C->SetMaterial(0, LoadObject<UMaterialInterface>(nullptr, M)); C->SetCollisionEnabled(ECollisionEnabled::NoCollision); C->SetCastShadow(false); C->SetMobility(EComponentMobility::Movable); C->bDisableCollision = true; C->NumCustomDataFloats = 2; C->RegisterComponent();
		X.Init(FTransform(FQuat::Identity, FVector::ZeroVector, FVector(1e-4)), Num); C->AddInstances(X, false, true); return C;
	};
	DropMesh = MakeInst(TEXT("/Game/Water/SM_Drop/StaticMeshes/SM_Drop.SM_Drop"), TEXT("/Game/Water/M_Drop.M_Drop"), MaxDrops, XD); MistMesh = MakeInst(TEXT("/Engine/BasicShapes/Plane.Plane"), TEXT("/Game/Water/M_Mist.M_Mist"), MaxMist, XM);
}
#if WITH_EDITOR
void AWaterActor::PostRegisterAllComponents()
{
	Super::PostRegisterAllComponents(); const UWorld* World = GetWorld(); if (!World || World->WorldType != EWorldType::Editor || IsRunningCommandlet() || IsTemplate() || Timer.IsValid()) return;   // in the game, the boat drives the water
	Timer = FTSTicker::GetCoreTicker().AddTicker(FTickerDelegate::CreateWeakLambda(this, [this](float Dt) { Preview(Dt); return true; }));
}
void AWaterActor::PostUnregisterAllComponents() { FTSTicker::GetCoreTicker().RemoveTicker(Timer); Timer.Reset(); Super::PostUnregisterAllComponents(); }
void AWaterActor::Preview(float Dt)
{
	UWorld* World = GetWorld(); if (!World || !HasActorRegisteredAllComponents()) return;
	Setup(); FVector Cam = LastCam.X > 1e8 ? FVector(-900, 0, 400) : LastCam; if (World->ViewLocationsRenderedLastFrame.Num()) Cam = World->ViewLocationsRenderedLastFrame[0];
	FTransform B(FVector(0, 0, 1e7)); if (TActorIterator<ABoatPawn> It(World); It) B = It->GetActorTransform();
	if (!bAnimateInEditor && !bDirty && Cam.Equals(LastCam, 1) && B.Equals(LastBoat, .1)) return;
	Finish(); if (bAnimateInEditor || bDirty) { Step(FMath::Clamp(Dt, 1.f / 120, 1.f / 20), FVector2f(FVector2D(B.GetLocation() / 100))); Finish(); }
	Present(Cam, B); LastCam = Cam; LastBoat = B; bDirty = false; FEditorSupportDelegates::RedrawAllViewports.Broadcast();
}
void AWaterActor::PostEditChangeProperty(FPropertyChangedEvent& E)
{
	Super::PostEditChangeProperty(E); if (!bReady) return; Finish(); Sim.SetSea(FMath::Clamp(SeaState, 0, 3)); Sim.Update(4.f, Sim.Centre); bDirty = true;
}
#endif
void AWaterActor::Step(float Dt, FVector2f Centre) { FWaterThreads::Get().Start([this, Dt, Centre]() { Sim.Update(Dt, Centre); const double t = FPlatformTime::Seconds(); PackAll(); Sim.Ms[3] = FMath::Lerp(Sim.Ms[3], (FPlatformTime::Seconds() - t) * 1000, .05); }); }

void AWaterActor::Present(const FVector& Cam, const FTransform& B)
{
	for (int32 t = 0; t < 9; t++) Submit(t);
	const FVector P = B.GetLocation() / 100, F = B.GetUnitAxis(EAxis::X), R = B.GetUnitAxis(EAxis::Y), U = B.GetUnitAxis(EAxis::Z); FVector2D Inner(0, 0);
	FVector Sun(0, 0, -1); if (TActorIterator<ADirectionalLight> It(GetWorld()); It) Sun = It->GetActorForwardVector();
	for (int32 l = 0; l < Levels.Num(); l++)
	{
		if (l == NumLevels) Inner = FVector2D(0, 0); const double s = CellOf(l), x = FMath::RoundToDouble(Cam.X / 100 / (2 * s)) * 2 * s, y = FMath::RoundToDouble(Cam.Y / 100 / (2 * s)) * 2 * s; Levels[l]->SetWorldLocation(FVector(x, y, 0) * 100); UMaterialInstanceDynamic* D = Mats[l];
		D->SetVectorParameterValue(TEXT("Cam"), FLinearColor(Cam.X / 100, Cam.Y / 100, Inner.X, Inner.Y)); D->SetVectorParameterValue(TEXT("Centre"), FLinearColor(Sim.Centre.X, Sim.Centre.Y, x, y));
		D->SetVectorParameterValue(TEXT("BoatP"), FLinearColor(P.X, P.Y, P.Z, 1)); D->SetVectorParameterValue(TEXT("BoatF"), FLinearColor(F.X, F.Y, F.Z)); D->SetVectorParameterValue(TEXT("BoatR"), FLinearColor(R.X, R.Y, R.Z)); D->SetVectorParameterValue(TEXT("BoatU"), FLinearColor(U.X, U.Y, U.Z));
		D->SetVectorParameterValue(TEXT("SlopeVar"), FLinearColor(Sim.Casc[0].SlopeVar, Sim.Casc[1].SlopeVar, Sim.Casc[2].SlopeVar)); if (l >= NumLevels) { D->SetVectorParameterValue(TEXT("Sun"), FLinearColor(Sun.X, Sun.Y, Sun.Z)); D->SetVectorParameterValue(TEXT("Bed"), FLinearColor(Depth, DepthVariation, Seagrass)); } Inner = FVector2D(x, y);
	}
}
void AWaterActor::AddSpray(FVector3f P, FVector3f V, ESpray K)
{
	if (Drops.Num() >= MaxDrops) return; const float r = FMath::FRand(), q = FMath::FRand();
	Drops.Add({ P, V, 0, K == ESpray::Drop ? 3.f : K == ESpray::Mist ? .5f + .8f * q : .32f + .4f * q, K == ESpray::Drop ? .004f + .014f * r * r * r : K == ESpray::Mist ? .06f + .14f * r : .07f + .13f * r, K });
}
void AWaterActor::TickSpray(float Dt, const FVector& Cam, const FTransform& Boat)
{
	const FVector3f C = FVector3f(Cam / 100); int32 nd = 0, nm = 0;
	for (int32 i = Drops.Num() - 1; i >= 0; i--)
	{
		FSprayDrop& d = Drops[i]; const bool bDrop = d.Kind == ESpray::Drop, bMist = d.Kind == ESpray::Mist; const float Drag = FMath::Exp(-(bMist ? 2.6f : bDrop ? .35f : 1.1f) * Dt);
		d.V.Z -= (bMist ? 3.2f : 9.81f) * Dt; d.V *= Drag; d.P += d.V * Dt; d.Age += Dt; float v; bool bDead = d.Age > d.Life;
		const FVector L = Boat.InverseTransformPosition(FVector(d.P) * 100) / 100; if (L.X > -2.75 && L.X < 3.1 && L.Z > .25 && L.Z < 1.5) { const double u = FMath::Clamp((L.X + 2.8) / 6, 0., 1.), hw = 1.15 * (1 - FMath::Pow(FMath::Clamp((u - .35) / .65, 0., 1.), 2.6)); if (FMath::Abs(L.Y) < hw) { Drops.RemoveAtSwap(i, 1, EAllowShrinking::No); continue; } }   // the hull is in the way
		if (!bDead && d.V.Z < 0 && d.Age > .08f && d.P.Z < Sim.Height(FVector2f(d.P.X, d.P.Y), 1, v, true)) { bDead = true; if (bDrop) Sim.Foam(FVector2f(d.P.X, d.P.Y), .06f + d.Size * 4, .12f, .05f, 0); else Sim.Foam(FVector2f(d.P.X, d.P.Y), bMist ? .2f : .16f, bMist ? .03f : .09f, .04f, 0); }
		if (bDead) { Drops.RemoveAtSwap(i, 1, EAllowShrinking::No); continue; }
		if (bDrop) { if (nd < MaxDrops) { const float s = d.Size * 2, st = 1 + FMath::Min(d.V.Size() * .12f, 1.6f); XD[nd++] = FTransform(FRotationMatrix::MakeFromX(FVector(d.V)).ToQuat(), FVector(d.P) * 100, FVector(s * st, s, s)); } }
		else if (nm < MaxMist)
		{
			// faces the camera; sheets are drawn out along the way they fly
			const float a = d.Age / d.Life, s = d.Size * (1 + (bMist ? 2.4f : 1.6f) * a) * 2; const FVector To = FVector(C - d.P); const FVector Up = bMist ? FVector::UpVector : FVector(d.V);
			const float Data[2] = { a, bMist ? 0.f : 1.f }; MistMesh->SetCustomData(nm, MakeArrayView(Data, 2), false); XM[nm++] = FTransform(FRotationMatrix::MakeFromZX(To, Up).ToQuat(), FVector(d.P) * 100, FVector(bMist ? s : s * 1.7f, s, 1));
		}
	}
	const FTransform Off(FQuat::Identity, FVector(0, 0, -1e5), FVector(1e-4)); for (int32 i = nd; i < LastD; i++) XD[i] = Off; for (int32 i = nm; i < LastM; i++) XM[i] = Off;
	const int32 ud = FMath::Max(nd, LastD), um = FMath::Max(nm, LastM); LastD = nd; LastM = nm;
	if (ud) DropMesh->BatchUpdateInstancesTransforms(0, MakeArrayView(XD.GetData(), ud), true, true, true); if (um) MistMesh->BatchUpdateInstancesTransforms(0, MakeArrayView(XM.GetData(), um), true, true, true);
}
