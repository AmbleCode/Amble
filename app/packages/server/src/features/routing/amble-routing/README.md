# Amble Routing (server engine)

Amble Routing is a Amble-owned provider (`amble-routing`) that runs a chat through one
ordered list of saved connections. When the active
entry fails, the host switches to the next entry and retries the failed turn in the same
chat. The existing Automatic same-service failover (`amble.keys.autoFailover`) is unchanged;
a chat uses one or the other, never both.

Schemas: `app/packages/protocol/src/amble-routing.ts` (import `@amble/protocol/amble-routing`).
Advertised by `server_info.features.ambleRouting` (true only on a host that has the service and
only for a session that may use it). Gate the UI on that flag; do not probe by sending requests.

## List model

```ts
AmbleRoutingEntry = {
  id: string;               // stable per entry, unique in the list, 1..200 chars
  providerId: string;       // a saved connection id: cli-account-*, direct-key-*, provider-keys, or a built-in provider id
  modelId?: string;         // model to run on that connection; absent = the connection's default model
  label?: string;           // optional display name; default "Key N (<model or connection name>)"
  enabled?: boolean;        // absent = true; disabled entries are skipped but keep their place
  separateAccount?: boolean; // owner attestation: "I own this account and its provider's terms allow me to use it this way."
  acceptProviderDefaultMode?: boolean; // owner opt-in for a provider that lists no permission modes; see "Permission mode on a fork"
};
AmbleRoutingList = {
  entries: AmbleRoutingEntry[];     // ordered, max 50
  returnToTopWhenReset?: boolean;  // absent = true
  allowedServices?: string[];      // see "Consent before a history transfer"
};
```

Entries may span services (a GPT login, a Claude key, a DeepSeek key). Order is the priority
order. The same `providerId` may appear more than once with different models.
`returnToTopWhenReset: true` starts every new request on the first entry that is not cooling
down. `false` keeps the chat on the entry that last worked until it fails, then moves down the
list (wrapping once to earlier entries that were not tried).

## RPCs (dotted names; request fields at top level, results under `payload`)

All three require host management (`daemon.manage`), are refused for developer, app-only and
plugin sessions, and answer with `rpc_error` code `permission_denied` when refused.
Responses never contain credentials, key text or provider response bodies.

| Request                                                                                      | Response `payload`                                                                |
| -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `amble.routing.list.get.request` `{ requestId }`                                             | `amble.routing.list.get.response` `{ requestId, list: Snapshot \| null, error }`  |
| `amble.routing.list.save.request` `{ requestId, list: AmbleRoutingList, expectedRevision? }` | `amble.routing.list.save.response` `{ requestId, list: Snapshot \| null, error }` |
| `amble.routing.usage.get.request` `{ requestId }`                                            | `amble.routing.usage.get.response` `{ requestId, entries: UsageEntry[], error }`  |

`Snapshot` is `AmbleRoutingList & { revision: string; connections?: Connection[]; warnings?: Warning[] }`, where
`Connection = { entryId, available, displayName?, service?, credentialClass?, autoRotation?, policyNote? }`:

- `available: false` means the saved connection was removed or disabled on this host.
- `service` is the opaque id of the model service that receives the chat. Two entries with the
  same `service` can resume one native session; use these values for `allowedServices`.
- `credentialClass` is `subscription` (native login), `api-key` or `other`.
- `autoRotation: "manual-only"` means the entry stays in the list but is never an automatic
  target; `policyNote` says why (show it next to the entry).

`Warning = { code, message, entryIds }` is a list-level notice the UI renders next to the list. A
warning never blocks a save or a switch, and `message` is a complete English fallback. Codes:

- `AMBLE_ROUTING_OPENROUTER_MULTIPLE`: two or more enabled OpenRouter entries. "OpenRouter doesn't
  allow one person to hold multiple accounts. Keys must all belong to the same account." The host
  cannot tell two keys of one account from two accounts.
- `AMBLE_ROUTING_COPILOT_MULTIPLE`: two or more enabled GitHub Copilot entries. "GitHub allows one
  person only one free Copilot account. If these are free accounts, keep only one." The host cannot
  see the plan, so it warns on any two Copilot logins.

`warnings` is absent when there is nothing to say.

