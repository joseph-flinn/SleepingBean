# SleepingBean

I hate ads and the sleep app that I am using is crashing at 2am waking me up...

SleepingBean is a simple mobile app for Android phones (installed through Obtainium). It features a
single 10s track of pink noise that repeats indefinitely.

![Screen designs](./docs/design.png)

## Development
### Approach

This project uses the default OpenSpec workflow.


### Environment Workflow

Tooling (Node 24, go-task, watchman, adb) comes from the Nix devShell in
`flake.nix`. With [nix-direnv](https://github.com/nix-community/nix-direnv) it
loads automatically on `cd` after a one-time `direnv allow`; otherwise prefix
commands with `nix develop -c`.

```
# Start coding agent VM in a full-screen tmux pane
$ sca start oc

# Start the Expo dev server in a different tmux pane (Ctrl-C to stop)
$ task expo-start       # over the LAN: needs TCP 8081 open in the NixOS firewall
$ task expo-start-usb   # phone on USB: adb reverse, no firewall change
```

Point the Expo Go mobile app at `exp://fw-amd7-ai:8081` (LAN) or
`exp://localhost:8081` (USB).

A release APK can still be built locally in the Android builder container with
`task expo-build`; CI builds one on every push to `main`.

### Tests

```
$ npm run check     # typecheck + jest + Android bundle export (what agents run)
$ npm test          # jest only, preset: jest-expo
$ npm run typecheck # tsc --noEmit
```

`src/__tests__/App.test.tsx` guards the centered layout and
`src/__tests__/theme.test.ts` fails if a palette change drops text/icon contrast
below WCAG AA.

The playback logic lives in `src/hooks/useSleepAudio.ts` and is covered by
`src/__tests__/useSleepAudio.test.ts` (background mode setup, safe player calls,
recovery after the system pauses us, loop/resume semantics). `expo-audio` is
mocked once for the whole suite in `__mocks__/expo-audio.ts`; the tests script
native failures and fire `playbackStatusUpdate` events with the `audioMock`
helper re-exported from `src/__tests__/audio-mock.ts`.

## Overnight crash diagnosis

The app plays through `expo-audio`, which runs a media-playback foreground
service (`expo.modules.audio.service.AudioControlsService`,
`foregroundServiceType="mediaPlayback"`, plus the `FOREGROUND_SERVICE` and
`FOREGROUND_SERVICE_MEDIA_PLAYBACK` permissions). Those entries are injected by
the `expo-audio` config plugin declared in `app.json`; confirm them after a
native-project generation:

```
$ npx expo prebuild --platform android
$ grep -nE 'FOREGROUND_SERVICE|mediaPlayback' android/app/src/main/AndroidManifest.xml
```

Nothing else is needed on the manifest side. An overnight kill that survives a
correct foreground service is an audio-focus, system-maintenance or
native-process problem, so capture evidence before changing code.

### Let the app run overnight (GrapheneOS)

1. `Settings` → `Apps` → `See all apps` → `OpenSleepSounds` → `Battery` →
   `Unrestricted` (i.e. turn battery optimisation off for the app). Do the same
   under `Settings` → `Battery` → `Battery usage` if the per-app entry is hidden.
2. Whitelist it from Doze from the host machine (package id
   `com.workspace`, from `app.json`):

```
$ adb shell dumpsys deviceidle whitelist +com.workspace
```

### Capture logs

The crash has been seen with the phone **charging overnight**, which is the
normal setup. While the phone is plugged in, Android never enters Doze, but it
does run its idle-and-charging maintenance (app code recompilation, app updates,
GrapheneOS system updates). Capture under the same conditions the crash happens
in.

**Plugged in (normal setup).** Connect the phone to the computer instead of the
charger and stream the log all night. Keep the computer from sleeping, or the
capture stops.

```
# enlarge the ring buffer first, otherwise the overnight window rolls away
$ adb logcat -G 16M
$ adb logcat -c
$ adb logcat -v threadtime > sleep.log     # keep running overnight
```

**On battery (the rare nights).** A USB cable keeps the phone out of Doze, so
set the buffers up, then unplug for the night. With no cable, use `Developer
options` → `Logger buffer sizes` → `16M` instead of `-G`.

```
$ adb logcat -G 16M
$ adb logcat -c
# unplug, start playback, lock the phone; reconnect in the morning
```

**In the morning (both setups).** Collect before rebooting the phone, since a
reboot clears the in-memory logs:

```
$ adb logcat -d -b crash > crash.log           # small buffer, the FATAL line survives the night
$ adb logcat -d -b all -v threadtime > sleep.log   # on-battery nights only; plugged-in nights already streamed it
$ adb shell dumpsys audio > audio.txt          # timestamped history of audio focus changes
$ adb bugreport bugreport.zip                  # if the logs above rolled over
```

In `audio.txt`, the focus section lists which app requested or took audio focus
and when. It keeps working even after the main log has wrapped.

**Isolating system maintenance.** If the crash only happens while charging, try
a night with `Settings` → `System` → `System update` → automatic updates off. If
the crash goes away, nightly maintenance is the trigger.

### Grep the capture

```
$ grep -nE 'hardened_malloc|F DEBUG|IllegalStateException|AudioFocus|MediaFocusControl' sleep.log
$ grep -nE 'com\.workspace|AudioControlsService|sleep-audio' sleep.log
$ grep -nE 'dexopt|update_engine|Killing [0-9]+:com\.workspace' sleep.log
```

| Pattern | What it means |
| --- | --- |
| `hardened_malloc` | GrapheneOS allocator caught memory corruption / overflow in the app process |
| `F DEBUG` | native (signal) crash dump written by debuggerd — check the backtrace and the faulting library |
| `IllegalStateException` | framework rejected a media/player call (e.g. a released or dead player, dead media session) |
| `AudioFocus` | another app (alarm, call, video) took audio focus away from us |
| `MediaFocusControl` | system log of which app requested/took audio focus — shows what took focus during the 2–3 AM window |
| `[sleep-audio]` | our own recovery/failure logging (`src/hooks/safeCall.ts`) |
| `dexopt` | nightly recompilation of app code while idle and charging |
| `update_engine` | GrapheneOS system update being downloaded or installed |
| `Killing <pid>:com.workspace` | the system killed the app; the line gives the reason |

A `F DEBUG` / `hardened_malloc` line pointing inside a native audio library is
evidence of a native fault rather than a JavaScript problem: keep the whole
surrounding block (and `sleep.log`) for a follow-up report.

### Findings

Record each run here with the date, device/OS build, and outcome.

| Date | Device | Result |
| --- | --- | --- |
| _pending_ | GrapheneOS device (see change `fix-overnight-audio-crash`, task 5.2) | awaiting an overnight run, plugged in (normal setup), with playback started and the screen locked; collect `sleep.log`, `crash.log` and `audio.txt` (see change `fix-night-time-focus-crash`, task 1.6) |
