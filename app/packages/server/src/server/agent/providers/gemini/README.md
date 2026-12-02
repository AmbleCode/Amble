# Gemini CLI account continuation

`index.ts` is the public entry. Provider composition recognizes the documented
`gemini --acp` and `npx -y @google/gemini-cli[@version] --acp` commands; arbitrary
ACP executables keep their existing authentication and continuation owners.
Existing configured Gemini profiles use separate `GEMINI_CLI_HOME` values and
native Google sign-in. API/Vertex credentials do not enter the native account pool.
Native account activation and a managed Add account form are not advertised for
Gemini; authentication remains with the configured CLI.

The adapter retains the Amble conversation and creates a fresh native target session
without a prompt. Once its writer closes, `accounts.ts` validates the original
UUID, project hash, host-known home, native project registry, canonical containment
and a regular native transcript file. Transcript size has no Amble-imposed byte
cap. It transfers exact native messages, tool records and metadata
into that owned empty target, then loads it through existing ACP session resume.
The source stays intact and the new native identity/home persists for later reopen
and subsequent switches. No credentials or project registry are copied. Legacy JSON
can be converted to the target's JSONL format; reverse conversion is unavailable.
Malformed, missing, mismatched, escaped or nonempty targets fail closed
with fixed recovery text. No failed prompt is replayed and no summary is substituted.

The native format is qualified against Google Gemini CLI 0.41.1. The local native
test uses that release's actual storage, reader and writer in isolated child
processes, with zero authentication/model requests. Adapter wiring, account isolation,
turnover and client downgrades have separate regression checks. Two real Google
logins, inference recall and installed/physical clients remain separate acceptance.

See [the provider turnover record](../../../../../../../../docs/implementation/provider-account-turnover-20261001.md).
