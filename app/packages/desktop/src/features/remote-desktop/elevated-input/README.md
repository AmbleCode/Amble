# Elevated remote input (design; native stage 1 candidate in `native/`)

Built so far: the level rules and session encodings in
`packages/protocol/src/desktop-permission-levels.ts` and
`desktop-elevated-session.ts`, plus the reference session cryptography in
`desktop-elevated-crypto.ts` (signing, key agreement, sealed input frames; the
native service must match it). Nothing uses them yet. A stage 1 native service exists as an unpackaged,
uninstalled candidate in `native/` and has not run as a service. The enrollment code is 60 bits, so a program on the computer cannot
practically grind a key that shows another device's code.

Lets an approved viewing device answer Windows prompts that ordinary Amble input
cannot reach. The controlled computer is Windows. Off until granted.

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

Never the lock or sign-in screen. Raising needs approval at the computer;
lowering and removing do not.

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
