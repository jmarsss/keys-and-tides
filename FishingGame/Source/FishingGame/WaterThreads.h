// The water's own small team of high-priority threads. Unreal's shared workers can end up on the Mac's slow cores, which made the water's cost jump around.
#pragma once
#include "CoreMinimal.h"
#include "HAL/Runnable.h"
#include <atomic>

class FWaterThreads
{
public:
	static FWaterThreads& Get();
	/** run Fn(0..Num-1) across the team and return when all are done. Call from the water job (or before it starts), one loop at a time. */
	void For(int32 Num, TFunctionRef<void(int32)> Fn);
	/** run the whole water job in the background; Wait() for it before reading the water */
	void Start(TFunction<void()> Job); void Wait();
private:
	struct FWorker : FRunnable { FWaterThreads* Team; bool bLead; FEvent* Wake; class FRunnableThread* Thread; virtual uint32 Run() override; };
	FWaterThreads(); void Work();
	TArray<TUniquePtr<FWorker>> Workers; TFunction<void()> Job; FEvent* Done; FEvent* LoopDone; std::atomic<bool> bQuit{ false };
	const TFunctionRef<void(int32)>* Loop = nullptr; std::atomic<int32> Next{ 0 }, Left{ 0 }, Busy{ 0 }; int32 Count = 0;
};
inline void WaterFor(int32 Num, TFunctionRef<void(int32)> Fn) { FWaterThreads::Get().For(Num, Fn); }
