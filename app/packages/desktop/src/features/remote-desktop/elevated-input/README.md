# Elevated remote input (design; both halves built, no level working)

Ctrl+Alt+Del is a further, separately gated stage on this branch; see its section below. It is not proven.

Built so far, none of it proven against a real service:

- `native/`: the stage 1 Windows service candidate (C++). Unpackaged, uninstalled, not
  signed, and never run as a service; see `native/README.md`.

- `packages/protocol/src/desktop-permission-levels.ts`,
  `desktop-elevated-session.ts` and `desktop-elevated-crypto.ts`: level rules,
  session encodings and reference cryptography the native service must match.
- `desktop-elevated-pipe.ts`: the pipe frame codec (bounded, checks length and
  type before allocating).
- `desktop-elevated-device.ts` and `desktop-elevated-device-key-store.ts`: the
  viewing device's key-store interface, handshake, enrollment and pinning.
- `availability.ts`, `relay.ts`, `device-key-store.ts` and `ipc.ts` here: the
  presence probe, the viewer-to-pipe relay, the desktop viewer's key and the
  Settings presence channel.
- `app/.../whole-desktop/elevated-input-settings.tsx`: the per-device level
  selector, which renders nothing unless the service answers the probe.

## What is wired, and what is not

Wired (TypeScript only, proven against a TypeScript fake of the service on a real
named pipe, `elevated-input.integration.test.ts`; not against the native service):

- Viewer to host messages on the SAME direct input channel that control input
  uses (`protocol/src/desktop-elevated-channel.ts`): `elevated-open`,
  `elevated-frame`, `elevated-close` and the host's `elevated-open-result`,
  `elevated-frame`, `elevated-end`. They are bounded (a frame is at most 4224
  bytes, base64 inside the 8192-character channel limit) and schema-checked at
  the capture window, behind the same enabled gate and rate limit as input.
  A host that does not know them drops them; a viewer asks first and treats no
  answer within its timeout as "absent", keeping ordinary input.
- One `ElevatedInputRelay` per desktop stream host (Windows with native input
  only), built in `desktop-stream-host.ts`. It connects to the pipe only when a
  viewer asks. `DesktopStreamEngine.elevatedAuthorized` is its
  `isControlSession`: a live control session, device not revoked, the daemon's
  input confirmation still inside its one-second lease, and the host's own input
  checks (locked host) passing. It is asked before open and for every frame.
- Teardown: session end, device revocation, daemon withdrawal of control
  (lease of zero), a lapsed lease on the next frame, and the peer disconnecting
  all close the pipe connection and tell the viewer.
- Fallback: when `open` returns anything but `opened` (no pipe, denied, busy),
  the viewer is told and keeps today's protected-window path. With no service
  installed, ordinary input never reaches the elevated code (tested).
- Viewer controller: `app/.../remote-app/elevated-input-controller.ts` takes an
  `ElevatedDeviceKeyStore` and pins, runs the handshake over those messages, and
  carries key, mouse press and release, wheel and text as sealed frames only
  while the host's `input-protected` notice is true. Pointer moves stay
  ordinary (that is how the host learns the pointer left the window). It stops
  on REFUSED, a lowered level or an ended session, and never asks for a higher
  level. `createDesktopInputRoute` accepts an optional `elevated` hook and
  `RemotePeer` has optional `sendElevated` / `setElevatedHandler` (the browser
  peer implements them). The phone viewer uses this service for the lock screen
  only, not for protected windows.

- Desktop viewer signing path: `viewer-ipc.ts` (preload `elevatedViewer`) lets
  the Amble window use the `safeStorage` device key without the private key
  crossing. It returns the public key, single-use ephemeral points, an ECDH
  secret for an ephemeral this same window was issued, and a signature over one
  shape only: the device session transcript, naming this device's key and an
  ephemeral this window was issued. It is not a general signing oracle. Pins can
  be read and written (bounded). The renderer store
  (`remote-app/desktop-elevated-key-store.ts`) checks every answer's exact size.
- `whole-desktop/viewer.web.tsx` builds the controller through
  `elevated-viewer.ts` only when the desktop key bridge exists, the session has
  the direct channel, and the peer carries elevated messages. Browsers never get
  it (they are not eligible); phones use `use-native-lock-screen.tsx`. It is dormant
  until the host reports a protected window, then sends `elevated-open`; any
  answer but `opened` leaves ordinary input exactly as it was.

