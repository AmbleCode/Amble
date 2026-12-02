# Shared account failure classification

`index.ts` owns a narrow private classification shared by the manager and native
adapters. Native quota phrases/codes, temporary rate limits and authentication
failures remain distinguishable after redaction. It does not select an account,
read credentials, execute a provider or decide host permissions. The manager retains
opt-in, ordering, service/home isolation, lifecycle serialization and chat notices.
Provider-specific native continuation stays in each adapter's public entry.

## Failure vocabulary (2026-10-26)

`classification.ts` is one ordered rule table. Account-scoped capacity, billing and
authentication failures may switch; provider-wide overload is retry-only; region and
model problems need a user choice and never switch. Billing (402/insufficient credits)
maps to the legacy `usage` result so a funded second key can rescue the request.
`classifyProviderAccountFailure` keeps its exact existing return contract; the detailed
`classifyProviderFailure` is used only for truthful notice wording and tests.

`reset-hint.ts` extracts a bounded reset from the same provider text (seconds, epoch,
ISO, `Retry-After`, `resets at 6pm`, explicit IANA zone). A missing or ambiguous hint
stays `null`; it never schedules a timer, retry or background wake. The manager appends
a parsed hint only to its existing "no eligible connection" warning.

Native adapters that sanitize account errors (Copilot, Claude, OMP, Pi, OpenCode) call
this classifier instead of their own auth regexes, so coverage cannot drift. Raw
provider text, key values and sample messages are not returned by classification and
are not copied into account notices.

## Interrupted requests

On a host containing the October 15 continuation fix, the existing host-persisted
`lyre.keys.autoFailover === "true"` opt-in also permits continuation after a
classified provider quota, rate-limit or authentication failure. Absent/false
keeps manual behavior. `autoContextHandoff` is unrelated and is not consulted.
No new client setting, protocol field or permission grant is introduced.

`fork.ts`, exported through `index.ts`, includes the private recovery instructions
from `continuation.ts` only for interrupted requests. AgentManager retries the
original prompt and every attachment unchanged; no generated recovery user message
is submitted or saved. Successful manual and Automatic switches append ordinary
info notifications using the same banner as schedules. Detailed in-progress Fork
notices retain their existing experiment setting. AgentManager owns the
attempt sequence, eligible registry/order/membership, native replacement lane,
host admission, canonical message identity and completion acknowledgement.
Each connection present when the request began is attempted at most once;
duplicate native homes count once. It stops when the ordered list is exhausted,
native resume fails, authority/consent refuses, or the request is superseded.
There are no retry timers or recurring replay loop.

The old writer closes before the adapter resumes or transfers the conversation.
During that gap a closed metadata snapshot lets the existing host admission
callbacks check the target provider/model and original placement before native
resume. It grants no runtime or inference authority and publishes no success.
The original callbacks run again at replacement dispatch. Partial text and tool
results remain in history; the recovery prompt instructs the agent to inspect
results, avoid completed side effects and request unresolved approvals normally.
Known pending permissions or provider-reported busy background work prevent
replacement. Provider children still marked running do not: replacement only follows an
account failure, so they sit on the exhausted account, and the switch marks them canceled. This is not an exactly-once guarantee for
external tool side effects.

The original image bytes and options enter the existing validation, staging and
platform-specific consent flow again. A consumed review cannot authorize another
attempt; refusal retains the request without a text-only send. Unknown image
delivery keeps its observation/Stop owner and never triggers account continuation.

Stop, archive, close, shutdown, disabling Automatic and newer input retire the
old continuation. An already-started native reopen can finish with no inference;
new input waits for that lifecycle lane and uses the surviving conversation.
Steering and recognized out-of-band commands also retire the old continuation.
Send acknowledgement waits through recoverable pre-acceptance failures so the
composer does not offer a duplicate retry during recovery. Final failures remain
visible with the existing recovery/diagnostic owners.

See the [implementation and validation record](../../../../../../../../docs/implementation/automatic-account-continuation-20261015.md).
Source and local-stub acceptance do not update installed hosts or public downloads.

## Codex account history

Cross-account Codex inference uses the existing chat Fork context builder rather
than serializing the complete visible transcript into developer instructions.
The shared builder limits the context body to 100,000 characters, summarizes tool
activity and marks omitted or truncated history. Complete canonical history stays
saved with its existing owner. Native historical images retain their separate
validation and injection path. The account selection, finite continuation policy,
permissions and original conversation identity are unchanged.

See the [fix and recovery record](../../../../../../../../docs/implementation/account-transfer-fork-context-20261022.md).

## Same-chat account Fork (2026-10-23)

Account changes now use the shared chat Fork builder for every eligible native
account or saved-key switch, including manual switches, Automatic continuation and
explicit moves to another provider (`continueOnProvider`). That last operation backs
the person-triggered `agent.provider.continue.request` route, the CLI
`agent switch-account` command and the agent tools `list_agent_switch_targets` and
`switch_agent_account`, so every caller shares one set of refusals (same provider,
disabled or unavailable target, busy or permission waiting, no equally strict
permission mode) and one result. An agent may move another agent or itself; moving
itself waits for its reply to end and is dropped by Stop. Same-provider model changes
stay with `update_agent`. The tools return no credentials and leave the
`lyre.keys.autoFailover` opt-in alone. See the
[tool record](../../../../../../../../docs/implementation/agent-switch-account-tool-20261117.md).
The manager closes the original writer, reads committed canonical history and
creates a fresh provider session. It keeps the Amble agent ID, timeline/epoch,
workspace, labels, title, selected model/mode/thinking and Goal authority. It sends
no inference during the switch and does not create another tab or agent. Returning
to an earlier account also creates a fresh session instead of resuming its old work.

`fork.ts` composes `buildAgentForkContextAttachment`; it inherits the normal Fork
100,000-character text bound, tool summaries and omission markers. Full source
history, images and tool payloads remain with canonical persistence. As with normal
Fork, historical image pixels are not automatically resent; the interrupted
request's original attachments still use the existing validation/consent pipeline.
No separate model-generated handoff or raw native-rollout transfer is required.

`accountForkContext` is host-private saved configuration, composed into the runtime
instructions as historical data. Reopening preserves it, another account switch
replaces it from canonical history, and ordinary context renewal clears it. Public
agent snapshots omit it, including when adapters repeat it in native metadata.
Native continuation APIs remain for existing persisted sessions and other callers.

For native `agy acp` commands, the provider instruction hook delivers only this
saved handoff through `--add-dir`: complete context in `history.md`, with
`AGENTS.md` containing either the exact context or its preamble, a pointer and
the newest whole lines within 22,000 UTF-8 bytes. Include syntax (`@[label](path)`)
uses the preamble and pointer alone. AGY's 24,000-byte per-rule limit and
20,000-token aggregate rules budget still apply. Other daemon instructions and
arbitrary ACP wrappers remain unsupported; no handoff creates no temporary files.
The ACP session retains directory cleanup and the existing history/permission owners.

Detailed `AGENT_ACCOUNT_FORK:` info notices remain saved and are hidden by default.
Settings > Add-ons > Experiments > Show account handoff messages reveals them on
that device. Warnings, errors, exhaustion and failed-switch recovery stay visible.
Successful switches remain visible as ordinary notification banners regardless of
that setting. See [the implementation record](../../../../../../../../docs/implementation/account-switch-fork-20261023.md)
and the [banner correction](../../../../../../../../docs/implementation/account-switch-banner-20261027.md).
