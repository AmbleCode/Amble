# Experimental adaptive workflows

This feature interprets a reviewed source-evidence presentation profile inside the
existing managed model loop. It is experimental development, outside v0.1.7.
It does not train a model or establish improved task quality.

`index.ts` is the host composition entry. `settings/index.ts` exposes persisted
consent; `runtime/index.ts` exposes the runtime binding and bounded profile loop.
Bootstrap injects one service into existing Sessions. No second coordinator or
filesystem gateway is introduced.

## Consent and admission

Owner consent is off by default and scoped to principal/project on the execution
host. `harness-experiments.json` stores only versioned consent, opaque generations,
active lease counts and a bounded last report. The existing atomic writer owns
persistence. The store limits input/output to 1 MiB. Interrupted active receipts
recover disabled and require a fresh opt-in.

Session stamps a lazy resolver only on explicit human foreground requests.
AgentManager resolves it after current authorization, removes host-private hooks
and forged direct bindings, and admits only Amble AI or the positively marked managed
remote adapter. Native remote OpenCode is a separate unsupported runtime.
Automatic, restart, developer, worker and Goal continuation turns remain off.
An explicit human foreground turn within an active Goal remains eligible under
the same consent and Plan-mode checks; the Goal does not grant consent.
Raw RPC authorization precedes parsing, and outbound replies check current access.

Consent, project, runtime identity and authorization are checked around async work.
Opt-out/revocation aborts experiment-owned inference and may interrupt an eligible
turn. Idempotent generation-bound finalization releases only its own lease,
including denied reports, cancellation and provider dispatch failure. Disposal
aborts bindings and drains owned persistence.

## Bounded runtime

### Separate Harness² experiment

Capable clients select Off, Adaptive source workflow or Harness² optimization in
Settings > Add-ons > Experiments. Selection v2 is explicitly negotiated; legacy
requests keep strict v1 responses. Consent remains scoped to the admitting principal,
with one enabled harness and one active experiment lease per project across clients
and workspaces. Overlapping foreground turns use the ordinary baseline workflow.
Explicit switching aborts the old lifetime; another principal must opt out first.

`runtime/harness2.ts` adapts only Apache-2.0 Harness² core methods at pinned commit
`1cfe254e8d25b15f37048c3730134686abe60335`: independent INV/DOM layout proposals,
deterministic source/term retention probes and conservative composition of reviewed
fields. Both proposals share the original baseline, with at most two tool-free model
calls and four deterministic probes. All earlier runtime bounds still apply. No
upstream benchmarks, third-party runners, executable generation or sandbox changes
are imported. The original adaptive algorithm remains a separate choice. See the
[intake and verification record](../../../../../../docs/implementation/harness2-experiment-20261020.md).

Only Plan permission mode can adapt. Successful, authorized current-turn reads
populate at most eight sources, each capped at 8 KiB. The index never opens files.
Absolute/escaping paths are rejected. Other tools disqualify adaptation; ordinary
tool permission checks and the existing 40-iteration loop remain authoritative.

Profiles contain exactly `version: 1`, `bytesPerSource: 1024 | 2048 | 4096`, and
`excerpt: "head" | "head-tail"`. The baseline is 4096/head. At least three observed
sources and an available layout improvement are required before proposing.
At most two tool-free proposer calls use the session's fixed provider/model.
They receive byte/term-count feedback, without task text, paths or source text.
The original tool history remains canonical; a temporary answering-call appendix
retains at most 8 KiB source bytes and 16 KiB encoded data.

Product code independently checks distinct source coverage and exact task-term
retention. A candidate must improve one without reducing the other. Invalid,
non-improving or failed proposals retain the baseline. This surrogate measures
retention, not correctness or usefulness. No model self-rating promotes a profile,
and no solver/tool action is replayed. No selected policy persists across turns.

Runtime diagnostics may record bounded measurement metadata, with unknown usage
represented as unknown. The host persists and exposes only the strict public enum
and counters; source, prompts, model output and hidden reasoning are excluded.
Foreground ownership is released before final response events so report persistence
cannot prevent the next admitted turn or clear its ownership.