`revision` changes whenever the list content changes; pass it as `expectedRevision` to detect a
concurrent edit. A list that was never saved reads as `{ entries: [], returnToTopWhenReset: true }`.

`amble.routing.usage.get.response` also carries optional `activeEntryId`: the entry a new request
would use right now (the first entry that is enabled, available and not cooling down). It is
absent when nothing can run. There is no "try now" RPC; entries return on their own at reset time.

`UsageEntry` = `{ entryId, providerId, status: "available" | "cooling_down", resetsAt?, reason?,
remaining?, limit?, observedAt? }`. `resetsAt` is ISO 8601. Cooling-down entries return to
`available` at their reset time without any client action. The store records only what real
requests returned (error text, rate-limit headers when an adapter exposes them). It never sends
a probe or test request, so an entry never used since startup is simply `available`.

`error` is `null` on success, otherwise `{ code, message }` with one of:
`AMBLE_ROUTING_UNAVAILABLE`, `AMBLE_ROUTING_INVALID_LIST` (duplicate ids, wrong shape, more than 50
entries), `AMBLE_ROUTING_REVISION_CONFLICT`, `AMBLE_ROUTING_SAVE_FAILED`, `AMBLE_ROUTING_READ_ONLY`
(the saved list belongs to a newer Amble, see below).

`Snapshot.diagnostic` (optional, `{ code, message }`) says the saved list could not be used as
written. The host never fails to start because of it:

- `AMBLE_ROUTING_LIST_QUARANTINED`: the file was damaged or had the wrong shape. A copy was kept next
  to it (`amble-routing-list.json.damaged-<time>`), the list starts empty, and the next save writes a
  fresh file (the diagnostic then clears; the copy is never deleted). If the copy could not be
  made, saves are refused with `AMBLE_ROUTING_READ_ONLY` so the only record is not overwritten.
- `AMBLE_ROUTING_LIST_NEWER_SCHEMA`: the file was written by a newer Amble (a downgrade). It is left
  exactly as it is, the list reads as empty, and saves fail with `AMBLE_ROUTING_READ_ONLY` until Amble
  is updated.

The usage and chat-state files follow the same rule silently: unreadable files are copied aside and
start empty, newer files are used in memory and never written over.
Saving does not require the connections to exist; check `connections[].available`.

Mixed versions: every added field is optional and objects are not strict, so a peer ignores
fields it does not know. A host without the feature never advertises `ambleRouting` and answers
the requests with `rpc_error` like any unknown type.

## Using it in a chat

- The model picker lists `amble-routing` in the normal provider snapshot (`get_providers_snapshot`
  and `providers_snapshot_update`) for sessions that can create chats (write access; never app-only
  viewers or developer sessions). It is `status: "ready"` with one model per mode
  (`amble-routing:priority`, `amble-routing:round-robin`, `amble-routing:random`,
  `amble-routing:least-used`, `amble-routing:fill-first`, `amble-routing:auto`) when some entry can
  run, and `status: "unavailable"` with an `error` reason otherwise: empty list, every entry turned
  off, no usable connection, or every connection cooling down (with the earliest reset time). It is
  listed even when unavailable so the reason is reachable. The entry names no entry, key or
  connection. The host pushes a snapshot update after a list save; cooldown changes appear the next
  time the snapshot is read. It has no modes; each model id is the mode.
- Create a chat with `config.provider: "amble-routing"` and `config.model` set to the mode
  (`amble-routing:<mode>`; plain `amble-routing` or an unknown id means priority). The host resolves
  the starting entry for that mode, creates the chat on that entry's provider and model, and sets
  the labels below. Mode choice and thinking option are ignored. If no entry can run, creation
  fails with `errorCode: "AMBLE_ROUTING_UNAVAILABLE"`.
  Every creation path does this through one seam, `createAgentCommand` (session/CLI, MCP
  `create_agent`/`create_agents`, Hub, schedules); the session also rewrites first because its
  authority checks run before the command. MCP accepts `amble-routing` or `amble-routing/<model>`.
  Callers that hand a concrete provider straight to `AgentManager.createAgent` (channel and Slack
  agents, context handoff) never use routing.
