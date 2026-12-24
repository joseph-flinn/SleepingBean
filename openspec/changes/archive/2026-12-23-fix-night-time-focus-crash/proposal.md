# Proposal

## Why

The app still dies overnight, usually between 2 and 3 AM. Nothing in the app
depends on the time of day (no clocks, timers or schedules), so something
outside the app sets it off at that hour. The phone is normally **charging**
overnight, so it never enters Doze. Two kinds of trigger fit:

- An **audio focus** event: a scheduled Do Not Disturb or Bedtime switch, an
  alarm, or a system sound.
- **Idle-and-charging maintenance**, which Android saves for exactly this
  window: app code recompilation (`dexopt`), app updates, and GrapheneOS system
  updates. Whether these can kill an app that is playing audio is unconfirmed.
  The overnight capture (task 1.6) will show it.

This change handles the focus path. Reading expo-audio 58.0.12's Android
source shows three ways our handling of a focus event does harm:

1. **We hold the wrong kind of audio focus.** `interruptionMode: 'doNotMix'`
   maps to `AUDIOFOCUS_GAIN_TRANSIENT` (`AudioRecords.kt`). Android meant that
   for short clips, and we hold it all night. If anything else asks for focus,
   expo-audio gets `AUDIOFOCUS_LOSS` and pauses the player. SDK 58 added
   `'doNotMixPersistent'` (`AUDIOFOCUS_GAIN`), which is the mode meant for
   long-running media. Lock screen controls accept it too.
2. **JS recovery fights expo-audio's own focus handling.** On a transient loss,
   expo-audio pauses with `isPaused = true` and resumes by itself on
   `AUDIOFOCUS_GAIN` (`AudioModule.kt`). Our `recover()` calls `play()` within
   2 s, while the other app still holds focus. That asks for focus again, and
   the two apps take it back and forth. After 5 tries recovery gives up for the
   rest of the night, so the app goes silent.
3. **Status traffic never stops.** The default `updateInterval` is 500 ms.
   That is about 58,000 `playbackStatusUpdate` events in 8 hours. Each one
   re-renders `AudioControl` and runs `handleStatusUpdate`. The app never uses
   `currentTime`. On battery, Doze can freeze JS so the events pile up and
   arrive in one burst. Crashes are seen while charging, when Doze does not
   apply, so this is cleanup rather than a likely cause.

The fatal native crash found in the logcat (`IllegalStateException: Session ID
must be unique`) came through the same path: a night-time stop → `recover()` →
`setActiveForLockScreen` racing the session rebuild. #29, now merged, fixed
that. This change removes the trigger itself (the focus loss) and how hard we
react to it.

## What Changes

- `setAudioModeAsync({ interruptionMode: 'doNotMixPersistent', ... })`.
- `useAudioPlayer(AUDIO_FILE, { updateInterval: 5000 })`. Play/pause changes
  still arrive at once, because `onIsPlayingChanged` emits right away and only
  the periodic progress ticks slow down.
- Recovery waits a grace period (`recoveryPolicy.graceMs`, default 5 s) after a
  stop before it calls `play()`. It then checks the status again and does
  nothing if expo-audio has already resumed. Throttle and cap stay as they are.
- README: add `MediaFocusControl` to the logcat grep list (`AudioFocus` was
  already there), plus `dexopt`, `update_engine` and system-kill lines. Describe
  a plugged-in overnight capture (the normal setup), an on-battery variant, the
  morning `crash` buffer and `dumpsys audio` collection, and a night with
  automatic system updates off to isolate maintenance.

## Capabilities

### Modified Capabilities

- `background-audio-resilience`: hold persistent exclusive focus; recovery
  defers to the native focus-regain path before retrying.

## Impact

- `src/hooks/useSleepAudio.ts`, `__mocks__/expo-audio.ts` (accept options),
  `src/__tests__/useSleepAudio.test.ts`, `README.md`.
- No dependency or native changes.
- Trade-off: with persistent focus, another app's audio that we interrupted
  does not resume on its own. A sleep-sounds app never wants mixing, so this
  is acceptable.
