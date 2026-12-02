# Available CLI icons

The shared OpenCode mark fits its painted path bounds to the standard icon slot.
It retains its natural rectangular proportions and fills the slot's height;
provider and CLI consumers use the same renderer without per-surface scaling.

The public `index.ts` exposes `getCliCommandIcon`, `getTerminalProfileIcon` and
`CliIcon`. Terminal menus, New Workspace, Terminals settings and the connected-CLI
catalog compose this owner through `TerminalProfileIcon` for shared theme sizing.

Match the executable basename exactly, case-insensitively, removing recognized
Windows executable suffixes. Saved icon overrides take priority. Do not infer an
identity from a display name, substring, shell wrapper or arguments. Unknown
commands keep their fallback; rendering never changes launch fields or storage.
No network lookup, executable IO or host permission change is involved.

Reuse existing provider catalog artwork and the existing GitHubIcon component.
Additional local marks are pinned to these original sources:

- Unity and Blender: [Simple Icons](https://github.com/simple-icons/simple-icons), original path geometry, CC0-1.0. License: `assets/SIMPLE-ICONS-LICENSE.md`.
- Aider: [official 32px favicon](https://github.com/Aider-AI/aider), unmodified, Apache-2.0. License: `assets/AIDER-LICENSE.txt`.

Feature retention, checks and shared-tree recovery status are recorded in
`docs/implementation/cli-icons-20261009.md` and the adjacent recovery record.