- Whether a chat is routed, which entry it is on, which mode it uses and which services hold its
  history are **host storage** (`<home>/amble-routing-chats.json`), not labels. The host mirrors the
  entry into display labels (`amble.routing.enabled`, `amble.routing.list = "default"`,
  `amble.routing.entry`, and `amble.keys.autoFailover = "false"`) for the UI to read. Every
  `amble.routing.*` label a client sends is dropped, on create (session, MCP, Hub, schedules) and on
  every label update, and no decision reads a label, so a forged label cannot enroll a chat or
  claim a service was disclosed. Only the creation seam enrolls a chat, and only for a session that
  may use routing. Enabling Automatic on a routed chat is refused with
  `AGENT_KEY_AUTOMATIC_UNAVAILABLE`.
- A chat leaves routing when the person makes an explicit choice: picking a model (`set_agent_model`)
  or a specific connection (`switchAgentDirectKey`) ends routing for that chat, removes the display
  labels, and the choice sticks. Deleting the chat drops its state. There is no re-enable RPC; start a
  new chat with the `amble-routing` provider.
- The list is read at request start, so edits apply from the next request. The agent's reported
  `provider`/`model` is the active entry's, and changes when the chat switches.
- Switch rules (host-side, nothing to implement in the client):
  - any provider error from the active entry moves to the next usable entry and retries the
    failed turn once per entry per request, with no timers or backoff;
  - never switched: image consent/validation failures (`IMAGE_*`), host denials (`*_DENIED`,
    permission denied), region or eligibility blocks (a switch must not get around one), user
    cancel/stop;
  - same native session owner (the same connection, or connections sharing one native login
    home): the native session resumes; any other pair, including two keys of one service: the chat
    is forked through the existing Fork context and continues in the same chat. A fork drops the thinking option
    and the provider options (both belong to one service) and maps the permission mode, see "Permission mode on a fork";
  - entries that are cooling down, disabled, unavailable, manual-only or blocked by the policy
    hooks or consent rule are skipped; when none is left the request fails with a warning.
- A request that starts while the chat is idle picks its entry by mode: priority returns to the
  first usable entry when `returnToTopWhenReset` is true; round-robin and least-used pick from the
  recorded selection counts; random picks among usable entries; fill-first always returns to the
  first usable entry; auto picks the entry with the most reported remaining capacity. A failure
  always continues down the ordered list, whatever the mode.
- `selection` records (count and last start time per saved connection) live in
  `<home>/amble-routing-usage.json`. They are written only when Amble starts a request on a connection,
  never on a provider probe, so the file grows with real chat starts only.

## Notices (persisted timeline `notification` items; shown by the existing notice renderer)

- `info`: `AMBLE_ROUTING_SWITCHED: Key 2 (GPT) failed: rate limit, resets 3:40 PM. Switched to Key 3 (Claude Opus).`
  The code prefix follows the feasibility doc; the client may strip it for display. The reset clause is omitted when the provider gave none; an unclassified error shows its first
  line (keys and long bodies are redacted). These are not prefixed with `AGENT_ACCOUNT_FORK:`,
  so the account-handoff experiment does not hide them.
- `info`: `AMBLE_ROUTING_RETURNED: Returned to Key 1 (GPT), which can be used again. Left Key 3 (Claude Opus).`
- `info`: `AMBLE_ROUTING_MOVED: Continuing on Key 3 (Claude Opus). Left Key 1 (GPT).` when a
  non-priority mode starts a new request on a different entry. Nothing failed.
- `warning`: `AMBLE_ROUTING_EXHAUSTED: <entry> failed: <reason>. Every other entry in the routing list
was tried or is unavailable. The earliest reset is 3:40 PM. Your message is saved.`
- `warning`: `AMBLE_ROUTING_SWITCH_FAILED: Could not switch from ... to ...` when a switch itself fails.
  It ends with `Trying the next one.` when another entry is tried right away, else with
  `Check the routing list, then retry.`

## Permission mode on a fork

