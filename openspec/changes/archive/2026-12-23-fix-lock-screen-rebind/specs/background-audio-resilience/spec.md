# Spec Delta

## MODIFIED Requirements

### Requirement: Automatic recovery of interrupted playback
While the user's intent is "playing", the system SHALL attempt to resume playback after an audio interruption ends or after the player is found stopped unexpectedly, without requiring user interaction.

#### Scenario: Interrupting audio finishes
- **WHEN** playback was interrupted by another audio source and the interruption ends
- **THEN** the system SHALL resume the looped audio automatically from where it stopped

#### Scenario: Unexpected stop detected
- **WHEN** the player reports a stopped state while the user's last explicit action was "play"
- **THEN** the system SHALL resume playback
- **AND** the system MUST NOT re-bind the lock-screen media session as part of recovery

#### Scenario: User pause is respected
- **WHEN** the user explicitly paused playback and the player reports a stopped state
- **THEN** the system MUST NOT resume playback automatically

### Requirement: Continuous lock-screen media session binding
While playback is active, the system SHALL keep the playing audio bound to the lock-screen media session, binding each player instance exactly once so that the native media session is never rebuilt concurrently.

#### Scenario: Playback starts
- **WHEN** the user starts playback
- **THEN** the audio MUST be bound to the system media session with playback metadata so a system background-process killer treats the audio service as an active media playback service

#### Scenario: Repeated or rapid starts
- **WHEN** the user starts playback again after a pause, or taps play several times before the first start completes
- **THEN** the lock-screen media session MUST NOT be bound again for the same player instance

#### Scenario: Binding failed
- **WHEN** binding the lock-screen media session fails
- **THEN** the failure MUST be caught and logged
- **AND** the binding SHALL be retried on the next user-initiated start, and not by automatic recovery