Pointer coordinates (fails closed): the service maps `0..16384` fractions to the
whole virtual screen, while the viewer's fractions are of the captured surface.
The host and daemon are untrusted, so the viewer never lets them describe a
display rectangle. Elevated POINTER events are sent only when `normalized`
fractions are used and the session's own display list (from the authenticated
owner connection, not the relay) has exactly one display, which is then the
whole virtual screen; it is re-read on every event. With more displays, or a
window source, pointer events stay ordinary input (the protected-window notice
still applies) and only keys, wheel and text go elevated. If the display set
changes while a button is held, the session ends so the service releases it.
Native-side option, not done here: a sealed display rectangle the service
validates against its own monitor list would make multiple displays work.

Wheel: travel is clamped to 50 notches per axis and a zero event is dropped,
because the service rejects both; ordinary input has no such cap.

Sealed frames must carry at least one plaintext byte (25 bytes after the type),
matching the service.

Enrollment (TypeScript half; the service half is on the native branch):

- Pipe frame 7, `ENROLL_PENDING{serviceKey65}`, travels service to device only.
  An unknown device gets it after its hello; the service records the request,
  signs nothing, derives nothing, and closes. The relay forwards it only as the
  answer to the device's hello, and a viewer sending it is cut off. The relay
  ends that session as `pending` (not `refused`); other REFUSED codes are
  unchanged, and an older service that still refuses an unknown device is
  handled as before.
- The device computes the code from both identity keys and the controller shows
  phase `enrolling` with it. Nothing is pinned. Only `confirmEnrollment()`,
  called after the person confirms the code matches the one the computer
  showed, saves the key whose code was shown; `cancelEnrollment()` discards it.
- A pin that differs from the key the service presents is a hard failure: never
  re-pinned, never retried. After confirming, the next protected window connects
  with the pin; if the computer has not granted yet the service answers pending
  again, the controller shows `waiting` and backs off (30 seconds by default,
  nothing starts on its own, no loop). A granted device with no pin is told to
  enroll the same way.
- `viewer.web.tsx` shows the code with Confirm and Cancel (strings in all ten
  locales under `elevatedInput.enroll*`), or the waiting line.
- Open on the native side: it must send frame 7 for unknown devices; until it
  does, a real service still answers REFUSED unknown-device, which the viewer
  treats as a refusal and cannot enroll from.

Not wired:

- Protected Windows prompts on the phone viewer (it uses the lock screen only).
- Settings: the native pipe has no read command. The device list and saved
  levels are in `grants.txt`, written only by administrators and read by the
  `--list` command; the pipe gives a device only its own level in `READY`.
  So `DesktopElevatedInputBridge.devices` and `.request` stay absent and the
  selector stays hidden. A device's own request is its hello, which the service
  records in `pending.txt` for `--enroll`; raising happens only at the computer.
- No level works until the installed acceptance below passes.

Lets an approved viewing device answer Windows prompts that ordinary Amble input
cannot reach. The controlled computer is Windows. Off until granted.

## Ctrl+Alt+Del (secure attention sequence)

**Nothing here is proven.** It has only run in native unit tests, TypeScript tests against fakes
and the cross-check; the service has never run installed, and `SendSAS` has never been called.
Acceptance is section 5 of `LyreEngineering/evidence/elevated-input-acceptance/RUNBOOK.md`.

What it is: a per-device **capability**, not a level. A grant line is
`<device key> <level>` or `<device key> <level> secure-attention`. It exists only above
`standard`. Granting it is raising: only `--enroll --secure-attention`, at the computer, with the
code check and Enter. Dropping it is lowering and needs no approval:
`--drop-secure-attention N`; `--lower N standard` also clears it, and re-enrolling without the
flag clears it. A bad word, a second word or the flag on `standard` makes the whole file fail
closed (no grants).

Wire (the unprivileged path is untouched):

- Sealed plaintext gets one new exact event, `{"kind":"sas"}`. The service parser accepts no other
  field beside `kind`. It is its own event type; no key, chord or text can produce it, and
  `elevatedInputCommand` never does.
- `READY` is `level` as before. A second byte (bit 0 = secure attention) is sent only when a
  capability is granted, so a device with none sees the exact old frame. The TypeScript decoder
  rejects a zero second byte, unknown bits, the byte on `standard` and any third byte.
- The service reads level and capability together for EVERY sealed frame (`lookupGrantCaps`),
  so a dropped capability applies to the next event. A frame from a device whose grant fell to
  `standard` is refused as before.

Service behaviour (`native/sas_policy.h`, `service.cpp`), in this order, all per event:

