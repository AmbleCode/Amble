# Publish setup assistant (host)

Two agent tools that help a person set up Publish. They build on `agent-publish` (same
`resolveAccess`: the original owner, the current project, live Publish authority) and the
existing store-submission writers. Nothing here builds, uploads, submits or releases.

- `get_publish_setup`: read only. App identifiers, which saved credentials exist (presence
  only; key files are never opened), parsed Appfile values, en-US listing text, whether a
  project lane blocks Release tools, and what each Release tool is missing.
- `change_publish_setup`: one file per call. `app.json` identity, `Appfile`, `Snapfile` /
  `Screengrabfile` values, or one fastlane metadata text file. The vocabulary has no paths,
  file contents, commands or secrets.

## What a write needs

All of these, checked when the change is proposed and again after approval:

1. Publish authority for the chat's own project.
2. The running turn answers a message the person sent (`AgentRunOptions.personRequest`).
   Schedules, heartbeats, other agents, delegated agents, daemon-owned runs, notifications,
   restart recovery and queued messages do not carry it.
3. The chat is in an ask-first mode. Modes that skip prompts, plan mode and unrecognised
   modes are refused.
4. A host card showing the diff is approved by a person in an Amble app (`answeredBy:
   "person"`) that holds Publish authority. Agents cannot answer it: only the client
   permission path reaches `approvals.respond`.
5. The file is unchanged since the diff was made.

Paths must be plain files inside the project: no symlinks, junctions or hard links. Values and
existing file contents that look like secrets are refused.

Limits: shape-based secret detection is best effort. Software that already runs as the
person on this computer can drive an Amble client itself; this feature is not a sandbox
against it. A queued message does not count as the person's turn; sending a new one does.

A `Fastfile` is never written: Publish refuses to run store tools in a project that has one.
