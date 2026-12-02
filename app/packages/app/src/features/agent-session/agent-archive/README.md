# Confirmed agent archiving

`index.ts` exposes `useConfirmedAgentArchive`. Desktop agent tab context menus,
compact Switch tabs Agent menus, agent-list long presses and the `/exit` (`/quit`)
and `/clear` commands compose this owner. Every selection uses the existing
platform `confirmDialog` before invoking `useArchiveAgent` or changing local tabs
and drafts. Cancel keeps the agent, tab and composer input. Duplicate selections
are ignored while confirmation or archive is pending; availability is rechecked
after confirmation. Archive failures use the existing toast owner.

The existing daemon owns shared archive, runtime shutdown and child handling.
Local tab close, bulk finished-chat cleanup, subagent-track archive confirmation,
automatic archive, permissions and history/unarchive retain their existing owners.
No protocol or provider lifecycle changes are introduced.

`request.test.ts` covers cancellation, mutation ordering, computer scope, changed
availability, duplicate selection and retry. Workspace menu tests cover the distinct
archive and close actions. The real-app `agent-archive-confirmation.spec.ts` checks
desktop/compact menus, cancellation with a running agent and unsent draft, confirmed
archive and saved history. `client-slash-commands.spec.ts` retains quit/clear flows
and verifies cancellation does not clear input.
