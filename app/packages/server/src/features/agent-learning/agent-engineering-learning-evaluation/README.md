# Reviewed skill profile comparison

`index.ts` exports `createAgentEngineeringLearningEvaluation`. It composes the
existing Harness experiment settings/lease, safe repository benchmark, configured
native completion, managed evaluator and durable evaluation journal. It does not
select a provider, create consent or execute skill instructions.

A selected immutable publication must contain exactly one root companion named
`amble-evaluation-profile.json`. The file is strict JSON with five finite fields:
`version: 1`, `retrieval: agent | search-first`, `evidence: none | head | head-tail`,
`bytesPerSource: 1024 | 2048 | 4096`, and `verification: none | citations`.
Publication review retains its existing owner; the comparison preview shows both
profiles and their exact content digests. Missing, malformed, executable or
unsupported profiles remain unavailable. The catalog supports only its current
complete package fingerprint; it does not acquire invented version history.

The person selects a canonical project conversation and previews the actual
configured provider/model/reasoning, benchmark and limits. Preview reads metadata
only. `admit` requires the exact preview ID, current project consent and the
existing exclusive project lease. The original selected source/current project,
publication, profile and consent are rechecked before every solver task and
outgoing response. Native completion retains its own synchronous source fence,
isolated session, permission denial and cleanup. Request and Session cancellation
reach the admitted native completion through the existing lease signal.

Limits are 1,500 calls total, six per task, 30 seconds per task, five minutes total
and zero proposals. Dollar cost can be unknown; the preview says that no dollar
cap is available and provider charges may apply. Unknown cost is never zero.
The host injects its existing private evidence directory and optional preparation
callback; preparation and journal creation occur only after explicit reviewed
execution. Durable admission precedes each model call. A finally block closes
the journal and releases the lease, including failed or revoked work.

| Retained behavior                                                | Owner / entry                                           |
| ---------------------------------------------------------------- | ------------------------------------------------------- |
| Explicit principal/project consent and exclusive lifetime        | `harness-experiments` settings                          |
| Immutable Song publication and withdrawal                        | `song-learning`                                         |
| Current catalog bytes and complete package digest                | `orchestration-skills.readCatalogConfiguration`         |
| Configured source, isolated native execution and cleanup         | `remote-models` / configured evaluation completion      |
| Safe fixtures, split isolation, private grading and call budgets | `harness-experiments/evaluation`                        |
| Digest-bound preview and explicit execution                      | App `skill-effectiveness` in existing skill/Song detail |

`index.test.ts` uses the real consent/lease and evaluator with deterministic
in-memory native sessions; it never invokes an actual provider. It covers no-call
preview, exact source/profile changes, foreign selection, concurrent admission,
durable held-out execution, opt-out, cancellation and lease cleanup. Passing this
suite would establish local behavioral evidence, not provider quality or release
acceptance. Results never publish, promote or claim a causal quality gain.
