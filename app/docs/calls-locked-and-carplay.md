# Calls with the screen locked, incoming calls, and CarPlay

Native call capabilities each need an Apple capability, entitlement or review decision and
have their own flag. Background audio and VoIP push stay opt-in; CarPlay is on by default
for production because Apple granted the CarPlay voice-based conversation entitlement for
the production App ID (`net.lyrestudio.lyre`).

| Flag                                             | What it adds                                                                                                                                                                             | Apple side                                                                                                                                                                                                                                                           |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `LYRE_CALL_BACKGROUND_AUDIO=1`                   | Keeps a call's audio session alive while the screen is locked (`AmbleCallAudio`).                                                                                                        | `audio` background mode. App Review may refuse it under 2.5.4; background audio was removed on purpose before.                                                                                                                                                       |
| `LYRE_BOT_CALL_PUSH=1`                           | A Bot's `request_call` also rings a closed phone: PushKit token, CallKit incoming call, answer starts the ordinary voice call.                                                           | `voip` background mode, VoIP push key, CallKit, APNs topic ending `.voip`. CallKit is not offered in China's storefront, so the phone does not register there.                                                                                                       |
| `LYRE_CARPLAY=0` (opt out) / `=1` (debug opt in) | Full CarPlay voice and browse surfaces (`AmbleCarPlay`, `CarPlayBrowseTemplates`, `CarPlayVoiceTemplateFactory`, the CarPlay model and bridge). Production builds include it by default. | `com.apple.developer.carplay-voice-based-conversation` entitlement, granted by Apple for `net.lyrestudio.lyre`, plus a `CPTemplateApplicationScene` scene in the scene manifest. Debug uses a separate App ID and stays opt-in until that App ID has the capability. |

The native pieces live in `app/packages/app/modules/amble-call-platform`. They are compiled into
every iOS build but act only when the Info.plist `AmbleCallPlatform` dictionary (written by
`plugins/with-call-platform.js`) says so. A build without the flags has no dictionary, no
background modes, no scene and no entitlement, and the module's methods do nothing. The
production `app.config.js` also declares the CarPlay entitlement directly for its App ID.

## What each does

- **Locked screen.** While voice is up, the keeper activates a call-policy audio session and
  renders silence through its own engine. It does not record and does not touch the route; the
  existing two-way audio engine keeps the microphone. When the call ends it releases the session
  so the person's music comes back.
- **Incoming call.** A VoIP push is reported to CallKit before the PushKit callback returns (iOS
  stops delivering pushes to an app that does not). Answer writes a call request in the shape the
  Siri intent uses (`botId`, `requestedAt`, `callId`), so the existing access, consent and voice
  checks still run. Decline writes nothing. A call that is not answered within 45 seconds is
  reported as missed. A push older than 90 seconds, or one that cannot be read, reports a short
  call and ends at once. The in-app ring is suppressed while the system call rings, so a request
  does not ring twice.
- **CarPlay while the phone is away.** While the car is connected the CarPlay bridge itself keeps
  the saved Bots list in step with the computers (the same single-owner host sync the Bots screen
  and the watch use) and demands their conversation directories, so the car does not depend on
  which screen the phone is on. With the phone locked the foreground access gate reads as still
  checking; the silent background eligibility check the watch uses stands in then, and a refusal
  is never overridden. Only Bots with a conversation on a computer are listed; with none, the
  Voice tab says why.
- **CarPlay with no phone screen.** The car can open Amble while no phone screen exists. React
  Native starts when a phone screen connects, so the CarPlay scene asks the app delegate to start
  it (`plugins/with-watch-launch.js`, shared with the watch link). The root safe-area provider
  renders nothing until it has insets and only a visible screen reports them, so it starts from
  `rootSafeAreaMetrics()`. Without either, the car keeps its native "Loading…" placeholder.
