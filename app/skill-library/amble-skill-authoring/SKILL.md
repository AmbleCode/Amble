---
name: amble-skill-authoring
description: "Write a new skill for Amble, or fix one that agents don't pick up."
version: 1.0.0
author: Amble Contributors
license: MIT
platforms: [linux, macos, windows]
---

> Rewritten for Amble from `hermes-agent-skill-authoring` in Hermes Agent by Nous Research (MIT).

# Writing a skill for Amble

A skill is a folder with a `SKILL.md` in it. The agent always sees the name and description, and
reads the body only when a task matches.

## Where it goes

| Who should get it                 | Folder                                                          |
| --------------------------------- | --------------------------------------------------------------- |
| Everyone working in one project   | `<project>/.agents/skills/<name>/` (commit it)                  |
| One person, in all their projects | `~/.agents/skills/<name>/` on the computer that runs the agents |

Amble also lists skills from `.claude/skills/` and `.codex/skills/` in a project, and from
`.github/skills/` for Copilot. Use one of those only if the project already does.

## The file

```markdown
---
name: release-notes
description: Write release notes from merged pull requests. Use when asked for a changelog or what shipped.
---

# Release notes

1. ...
```

- `name`: lowercase letters, digits and hyphens, the same as the folder name.
- `description`: what it does, then when to use it, in the words a person would type. This line
  alone decides whether the skill is picked up.
- Quote the description if it contains a colon.
- Put long material in `references/` and runnable helpers in `scripts/`, and say in the body when
  to open each one.

## Writing the body

- Write steps the agent can check it finished.
- Give exact commands, paths and error messages. Leave out what any agent already knows.
- Say what needs the person's OK first: sending, deleting, paying, publishing.
- Never put keys, tokens or passwords in a skill. Name the environment variable instead.
- Check which skills already exist. Extending one beats adding a near duplicate.

## Check that it works

1. Every installed skill adds its name and description to every chat, so keep both short.
2. Open **Settings > AI & agents > Skills** and confirm it is listed.
3. Start a new chat (running chats may not rescan) and ask for the task in plain words, without
   naming the skill. If the agent doesn't open it, fix the description.
4. Run every script and command in the body once.