Tests cover algorithm bounds, injection, baseline behavior, cancellation, accounting,
consent persistence/races, Manager and Session admission, raw RPC denial, native
runtime exclusion, and actual Session-to-managed-loop-to-store integration using
injected deterministic completions. They make no live-provider quality claim.
See the [implementation record](../../../../../../docs/implementation/experimental-harness-adaptation-20261016.md).

## Measured workflow comparison

`evaluation/index.ts` is a separate developer evaluation entry. It composes the
retained `AmbleAiAgentSession` with immutable in-memory source repositories and an
injected completion port. It does not change the workflow run by the Settings
opt-in. `evaluation/cli.ts` accepts already configured ports; the explicit
`src/scripts/harness-evaluation.ts` launcher requires explicit `--provider` and
`--model` identifiers, with an optional advertised `--thinking-option`. It accepts
an injected configured transport; the standalone developer path supports the
existing local OpenCode and Codex source adapters. Missing/unsupported transports,
unavailable models, denied access and unsupported reasoning fail closed without
switching destinations. The source's catalog validates exact identifiers.
Importing either starts no inference. Native account restrictions stay in the existing remote-model source
owner, with ephemeral source sessions, denied execution and disposal.
OpenCode source configuration supplies the existing required `permission: "deny"`;
the retained source worker rejects configurations missing that restriction.

Fixtures include 12 development questions across four repositories and 60 held-out
questions across 15 repositories. Feedback and candidate-selection repositories
are disjoint; queue settlement is absent from development. Private oracle closures
grade exact typed answers and causal original-source proof anchors. Expected facts
are absent from model-visible tasks, workspaces, proposer feedback and reports.
No fixture program, generated harness code or user action is executed or replayed.

Comparison conditions are unchanged, fixed engineer-authored, feedback-revised
and deterministic local six-layout selection. Reviewed workflow fields can change
search-first prefetch, bounded evidence presentation and one public answer/citation
repair step. They cannot change prompts, tools, model, permissions or graders.
Selection is frozen and durably committed before held-out construction. Report
quality differences, repository-cluster descriptive intervals, failures, selection
overhead and resource measurements. No automatic production promotion occurs.

All explicit completion admissions count before dispatch, including proposal,
verification and failed/canceled work. Defaults bound each case to six admissions
and 120 seconds, the run to 1500 admissions and 30 minutes, with at most two proposals.
Provider-internal network retries are not separately observable. Available native
turn usage is captured even if transport JSON fails; usage arriving only after
the source deadline/disposal may remain unknown. Missing cost is never zero, and
this native-account path does not establish a billing hard cap.

The current preferred pilot selection is `--provider opencode --model
opencode/space-bunny-free --thinking-option default`, confirmed through the Amble
catalog. `opencode-go/space-bunny` is a different paid model and is never a fallback.
The first development stage retains `--study-mode development-only --policy-file
<reviewed-policy> --max-run-ms 1800000 --max-total-calls 100 --max-task-calls 6
--max-task-ms 120000 --max-proposals 2 --repeats 1`. Calibration remains deferred;
these arguments grant no permission to start it. The existing study readiness gate
keeps confirmation disabled. The two earlier Sol studies retain their historical
identities and results.

Each admission can dispatch at most one native source turn. The completion wrapper
rejects OpenCode's optional transport-format repair before a second native turn;
it retains known usage from the first. Native internal network retries remain an
observability limit. Provider/model/reasoning selection binds the run freeze and
is recorded in start evidence. Changed selection or source cannot resume old runs.
The receiving source correction and injected regressions still need current lint,
types and test qualification; prior fixed-Sol checks do not qualify these edits.

The preregistration, fixture identity manifest, source-bound checks and actual
trial status are in [comparison evidence](../../../../../../docs/validation/harness-evaluation-20261016/).
This remains an experiment with a pretrained proposer. It does not implement
reinforcement training or establish the paper's generalization/performance claims.