1. No capability in this frame's read: refused (`REFUSED not-granted`), connection closes.
2. Session not reported unlocked and active (`WTSSessionInfoEx`; locked, unknown, query failure,
   disconnected, not level 1 all count as not unlocked): dropped.
3. `SoftwareSASGeneration` policy not 1 or 3, or unreadable: dropped. Amble never sets the policy.
4. Fewer than 2000 ms since the last send, across all connections: dropped.
5. `SendSAS(FALSE)` from the service process only, loaded from System32 at the moment of use.

The worker never learns about it: `EventKind::Sas` is above `Text`, the worker's decoder rejects
it, and `encodeWorkerMessage` returns nothing for it. The daemon and the unprivileged path never
reach it; the relay still carries only sealed bytes.

Viewer: the controller learns `capabilities` from `READY`. For a computer it has already pinned,
`probe()` opens a session once the desktop is live and controlled (it never enrolls) so the
host's answer is known before a protected window exists; the session closes after the idle delay
and the learned value stays until a refusal or the session ends. The **Ctrl+Alt+Del** key-bar
button is drawn only while the learned capabilities include it, in a row of its own. A press
seals one `sas` event (reopening a session first if needed), at most once per two seconds, and
the service still decides. Dropped requests give the viewer no signal; the button simply does
nothing.

Method, from Microsoft documentation only: `SendSAS` in `sas.dll` (`sas.h`), `AsUser = FALSE`
for a service, and the `SoftwareSASGeneration` policy values (0 none, 1 services, 2 Ease of
Access applications, 3 both). Not taken from Moonlight, Sunshine or Apollo (GPLv3).

For the independent security reviewer:

- A granted device can make the computer show its security screen while signed in. That is the
  entire effect, but it works whatever has focus, including a password manager or a half-typed
  UAC. Is a standing grant acceptable, or should each press need the person at the computer?
- Setting `SoftwareSASGeneration` to allow services is a machine-wide change: any service running
  as SYSTEM may then call `SendSAS`. Amble leaves it to the administrator; check the runbook
  wording and whether the installer should ever do it.
- The lock check uses `WTS_SESSIONSTATE_LOCK/UNLOCK` (documented as differing on Windows 7);
  anything that is not an exact unlock reads as locked. It does not look at the input desktop,
  so a UAC secure desktop in an unlocked session is not excluded by the service.
- The rate limit is one 2 s window for the whole service, not per device; a granted device can
  starve another's press (denial of a convenience only). Dropped requests are silent.
- `sas.dll` is loaded by name with `LOAD_LIBRARY_SEARCH_SYSTEM32`; confirm no search-path hole.
- Capability and level are read from `grants.txt` per frame, which the service re-reads when the
  file's time and size change; same assumptions as the level check (file ACL, reparse checks).
- `--lower` and re-enroll clear the capability; confirm there is no path that re-raises it
  without the approval text (the only writer of the flag is `--enroll --secure-attention`).
- The viewer's button is a convenience, not a control: the service never trusts it. The
  probe session holds the one service slot for about 15 seconds when the desktop is live
  and controlled; another device may then see `busy`.

## Owner decisions

No per-session presence tap: a level approved at the computer through UAC is
saved until lowered or removed. Every client Amble supports can be a viewer,
including iOS and Android. All-users install is required. UAC is a level.

## Levels (per viewing device)

| Level                  | The privileged service may inject into    |
| ---------------------- | ----------------------------------------- |
| standard               | nothing; today's unprivileged input only  |
| security-prompts       | `System32\CredentialUIBroker.exe` windows |
| administrator-windows  | also windows above medium integrity       |
| administrator-approval | also the UAC secure desktop               |

Levels never reach the lock screen; that is the separate capability below. The sign-in
screen of a signed-out computer is never reached. Raising needs approval at the computer;
lowering and removing do not.

## Lock screen (owner decision 2026-12-30)

**Unproven on a real lock screen, not packaged, and not to be enabled in a release before
installed acceptance and a second look by a security reviewer.** It replaces the earlier rule
that the service never reaches the lock screen.

Both must be set from an administrator window on the computer:

- the computer's switch, `--lock-screen on` (off when absent), and
- the device's `lock-screen` capability, `--enroll --lock-screen`.

Then, only while Windows reports the console session locked and the input desktop is
`Winlogon` (so a UAC prompt in an unlocked session never qualifies):

- a sealed `{"kind":"screen"}` event returns one JPEG of the virtual screen, at most 1600 pixels
  a side and 768 KiB, in sealed frames toward the device (`screen_chunks.h`,
  `desktop-elevated-screen.ts`), at most four a second;