The safe mapping selects a mode from the target service's own catalogue. The chat's
current mode is ranked by how much it asks before acting (plan or read-only 4, ask-first 3,
accept-edits or workspace-write 2, bypass or full access 1; an unrecognised id counts as ask-first;
a provider's `colorTier` is used for ids the host does not know). The target's modes are read
before anything is closed (from `fixedModes` when the provider's modes never vary, which skips model
discovery, else from its catalog) and the closest mode that is at least as restrictive is used.
If the target has no such mode, or none the host recognises, the switch is refused with
`AMBLE_ROUTING_SWITCH_FAILED` and the chat stays where it is. The provider's own default mode is
never used. A chat with no mode set has nothing to preserve.

Some providers (Pi, remote OpenCode) list no permission modes at all, so no target mode can be
confirmed as strict enough and the switch is refused. An entry with `acceptProviderDefaultMode: true`
is the owner's explicit opt-in for exactly that case: the target's catalog must have been read and
must be empty, the chat then runs in the provider's own default, and the chat gets an info notice
`AMBLE_ROUTING_DEFAULT_MODE: <connection> has no permission modes, so it runs in its own default
approvals, as you allowed for this entry.` The opt-in never applies when the catalog read failed or
when the provider lists modes that are all looser than the chat's. A saved entry mode takes
precedence over this opt-in.

## Starting mode per entry

The saved mode applies when an owner-owned, unshared chat moves onto an entry, including
scheduled runs, agent messages, limit continuations and restart recovery. A message from
a non-owner connection retains the safe mapping. Sender authority is captured at admission,
so an Owner device can disconnect before the switch. Planning and read-only chats retain
their restrictions, and staying on the same entry preserves manual changes.

For scheduled creation, an explicit mode takes precedence; otherwise the saved entry mode
can apply within the schedule creator's persisted ceiling. For agent-created chats the
creator-tier check must allow the saved mode. A restricted creator's ceiling is stored on
the new routed chat, survives restart and entry changes, and also constrains any routed
descendants. Routing uses a safe equivalent when a saved mode is unavailable or exceeds
the creator's authority.

## Cooldowns

For a connection the credential pool holds, the pool entry carries the bench
([ADR-0341](../../../../../../../docs/adr/0341-one-account-system-on-the-credential-pool.md)). Routing
waits for the later of that bench and its own cooldown. When the pool takes a bench, routing records
only the reason, so **Reset status** in Connections clears it for routing too. Everything below also
applies to connections the pool does not hold.

A failure with a reported reset time cools the connection down until then (capped at 8 days; a reset
more than a year away is treated as unknown; epoch milliseconds are read as milliseconds). A failure
without one backs off anyway so return-to-top cannot send every message back to a broken key:
authentication 30 minutes, usage limit 15, rate limit 5, other errors 1, doubling per consecutive
failure up to 6 hours for authentication and 1 hour for the rest. A success ends the streak and
clears a cooldown written before that request started (a limit another chat recorded meanwhile
stays). Saving the list does not clear cooldowns: they are bounded, and clearing them would erase
real reset information.

Scope follows the failure. A rate limit, usage limit or authentication failure belongs to the
account, so it cools the whole connection. A failure that names one model (model not found or
unsupported) cools only that model on that connection, stored under a hashed model key in the same
file, so sibling entries on the same key keep running. It needs an entry that pins a `modelId`;
an entry on the connection's default model has nothing narrower than the connection. A success on
that model clears its cooldown. A 429 stays account-wide while a
model-named failure locks only that model.

### An entry that cannot start

A switch that fails before the entry runs anything is different from a failed request. The reason can
be the chat's own, such as a permission mode the entry cannot match, so the pause is kept per chat in
memory and the connection stays usable for other chats. It lasts one minute and doubles per failure up
to an hour; starting on the entry ends it. While it lasts a new request does not return to that entry,
and a failover uses it only when nothing else is left. A request the person stopped pauses nothing.

During a failover the next entry is tried at once. If the failed switch had already closed the chat's
session, the session is opened again from its saved record first, and host admission repeats for it.

## Consent before a history transfer

A cross-service switch sends the whole chat history to a service that has not seen it. The
existing third-party-AI consent is enforced by the client composer only; the host's account-switch
admission checks the caller's provider allowance (`REMOTE_MODEL_DENIED`) and developer model
policy, not the store-platform disclosure. Routing therefore adds a host rule: a chat moves to a
service only if that service already holds the chat (host storage, see above) or the owner
put it in the list's `allowedServices`. The UI should write `allowedServices` when the owner
accepts "Switching to {Service} sends this chat's history to {Service}" for an entry. Skipped
entries are named in the exhaustion notice.

## Limit-policy hooks (owner decisions pending)

Both live in `policy.ts` behind the `RoutingPolicy` interface and default to the October 27 legal
research. The defaults are the single constant `DEFAULT_ROUTING_POLICY_OPTIONS`: flip a value
there and update the one pinning test in `policy.test.ts`; every other test passes its options
explicitly, and nothing outside `policy.ts` reads a default. Change them with `createRoutingPolicy({ oneSubscriptionPerVendor,
requireSeparateAccountAttestation })`, or pass a whole `policy` to `createAmbleRouting` in
`server/bootstrap.ts`.

- `oneSubscriptionPerVendor` (default `false`): when `true`, `evaluateList` marks every
  subscription login after the first one of the same service `manual-only`. Off by default
  because rotating several paid logins of one vendor is arguable rather than prohibited; the
  attestation below is the control.
- `requireSeparateAccountAttestation` (default `true`): `allowSwitch` refuses a switch to a
  different login or key of the same service after a rate or usage limit unless that entry has
  `separateAccount: true`. The same connection, or connections sharing one login home, are the
  same account and are never restricted. Outages, 5xx and authentication errors are not restricted.
  The UI checkbox for `separateAccount` reads "I own this account and its provider's terms allow me
  to use it this way."
- `listWarnings` (not an option): the OpenRouter and Copilot warnings above.

## Credentials

Amble Routing handles connection ids, never credentials. A subscription login (Claude Code, Codex,
Gemini CLI, Copilot) runs only through its own adapter in its own sign-in flow; routing never
reads, stores, copies or forwards an OAuth token, session file or key, and it imports no adapter,
account-home or key-store module. `credential-handling.test.ts` pins this: the module's import
allowlist, the absence of credential names, the only files it touches, the shape of a connection
description, and the arguments a switch hands the reload path.

## Usage sources

Routing cooldowns come only from what real requests returned: error text and any rate-limit headers
an adapter exposes. Routing itself calls no usage reader.

The existing usage readers (`services/quota-fetcher/providers/claude.ts` and `codex.ts`) have one
other use, approved by the owner on 2026-11-29: the
[credential pool](../../providers/credential-pool/README.md#most-room) asks each pooled sign-in's
vendor how much of its limits is left, to choose where a new chat starts. Those answers change no
cooldown and no routing order. Using them here would mean calling a reader once per failure from
`AmbleRoutingCoordinator.planFailover` and writing its `resetsAt` with
`RoutingUsageStore.recordFailure`, which is further traffic that has not been approved.

The cap of four account changes in ten minutes for one chat applies to routed chats too; see
[Switching cap](../../providers/credential-pool/README.md#switching-cap).

## Separate accounts across a detour

The attestation rule looks at every same-service entry that hit a rate or usage limit in this request
or is cooling down from one, not only the entry just left, and it applies to return-to-top. A
detour through another service therefore cannot land the chat on a second account of the limited
vendor without `separateAccount`.

## Differences from the feasibility doc, section 3

- One host-wide list, so there is no list id; `amble.routing.list` is written as `"default"`.
- Resume rule is the doc's: same connection, or connections sharing one native home. The
  adapter-declared cross-connection resume capability does not exist yet (default false).
- A resume that fails does not fall back to a fork into the same entry; the failed switch is
  reported with `AMBLE_ROUTING_SWITCH_FAILED` and the next entry is tried.
- The cooldown store is `<home>/amble-routing-usage.json`, keyed by connection, plus a hashed
  model key for model-scoped failures. A failure without a known reset time backs off by default
  (see Cooldowns).
- Return to top runs at the start of a request on an idle chat, never mid-turn, once per request.
- Notices carry no structured `routing` field; the entry names are in the message text.
- A removed connection stays in the list as unavailable and is skipped, as in the doc.

## Server layout

`index.ts` is the only public entry. `list-store.ts` (file-backed list, atomic writes),
`usage-store.ts` (per-connection cooldowns), `limit-info.ts` (reset/remaining parsing),
`policy.ts` (hooks), `engine.ts` (pure selection and skip rules), `coordinator.ts` (decisions,
snapshots), `notices.ts`, `chat-state.ts` (chat labels), `catalog.ts` (provider to connection),
`service.ts` (RPC logic). The AgentManager integration receives the coordinator through
`AgentManagerOptions.ambleRouting`; the module has no import-time side effects, singletons or
timers, so there is nothing to dispose.
