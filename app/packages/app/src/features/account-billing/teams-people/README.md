# Teams People account facade

The beta.105 facade lets trusted desktop/browser extensions exchange human task
records with the existing Amble account service. Members come from the account's team
(`organizations`); this facade cannot create teams, invite or remove people. It supplies public account identity,
a per-session scope, retry IDs and typed commands. Credentials stay in the platform
account owner. Native downloaded-plugin catalogs remain disabled.

`createPeopleClient(installation.lifetime.signal)` composes the account owner and
returns the SDK hook. Each mounted surface owns its refresh timer and waits, observes
account retirement synchronously, and rejects late success/failure. Hidden app or
inherited settings panels stop polling while retaining retirement subscriptions.
Uninstall/reload ends the installation lifetime. The account service is independent
of the selected daemon; tasks and workspace labels convey no computer permission.

Desktop uses optional `account.teamsPeople` IPC, with trusted-frame admission before
input parsing, and existing private binding authorization before/after the exchange.
Browser transport uses the fixed configured Supabase RPC. Request/response byte
bounds, deadlines, identity validation and exact-code error projection apply. A
timeout is an unknown result; writes are never automatically retried.

The extension requires both `teams-storage-v1` and `teams-people-v1`. The app alone
advertises `teams_people_v1`; generic SDK clients do not. The daemon filters each
recipient's catalog using that explicit capability and keeps its existing Owner
RPC permission. SDK presence does not mean the backend migration is deployed.

Validation and remaining installed/live acceptance are tracked in
[`2026-10-05-teams-people.md`](../../../../../../docs/releases/history/2026-10-05-teams-people.md).
No source-only test or concept image establishes live account delivery.