- **CarPlay.** The phone publishes a validated snapshot of Amble's own computers, callable Bots,
  pinned and recent Bot chats, and voice state. The car shows:
  - a voice control template with five states (Ready, Listening…, Thinking…, Responding…, Error)
    and, on iOS 26.4+, Listen and Browse at Ready/Error, Mute or Unmute plus End while active,
    and Stop plus End while Amble speaks. Stop silences the spoken reply while the agent keeps
    working. After a minute of silence during listening, the microphone pauses until Unmute.
    In a call started with CarPlay connected and a compatible computer, say "Stop speaking" or
    "Hang up" to control the call. Ready names the chat Listen continues; a live call
    names the Bot it is talking to (for example, Calling Scout…, Listening to Scout…,
    Scout is thinking… and Scout is speaking…); Error names the cause in plain words (access
    limited, sign in, no computer, computer offline, voice unavailable, voice not set up,
    microphone not allowed, no Bots, call refused, audio interrupted, or a failed turn) and never shows raw
    failure details;
  - a tab bar home, the car's first screen unless a call is already on, that takes turns with the
    voice screen as the root template: Bots (a grid of up to eight; a tap calls that Bot, and its title adds Needs you, Working or Computer offline), Chats (New voice call, Pinned, Recent, within the rows the car shows, and
    placeholders for access limited, loading, signed out, no computer, offline or loading chats),
    Inbox (every agent that needs you or is working, then idle agents on online computers, with a
    badge while one needs you; see below) and Voice (computers with
    Online/Offline status and Bots, each with a selected checkmark). On Voice, select a Bot and
    open Speaking voice to choose from its computer's voices or use Computer default. More voices
    opens the next page of choices. The setting is shared with the phone and applies on the next call.
    Choosing `Choose a chat first` opens on Chats first;
  - on Chats, pins follow the phone sidebar order. A Continue row shows the open chat, and up to
    eight shortcuts come from Settings >
    General on the phone; a shortcut calls the selected Bot and sends the saved prompt. A call
    waits up to 20 seconds for its computer, and a muted running call is unmuted when the car
    connects;
  - status sounds (a soft rise when a turn is sent and a low note on failure), synthesized on
    the device and controlled by `Status sounds` in Settings > General > CarPlay. Both CarPlay
    settings are stored on this device.
    A tap goes to the phone through the same access, consent, host-connection, voice-readiness,
    microphone and busy checks as the call button (`features/carplay/model.ts`). Picking a chat opens it on the phone and starts the
    ordinary voice call on that chat; New voice call calls the selected Bot. In the Inbox a
    working or idle agent is called; one that waits shows what it asks, with Talk to it and Cancel. The
    answers offered follow the watch's rules: one pending request, Allow once or Deny, never a
    lasting allow, and Allow only when the whole command fits on screen. A single single-choice
    question offers its options. The car offers no answer for anything else. Nothing the car shows or says tells the driver to use the phone. End stops the call
    and CallKit call when one is active; an audio interruption shows Error and returns to the
    live voice state when audio comes back with `shouldResume`; one that ends without it stops the
    call and the car keeps saying Audio interrupted, with Listen to start again. The phone's Siri “Call a Bot”
    intent also responds to “Ask Amble” and asks which Bot to call. The car follows the same call
    path. An optional CarPlay-only call
    ends when the car disconnects and the phone screen is not in the foreground.

- **CarPlay routines.** The Routines tab lists the schedules of the listed Bots, soonest first. A
  tap asks before Run now. It is the watch's routine source (`features/carplay/use-routines.ts`),
  so a running routine is not started twice and nothing is made or changed from the car. A car
  that allows only four tabs leaves this one out.

## Copied and adapted from Hermes Conduit (MIT)

Hermes Conduit is MIT licensed; the notice is reproduced in `legal/third-party-notices.txt`
and `legal/licenses/hermes-conduit-83d70cc-mit.txt`. The CarPlay implementation copies and
adapts these files at revision `83d70cc`:

- `Conduit/CarPlay/CarPlayBrowseTemplates.swift` -> `CarPlayBrowseTemplates.swift`
- `Conduit/CarPlay/CarPlayEarcons.swift` -> `CarPlayEarcons.swift`
- `Conduit/Voice/SynthesizedTone.swift` -> `CarPlaySynthesizedTone.swift`
- `Conduit/CarPlay/CarPlayVoiceArtwork.swift` -> `CarPlayVoiceArtwork.swift` (copied,
  with Amble header/notice)
