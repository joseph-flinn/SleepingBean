# Spec Delta

## MODIFIED Requirements

### Requirement: Playback survives audio focus interruption
The system SHALL handle audio-focus interruptions (another app requesting focus, system maintenance sounds, Doze entry, DND transitions) without terminating the application process and without raising unhandled exceptions to the user, and SHALL request persistent (not transient) exclusive audio focus for overnight playback.

#### Scenario: Audio mode configured
- **WHEN** the audio mode is configured at startup
- **THEN** `interruptionMode` MUST be `doNotMixPersistent`

#### Scenario: Focus revoked during overnight playback
- **WHEN** the operating system or another app revokes this app's exclusive audio focus while audio is playing
- **THEN** the app process MUST remain alive
- **AND** playback state changes MUST NOT surface as unhandled rejections or crash dialogs

#### Scenario: Focus interruption event arrives while the app is suspended
- **WHEN** an audio interruption or player status event is delivered to the app while the JavaScript runtime was suspended by the operating system
- **THEN** the app MUST process or discard the event on resume without crashing

### Requirement: Automatic recovery of interrupted playback
While the user's intent is "playing", the system SHALL attempt to resume playback after an audio interruption ends or after the player is found stopped unexpectedly, without requiring user interaction.

#### Scenario: Interrupting audio finishes
- **WHEN** playback was interrupted by another audio source and the interruption ends
- **THEN** the system SHALL resume the looped audio automatically from where it stopped

#### Scenario: Unexpected stop detected
- **WHEN** the player reports a stopped state while the user's last explicit action was "play"
- **THEN** the system SHALL wait a grace period before resuming playback
- **AND** the system MUST NOT call `play()` if the player resumed by itself during the grace period
- **AND** the system MUST NOT re-bind the lock-screen media session as part of recovery

#### Scenario: User pause is respected
- **WHEN** the user explicitly paused playback and the player reports a stopped state
- **THEN** the system MUST NOT resume playback automatically

## ADDED Requirements

### Requirement: Low-frequency playback status updates
The player SHALL emit periodic status updates no more often than every 5 seconds, because the UI depends only on play/pause state.

#### Scenario: Player created
- **WHEN** the sleep-audio player is created
- **THEN** it MUST be created with `updateInterval` of at least 5000 ms
