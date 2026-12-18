# Voice allowance

## No daily limit: 2026-12-15

A 0.2.7 computer never reports exhausted voice usage. The exhaustion and reset handling below
remains for computers on an older release, which still apply their own five-minute limit.

## Condensed composer controls (2026-10-13)

The public `VoiceControlsMenu` presents existing `VoiceButton` children as
labeled menu rows when two voice options are visible and the composer cannot
fit separate voice buttons. The menu uses the shared dropdown engine for
selection, dismissal and keyboard navigation, a padded heading and a
viewport-bounded width. Disabled rows show
their existing recovery hint; desktop hover also retains its full tooltip.
Available rows retain keyboard shortcuts and the original callbacks. The
ordinary toolbar buttons and voice authorization/lifecycle owners are unchanged.

The single-option correction on 2026-10-13 keeps a sole dictation or mute
control as its existing direct `VoiceButton`, including disabled tooltip
recovery. The composer resolves realtime visibility before passing
`rightContent` to `MessageInput`; running agents and new drafts therefore do
not contribute a hidden realtime option. Eligible idle agents retain both
options and the condensed menu when space requires it. Drafts and the existing
voice callbacks remain with their current owners.

Shared composer browser tests exercise the real themed controls at narrow
desktop and compact widths, including enlarged text, retained drafts and
unavailable voice. Button browser tests cover selection and disabled actions.
Fresh single-option, disabled-recovery and running-to-idle checks pass under
`output/voice-single-option-20261013`: all 74 final composer browser cases,
eight unchanged voice-button cases and 42 allowance/input unit cases. The
earlier menu checks in the implementation record are historical evidence for
their recorded inputs.
See `docs/implementation/composer-voice-menu-20261013.md` in the repository root
for the retention map, current validation and native acceptance limits.

## Hosted voice removed: 0.2.7

Dictation and voice mode use only the speech model on the connected computer, advertised as
the `guest` tier. A computer that still advertises `free` or `pro` sends audio to Groq, so this
app refuses to record for it and asks for that computer to be updated. The wire schema keeps
both tiers for older apps and hosts. Sections below that mention Free, Pro or consent are
history.

Voice keeps the composer quiet while usage is available: no remaining-time footer,
plan label or usage warning. Exhaustion disables recording; highlighting the microphone
shows the time until the host's reset deadline. The disabled control has a focusable
tooltip wrapper because native disabled HTML buttons cannot receive keyboard focus.
Compact clients can tap the wrapper for the explanation without starting capture.

Signed-out local voice still uses the host installation's five-minute UTC-day
allowance, shared by its paired devices. This presentation change does not alter billing
or authorization. Only fresh host status can restore capture after reset or expiry.
The additive `guest` tier is public usage only, never a cloud credential. Missing
models or unavailable guest storage is not advertised as ready. Older clients
refuse this unknown tier until updated; existing Free/Pro status remains compatible.

The public `index.ts` exports the validated capability selector, timed hook and
voice control. `serverInfo.capabilities.ambleVoice` is explicitly parsed using
the shared protocol schema. Missing, malformed, expired or legacy status cannot
authorize capture. A local midnight timer never grants additional usage.

Free and guest exhaustion use the same reset estimate. Available Pro voice has no
quota copy. Missing setup remains distinct from exhausted usage. The composer,
dictation hook and realtime runtime check access independently before capture,
after asynchronous permission prompts, on retries and during connection changes.
Loss of authorization stops capture and discards pending audio/late responses.
Temporary transport loss preserves an already authorized recording locally; it
does not authorize audio delivery until the same host supplies fresh access.
Exhaustion alone preserves the final already-authorized transcript.

The UI receives no account JWT, voice bearer or provider key. The host/service own
enforcement; hiding or disabling a control is not an authorization boundary.
Focused unit and responsive browser checks are source evidence. Rebuilt native
microphone, secure transport and physical-device acceptance remain separate.

## Reasons without an account (2026-09-17)

`managedVoiceMessage` no longer collapses every missing-usage state into the sign-in
sentence. A parsed capability with `usage: null` names its advertised reason:
`VOICE_SETUP_REQUIRED` points at local speech setup, `VOICE_UNAVAILABLE` at the
host's local speech, and `VOICE_AUTH_REQUIRED` at sign-in. A signed-out host with
local speech still starting therefore reads as local speech, not as an account
problem. Expired, malformed or legacy capabilities keep the combined fallback, and
available / exhausted / Pro copy is unchanged.

`access.test.ts` (11) and `server-info-capabilities.test.ts` (5) pass.

## Dictation delivery failures (2026-09-30)

The existing `dictation/dictation-stream-sender.ts` owns audio delivery. It listens
for the active stream's host error as well as delivery acknowledgements, stops
sending rejected audio, and wakes a pending submission with the host's error.
Buffered audio remains available to the existing explicit Retry action while
access remains valid. This avoids replacing a known host rejection with a
30-second delivery timeout. Old stream errors and acknowledgements cannot affect
a replay, and a connection transition invalidates an old pending submission.

The dictation hook retains its consent, access, quota, discard and host-change
owners. Source fixtures verify errors, replay and stale submissions; successful
iPhone capture/transcription remains a physical-device check. See
`docs/implementation/mobile-panel-dictation-20260930.md` in the repository root
for the historical receipt and remaining diagnosis.

## Recording through disconnects (2026-10-05)

An active recording continues to buffer PCM on the client during a temporary
disconnect. Existing partial text is retained. Insert and Insert and send can
finish capture while offline; the overlay shows Reconnecting to host and keeps
Cancel available. Submission waits for the same client's refreshed host status,
then replays every segment and completes the original action once. A drop during
upload or transcription also resumes automatically; late old-session results
cannot insert or send a second transcript.

New recordings still require a connected, authorized host. Cached status and its
expiry during an outage cannot authorize replay or erase the buffered recording.
Explicit cancellation, reset, host/client changes, unmount, fresh access denial
and consent withdrawal clear the audio and invalidate pending work. Genuine
host/provider errors retain explicit Retry and Discard. Audio is kept in memory
for the mounted composer, not persisted across closing or restarting the app.

The hook owns reconnection and action intent; the existing stream sender owns
ordered replay and acknowledgements. No protocol or host authorization changes.
See `docs/implementation/dictation-reconnect-20261005.md` in the repository root
for retention, input-bound checks and installed-device acceptance limits.

## Blocked microphone presses (2026-12-07)

A press that cannot record says why: third-party AI is off on this device, or the computer has not
allowed voice. After a reconnect, only a recording that still holds audio waits for the computer to
send a new voice status. An idle microphone works from the stored status, because an unchanged
status is never stored again. `hooks/use-dictation.managed.test.tsx` covers these cases.

## Which dictation needs third-party AI (2026-12-15)

Only account voice (`free` or `pro` usage) sends dictation audio to Groq and needs the third-party
AI switch. A `guest` allowance is transcribed by the computer's own speech model and records with
the switch off. If the computer changes to account voice during a recording, the recording is
cancelled unless the switch is on.