- `Conduit/CarPlay/CarPlayVoiceStateMapping.swift` -> `CarPlayVoiceStateMapping.swift`
- `Conduit/CarPlay/CarPlayVoiceTemplateFactory.swift` -> `CarPlayVoiceTemplateFactory.swift`
- `Conduit/CarPlay/CarPlayVoiceCoordinator.swift` and
  `Conduit/CarPlay/CarPlayVoiceSceneDelegate.swift` -> `AmbleCarPlay.swift` (plus
  `AmbleCarPlaySnapshot.swift` and `AmbleCarPlayPreferences.swift` for Amble's snapshot and
  settings seam)

The adapted files live in `app/packages/app/modules/amble-call-platform/ios/`; each names what
it took and changed. Amble's own JavaScript model and bridge live in
`app/packages/app/src/features/carplay/`.

## Server side

`register_push_token` gained an optional `voipToken` (the PushKit token). The host keeps those
tokens in `server/push/voip-ring.ts`. When `request_call` is accepted, the host hands the phones a
`{ requestId, expiresAt, botId, agentId, name, sentAt }` message.

The APNs delivery itself belongs to the private relay: it holds the key, the topic and the retry
policy. Without a `voipPushSender` in the daemon options, the host drops the push and logs once;
an open app still rings from the label, so the feature degrades rather than fails. The relay
contract is in the lane report.

## Owner steps

1. Decide on App Review risk for `LYRE_CALL_BACKGROUND_AUDIO` (2.5.4) and enable it only if
   accepted. CarPlay audio in the foreground does not require that flag.
2. Create a VoIP Services push key, enable the Push Notifications capability, and build with
   `LYRE_BOT_CALL_PUSH=1`. Test on a device, not a simulator.
3. CarPlay voice-based conversation (`com.apple.developer.carplay-voice-based-conversation`) is
   granted for `net.lyrestudio.lyre` and wired into the production app config. If a provisioning
   profile was issued before the grant, regenerate the App Store provisioning profile (or let
   Xcode/EAS refresh credentials) so the profile contains the entitlement; the build will fail
   to sign if the profile lacks it. If debug builds are wanted with CarPlay, enable the same
   capability on the `net.lyrestudio.lyre.debug` App ID and its development profile, then build
   with `LYRE_CARPLAY=1`. No Apple Developer portal login or change is performed by this
   repository.
4. Have the relay implement `voipPushSender` (APNs HTTP/2, `apns-push-type: voip`, topic
   `<bundle id>.voip`, payload = the message above) and pass it to the daemon.
5. Verify on a Mac with Xcode 26+, an iPhone simulator for layout/compile checks, and a real
   CarPlay-equipped car or CarPlay simulator for voice audio, Siri, interruption and disconnect.

## CarPlay and the audio background mode

A build with CarPlay on also declares the `audio` background mode and turns on the call audio
keeper, so a call keeps going with the phone locked in the car (Hermes Conduit declares it too).
`LYRE_CALL_BACKGROUND_AUDIO=1` still adds it to builds without CarPlay. App Review guideline 2.5.4
is the known risk; the owner accepted it for CarPlay on 2026-12-23.

## Approvals and questions by voice

In a call the phone marks as a car call, the computer reads the call agent's pending request out
and matches the next utterance in code (`server/session/voice/approvals/`). No model reads the
request or interprets the reply.

- Deny and questions work by default. Allow needs "Allow by voice" (Settings, CarPlay), off by
  default, and the exact phrase "Amble allow once" or "Amble approve once". Never "always".
- One pending request at a time, bound by its id and input. A replaced or answered one is dropped.
- Allow needs a one-line printable command of at most 120 characters, read out whole with its
  punctuation. Dangerous commands, secrets, extra tool options, file edits, shared chats and
  questions worded like a permission can only be refused.
- Speech that starts while the car is speaking, or just after, is ignored. So is a request that
  was cut off or not played. The answer window lasts 20 seconds.
- A spoken answer passes the same authorization, device, computer-control and shared chat checks
  as a tapped one.

The phrase cannot tell the driver from a passenger: anyone in the car who says it is heard.

## No wake word

Amble does not listen outside a call. Apple's CarPlay Developer Guide (October 2026) says a
voice-based conversational app must "Only hold an audio session open when voice features are
actively being used", and may record only with the voice control template on screen.
