# GitHub feedback repair

The existing GitHub page composes `index.ts` in PR/MR and, for optional draft
tasks, Git tools. This source-only v0.1.9 slice applies to the current open-PR
workspace. It uses the existing PR activity/check data, native Git snapshot,
workspace agent directory, safe agent submission, Ask task framing and Project
tests/Review result evidence owners. It imports no external source or dependency.

Select up to 20 unresolved comments or failed checks, choose an idle agent in
this exact workspace, and click **Fix selected feedback**. The selected agent
retains its model, provider and permission choices. The existing host owns
project authorization, prompt acceptance and execution. Task text treats source
as untrusted data and requests local changes and draft results. This feature has
no forge-write or Git-mutation port. Agent/provider capabilities and their existing
approval enforcement remain with their owners; prompt guidance is not a sandbox.

Receipts retain the feedback, assigned message ID, local revision and eventual
test run/terminal. Delivery acknowledgement means Assigned only. **Mark fix
proposed** records the person's explicit assertion after reviewing the linked
chat. **Check and link test run** reuses Review result's content-check/observation
owner through its `evidence/index.ts` entry, then requires a completed test run
after assignment with matching content and revision. The identity scan is explicit;
it does not rerun the tests. The status describes that recorded test scope, never
semantic review resolution, remote CI success or continuing freshness after edits.
Failed feedback can reopen without deleting prior attempts.

Unknown sends stay reserved and cannot be retried. Open the agent, then **Check
assignment**: only an exact canonical user-message ID loaded by the existing
conversation owner can confirm delivery. Absence remains unknown. No second
history fetch/poll loop or timeout-based resend exists.

Git tools **Review and issue triage** starts off. Enabling only exposes controls.
Review and selected-issue triage submit Ask tasks through the same selected agent.
Issue loading reads at most ten repository-matching items from one existing forge
search page. Results remain drafts in the chat; the person reviews/copies/posts
manually. This first slice needs a current open PR for repository/branch binding;
issue triage in repositories without an open PR is not implemented.

Tracking, selections and the optional setting are session-local and scoped by
computer, workspace, directory and PR URL. They survive destination/workspace
switches, not application restarts. Ordinary composer drafts are untouched. There
is no automatic assignment, provider run, posting, label, commit, push, thread
resolution, CI rerun or background trigger. Remote-head SHA is absent from the
existing wire, so the UI labels the local revision and remote freshness as unknown.

| Existing behavior                                                    | Retained entry/owner                                             | Required evidence                                   |
| -------------------------------------------------------------------- | ---------------------------------------------------------------- | --------------------------------------------------- |
| Changes, commit/staging, guarded branches, worktrees, saved views    | Existing repository/native-tools owners, unchanged callbacks     | Existing repository/workbench tests                 |
| Individual/bulk PR attachments, check logs and native contributions  | Existing pull-request pane; additive child slot only             | PR data/context/state and renderer cases            |
| Model/provider choices, execution, permissions and canonical history | Chosen existing agent and safe-send owner                        | Workflow denials; actual-host acceptance            |
| Tests, receipt collection, content checks, terminal lifecycle        | Existing Project tests and Review result owners                  | Evidence/Review tests plus new linkage cases        |
| App-only isolation and project revocation                            | Current host permissions, exact workspace, host request boundary | Controller denial and actual-host revocation checks |
| Localization                                                         | `prRepair` resources in all ten supported locales                | New locale parity and existing resource suite       |

No new test, renderer, type, architecture, formatting or live acceptance result is
claimed. The integration owner restricted this phase to source work; selectors,
pre/post-image pins, patch and outstanding account-owner acceptance are in
`output/kilo-prrepair-20261023/HANDOFF.md`. No screenshot was finalized, so scrapbook
registration awaits actual themed desktop/compact capture at the combined gate.
