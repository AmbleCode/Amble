# 0.2.9 names: what was renamed and what stays

The 0.2.9 rename must not break an install, a paired device, a plugin or a script that works with
0.2.8. A name is renamed only when nothing outside the compiler can see it, or when the old name
is still read. Everything else keeps its spelling.

## Renamed

| What                                                                                                   | How it stays compatible                                                                                                                                                                              |
| ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Functions, types, classes, constants and variables in the `app`, `server`, `cli` and `desktop` sources | `app/scripts/rename-internal-names.mjs` renames a name only when it is not a property, not part of any string, not written in a file the script leaves alone and not exported by the server package. |
| Saved app data: `@paseo:*` and `@lyre:*` keys, now `@amble:*`                                          | `app/packages/app/src/storage/legacy-key-fallback.ts` copies the old value on the first read and leaves it in place. Removing a value removes both spellings.                                        |

Downgrade: 0.2.8 opens with the values as they were at the upgrade. A change made in 0.2.9 is not
written back to the old key. A change made in 0.2.8 after returning from 0.2.9 is not seen by 0.2.9
for a key it had already copied.

## Kept, unchanged from 0.2.8

| Area                 | What stays                                                                                                                                                                                    |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Wire                 | Handshake prologue, subprotocols, headers, message types, `paseo://` and `lyre://` links, relay bindings. The `protocol`, `relay` and `client` packages are not rewritten.                    |
| Environment          | `AMBLE_*`, `LYRE_*` and `PASEO_*` are all read, including the password and allowed hosts. Agents and worktree scripts still receive all three.                                                |
| Data home            | 0.2.10 copies `~/.lyre-foundation` to `~/.amble`; see below.                                                                                                                                  |
| Plugins and projects | `paseo-plugin.json`, `@getpaseo/plugin`. `paseo.json` and `.paseo/` are renamed from 0.2.10; see below.                                                                                       |
| History and git      | Saved tool names, stash names and refs.                                                                                                                                                       |
| Command line         | The `amble`, `amble-foundation` and `paseo` commands.                                                                                                                                         |
| Packages             | Workspace names stay `@getpaseo/*`. Publishing renames them to `@amblecode/*`, so no package depends on a scope Amble does not own.                                                           |
| Other saved data     | Keys without the `@paseo:` or `@lyre:` prefix, secure storage entries, database names, browser partitions, the back-navigation history of an open tab, and the test-only `@paseo:e2e*` flags. |
| Stores and signing   | Application, App Group and signing identifiers.                                                                                                                                               |
| Licences             | Licence and attribution text.                                                                                                                                                                 |
| File names           | Source files keep their names, so upstream changes still apply.                                                                                                                               |

## Paseo installed beside Amble

Paseo reads `PASEO_HOME` and `PASEO_LISTEN` too. Where Paseo's data is present
(`~/.paseo/config.json`), Amble ignores those two unless the `AMBLE_` or `LYRE_` name is also set,
or `AMBLE_INHERIT_PASEO_ENV=1` says they are meant for Amble (the container image, Nix module,
development scripts and tests). Use `AMBLE_HOME` and `AMBLE_LISTEN`.

## 0.2.10: the data home moves

Before a daemon starts, and only when no `*_HOME` variable is set, `~/.lyre-foundation` is copied to
`~/.amble.migrating`, every file is compared, and one rename makes it `~/.amble`. The old folder is
not changed. Worktrees, chat folders, plugins, add-ons and provider accounts are recorded by
absolute path, so they stay where they are; `amble-migration.json` in the new home says where.

A home holding Bot folders, uploads, plans, attachments or workspaces is not moved at all: chats,
Bots and queued messages save the full path of those files. A running earlier daemon, a full disk
or a mismatch also leaves the old home in use. File access rules cover the old home too.

`scripts/old-names.json` lists the earlier names still in application code. No name may be added,
and the ones people, devices or scripts can see must be gone 30 days after 0.2.10 is live in both
phone stores (`storesLiveOn` in that file).

After the move, and for homes moved earlier without them, `plugins` and `addons` are copied into
the new home, compared, their paths in `config.json` repointed and their entry dropped from the
record. The old copies are not changed, and any failure leaves them in use. A copy left by an
attempt that did not finish is made again. Links inside these folders are pointed at the new place.

## 0.2.10: projects, links and messages

- Opening a project renames `paseo.json` or `lyre.json` to `amble.json`, and `.paseo/` or `.lyre/`
  to `.amble/`. Nothing named Amble is replaced, nothing is committed, and a read-only project
  keeps working under its old names. The home folder, linked worktrees and `.paseo/` folders that
  hold Hub resources are left alone, and so is your daemon data home. A folder that looks like
  another Amble or Paseo install's data home is left alone too, but not one that is more than three
  levels down, deeper inside a linked folder, or holds nothing that marks it (only logs, say).
- Amble writes `amble://` links and still opens `lyre://` ones. The native preview sign-in keeps
  `lyre://`, which the released native module requires.
