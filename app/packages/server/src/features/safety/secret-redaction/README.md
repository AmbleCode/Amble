# Secret redaction

Shared credential masking for text that is logged, archived or shown: MCP failures, run-audit rows
and any owner that needs it. Portions of the patterns are Copyright (c) 2025 Nous Research
(MIT licence).

- `redactSecrets(text, { urls?, phoneNumbers?, knownSecrets? })` masks private-key blocks (bare or
  inside service-account JSON), DB URL passwords (userinfo and `?password=`/`?pwd=` forms), URL
  userinfo, bearer/basic values, common token shapes, Discord tokens (`mfa.` bounded to 84
  characters, id-form validated by snowflake decode, escape-glued forms), every netrc `password` on
  a line, and `key=value` assignments. Placeholders (`${VAR}`, `<x>`, `[redacted]`) are kept.
- Passphrases (ADR-0376): `passphrase` assignments, the `--passphrase` flag,
  `openssl -pass`/`-passin`/`-passout pass:` values and `ssh-keygen -N`/`-P`. Variable references,
  empty values, `--passphrase-fd` and `-file` stay readable. `containsPassphrase` is for rules that
  refuse text. The app's copy is `app/src/features/safety/secret-redaction`; change
  both. Other command-line secrets (`--password`, `--token` followed by a space) are not
  masked here yet.
- `urls: true` also masks credential-named query values. It is off by default so magic links and
  OAuth URLs stay usable; `redactForArchive` turns it on for sinks nobody follows.
- `phoneNumbers: true` masks E.164 numbers. Opt-in: numbers are ordinary content by default.
- `appliedSecrets` is an in-memory exact-value registry (multi-line values by line, PEM body lines
  from JSON, no short joined forms). Saved provider keys register on write. Values are never
  listed or returned.

## Attribution

Design and pattern ideas: Copyright (c) 2025 Nous Research, MIT licence
(referenced 2026-11-23). The original redactor itself
credits ports from nearai/ironclaw (Apache-2.0) and openclaw/openclaw (MIT). Nothing here is copied
from any of them: the patterns and tests are written fresh in TypeScript from the described
behaviour, with fixtures built by this repository. If a pattern is later made near-verbatim with an
Apache-2.0 source, add that NOTICE attribution and mark the change.

Matching is shape-based and best effort; a clean result does not prove text holds no secret.
Wired: `mcp-network-admission` (`redactMcpError`), `bots/run-audit` (`redactAuditText`),
`provider-keys` (registry), the daemon logger (`log-options.ts`: message, string fields and serialized errors), remote-model diagnostics, cloud checkpoint context carry, song MCP errors, teach-recorder descriptions and workspace board task titles and notes. `amble-routing` keeps its own excerpt cleaner by design (its credential-handling test allows only its own imports). The app package keeps its own URL-stripping redactors.
