# Project headings on the Bots list

Bots are grouped under headings.
Amble already groups Bots with projects, so a heading **is** a project: there is no second grouping,
no new stored field and no protocol change.

## What a person gets

- Bots at rest are listed under each project they belong to, then **Other bots**. With no project
  membership the list looks as it did before.
- Edit Bot > Projects files the bot, and can start a new project. A project made there has no Space,
  so it grants nothing.
- A heading folds on this device. Its menu opens the team chat, moves the heading up or down, or
  opens the project's settings to rename or delete it.
- The heading order is the project order, which syncs through the Bots document
  ([host sync](../../../../../../server/src/features/agent-session/bots/bot-sync/README.md)).

## How headings work, and why

| Typical                                                                  | Amble                                                                                                                                               | Reason                                                                               |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| A bot has one category                                                   | A bot is listed under every project it is in                                                                                                        | Projects already allow several, and Bot tools and project settings rely on it.       |
| A category is a name; renaming into another merges them                  | A project has an identity; there is no merge                                                                                                        | Merging two projects would join two team chats, their Coordinators and their Spaces. |
| Every bot sits under its category, and a folded heading says "Needs you" | Bots that need the person or are working stay at the top; headings hold bots at rest                                                                | Folding can then never hide an approval.                                             |
| Group chats are filed under a category                                   | A project **is** its group chat; the heading opens it, and Team chats still lists every room with its status                                        | A room cannot be filed somewhere other than its own project.                         |
| Delete moves bots to Other and keeps rooms                               | Delete is the existing project removal: bots, drafts, Spaces and conversations stay, the room entry goes, and a Coordinator becomes an ordinary bot | One removal path with one confirmation.                                              |
| Order kept per dashboard                                                 | Order kept per computer; the mix across computers stays on the device                                                                               | Each computer speaks only for its own rows.                                          |

The wide layout's Messages sidebar stays one flat list in its recency or hand-dragged order. It is a
message list, and headings would take that order away. A project's row there has a right-click and
"More" menu with the team chat and the project's settings.

The licence notice is in `legal/third-party-notices.txt`.
