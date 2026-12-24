import { useCallback, useEffect, useRef } from 'react';
import {
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
  type AudioMetadata,
  type AudioStatus,
} from 'expo-audio';

import { createSafeCall, SLEEP_AUDIO_LOG_PREFIX, type SafeCall } from './safeCall';

const AUDIO_FILE = require('../../assets/audio/pink-noise-10s.wav');

/** Metadata shown on the lock screen / media notification. */
const LOCK_SCREEN_METADATA: AudioMetadata = {
  title: 'Creek',
  artist: 'JF',
  albumTitle: 'Nature',
};

/**
 * How often native emits periodic `playbackStatusUpdate` progress ticks. The
 * UI only needs play/pause state, and play/pause changes are still emitted
 * immediately by native; only the periodic progress ticks slow down. This
 * reduces the overnight event traffic that piles up while the device is in Doze.
 */
export const STATUS_UPDATE_INTERVAL_MS = 5000;

/**
 * Recovery attempts (bind + play) are useless if the native side is wedged, and
 * a `playbackStatusUpdate` storm would otherwise spin forever, so they are
 * throttled and capped.
 */
export const RECOVERY_THROTTLE_MS = 2000;
export const MAX_CONSECUTIVE_RECOVERY_FAILURES = 5;

/**
 * How long to wait after an unexpected stop before calling `play()`. On a
 * transient audio-focus loss expo-audio pauses and resumes by itself on
 * `AUDIOFOCUS_GAIN`; calling `play()` while another app still holds focus
 * re-requests it and the two apps take focus back and forth.
 */
export const RECOVERY_GRACE_MS = 5000;

/** Defaults above; mutable so tests can compress the backoff window. */
export const recoveryPolicy = {
  throttleMs: RECOVERY_THROTTLE_MS,
  maxFailures: MAX_CONSECUTIVE_RECOVERY_FAILURES,
  graceMs: RECOVERY_GRACE_MS,
};

/** A status object read defensively: native events may omit fields. */
export type PlayerStatusLike = {
  playing?: boolean;
  isLoaded?: boolean;
  currentTime?: number;
  duration?: number;
  didJustFinish?: boolean;
};

/**
 * Resume must continue from the paused position, so a rewind to the start is
 * only correct when the track is loaded and already at (or past) its end.
 */
export function shouldSeekToStart(status: PlayerStatusLike | undefined): boolean {
  if (!status?.isLoaded) {
    return false;
  }

  const duration = status.duration ?? 0;
  if (duration <= 0) {
    return false;
  }

  return status.didJustFinish === true || (status.currentTime ?? 0) >= duration;
}

export type SleepAudio = {
  /** Whether audio is currently playing, according to the player status. */
  playing: boolean;
  /** Whether the user last asked for playback (the intent recovery honours). */
  wantPlaying: boolean;
  toggle: () => void;
};

/**
 * The sleep-sound player: a single looping audio source with background
 * playback and lock screen controls, resilient to the system silently taking
 * audio focus away.
 *
 * User intent lives in a ref (`wantPlaying`) and the single
 * `playbackStatusUpdate` event drives recovery, so a stop that came from the
 * system — not from the user — is restarted without ever touching React state.
 * Recovery waits a grace period first, so native's own focus-regain resume
 * gets the chance to run before JS asks for focus again.
 */
