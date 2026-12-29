# watchOS companion

The optional watch app is a source target inside the phone application. It is not built unless
`LYRE_WATCH_COMPANION=1` is set. The phone keeps the host connection and every provider key;
the watch receives a bounded snapshot and sends reviewed actions through the phone.

## Where it lives

- Phone feature: `packages/app/src/features/mobile-viewer/watch-companion/`
  (`controller.ts`, `phone-source.ts`, `bots-source.ts`, `requests-source.ts`,
  `routines-source.ts`, `bot-pictures.ts`, `host.tsx`, `capabilities.ts`, `log.ts`).
- SwiftUI app: `packages/app/watchos/` (models, client, recorder, speaker, audio observer,
  problem log, intents).
- Native WatchConnectivity module: `packages/app/modules/amble-watch-companion/`.
- Target generation: `packages/app/plugins/with-watch-companion.js`.
- Launch with no screen: `packages/app/plugins/with-watch-launch.js`.

## What it does

- A home list of the person's Bots with their faces, what each is doing and which need them. An
  older iPhone app sends no Bots, and the watch then shows the agent list, which is otherwise
  under **Other agents**.
- One Bot: latest reply shown with its bold, italics, lists, headings and code (links are never opened from the wrist; formatting adapted from paseo-watch, MIT, see `WatchMarkdown.swift`), Talk, review before Send, quick asks written on the iPhone, routines
  with **Run now** (confirmed, and refused while one is running), and Call.
- A call screen with two pages: controls (captions, state, a call timer, a waiting count for
  the Bot, Talk, review note, Mute and End) and a scrollable transcript of what the person sent
  and what the Bot answered during the call. A call ends with a summary that offers **Try
  again** and **Done**. While a call is active, a pending approval shows as a sheet on the same
  screen (Allow once with confirmation, Deny, or Later). The reply to a note sent during a call is
  captioned and read aloud, whether or not talk mode is on.
- A Bot that asks to call rings the watch while Amble is open on the iPhone, for a Bot set to
  ring. Answering, declining or expiry on the iPhone ends the watch's ring.
- A call the watch lost (app closed or iPhone out of reach before it could end) is ended when the
  watch next reaches the iPhone, and never blocks a new one.
- The iPhone reads the newest reply of chats the watch sent to, called or opened, and of unread
  ones, so replies do not depend on the chat being open on the iPhone.
- Call on open (off by default), **Voice** settings, and a **Call log** screen of this watch's
  own metadata-only call events with Clear. Calls also start from Siri and the Shortcuts app
  (**Talk to Amble**), a watchOS 26 control, and the Talk to Amble watch face complication.
- A requests inbox. **Allow once** only for one tool request or a Bot action that offers it,
  shown in full and confirmed. Lasting access, and Bot actions the computer labels as paying,
  deleting or changing credentials, can only be denied from the watch. A shell command is judged
  as a command, whatever it does.
- Pet Bots show one still frame of their sheet, cached on the watch (40 files or 2 MB).
- The watch face counts the Bots that need the person. Showing a Bot's name and picture there is
  off by default.
- Agent status, recent reply, and attention-first ordering. The watch keeps the last status
  read-only, with its age, for up to a day.
- Status, Send, Allow once / Deny and voice notes also work while Amble is in the background on
  the iPhone, with the conditions under [With Amble in the background](#with-amble-in-the-background).
- With **Run in background** on: watch refreshes that watchOS schedules, and counts on the watch
  face in builds signed with the watch App Group
  ([what to register](../../docs/implementation/watch-parity-v023.md#watch-face-counts-what-to-register-for-023)).
- Haptics, AirPods for recording and replies, an always-on display treatment and a problem log
  screen.
- Phone-relayed voice notes: record on the watch, transcribe on the computer's speech provider,
  review the text, then Send. Lowering the wrist stops the recording and still produces the text.
- Allow once / Deny for one plain tool request selected by the cross-host validator. The full
  command is sent after secret redaction; **Allow** is disabled when it had to be cut.
- One queued send when a chat is busy, with Cancel and a 10-minute expiry.
- Talk mode: spoken replies with the system voice, foreground only.
- Metadata-only problem log (events, codes, sizes, durations; no notes, titles, paths or audio),
  shared to the phone with Share and Clear.
- Live calls when the build enables them; foreground only by default. No provider key reaches the
  watch, and the optional host voice runtime installs only after an Owner opt-in from a pinned
  SHA-256. Calls speak with the voice chosen in Amble on the iPhone; provider voice engines stay
  on the iPhone and computer, so the watch has no engine picker of its own.

## With Amble in the background

iOS wakes the iPhone app for each message from the watch. Before it does anything:

- Apple's age access check is asked in the background. It admits only accounts Apple reports as
  outside the age rules (and systems older than the check). Every other account needs Amble in
  front, for status as well as actions.
- The computer's connection is checked, and reconnected if it no longer answers. A reconnect
  renews the watch's targets, so the first tap after one is refused, the watch refreshes, and the
  next tap goes.
- The host grant, third-party AI consent and the exact pending request are checked again at the
  moment of the action. An unconfirmed result is never sent again automatically.

iOS gives a woken app only a short time. A slow computer or transcription ends as unconfirmed or
failed, never as sent.

A locked iPhone cannot read the pairing secrets, so it cannot open a new connection to a computer
that needs them. Actions then work only while an existing connection is still open.

## With Amble not running

A message from the watch can launch the iPhone app with no screen. The native module takes the
watch link at launch, holds the message, and asks the app delegate to start React Native; a screen
opened later shows that same window. The checks above apply unchanged. A message Amble could not
take within 20 seconds is answered as not delivered, so the draft stays ready to send.

This has not been verified on a device. Apple does not say whether the watch can launch an app the
person closed from the app switcher, and after a restart the iPhone is unreachable until it is
unlocked once.

## Limits

- The watch never holds host credentials, provider keys or pairing secrets.
- No lasting allow. Authority and consent are rechecked when the action happens.
- Unknown delivery is never auto-resent; a failed recording is discarded.
- Recording and speech need the watch app in front. **Run in background** is off by default, says
  what it allows, and stops background work at once.
- Ending a call never sends a note the person had not sent. One already waiting for a busy chat
  is still sent.
- The phone and watch add no background modes. No VoIP push or CallKit is enabled.
- A closed watch app cannot sound or vibrate for a call.
- The call transcript and call summary live only in memory; the call log is metadata-only event
  text and times. The watch keeps its last 100 entries until cleared there; the same events also
  reach the iPhone with the problem log.
- `Int` is 32 bits on arm64_32 watches. Keep millisecond times in `Int64` or `Double`, and convert
  durations with `watchMilliseconds` or `watchDurationText`; the plugin test scans for this.
- Watch App Intent strings must not name Apple or a device (iPhone, iPad, Mac) (ITMS-90626); the
  plugin test enforces it.

## Build and test

```bash
# Generated iOS project (needs a Mac and Xcode)
LYRE_WATCH_COMPANION=1 npx expo prebuild --platform ios
# Plugin tests, including the name and 32-bit scans
node --test packages/app/plugins/with-watch-companion.test.cjs
# Swift unit tests
cd packages/app/watchos && swift test
```

The TypeScript controller, presence, background refresh, capabilities, queue and log logic are
covered by vitest in the phone feature. Swift is not compiled on Windows; the Mac commands and
App Store screenshot steps are in the
[0.2.3 record](../../docs/implementation/watch-parity-v023.md#mac-steps-studio-mac).
