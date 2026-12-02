# Music projects

Public entry: `index.ts`. `ProjectBoard` groups existing bots and one existing
Space using the device's `DotsData` repository. Optional `projects` and
`selectedProjectId` preserve older v1 documents without rewriting them on load.
This is Music organization, independent of the host's coding-project registry.

The board is a group-chat list. A row previews the latest member conversation,
else an unsent member draft, else the member names. Opening a row selects its
Space and returns to the Space view; a project without a Space opens Project
settings. Name, Space, assignments, tasks, drafts, conversations and removal
remain in the Project settings sheet. Its **Org chart** section shows the
Coordinator as the root, each bot's role summary, an **Edit role** action into
that bot's settings, and switches that add or remove bots. There is no separate
group-message store.

Membership never changes a bot's allowed Spaces, provider, model, permissions or
conversations. **Use project Space** explicitly changes only its existing default
Space, and only when already allowed. **Review Space access** opens the existing
bot settings owner. Selecting a Space does not inject all its pages into a prompt
or create a host grant. Existing page tools and explicit page snapshots retain
their owners.

`renderProjectTasks(project, active)` composes the canonical task projection
through an injected owner. **View tasks** opens the existing responsibilities
controls using the exact saved bot and conversation IDs. The separate **Drafts
and conversations** section shows unsent drafts and saved conversation links;
neither is evidence of running work or completion.

| Behavior                             | Owner / entry                                               | Verification                               |
| ------------------------------------ | ----------------------------------------------------------- | ------------------------------------------ |
| Add, name, select and remove project | Board, existing repository                                  | Model/repository tests; browser cases      |
| Assign multiple bots                 | Board, `assignProjectBot`                                   | Model and browser grant-preservation cases |
| Choose default Space / review access | Existing Space actions and bot settings                     | Model denial and browser callback cases    |
| Draft and exact conversation access  | Existing bot and canonical conversation owners              | Browser callback cases                     |
| Device backup import                 | Restore model remaps projects, bots and Spaces to fresh IDs | Restore model test                         |
| Remove bot or empty Space            | Existing removal actions clean project references           | Model relationship tests                   |

Validation for this change is coordinated in the release ledger. Authored tests
and browser fixtures require a fresh admitted run; source presence alone is not
installed or physical-device acceptance.