- the device's sealed keys, text, clicks and wheel are sent to that desktop.

Each picture names a lock instance, which changes at every Windows session change. Input made
on the picture carries it back and is dropped when it no longer matches, so typing queued for one
lock screen never reaches another desktop; only releases of keys already pressed pass. Ordinary
elevated input never reaches the lock screen. The viewer takes new input only while a picture is
on show, names the lock instance of the picture it was made on, and drops a picture that stops
being refreshed. The service waits for the worker to finish each event before reading the next,
and checks the session, grant and switch again before each part of a picture. The viewer covers
the stream as soon as a lock is reported, and uncovers it only when the service says the computer
is unlocked, or the person asks for the screen after it is reported unlocked.

The picture is discarded if the session changes, the grant or the switch goes, or the computer
unlocks while it is being taken. The daemon and Amble
processes carry only sealed bytes. No password is stored or sent except as the keystrokes the
person types, inside sealed frames; the viewer never hands input typed on the lock screen back
to the ordinary path. While the computer is locked the viewer covers the stream with its own lock
screen surface, offers no paste, and stops clipboard send, copy and sync. `--drop-lock-screen N` and `--lock-screen off` apply to the next frame.

The daemon keeps a Windows session open across a lock only when the owner turned on "Allow
remote desktop while locked", which is offered only where the service program is installed at
`%ProgramFiles%\Amble\ElevatedInput`. That setting grants nothing by itself.

Desktop and phone viewers can do this. On a phone the WebView page only passes the sealed
messages through (`native-peer.ts`); keys and encryption stay in the app
(`elevated-phone-crypto.ts`, the same algorithms as WebCrypto, held to it by tests). The
password field asks the keyboard for no suggestions, correction, learning or autofill, as far as
iOS and Android allow. The phone shows the picture, taps as clicks, and types characters,
Backspace, Enter, Tab and Esc; it offers no right click, drag, scroll or Ctrl+Alt+Del.

Capture follows WebRTC's GDI capturer (`native/NOTICE.md`).

For the security reviewer:

- A stolen granted device plus the Windows password or PIN unlocks the computer remotely.
- The lock screen itself offers power, network and accessibility buttons to whoever can click it.
- A guess at the password goes through Windows' own lockout policy; the service adds no limit.
- The worker is SYSTEM with privileges disabled. It encodes JPEG and hands bytes back to the
  service over a second anonymous pipe. Its two pipe ends are duplicated into it and named in a
  SYSTEM-only mapping, because handles cannot be inherited across sessions.
- The pictures can show lock screen notifications. They can also show a password or PIN as text
  when the sign-in screen's eye button is used, and an approved device can click that button, so it
  can read what someone else typed at the computer. Amble changes no Windows setting. Before
  the first picture of a lock, and again when no picture was taken for 10 seconds, the service
  presses Ctrl+A and Delete, which empties the focused box, so what was typed earlier is not
  shown. (Escape does not empty a Windows 11 password box.) A box that no longer has the focus
  (Tab was pressed at the computer) is not emptied; Windows then offers no eye button for that
  text, also after the focus returns (seen on Windows 11). What is typed at the
  computer while a device is watching can still be read; pausing for the computer's own keyboard
  and mouse is planned for 0.2.11 (owner decision 2027-01-01).
- The pipe is opened by the service program's `--relay` mode, which gives the server
  identification only and refuses a server that is not the running service.
- Removing an Amble pairing asks the service to drop that device's grant, and retries until the
  service confirms. If the desktop app exits in the instant after the daemon hands the removal
  over, it is lost, and that device can use its old grant again if it is paired again. An
  administrator can remove the grant with `--remove`.
- Removing lock screen access and setting it up again gives the service a new key. A viewer
  that saved the old one stays at `service-key-mismatch`; there is no control yet for clearing it.
- The daemon's check that the service program exists is not a check that the service runs or is
  the right version. The device's handshake with the pinned service is what decides.
- The signed-in user cannot create another instance of the service pipe.

Installed acceptance still has to show: the signed worker starts from session 0; capture and
input reach the Winlogon desktop; nothing crosses into UAC, sign-out, fast user switching, RDP
or another lock instance; revocation and disconnect during capture and typing let go of held
keys; and the ordinary input and clipboard channels carry none of the typed text.

An installer must register the signed program with a quoted path under an administrator-only
Program Files folder, leave the switch off and create no grants on install or upgrade, and remove
the identity and grants on uninstall. None of that is built.

## Authority

