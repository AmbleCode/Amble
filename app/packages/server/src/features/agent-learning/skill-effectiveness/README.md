# Skill effectiveness

`index.ts` exports the injected service and strict contracts. `execute` supports
`list`, `record {runId,skill}`, `previewComparison {baseline,candidate,evaluationAgentId}`
and `compare {baseline,candidate,evaluationAgentId,expectedPreviewId}`. A skill identity
is its immutable publication ID, version and digest. Record requests cannot supply
success, usage or use claims: the canonical run owner supplies selected, loaded
and observed-use evidence, task/provider/model, real verification receipts,
corrections and usage coverage. Missing measurements remain null.

The project-authorized persistence adapter owns atomic revision saves. Current
project grants fence entry, asynchronous operations and outgoing data. List
revalidates run/publication visibility and labels changed evidence stale.
An authorized historical sidecar summary remains visible with freshness
`unavailable` when its runtime has gone away. Denied source reads disclose no row.
Withdrawal prevents recording or comparing future use and remains visible on
authorized historical evidence.

`compareVersions` is an injected existing harness-experiments evaluation entry,
using its `ComparisonReport` contract. Its adapter must bind both exact skill
versions and the frozen environment before held-out construction, and may support
only reviewed data-only profiles on safe repository fixtures. Unsupported skill
code evaluation is unavailable. The existing evaluator retains source transport,
consent, private grading, budgets and durable admission. This service does not
run arbitrary skill instructions, infer causal gains, publish or auto-promote.
Incomplete results, failures, paired held-out coverage and unknown usage survive.

`createSkillVersionEvaluator` supplies the bridge for existing safe, reviewed
data-only `EvaluationWorkflow` profiles. The admission owner resolves profiles
from both exact publications and supplies current consent, the source adapter,
safe benchmark and durable admission/call/checkpoint sinks. The evaluator's
baseline/fixed conditions execute those frozen profiles, with no proposer or
arbitrary instructions. Freeze binds the project, publications, profiles,
environment, provider/model, benchmark and limits. This measures that reviewed
profile portion of a skill; it does not qualify executable skill/code evaluation.

The production `agent-engineering-learning-evaluation` adapter resolves actual
publication profiles and the explicitly selected canonical conversation's
configured source. The app inspects the exact source, profile digests and finite
call/time bounds before explicit execution. The existing project experiment
consent and exclusive lease remain authoritative; no provider is selected by
default. A host-only request signal reaches active native completion and cleanup.

Retention: publication/review/withdrawal → Song learning/catalog; canonical run
and checks → run evidence; evaluation → harness-experiments; detail UI → app
skill-effectiveness panel. There is no new orchestration or filesystem gateway.

`assertResponseCurrent` rereads publications after awaited observations and
captures exact existing-owner publication proofs. `responseCurrent` checks the
same original result object, its fingerprint, request signal and those proofs
at final synchronous consumption. These are weak, per-result runtime proofs;
no serialized authority or parallel publication store is added. Missing proof
rejects record/comparison before persistence/evaluation and makes retained
nonempty results explicitly unavailable; empty history remains usable.