The first GPT-6.1-Sol/xhigh pilot stopped at the retained 30-minute cap after 107
call admissions. Development baseline and fixed conditions each scored 4/12 on
joint answer/citation correctness; no proposer or held-out evaluation ran.
See [pilot results and remaining validation](../../../../../../docs/validation/harness-evaluation-20261016/results.md).

The successor methodology study corrects causal citation requirements and permits
unions of exact same-file quote ranges without missing lines. It retains all
public questions/snapshots under a new private-oracle revision. Its explicitly
authorized run can use a two-hour maximum; the default remains 30 minutes. New
source checks, independent review, frozen design and actual status are recorded
separately in [two-hour study evidence](../../../../../../docs/validation/harness-evaluation-2h-20261016/).

That study ended at its two-hour cap after 367 explicit admissions. Selection
baseline, fixed and both candidates each scored 6/6, so the selected policy stayed
baseline. Only 13 of 60 held-out questions received all four conditions; their
joint scores were baseline 13/13, fixed 12/13, baseline-profile rerun 12/13 and
local selector 13/13. Coverage reached only three question types. This is incomplete
validation with no demonstrated adaptive quality gain. See the
[received results](../../../../../../docs/validation/harness-evaluation-2h-20261016/results.md).

At the two-hour study checkpoint, admission budgets were recorded in memory before
dispatch. That launcher journal wrote settlement and late updates only; it did not
provide durable pre-dispatch accounting. All 367 admissions reconcile in the
normally stopped study, but a crash can lose an in-flight journal record. Unknown
token usage and billed cost remain unknown. The evaluator remains separate from
the Settings opt-in, and no production policy was promoted.

## Staged validation and durable developer runs

The successor developer evaluator adds synchronous `onAdmission` and durable
`onCall` sinks, `onCheckpoint`, `freezeId` and guarded `recovery` options. The file
journal writes and fsyncs an admission before dispatch; throws and asynchronous
durability sinks fail closed. Immutable content-addressed checkpoints and hash-
chained events preserve completed cell identities and cumulative budgets. Recovery
refuses unsettled, extra/divergent or changed-source/configuration evidence. It
does not replay unknown calls or reset budgets. Known late settlements can append
to the verified original file after handle disposal; source-provider-internal
retries and unavailable post-disposal usage remain unknown.

`study: { mode: "development-only" }` never constructs evaluation tasks.
`study: { mode: "confirmation" }` runs only the strongest development-chosen fixed
workflow and the complete selected adaptive procedure after an affirmative
`beforeEvaluation` feasibility gate. Explicit `developmentSplit` preserves approved
ancestry/structure boundaries. Canonical duplicates skip another candidate solver
sweep while retaining spent proposal cost; saturated selection keeps its baseline.
The original four-condition comparison remains available by default.

`createStudyRepositoryBenchmark` and `studyBenchmarkManifest` expose fresh
structural feasibility tasks, explicit split/provenance metadata and a lazy sealed
block. Qualification remains feasibility-only: one authentic Amble module ancestor,
seven synthetic template lineages and zero independent external repositories.
No seed variation creates new independent repositories. Private grading accepts
complete alternative causal proofs while preserving exact-source/quote denials.
The constructor, executed assembly, builders and grader all bind the revision.

The launcher accepts `--study-mode development-only|confirmation`, a required
`--policy-file`, and optional `--resume-journal` into a new output segment. It binds
bounded policy text and actual source inputs into the external freeze ID and
rechecks them before configured completions; the runner adds its composite
configuration/state fingerprint. The supplied feasibility corpus cannot pass the
confirmatory gate. `planStudyConfirmation` supplies a conservative fixed-sample
bound and resource-readiness reasons, not evidence of a measured improvement or a
minimum necessary sample size. The [staged protocol](../../../../../../docs/validation/harness-validation-design-20261016/protocol.md)
records the primary contrast, proposed targets, caps and acceptance limits.
This still does not train a proposer or modify the Settings opt-in.
