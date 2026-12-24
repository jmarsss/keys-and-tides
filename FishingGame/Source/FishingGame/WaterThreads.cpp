#include "WaterThreads.h"
#include "HAL/RunnableThread.h"
#include "HAL/Event.h"
#include "HAL/PlatformProcess.h"

FWaterThreads& FWaterThreads::Get() { static FWaterThreads* T = new FWaterThreads; return *T; }   // lives until the program ends
FWaterThreads::FWaterThreads()
{
	Done = FPlatformProcess::GetSynchEventFromPool(true); LoopDone = FPlatformProcess::GetSynchEventFromPool(false); Done->Trigger();
	for (int32 i = 0; i < 4; i++) { TUniquePtr<FWorker> W = MakeUnique<FWorker>(); W->Team = this; W->bLead = i == 0; W->Wake = FPlatformProcess::GetSynchEventFromPool(false); FWorker* P = W.Get(); Workers.Add(MoveTemp(W)); P->Thread = FRunnableThread::Create(P, *FString::Printf(TEXT("Water %d"), i), 512 * 1024, TPri_Highest); }
}
uint32 FWaterThreads::FWorker::Run()
{
	for (;;) { Wake->Wait(); if (Team->bQuit) return 0; if (bLead) { Team->Job(); Team->Done->Trigger(); } else { Team->Work(); Team->Busy--; } }
}
void FWaterThreads::Work() { for (int32 i; (i = Next++) < Count;) { (*Loop)(i); if (--Left == 0) LoopDone->Trigger(); } }
void FWaterThreads::For(int32 Num, TFunctionRef<void(int32)> Fn)
{
	if (Num <= 1) { if (Num) Fn(0); return; }
	while (Busy.load() > 0) FPlatformProcess::YieldThread();          // stragglers from the last loop have let go
	Loop = &Fn; Count = Num; Left = Num; LoopDone->Reset(); Next = 0; Busy = 3; for (int32 i = 1; i < 4; i++) Workers[i]->Wake->Trigger();
	Work(); LoopDone->Wait(); while (Busy.load() > 0) FPlatformProcess::YieldThread();
}
void FWaterThreads::Start(TFunction<void()> J) { Wait(); Job = MoveTemp(J); Done->Reset(); Workers[0]->Wake->Trigger(); }
void FWaterThreads::Wait() { Done->Wait(); }
