# Proposal

## Why

A logcat from the device shows a fatal native crash in expo-audio:

```
java.lang.IllegalStateException: Session ID must be unique. ID=
  at androidx.media3.session.MediaSession$Builder.build
  at expo.modules.audio.service.AudioControlsService$setPlayerOptions$1.invokeSuspend
```

Every `player.setActiveForLockScreen(true, …)` call makes expo-audio release the
current lock screen `MediaSession` and build a replacement later, on the main
queue. In SDK 58 (expo-audio 58.0.12) the replacement's ID is derived from the
player, so if two calls land before the first rebuild runs, both build a session
with the same ID and the process dies. The exception is thrown in a native
coroutine, so `safeCall` cannot catch it.

`useSleepAudio` calls `setActiveForLockScreen` on every start **and** on every
recovery from an unexpected stop. That was required by the
`background-audio-resilience` spec, which goes back to the 2026-10-08
overnight-crash change. Re-binding also hides the media notification and
restarts the foreground service while the app is in the background, which
Android 12+ may refuse. Without that service, the system is free to kill or
silence the app overnight.

## What Changes

- Bind the lock screen session **once per player instance**, inside the
  serialized `safeCall` queue, so two rapid taps cannot both bind.
- Recovery only calls `player.play()`. It never re-binds.
- A failed bind is retried on the next user-initiated start, never from
  recovery.

## Capabilities

### Modified Capabilities

- `background-audio-resilience`: the lock screen binding requirement and the
  "Unexpected stop detected" scenario change from "re-establish/re-assert the
  binding" to "bind once, resume without re-binding".

## Impact

- `src/hooks/useSleepAudio.ts`, `src/__tests__/useSleepAudio.test.ts`.
- No dependency or native changes.
