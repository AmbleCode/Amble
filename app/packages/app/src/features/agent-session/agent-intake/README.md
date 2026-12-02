# Agent intake

Turn a linked issue, change request (PR/MR) or team message into an ordinary agent task.

The feature is a bounded composition layer, not a new orchestration core:

- `reference.ts` resolves pasted text or a linked reference into a neutral
  `AgentIntakeReference`. Route syntax comes from the app forge registry
  (`packages/app/src/git/forges/*.ts` `urlGrammar.referencePaths`), reusing the
  same extractor the composer uses for auto-attachment. Adding a forge requires
  no change here.
- `resolve.ts` resolves that reference through the **existing** forge search
  path (`forge.search.request`/`forge.search.response`, served by the server's
  registered forge adapters). It never talks to a forge directly.
- `seed.ts` builds a bounded seed prompt from the reference plus a bounded copy
  of the forge item's own title/body. Bodies are collapsed and truncated to
  `AGENT_INTAKE_SUMMARY_MAX_CHARS`.
- `create.ts` hands the seed to the **existing** agent creation path
  (`client.createAgent`) with no extra grant, label or capability. The created
  task is an ordinary agent task.
- `createAgentTaskFromSource` is the composed, acceptance-shaped entry: it runs
  reference/message parsing, bounded resolution and creation in one call, and
  returns either `{ status: "created", agentId, resolution }` or a typed
  `AgentIntakeUnavailable`. Surfaces that need the intermediate state can still
  call the three steps directly.

`index.ts` is the public entry point.

## Sources

- **Forge reference** — a URL for the workspace's own repository, or an explicit
  `{ kind, number }` reference. `team message` also resolves when its text
  carries a reference URL for the repository.
- **Message** — plain text (e.g. a shared-queue message from another device).
  The task is seeded from the message itself.

## Failure handling

Every failure returns a typed, non-throwing `AgentIntakeUnavailable`:

| Code                   | Meaning                                                                                                         |
| ---------------------- | --------------------------------------------------------------------------------------------------------------- |
| `unsupported_provider` | The host is not a forge this app can resolve references from, or the forge does not support the reference kind. |
| `foreign_repository`   | The link belongs to another repository.                                                                         |
| `no_remote`            | The workspace has no git remote / forge remote.                                                                 |
| `invalid_source`       | No link or message was supplied.                                                                                |
| `unauthenticated`      | Sign in to the forge CLI to read the reference.                                                                 |
| `cli_missing`          | Install the forge CLI and sign in.                                                                              |
| `not_found`            | The forge answered but has no matching item (or no access).                                                     |
| `unreachable`          | The host/forge could not be reached or errored.                                                                 |
| `create_failed`        | The host was reached but the existing agent-creation path refused or errored.                                   |

## Security

Intake carries the source reference and a bounded summary only. It never carries
credentials, file contents or absolute paths, and `createAgentTaskFromIntake`
attaches no elevated grant. The host keeps authentication, project/device
authorization and the agent creation boundary.

## Mount

`AgentIntakeForm` (`agent-intake-form.tsx`) is the UI surface: one multiline input, an
optional provider chip row and a typed failure line rendered from
`AgentIntakeUnavailable.message`. It is mounted inside the existing import session sheet
(`components/import-session-sheet.tsx`) behind a "From link" header affordance and routes
the created agent through the sheet's `onImportedAgent` path. The affordance stays hidden
until the sheet knows a checkout remote and at least one enabled provider; the toggle label
is an English literal pending `importSession` locale keys.

No new RPC or protocol message is added; resolution uses the client `forge.search` path
above. The pre-existing server-side intake resolver is not used at runtime.
