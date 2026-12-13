# Provider history

`index.ts` exposes **Add all {{provider}} chats** in **Import a conversation →
Agent sessions**, from both Library and workspace, once one provider is chosen in
the list's filter (or only one exists). Pressing it starts discovery and serial
import; no individual session selection is needed. This is explicit intake on the
chosen computer, not background account synchronization. The former "Choose app"
tab is gone (owner, 2026-12-10): Agent sessions already chooses by provider.

It delegates to the existing host session-list/import owners. It queries
one provider/account identity at a time, reads 200-row pages until the host returns
no remaining candidates, preserves each source cwd, and lets workspace provisioning
resolve its original project/workspace. It does not place everything into the
workspace from which the sheet opened. Successful imports remain after stopping,
closing or a partial failure. Stop waits for the active import; Retry requests the
host's remaining candidates. Unexpected providers or missing source directories
fail discovery. Repeated already-attempted results cannot claim completion.

The optional `automaticSessionImport` host capability gates this behavior. Both
existing RPCs receive optional `preserveArchived: true`: listing includes archived
Amble handles in deduplication, and import refuses to restore an archived record
even if it changed after discovery. Explicit individual-session restoration retains
its original behavior. Imported histories use the durable agent store; automatic
intake releases each newly imported idle runtime after persistence. Opening a
conversation uses the existing loader to resume it. No new prompt is sent by intake.

Provider adapters extend their ordinary recent/search windows only for this mode.
Codex also includes root CLI, IDE, app-server, exec and unknown source kinds, with
active and provider-archived native histories discoverable. Child-agent histories
retain their own owner. Account homes and custom model-provider scope remain with
their adapters. Unsupported listing reports a fixed unavailable diagnostic rather
than successful zero results. Adapter deadlines, invalid/missing data, provider
permissions and host project grants still apply; completion means the currently
discoverable candidate set was exhausted, not recovery of unavailable/cloud data.

Personal ChatGPT web/app chats and Claude web/app chats/projects are distinct from
Codex/Claude Code sessions. ChatGPT's documented identity/plan scopes do not grant
history access. Amble has no supported personal Claude-history connection. The
**Import file or text** tab states this beside the handoff form; nothing pretends a
coding-session import synchronizes consumer chats. No cookies, credentials, private
account API or browser scraping are added.

The model owns request generations and disposal. Closing, changing computer/project
or replacing a client prevents late responses from starting later imports or
changing the new scope. Switching tabs or the provider filter stops intake after its
active request. Unit/browser fixtures verify these behaviors; installed provider,
remote-device and mixed-release acceptance remain separate checks.
