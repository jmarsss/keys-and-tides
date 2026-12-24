#pragma once
#include "CoreMinimal.h"
#include "GameFramework/Pawn.h"
#include "GameFramework/GameModeBase.h"
#include "GameFramework/HUD.h"
#include "BoatPawn.generated.h"

class AWaterActor; class UCameraComponent; class UStaticMeshComponent;

/** The motorboat. Every hull panel feels the real water; nothing about floating, planing or leaning is animated. */
UCLASS()
class ABoatPawn : public APawn
{
	GENERATED_BODY()
public:
	ABoatPawn();
	virtual void BeginPlay() override;
	virtual void Tick(float Dt) override;

	UPROPERTY(EditAnywhere, Category = Boat, meta = (ClampMin = 50, ClampMax = 600)) float Horsepower = 150;
	UPROPERTY(EditAnywhere, Category = Boat) float Mass = 1350;
	/** how strongly the boat feels wakes it crosses */
	UPROPERTY(EditAnywhere, Category = Boat, meta = (ClampMin = 0, ClampMax = 1)) float WakeFeel = .9f;
	/** Lumen: Unreal's realistic bounced light and reflections */
	UPROPERTY(EditAnywhere, Category = Picture) bool bLumen = true;
	/** the game lowers or raises its internal detail to stay near this many frames per second */
	UPROPERTY(EditAnywhere, Category = Picture, meta = (ClampMin = 20, ClampMax = 60)) float TargetFPS = 40;
	float Speed = 0, Throttle = 0, Steer = 0;
private:
	void ApplyPicture(); void KeepSmooth(float Dt); float Detail = 67, SlowAvg = .025f, SinceChange = 0;
	struct FTri { int32 V[3]; FVector N; bool bStern; };
	struct FSeg { FVector A, B, N; float Vn, Vel; };
	struct FCue { float T, Thr, St, Yaw, Pitch, Dist; int32 Sea; FString Shot; };
	void Physics(float Dt); void Step(float H, float Alpha, float Share); void MakeFoam(float Dt); void MoveCamera(float Dt); void ReadInput(float Dt); void Reset();

	UPROPERTY() TObjectPtr<UStaticMeshComponent> Body; UPROPERTY() TObjectPtr<UStaticMeshComponent> Motor; UPROPERTY() TObjectPtr<UStaticMeshComponent> Prop; UPROPERTY() TObjectPtr<UStaticMeshComponent> Wheel;
	UPROPERTY() TObjectPtr<UCameraComponent> Camera; UPROPERTY() TObjectPtr<AWaterActor> Water;
	TArray<FVector> HV, HP; TArray<FTri> HT; TArray<float> Dep, WVel, WakeNow, WakeSelf; TArray<FSeg> Segs;
	FVector Pos = FVector::ZeroVector, Vel = FVector::ZeroVector, W = FVector::ZeroVector; FQuat Q = FQuat::Identity;
	float InT = 0, InS = 0, Thrust = 0, PropDepth = 0, Lift = 0, PropSpin = 0, Heading = 0, OrbYaw = 0, OrbPitch = 12, OrbDist = 9.5f, Idle = 9, FocusZ = 0; bool bHelm = false, bFirst = true;
	TArray<FCue> Script; double Clock = 0; int32 Key = 0; double SimMs = 0; int32 Frames = 0; FString Csv;
};

UCLASS() class ABoatHUD : public AHUD { GENERATED_BODY() public: virtual void DrawHUD() override; };
UCLASS() class AFishingGameMode : public AGameModeBase { GENERATED_BODY() public: AFishingGameMode(); };
