# Agent creation

The public index exposes the existing createAgentCommand and the host-owned
stageQueuedAgentCommand used by managed initial assignments. Ordinary Session/MCP
creation, validation/defaults, provider creation and first-prompt behavior retain
their current owner in create.ts.

New Manager chats use AgentManager's current coordinator capability and Amble tool
policy check, independently of provider name or model family. Unsupported,
unconfigured and internal providers remain denied before inert staging. The
existing role admission rechecks capability and authority before native startup;
public readiness follows that admission. Ordinary saved configuration is retained.

Queued staging reuses that MCP resolver and the normal serialized-config
projection, then writes a real AgentStorage record with a new ID. It creates no
provider session or fabricated ManagedAgent. Its awaited onCreated callback saves
the journal association; current creation authority is rechecked across staging.
Failures retain the record and its host-stamped team labels for inspection.

The existing multitask-team runtime reserves capacity before loading that record
through AgentManager. A durable initialization lease prevents automatic duplicate
starts after uncertain outcomes. Workspace/project/model/tool authority remains
with the current host owners. A queued record grants no new filesystem access.
Workspace setup continuations are not staged here; callers must resolve a
registered workspace first. Automatic isolation remains separate requested work.
