#!/bin/bash
# Double-click to play the Unreal version without opening the editor. Esc quits.
cd "$(dirname "$0")"
exec "/Users/Shared/Epic Games/UE_5.9/Engine/Binaries/Mac/UnrealEditor.app/Contents/MacOS/UnrealEditor" "$PWD/FishingGame/FishingGame.uproject" /Game/Maps/Lake -game -fullscreen -ExecCmds="sg.GlobalIlluminationQuality 2,sg.ReflectionQuality 2" -nosplash >/dev/null 2>&1
