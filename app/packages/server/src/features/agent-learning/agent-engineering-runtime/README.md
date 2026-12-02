# Agent engineering runtime composition

Public entry: `index.ts`. The parent Session group constructs
`createAgentEngineeringRuntime(ports)` after capturing the original authorized
principal, project, workspace, exact agent and working directory. `execute`
supports `run.inspect`, `provider.inspect`, explicit `provider.diagnose` and
`progress.inspect`. No Session/protocol change lives in this feature.

`EngineeringRuntimePorts` injects the actual AgentManager's cached `getAgent`,
foreground request/run identity, task budget, bounded `fetchTimeline` and filtered
subscription. No `getRuntimeInfo`, hydration, loading, provider discovery, provider
construction, command, inference, cancellation or filesystem access occurs here.
The subscription starts with the first authorized explicit inspection, ignores
text deltas/running tools and is disposed with its group. It owns no polling or
timers. One tail page is bounded to 64 projected rows; host memory bounds retain
128 observed run identities, 64 turn identities per run and eight native evidence
groups of 64 facts.

Run records use actual canonical request/client/turn IDs, observed native run
tokens and native/managed goal generations. A foreground pending request cannot
borrow the preceding canonical request. Without an observed terminal event,
historical task settlement stays unknown. Active native/managed goal generation
scopes continuations; replaced intent starts a different scope. Goal state,
settlement, check assertions and qualified independent review stay distinct.

Task usage is included only when its actual `getTaskBudget().runId` matches the
observed native run token. `lastUsage` is not substituted. Coverage remains partial
and absent tokens/cost remain unknown. The selected context plan and actual
existing check/review receipt owners are optional injected callbacks; missing
owners add exact blockers instead of fabricated results. Native review prose or
a same-session report is not silently attached as independent review to a new run.

`source()` reads the existing authorized source/policy owner. Historical run/event
binding requires an actual `sourceAtRun`/`sourceAtEvent` receipt. A present-day
source hash is never assigned to an old timeline row. The optional
`observedSource` is a current already-read snapshot whose owner must invalidate it
on source/definition changes. Missing binding stays unknown, and source changes
retire earlier progress evidence. `sourceCurrent` supplies the final synchronous
generation fence when the existing owner has one; absent continuous source
tracking is not a continuous freshness guarantee.

`sourceAtRun(runId,binding?)` receives the exact observed native token, turn and
canonical client request, allowing the parent to call the existing Manager's
`readRunEvidenceAdmission`. The native token remains host-only. `readRun(runId)`
returns `{record,nativeRunToken,nativeTurnId,taskCategory,elapsedMs}` only for a positively
matched current scope and actual canonical request; missing mode/duration stays
null. Learning sources can match Song's persisted exact prepare token, without a
timestamp or prompt join. Admission input never supplies `sourceAtEvent`.
The optional actual Manager binding lookup also supports first inspection after
settlement through exact accepted canonical turn/request receipts. Unobserved
terminal outcome remains unknown even when its input source is available.
`nativeTurnId` is host-only actual current/accepted native identity. Learning
sources may use it to qualify exact same-turn completed tool rows after the
active run settles; absent historical binding stays null.

`createEngineeringRuntimeSource` coalesces only concurrent reads through the
public review source owner. Explicit later requests read again. Its invalidate
and dispose methods retire/abort its own pending scan; it supplies no invented
continuous source authority or provider wake.

`createEngineeringObservedSource(access,{subscribe,metadata?})` wraps the existing
host FileObserver subscription and optional Git metadata/config invalidation.
`refresh()` is called only from the explicit inspection boundary: known bounded
read, watch setup, then reread. Unknown or oversized source does not start a
watch. File/policy changes or watcher errors immediately clear `observed()`;
only another explicit refresh may qualify it again. `read()` performs full
current reads for asynchronous reply fences and never requalifies observations.
The generation/current callbacks reject stale responses, including equal-content
event ABA. Dispose closes only its own subscriptions; `settled()` awaits that
cleanup. No timer, automatic scan, background recovery or atomic filesystem
claim is added. These source observations qualify advisory native-event history,
never historical execution source or admission's input snapshot.

Provider version comes only from the validated session-bound existing
`lyre.runtimeInspection.engineVersion` report. Recipe/package versions are never
substituted. Actual launch-tool metadata, historical native tool outcomes,
permission resolution and reported context-window usage contribute distinct
evidence. Instruction transport qualifies configuration/delivery only; native
consumption and same-turn compaction stay unverified. Installed diagnosis exists
only when the parent injects its existing explicitly authorized native API. No
reconnect, account change, startup probe or new diagnostic executor is added.
Cached inspection tool outcomes lack exact run/source provenance and do not
become observed evidence for a new run.

The diagnostic port's `capabilities(runtime)` returns `{capabilities,current}`
bound to the original selected connection (including no selection). Its explicit
`read(...)` returns `{evidence,current}` bound to that exact native report and
connection. Both guards survive asynchronous source/authorization checks and the
final synchronous reply gate. A fresh selection cannot validate an older report.

Call `assertResponseCurrent(result)` before asynchronous parent reply admission,
then `responseCurrent(result)` in the parent's final synchronous one-use transport
gate. Grant loss, root/workspace/session replacement, new intent, source changes,
timeline replacement, cloned responses and disposal invalidate results. Parent
wire schemas and developer/app-only egress policy retain their existing owners.

| Existing capability                    | Actual owner / retained entry                                 | Verification                                        |
| -------------------------------------- | ------------------------------------------------------------- | --------------------------------------------------- |
| Request/run/goal and task settlement   | AgentManager cached snapshot + canonical page/events          | `runtime.test.ts`, real `manager.test.ts`           |
| Task usage/budgets/native cancellation | `getTaskBudget` projection only; no mutation                  | token-matching and unknown-history cases            |
| Provider version/instructions/tools    | existing runtime inspection and instruction delivery metadata | session/version and no-wake cases                   |
| Explicit installed diagnostic          | injected existing native diagnostic owner                     | explicit-dispatch test                              |
| Progress feedback                      | bounded native event/page adapter + progress observer         | native failures, replay and goal-continuation cases |
| Source/grant/revocation/egress         | injected Session/gateway owners + response fences             | denial/replacement/source/clone/disposal cases      |

Tests use an in-memory native provider and real AgentManager where identified.
They do not qualify an installed executable, device, remote peer or release.
