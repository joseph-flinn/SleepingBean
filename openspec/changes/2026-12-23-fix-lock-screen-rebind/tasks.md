# Tasks

## 1. Bind the lock screen once

- [x] 1.1 In `src/hooks/useSleepAudio.ts`, bind the lock screen session once per player inside `safeCall` (`lockScreenBoundToRef`), and drop the bind from `recover()`.
- [x] 1.2 Update `src/__tests__/useSleepAudio.test.ts`: recovery resumes without binding; one bind across toggles, across a double tap, and across repeated overnight recoveries; a failed bind is retried only on the next user start.
- [x] 1.3 `npm run check` passes.
- [ ] 1.4 On device: start playback, lock the phone, check that the media notification and lock screen controls stay up overnight.