- Session message types have an Amble spelling, used only when both sides announce it. Others
  keep receiving the earlier one.

## 0.2.10: devices, the desktop app and stored keys

- Pairing, invitation and route kinds and record owners are written in the Amble spelling, which
  every release from 0.2.0 reads. Phone, preview and desktop channels accept the Amble message
  spelling and keep sending the earlier one, which is all 0.2.9 reads there.
- The desktop profile `Lyre Foundation` is copied to `Amble Desktop`, every file compared, then
  used. The old folder is not changed; if anything fails it stays in use. Caches are not copied.
- App storage keys are `amble.*`. A value saved under `lyre.*` is read and copied forward, and
  removing a key removes both. Downloaded caches are rebuilt under their new names.
- The daemon names any setting made only under an earlier environment variable, never its value.

### Still under an earlier name

| What                                                                 | Why                                                                                                                             |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `worktrees`, `chat-workspaces` inside an upgraded install's old home | Git records them by full path, and provider CLIs file conversation history by working folder. Moving them would break resuming. |
| `*-accounts` inside the old home                                     | Provider sign-ins are tied to the folder path. Moving them would sign the person out.                                           |
| macOS and Linux keychain entry (`Lyre Studio Safe Storage`)          | Renaming it makes saved passwords and browser sign-ins unreadable.                                                              |
| Mac App Store build's profile folder                                 | Saved folder permissions point into it by full path.                                                                            |
| Consent version strings                                              | The deployed account service compares them.                                                                                     |
| Provider ids                                                         | Sent according to the other side's capability.                                                                                  |

## Why a home with Bot folders or attachments is still not moved

Rewriting the saved paths in a copy was built and rejected in review (AmbleCode/Amble #1157):

- Connected-account chats remember a hash of the account folder path, so account folders cannot move.
- Bot responsibility approvals digest folder paths, which a rewrite cannot detect in general.
- Switching account, forking and rewinding need a chat's history folder to match its working folder.
- A repository's linked worktrees record full paths on both sides.

The `~/.lyre-foundation` fallback therefore stays after the old names go. The keychain entry cannot
be moved either: Electron reads only the entry named after the running app, and copying it under a
new name makes macOS ask for the person's login password.

## Linux names

The package and command are `amble-desktop` (`amble` is the command line tool). The package replaces
`lyre-foundation`, and `/opt/Amble/lyre` stays as a link for autostart entries and scripts. A pinned
launcher icon has to be pinned again, and typing `lyre` no longer starts the app. The Linux build in
`.github/workflows/isolated-frame.yml` upgrades the published deb and rpm.

## Identifiers that stay

Changing any of these makes a new app that installed copies never update to.

| Identifier                                                                            | Where                                                                              |
| ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `net.lyrestudio.lyre` (and `.debug`)                                                  | Android package and Wear OS app                                                    |
| `net.lyrestudio.lyre`, `.NotificationService`, `.watchkitapp`, `.watchkitapp.widgets` | iPhone, iPad and Apple Watch bundle IDs                                            |
| `group.net.lyrestudio.lyre.watchkitapp`                                               | Apple app group; shared data is tied to it                                         |
| `net.lyrestudio.lyre.desktop`                                                         | Windows install and uninstall identity, and the macOS bundle ID the updater checks |
| `net.lyrestudio.lyre.mas-host`                                                        | Mac App Store                                                                      |
| `lyrestudio.amble-studio`, `lyrestudio.amble-agents`                                  | VS Code extension IDs (the publisher is part of the ID)                            |
| `lyre-foundation` (Expo slug)                                                         | The Expo project the mobile builds and store submissions belong to                 |

## Going back to 0.2.9

The user-facing notes are in `release/notes/0.2.10.md`.

- **Moved home.** 0.2.9 also prefers `~/.amble`, so it uses the moved data. It does not read where
  the kept folders are: worktrees in the old home are not its own, provider accounts may ask for
  sign-in again.
- **Home not moved.** 0.2.9 uses `~/.lyre-foundation`, the same folder 0.2.10 used.
- **Desktop profile.** 0.2.9 uses `Lyre Foundation` again. Changes and sign-ins made in 0.2.10 are
  not carried back.
- **Project files.** 0.2.9 reads `amble.json` and `.amble/`. Upstream Paseo reads neither.

## The old home stays after the old names go

The `~/.lyre-foundation` fallback in `amble-home.ts` is not part of the 30-day removal. Homes that
were not moved, and the folders kept inside moved ones, depend on it.

## Checks

- `app/scripts/cross-version-check.mjs`: this build against the released 0.2.8 packages, both ways.
- `app/scripts/rename-internal-names.test.mjs`: the rules for what may be renamed.
- `app/packages/app/src/storage/legacy-key-at.test.ts`: every renamed storage key.

## Running the rename

```
node app/scripts/rename-internal-names.mjs --write
node scripts/check-change-notices.mjs --write
```

A second run changes nothing. Format and typecheck afterwards.