Amble, its daemon, agents and plugins run as the same Windows user, so the
service trusts none of them. They only relay bytes.

- Device and service each hold a P-256 identity key. The service key and the
  grant list are writable only by administrators; the service private key is
  not readable by users.
- Enrollment: an elevated window shows a code derived from both public keys; the
  person matches it with the code on the viewing device.
- Session: fresh ephemeral P-256 keys and a service challenge, each side signing
  the transcript. Input is AES-256-GCM with strictly increasing counters.
- The daemon still requires a native owner connection with control permission.
- The service checks the target window against the saved level on every event.

## Device key, without a prompt

| Viewer  | Storage                                     | What can still misuse it                    |
| ------- | ------------------------------------------- | ------------------------------------------- |
| iOS     | Secure Enclave, this device only            | a compromised app or device                 |
| Android | Keystore, StrongBox where present           | a compromised app or device                 |
| Windows | TPM-backed non-exportable CNG key           | any program running as that user can use it |
| macOS   | Secure Enclave via the app's keychain group | weaker when the build is unsigned           |
| Linux   | desktop secret service                      | programs running as that user can read it   |
| Browser | not eligible                                |                                             |

On a desktop viewer, other programs there can also drive the viewer window.
"Never usable by agents" is enforced on the controlled computer, not the viewer.

## Bridge (what the TypeScript half does and does not do)

- The daemon, this process and agents are untrusted relays. `relay.ts` carries
  bytes between one viewing device and the pipe, one session per device, and
  checks only framing and order. It opens only for a live control session on the
  native owner connection (`EngineCommandSinkAdapter.isControlSession`), and
  re-checks that on every frame; view sessions never reach it.
- When the pipe is absent, refuses, or stalls, `open` reports it and the
  existing protected-window message path is unchanged.
- `elevatedInputAvailable()` is true only when the pipe exists and answers a
  keyless hello with REFUSED malformed. It never throws. A different program
  that owns the pipe name and gives that answer would only make Settings show
  the selector; it gains no authority, because the device pins the service key.
- The desktop viewer key is `safeStorage`-encrypted (DPAPI on Windows) and held
  non-extractable in memory. That keeps it from other users and copied disks,
  not from a program running as the same user, and it is not TPM backed.
- A phone's identity is a P-256 secret in the Keychain or in Keystore-encrypted storage
  (`expo-secure-store`, this device only). The app process reads it to sign, so it is not
  held inside secure hardware, and no biometric check guards it.
- Wire, read against `native/wire.h` and `session.cpp` on the native branch
  (PR 642): the length counts the type byte and the payload, frame types 1 to 6
  and refusal codes 1 to 5 match, the sealed minimum is 25 on both sides, and
  the plaintext allow-list matches what `elevatedInputCommand` produces. Not yet run against the compiled service.

## Setup technique

Learned from reading, without copying or translating: Sunshine and Apollo
`tools/sunshinesvc.cpp` (a LocalSystem service places a worker in the console
session and restarts it on session change), Apollo
`src/platform/windows/input.cpp` and Vibepollo `misc.cpp` (re-attach to the
input desktop after a refused send, retrying once). All are GPLv3.

## Stages

1. Security prompts: shared encoding, native verifier, service, enrollment,
   viewer keys.
2. Administrator windows.
3. Administrator approval with secure-desktop capture and input.

Not done until the grant and input-authentication path has had an independent
security review and installed acceptance with the person at the computer.

## Measured

Nothing yet. A 2026-12-08 administrator run logged the prompt closing after Esc,
but the owner was clicking during it, so their own input may have closed it. Its
mouse click used a guessed position. Neither counts.

## Unproven

- Mouse or keyboard input from an elevated program reaching the passkey prompt.
- The ordinary-program control.
- Anything from a SYSTEM service.
- The Windows Hello PIN step.

A run counts only if the person touched no input before the send. The last
administrator run never got a selected prompt; a leftover `CredentialUIBroker`
prompt was open, which may be why new ones did not appear (unverified).

## Working assumption

2026-12-08, owner: build as if administrator rights will work. This is an
assumption, not a measurement.

## Acceptance before any level is offered as working

With the owner at the computer, using the installed service against a real
passkey prompt, each recorded separately with no local input during the send:

1. Mouse: a remote click on Cancel, and a remote choice of a sign-in option.
2. Keyboard: Esc, and text where the prompt asks for it.
3. The same prompt with the level at Standard stays unaffected.

Until then Settings does not offer the level as working. The viewer's
protected-window message stays as the fallback, also whenever the service is
absent, refuses, or the send has no effect.