export function useSleepAudio(): SleepAudio {
  const player = useAudioPlayer(AUDIO_FILE, { updateInterval: STATUS_UPDATE_INTERVAL_MS });
  const status = useAudioPlayerStatus(player);

  const statusRef = useRef<PlayerStatusLike | undefined>(undefined);
  const wantPlayingRef = useRef(false);
  const recoveryFailuresRef = useRef(0);
  const lastRecoveryAtRef = useRef(0);
  /** The single pending grace-period recovery, if any. */
  const recoveryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /**
   * The player whose lock screen session is bound. expo-audio rebuilds the
   * MediaSession asynchronously on every `setActiveForLockScreen(true)` with an
   * ID derived from the player, so two calls in quick succession build two
   * sessions with the same ID and the app dies with a native
   * `IllegalStateException: Session ID must be unique` that JS cannot catch.
   * Each player is therefore bound exactly once.
   */
  const lockScreenBoundToRef = useRef<unknown>(null);

  const safeCallRef = useRef<SafeCall | null>(null);
  if (safeCallRef.current === null) {
    safeCallRef.current = createSafeCall();
  }
  const safeCall = safeCallRef.current;

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  const clearRecoveryTimer = useCallback(() => {
    if (recoveryTimerRef.current !== null) {
      clearTimeout(recoveryTimerRef.current);
      recoveryTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearRecoveryTimer, [clearRecoveryTimer]);

  // The background/lock screen setup must never reject unhandled: when it fails
  // the audio keeps playing in the foreground and the failure is logged.
  useEffect(() => {
    const configureAudioMode = async () => {
      try {
        await setAudioModeAsync({
          playsInSilentMode: true,
          shouldPlayInBackground: true,
          // 'doNotMix' maps to Android AUDIOFOCUS_GAIN_TRANSIENT (meant for short
          // clips); 'doNotMixPersistent' maps to AUDIOFOCUS_GAIN, the mode for
          // long-running media, and still supports lock screen controls.
          interruptionMode: 'doNotMixPersistent',
        });
      } catch (error) {
        console.error(`${SLEEP_AUDIO_LOG_PREFIX} Failed to configure the audio mode`, error);
      }
    };

    void configureAudioMode();
  }, []);

  // Loop forever; set once per player instance.
  useEffect(() => {
    void safeCall('Could not enable looping', () => {
      player.loop = true;
    });
  }, [player, safeCall]);

  /**
   * Bind the lock screen session (the media foreground service that keeps us
   * alive in the background) once per player. Runs inside `safeCall`, so the
   * check and the bind are serialized: two rapid taps cannot both bind.
   */
  const bindLockScreen = useCallback(
    () =>
      safeCall('Could not bind the lock screen session', () => {
        if (lockScreenBoundToRef.current === player) {
          return;
        }
        player.setActiveForLockScreen(true, LOCK_SCREEN_METADATA);
        lockScreenBoundToRef.current = player;
      }),
    [player, safeCall],
  );

  /**
   * Resume after the system stopped us. This deliberately does not touch the
   * lock screen session: rebinding tears down and restarts the foreground
   * service from the background (which Android may refuse) and races the
   * native session rebuild. Runs after the grace period, so it re-checks the
   * status and does nothing if native already resumed or the user paused.
   * Failures are counted so a wedged native side eventually goes quiet instead
   * of retrying forever.
   */
  const recover = useCallback(async () => {
    if (statusRef.current?.playing || !wantPlayingRef.current) {
      return;
    }

    if (recoveryFailuresRef.current >= recoveryPolicy.maxFailures) {
      return;
    }

    const now = Date.now();
    if (now - lastRecoveryAtRef.current < recoveryPolicy.throttleMs) {
      return;
    }
    lastRecoveryAtRef.current = now;

    const resumed = await safeCall('Recovery: could not resume playback', () => player.play());

    if (!resumed) {
      recoveryFailuresRef.current += 1;
      if (recoveryFailuresRef.current >= recoveryPolicy.maxFailures) {
        console.warn(
          `${SLEEP_AUDIO_LOG_PREFIX} Giving up on recovery after ${recoveryPolicy.maxFailures} consecutive failures`,
        );
      }
    }
  }, [player, safeCall]);

  const handleStatusUpdate = useCallback(
    (next?: PlayerStatusLike) => {
      if (next) {
        statusRef.current = next;
      }

      const current = statusRef.current;
      if (current?.playing) {
        clearRecoveryTimer();
        recoveryFailuresRef.current = 0;
        lastRecoveryAtRef.current = 0;
        return;
      }

      // The user explicitly paused: never auto-recover.
      if (!wantPlayingRef.current) {
        return;
      }

      // Give native's own focus-regain resume a chance first. Only one timer is
      // ever pending, so a stream of status events cannot postpone recovery.
      if (recoveryTimerRef.current !== null) {
        return;
      }
      recoveryTimerRef.current = setTimeout(() => {
        recoveryTimerRef.current = null;
        void recover();
      }, recoveryPolicy.graceMs);
    },
    [recover, clearRecoveryTimer],
  );

  useEffect(() => {
    const subscription = player.addListener(
      'playbackStatusUpdate',
      handleStatusUpdate as (status: AudioStatus) => void,
    );

    return () => {
      subscription.remove();
    };
  }, [player, handleStatusUpdate]);

  const start = useCallback(async () => {
    if (shouldSeekToStart(statusRef.current)) {
      await safeCall('Could not rewind to the start', () => player.seekTo(0));
    }

    const bound = await bindLockScreen();
    const resumed = await safeCall('Could not start playback', () => player.play());

    if (!bound || !resumed) {
      recoveryFailuresRef.current += 1;
    }
  }, [player, safeCall, bindLockScreen]);

  const pause = useCallback(() => {
    void safeCall('Could not pause playback', () => player.pause());
  }, [player, safeCall]);

  const toggle = useCallback(() => {
    // A user action always clears the recovery backoff and any pending recovery.
    clearRecoveryTimer();
    recoveryFailuresRef.current = 0;
    lastRecoveryAtRef.current = 0;

    if (statusRef.current?.playing) {
      wantPlayingRef.current = false;
      pause();
      return;
    }

    wantPlayingRef.current = true;
    void start();
  }, [pause, start, clearRecoveryTimer]);

  return {
    playing: Boolean(status?.playing),
    wantPlaying: wantPlayingRef.current,
    toggle,
  };
}
