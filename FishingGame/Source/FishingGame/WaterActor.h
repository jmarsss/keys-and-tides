#pragma once
#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "WaterSim.h"
#include "WaterThreads.h"
#include "Containers/Ticker.h"
#include "WaterActor.generated.h"

class UProceduralMeshComponent; class UMaterialInstanceDynamic; class UTexture2D; class UInstancedStaticMeshComponent;

enum class ESpray : uint8 { Drop, Mist, Sheet };   // single droplets, fine haze, and torn sheets of water
struct FSprayDrop { FVector3f P, V; float Age, Life, Size; ESpray Kind; };

/** The endless water surface: runs the simulation, uploads it to textures, and draws it with grids that follow the camera. */
UCLASS()
class AWaterActor : public AActor
{
	GENERATED_BODY()
public:
	AWaterActor();
	virtual void BeginPlay() override { Super::BeginPlay(); Setup(); }
	/** builds the simulation and everything that draws it; safe to call twice */
	void Setup();
#if WITH_EDITOR
	/** shows the water in the editor viewport without pressing Play, whether or not the viewport is realtime */
	void Preview(float Dt); virtual void PostRegisterAllComponents() override; virtual void PostUnregisterAllComponents() override;
	virtual void PostEditChangeProperty(FPropertyChangedEvent& E) override;
#endif
	virtual void BeginDestroy() override { FreePacked(); Super::BeginDestroy(); }
	/** called by the boat, so simulation, boat and picture always agree */
	void Step(float Dt, FVector2f Centre);
	/** the water is computed on other cores while the picture is drawn; wait for it before touching Sim */
	void Finish() { FWaterThreads::Get().Wait(); }
	virtual void EndPlay(const EEndPlayReason::Type R) override { FreePacked(); Super::EndPlay(R); }
	void FreePacked() { if (bReady) Finish(); for (uint16*& P : Packed) { FMemory::Free(P); P = nullptr; } }
	void Present(const FVector& Cam, const FTransform& Boat);
	void AddSpray(FVector3f P, FVector3f V, ESpray Kind);
	void TickSpray(float Dt, const FVector& Cam, const FTransform& Boat);
	FWaterSim Sim; int32 NumSpray() const { return Drops.Num(); }

	UPROPERTY(EditAnywhere, Category = Water, meta = (ClampMin = 0, ClampMax = 3, ToolTip = "0 glassy, 1 lake, 2 choppy, 3 rough")) int32 SeaState = 1;
	/** show moving waves in the editor viewport (needs a realtime viewport; slower) */
	UPROPERTY(EditAnywhere, Category = Water) bool bAnimateInEditor = false;
	/** average water depth in metres */
	UPROPERTY(EditAnywhere, Category = Water, meta = (ClampMin = 1.5, ClampMax = 40)) float Depth = 2.7f;
	/** how much the bottom rises and falls, metres */
	UPROPERTY(EditAnywhere, Category = Water, meta = (ClampMin = 0, ClampMax = 10)) float DepthVariation = 1.2f;
	/** 0 = bare sand, 1 = mostly seagrass */
	UPROPERTY(EditAnywhere, Category = Water, meta = (ClampMin = 0, ClampMax = 1)) float Seagrass = .34f;
private:
	FTSTicker::FDelegateHandle Timer; bool bReady = false, bDirty = true; FVector LastCam = FVector(1e9); FTransform LastBoat;
	struct FSpare { FCriticalSection Lock; TArray<uint16*> Free[3]; ~FSpare() { for (auto& L : Free) for (uint16* P : L) FMemory::Free(P); } };   // upload buffers are reused; fresh ones cost milliseconds
	TSharedPtr<FSpare, ESPMode::ThreadSafe> Spare = MakeShared<FSpare, ESPMode::ThreadSafe>();
	UTexture2D* MakeTexture(int32 N); void PackAll(); void Submit(int32 i); const TArray<FVector4f>& Source(int32 i) const; TArray<FVector4f> Mip[9][10]; uint16* Packed[9] = {};
	UPROPERTY(Transient, DuplicateTransient) TArray<TObjectPtr<UProceduralMeshComponent>> Levels;                // water grids, then the seabed grids
	UPROPERTY(Transient, DuplicateTransient) TArray<TObjectPtr<UMaterialInstanceDynamic>> Mats;
	UPROPERTY(Transient, DuplicateTransient) TArray<TObjectPtr<UTexture2D>> Tex;
	UPROPERTY(Transient, DuplicateTransient) TObjectPtr<UInstancedStaticMeshComponent> DropMesh;
	UPROPERTY(Transient, DuplicateTransient) TObjectPtr<UInstancedStaticMeshComponent> MistMesh;
	TArray<FSprayDrop> Drops; TArray<FTransform> XD, XM; int32 LastD = 0, LastM = 0;
};
