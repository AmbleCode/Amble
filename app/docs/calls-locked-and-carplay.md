# Calls with the screen locked, incoming calls, and CarPlay

Three native call capabilities are built but off in every ordinary build. Each needs an Apple
capability, an entitlement or a review decision, so each has its own flag and nothing is declared
unless the flag is set. A store or F-Droid build is unchanged.

| Flag | What it adds | Apple side |
| --- | --- | --- |
| `LYRE_CALL_BACKGROUND_AUDIO=1` | Keeps a call's audio session alive while the screen is locked (`AmbleCallAudio`). | `audio` background mode. App Review may refuse it under 2.5.4; background audio was removed on purpose before. |
| `LYRE_BOT_CALL_PUSH=1` | A Bot's `request_call` also rings a closed phone: PushKit token, CallKit incoming call, answer starts the ordinary voice call. | `voip` background mode, VoIP push key, CallKit, APNs topic ending `.voip`. CallKit is not offered in China's storefront, so the phone does not register there. |
| `LYRE_CARPLAY=1` | The Bot list in the car, with an end-call row. A tap writes the same call request the Siri intent writes. | CarPlay voice-conversation entitlement (`com.apple.developer.carplay-voice-based-conversation`), requested from Apple; a CarPlay scene in the scene manifest. |

The native pieces live in `app/packages/app/modules/amble-call-platform`. They are compiled into
every iOS build but act only when the Info.plist `AmbleCallPlatform` dictionary (written by
`plugins/with-call-platform.js`) says so. A build without the flags has no dictionary, no
background modes, no scene and no entitlement, and the module's methods do nothing.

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
- **CarPlay.** The list comes from the same Bot names published for Siri. A tap writes the call
  request; the phone's own checks may still refuse, and the car does not show the call audio
  itself. Ending writes the same marker the phone uses, so a call ends from either side.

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
   accepted.
2. Create a VoIP Services push key, enable the Push Notifications capability, and build with
   `LYRE_BOT_CALL_PUSH=1`. Test on a device, not a simulator.
3. Request the CarPlay voice-conversation entitlement from Apple, then build with
   `LYRE_CARPLAY=1`; without the entitlement the scene is ignored and CarPlay never shows Amble.
4. Have the relay implement `voipPushSender` (APNs HTTP/2, `apns-push-type: voip`, topic
   `<bundle id>.voip`, payload = the message above) and pass it to the daemon.
