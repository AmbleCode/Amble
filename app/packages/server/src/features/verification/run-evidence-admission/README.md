# Run input source admission

Public entry: `index.ts`. `createRunEvidenceAdmission` composes the existing
registered project/workspace, grant and project review source owners. Bootstrap
injects it once using `AgentManager.setRunEvidenceAdmission` or the constructor's
`runEvidenceAdmission` option. Bootstrap disposes the helper with the host.

The existing foreground start path prepares a source receipt after Goal/Song
prompt preparation and before the final request/cloud guards and native
`startTurn`. The actual pending-run token is the same host-only identity supplied
to Song preparation. Only a successful native acknowledgement with its exact
turn ID accepts a receipt. Rejection, cancellation, a replaced session or a lost
grant cannot create one. No token or lease is sent to a provider or client.

Source scanning uses `readProjectReviewSource`, preserving that owner's bounded
content scan, policy identity and filesystem gateway. Failed or unsupported scans
produce unknown input evidence without blocking ordinary work. Existing current
run and grant refusals retain their authority. A supplied synchronous
`sourceCurrent` generation fence downgrades a changed scan to unknown. Without
that existing fence the receipt is a bounded input snapshot, not a claim that all
files were atomically unchanged at dispatch.

`AgentManager.readRunEvidenceAdmission(scope,binding)` forwards a lookup after
matching the cached actual session, workspace and any current foreground/native
identity. The helper requires the exact accepted native token/turn, canonical
request, computer/project/workspace/root/provider/session and the original
placement's live generation. The caller still owns current read authorization.
No prompt or timestamp joins exist. Receipts are memory-only, bounded to 256;
host restart and evicted history are unknown.

For normal first inspection after completion, the readonly
`readRunEvidenceAdmissionBinding(scope,{nativeTurnId,clientMessageId})` resolves
the actual accepted receipt token through those same exact identities. The
helper rejects zero or multiple matches. This permits a completed run's input
evidence to be read without requiring the panel to have been open while it ran.
It does not infer terminal outcome or restore missing historical receipts.

This is input source evidence. Later coding edits make it stale against the next
authorized current source read. It is never a final output/check receipt or a
per-tool event source. Historical runs without a receipt stay unknown.

| Retained behavior                            | Owner / entry                                  | Verification                               |
| -------------------------------------------- | ---------------------------------------------- | ------------------------------------------ |
| Foreground admission and native cancellation | Existing AgentManager run owner                | Real Manager integration cases             |
| Song prompt/snapshot run binding             | Existing Song admission, same native run token | Exact token test                           |
| Request and cloud permission checks          | Final existing guards before native dispatch   | Grant/cloud denial cases                   |
| Project source and policy                    | Existing project review source owner           | Injected unavailable/read/revocation tests |
| Input freshness and historical unknown       | Run evidence service compares current source   | Runtime source lookup tests                |
| Placement generation and session isolation   | Captured resolver plus exact receipt lookup    | ABA/turn/token/scope denial tests          |

Tests use in-memory provider sessions. They do not qualify an installed runtime,
atomic filesystem snapshot, remote peer or release.
