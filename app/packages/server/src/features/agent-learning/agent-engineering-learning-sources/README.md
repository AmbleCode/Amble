# Canonical learning sources

`createAgentEngineeringLearningSources` adapts actual injected AgentManager,
Song learning and skill catalog owners. Explicit selected message IDs resolve
only committed user/assistant rows; private reasoning/tools are excluded.
`learningMessageRevision` binds durable epoch, sequence, message identity,
timestamp and actual bytes. Stable session/config/placement/provider identity is
checked around reads; shallow-copy getters remain supported.

Publication lookup uses current authorized Song page binding and immutable
publication ID/digest/publishedAt; catalog lookup supports only an actually
retained current package revision, never invented history. Current project and
agent grants fence every lookup. `readRun` consumes the existing runtime owner's
positively bound canonical record and private native token. Song snapshots bind
that exact canonical token during turn admission; no timestamp/latest join.
Loaded evidence additionally requires the real same-turn successful skill tool
response and exact snapshot/publication. Native instruction consumption remains
unobserved. Task category/corrections/timing stay unknown when unavailable.

No agent wakes, provider starts or transcript observer runs. Absent historical
runtime evidence returns null; the Owner-authorized project sidecar may retain
its bounded historical summary with unavailable freshness. Denied project or
source authority never becomes history fallback. Tests cover realistic
shallow-copy getters, transitions, denial and exact turn/snapshot tool evidence.

Publication egress additionally exposes `capturePublicationCurrent(access,
skill, withdrawn)`. It matches exact Song digest/version and withdrawal state,
then combines the existing learning owner's mutation-generation proof with
original project/signal and captured actual AgentManager ID/provider/config/
session/workspace identities. The generation changes before existing learning
persistence commits, so admitted responses cannot cross owner withdrawal. Async
Song binding authorization remains required during capture. This qualification
does not observe external metadata edits or claim a synchronous Song Knowledge
binding owner. The catalog has no genuine synchronous package proof and cannot
qualify record/comparison admission or nonempty queued publication results.
