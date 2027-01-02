# Elevated input service (native, stage 1)

Candidate only. Not packaged, not installed, not signed, not started by anything in the
build. Design and owner decisions: [`../README.md`](../README.md). Byte formats it must match:
`packages/protocol/src/desktop-elevated-session.ts` and `desktop-elevated-crypto.ts`.

`amble-elevated-input.exe` is one LocalSystem executable with four roles.

| Role       | Entry                                                                  | What it does                                                                                           |
| ---------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Service    | no arguments, started by Windows                                       | Serves the pipe, runs the handshake, places a worker in the console session.                           |
| Worker     | `--worker <handle>`, started by the service                            | Re-checks the target for every event and injects. Exits if not SYSTEM.                                 |
| Enrollment | `--enroll [--level L]`, elevated window                                | Prints the pending devices' codes, asks for the code shown on the viewing device, then Enter to grant. |
| Review     | `--list`, `--lower N LEVEL`, `--remove N`, `--drop-secure-attention N` | Lowering and removing need no approval; raising is `--enroll` only.                                    |

## Files

| File                    | Holds                                                                                                                    |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `crypto.*`              | Windows CNG: ECDSA P-256/SHA-256 (raw r\|\|s), ECDH P-256, HKDF-SHA-256, AES-256-GCM, enrollment code.                   |
| `wire.h`                | Frames: u32 LE length (type byte + payload, at most 8192), u8 type, payload.                                             |
| `session.*`             | Handshake and sealed-input state machine. No I/O; the service and the tests share it.                                    |
| `grants.h`              | Grant list and pending-request parsing, bounded and strict (bad file means no grants).                                   |
| `target_policy.h`       | The level-to-target table. Stages 2 and 3 are one change to `targetEnabled`.                                             |
| `input_event.*`         | Strict JSON parser for the `input-windows.ts` key/mouse/wheel/text shapes plus `{"kind":"sas"}`, and the worker message. |
| `sas_policy.h`          | Pure decision for Ctrl+Alt+Del: capability, lock state, Windows policy, 2 s rate limit. No Windows calls.                |
| `service.cpp`           | Windows service, pipe, storage ACLs, worker launch, injection, enrollment commands.                                      |
| `test.cpp`, `vectors.h` | Native tests; `vectors.h` is generated from the TypeScript reference.                                                    |
| `tools/`                | `generate-vectors.mjs` (TypeScript to `vectors.h`), `cross-check.mjs` (native bytes into the TypeScript reference).      |

## Handshake

`HELLO_DEVICE` (deviceKey, deviceEph) -> grant lookup -> `HELLO_SERVICE` (serviceKey,
serviceEph, challenge, service signature) -> `DEVICE_PROOF` -> `READY{level}` -> `SEALED_INPUT`.
The device signature is verified against the granted key before any session key is derived or
any input is accepted. A well-formed hello from a device not in the grant list is written to
`pending.txt` (so `--enroll` can offer it) and answered with `ENROLL_PENDING` (type 7, payload: the
65-byte service identity key), then the connection closes. Nothing is signed or derived for it; the
service key is public by design and the code typed at `--enroll` is what authenticates it. A device
that is granted only `standard` gets `REFUSED(3)`; malformed hellos and bad points `REFUSED(4)`. Each state caps the frame length it will
read (130, 64, then 8+4096+16 bytes plus the type byte) before any buffer is sized.

Ctrl+Alt+Del: the grant line may end in ` secure-attention` (only above standard; `--enroll
--secure-attention` is the only way to add it). `{"kind":"sas"}` is handled by the service itself,
never the worker, with `SendSAS(FALSE)`, after the checks in `sas_policy.h`. `READY` gets a second
byte only when it is granted. **Not proven:** it has only run in the native tests; see `../README.md`.

Plaintext is one JSON object per sealed frame (at most 4096 bytes): `key`, `mouse`, `wheel` or
`text`, as in `input-windows.ts`. Pointer coordinates are screen pixels, or 0..16384 fractions of
the whole virtual screen when `normalized` is true; the window-binding of the unprivileged path is
not used here.

## Storage

`%ProgramData%\AmbleCode\ElevatedInput` is created with a protected DACL for SYSTEM and
Administrators only. The service refuses to start if the directory (or `AmbleCode`) is not owned by
SYSTEM or Administrators, is a reparse point, or the executable is not under Program Files.
`service-key.txt` holds the identity scalar, `grants.txt` the levels, `pending.txt` recent requests;
each is written to a temporary file with the same protected DACL and swapped in. A standard user
can create `AmbleCode` under `%ProgramData%` before setup ever runs. Setup, run by an
administrator, renames such a folder to `<name>.untrusted-<number>` and makes its own; removal
leaves it alone and still removes the program. The Amble daemon,
running as the signed-in user, can read and write none of them.

## Injection

The service gives the worker a restricted copy of its own token in the client's session (no
privileges except the SYSTEM identity), on `winsta0\default`, inside a kill-on-close job. Events go
over an unnamed pipe, so nothing else can reach the worker. For every event the worker attaches to
the input desktop, requires an unlocked session and the `Default` desktop, takes the window under
the pointer (or the foreground window for keys and text), and requires both that window and its
root owner to be `%SystemRoot%\System32\CredentialUIBroker.exe`. It then sends, and after a
refused send attaches again and retries once. Releases of keys and buttons the worker pressed are
always allowed. When the pipe closes it releases everything it holds.

## Build and test

```
node scripts/build-windows-elevated-input.cjs test  <output-dir>   # compile and run the native tests
node scripts/build-windows-elevated-input.cjs build <output-dir>   # compile only
node src/features/remote-desktop/elevated-input/native/tools/generate-vectors.mjs
node src/features/remote-desktop/elevated-input/native/tools/cross-check.mjs <elevated-input-test.exe>
```

Run from `app/packages/desktop`. The build never signs, installs or starts anything and is not
referenced from `electron-builder.yml`.

## Pending list limits

`pending.txt` holds at most 32 requests, each for 10 minutes, with at most one write a second.
When full, new requests are dropped, never swapped in for an existing one, because an unauthenticated
peer must not displace the entry a person is matching. The cost is that a local user can fill or starve
the list (denial of service only); there is no safe eviction without authenticating the sender.

## Not done

- No installer, service registration or signing. For acceptance an administrator would register it
  by hand with the binary under Program Files, which this branch deliberately does not script.
- Nothing here has run as a service, created a worker, or touched a real prompt.
- Stages 2 and 3 (administrator windows, UAC secure desktop) are off: `targetEnabled` admits only the
  credential prompt, and `levelOffered` stops `--enroll` granting higher levels.
- The daemon and viewer sides that talk to this pipe do not exist yet.
