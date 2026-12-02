# Finished chat runtime unloading

Import policy, authorizer and tool registration from `index.ts`. AgentManager's
existing lifecycle lane owns persistence, inspection, close, prompt resume and
timer disposal. Bootstrap injects current host settings, live terminal/queue checks
and a schedule mutation proof. Unknown work/native inspection retains residency.

Settings Overview > Performance owns the selected computer's automatic hidden
release (default on, ten minutes), grace and visible-chat memory-pressure opt-in
(default off). Only `daemon.manage` can patch settings. The shared catalog's
`unload_agent` delegates to the same safe release. Retained caller identity and
current Owner/Developer grants authorize the target project; unbound native schemas
cannot execute. Only the authenticated top-level MCP request composition sets the
owner endpoint flag. Voice/Manager/Song/provider catalogs retain their owners.

Idle unloading (`idleChatUnloadAfterMinutes`, default 2, 0 is Off) extends the same release to
visible chats: any chat, hidden or visible, that stays idle for the chosen time is released
through the same safe path. The effective wait is the shortest applicable one, so a longer idle
setting never delays the hidden-chat grace. A visible client reports its focused chat and chats
with an unsent draft or attachments in `client_heartbeat`; the host refreshes their idle clock, so
they are never released. The Tab menu's **Unload from memory** (`agent.unload.request`) is a
person's explicit choice: no visibility or wait applies, but status, work, schedule, terminal
and provider-safety checks still do, and it needs `workspace.write` (app-only viewers and
Developer sessions are denied). The `unload_agent` tool follows the idle setting.

| Existing capability                              | Retained owner / verification                                                         |
| ------------------------------------------------ | ------------------------------------------------------------------------------------- |
| Chat identity, metadata, canonical history       | AgentStorage + existing close snapshot; manager fake-provider suite                   |
| Prompt resume and close failure                  | AgentManager lifecycle lane + provider resume; existing race cases retained           |
| Hide/reopen and pane labels                      | Existing metadata RPC; received visibility demand invalidates pending automatic close |
| Drafts, selected work and pane layout            | Existing client owners; unloading never writes them                                   |
| Permission, Goals, notifications and descendants | Existing manager work guard + positive provider safety                                |
| Terminals/scripts and queued work                | Existing workspace terminal owner + durable task queue                                |
| Heartbeats/schedules                             | Existing ScheduleService; active targets conservatively retain residency              |
| Explicit interrupting close/archive              | Legacy kill/archive paths retained; unload is an additive tool                        |

See [design](../../../../../../output/auto-unload-hidden-chats-20261022/DESIGN.md)
and [handoff](../../../../../../output/auto-unload-hidden-chats-20261022/HANDOFF.md)
for actual validation and rollout limits. Source checks do not establish installed
provider memory savings or mixed-release acceptance.
