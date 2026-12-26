# Bot checkpoints

Owner-only working-file snapshots for Bots (ADR-0319). Removed from Bot settings: the host keeps
them off whatever `daemon.botCheckpoints` saved, so no new copy is taken. Saved copies stay on disk.

- One shadow git repository per Bot under `<paseoHome>/bot/bot-checkpoints/<sha256(botId)>`.
  Every git call passes an explicit `--git-dir`, so the project's own `.git` is never selected.
- The host has no before-write hook. Snapshots are taken when a Chords Bot's turn starts, plus an
  explicit "Save a checkpoint now" action. The UI says "Taken at turn start".
- `snapshot` stages the work tree (`git add -A`), refuses more than 50,000 files or 512 MiB, and
  commits only when something changed. The file count and bytes are recorded in the commit message.
- `show` compares a checkpoint with the current work tree and lists added, modified and deleted
  paths. Untracked files are included; ignored files are not.
- `restore` takes a safety snapshot first, then `git reset --hard <checkpoint>`. It requires
  `confirm: true`. Untracked and ignored files not in the shadow index stay in place.
- The working root is resolved with `realpath` and refused when it is the filesystem root, the home
  directory, its parent, a symlink, or overlaps the shadow tree.

This is undo convenience, not a sandbox and not a write guard. It grants no permission and starts
no work on its own.

## Daily copies

- While checkpoints are on, `daily.ts` takes one copy per Bot per host calendar day (it looks
  hourly) and keeps the last 7. A daily copy is a commit with no parent under `refs/daily/`, so
  removing an old one and pruning frees it.
- Restoring a daily copy takes the same safety snapshot first and checks the files out without
  moving the branch.
- A client lists or opens daily copies only when it sends `includeDaily`, because an older client
  cannot parse the trigger. Hosts advertise `botDailyCopies`.
- Working files only. The Bot's browser profile and sign-ins are not copied (owner decision needed,
  see `docs/implementation/openbot-parity-20261127.md`).
