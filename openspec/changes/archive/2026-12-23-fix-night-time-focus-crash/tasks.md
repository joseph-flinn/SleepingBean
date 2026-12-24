# Tasks

## 1. Focus and status traffic

- [x] 1.1 In `src/hooks/useSleepAudio.ts`, switch `interruptionMode` to `'doNotMixPersistent'` and create the player with `{ updateInterval: 5000 }` (exported constant).
- [x] 1.2 Add `recoveryPolicy.graceMs` (default 5000). In `handleStatusUpdate`, schedule `recover()` after the grace period (one pending timer, cleared on unmount, on user toggle and when a `playing` status arrives). Inside `recover()`, return early if `statusRef.current?.playing`.
- [x] 1.3 Update `__mocks__/expo-audio.ts` and `src/__tests__/useSleepAudio.test.ts`: audio mode uses `doNotMixPersistent`; player is created with `updateInterval >= 5000`; a stop followed by a native resume within the grace period never calls `play()`; a stop that persists past the grace period calls `play()` once; the pending timer is cleared on pause and unmount.
- [x] 1.4 README: add `AudioFocus|MediaFocusControl` to the overnight logcat grep list.
- [x] 1.5 `npm run check` passes.
- [ ] 1.6 On device, following the README's overnight capture steps: a plugged-in night (normal setup), streaming `sleep.log`, then `crash.log` and `audio.txt` in the morning. Confirm no crash and no focus ping-pong at 2–3 AM. If it still crashes, check the capture for `dexopt` / `update_engine` / `Killing …:com.workspace` and try a night with automatic system updates off.
