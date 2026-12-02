/** Original Amble guidance. Commands are examples for a workspace terminal, never actions. */
export interface GitHelpTopic {
  id: string;
  title: string;
  summary: string;
  inAmble: string;
  steps: readonly string[];
  commands: readonly string[];
  caution: string;
  manual: string;
  related: readonly string[];
}

export const GIT_HELP_TOPICS: readonly GitHelpTopic[] = [
  {
    id: "start",
    title: "Start with Git",
    summary: "Understand commits, branches and the everyday workflow.",
    inAmble:
      "The GitHub page opens with Changes and keeps History, Worktrees and Pull request (Merge request on GitLab) alongside it. Use Current worktree to move between this project's registered workspaces and the Current branch selector to search and switch branches. Advanced operations have a separate Git tools section. Files and the original Changes view remain in Explorer; older hosts can open Changes there.",
    steps: [
      "Review your edits in Changes before committing.",
      "Use the existing commit action to record a snapshot, then push it to share it.",
      "Create or view a pull request to have the work reviewed. Select a commit in History to inspect its files.",
    ],
    commands: ["git status", "git diff", "git log --oneline -10"],
    caution:
      "Work in the selected project's terminal on its owning computer. Examples use main and origin; substitute your actual branch and remote. Read git status before changing history.",
    manual: "gittutorial",
    related: ["commits", "sync", "branches"],
  },
  {
    id: "sync",
    title: "Fetch, pull and push",
    summary: "Know which commands download information and which change your branch.",
    inAmble:
      "Git actions keeps the existing pull and push operations and their credential owners. Ahead/behind status refers to the branch's upstream. Refresh updates Amble's repository snapshot; it does not run git fetch. On supporting hosts, Git tools > Branches offers Fetch and More > Remotes owns remote configuration. These new network actions require the selected computer's authenticated Owner; project Developer access does not grant them.",
    steps: [
      "Fetch updates remote-tracking branches without merging into your current branch.",
      "Review the downloaded history, then pull to integrate changes. Pull combines fetching with merging or rebasing according to configuration.",
      "Push uploads your local commits. If rejected because the remote moved, fetch and review before deciding how to integrate.",
    ],
    commands: [
      "git fetch origin",
      "git log --oneline --left-right HEAD...@{upstream}",
      "git pull --ff-only",
      "git push",
    ],
    caution:
      "Commit or stash local changes before integrating. --ff-only stops rather than creating a merge when histories diverge; it can also fail if no upstream is configured. Force pushing can overwrite other people's work; never use it as a routine retry.",
    manual: "git-pull",
    related: ["merge-or-rebase", "merge", "rebase"],
  },
  {
    id: "commits",
    title: "Review and commit changes",
    summary: "Record a focused snapshot and understand staging.",
    inAmble:
      "On supporting hosts, Changes separates Staged and working changes. Stage or unstage a file, or inspect its Working/Staged diff and choose individual host-addressed hunks when available. Enter your own summary and description, then Commit staged files. This manual action commits the existing index without staging other files. Amend replaces the last commit and requires review. The separate Git actions commit stages all eligible changes, including untracked files, and generates the commit message. History is bounded, not a complete paginated log.",
    steps: [
      "Use Changes to review both sides of partly staged files. Select only the files or hunks intended for this commit. Supporting computers also offer Select lines; context stays read-only and Stage/Unstage selected lines preserves other staged work.",
      "In a terminal, stage only the intended paths. git add -p lets you review individual hunks.",
      "Review the staged diff, write a summary, then use Commit staged files. If using the terminal workflow below, run git commit in that same terminal.",
    ],
    commands: [
      "git diff",
      "git add path/to/file",
      "git diff --cached",
      'git commit -m "Describe the change"',
    ],
    caution:
      "Git actions > Commit stages all eligible changes again. Use the manual Changes composer for a selective commit. Supporting computers offer reviewed working discard: tracked files restore from the current index, preserving staged changes; deleting untracked files requires acknowledgement and cannot be recovered from Git. Ignored files are excluded unless tracked. Check the exact staged diff before sharing.",
    manual: "git-add",
    related: ["history", "revert", "reset"],
  },
  {
    id: "history",
    title: "Read history and diffs",
    summary: "Find a commit by subject, author or SHA and inspect its changes.",
    inAmble:
      "History keeps your search, scope and selected commit. Select a row to view its files; Open commit uses your existing diff preference. Ahead of base filters the host's returned commits.",
    steps: [
      "Search the returned history by message, author or SHA.",
      "Select a commit and inspect the changed files.",
      "Use a terminal for older history, a full graph or a particular file's history.",
    ],
    commands: [
      "git log --oneline --graph --decorate -30",
      "git show COMMIT",
      "git log -- path/to/file",
    ],
    caution:
      "Replace COMMIT with the SHA you intend to inspect. A short list or an empty filtered result does not mean the repository has no older commits.",
    manual: "git-log",
    related: ["commits", "recover"],
  },
  {
    id: "branches",
    title: "Create and switch branches",
    summary: "Keep separate lines of work without losing unfinished edits.",
    inAmble:
      "Use the Current branch selector at the top of GitHub to search and switch with the existing stash/restore guards. On supporting hosts, Git tools > Branches offers New branch and row menus for create-from, rename, delete, merge and rebase. Current-branch deletion is unavailable; the host also protects branches checked out in worktrees. New keeps its existing owner.",
    steps: [
      "Check your current branch and uncommitted changes.",
      "Choose an existing branch in Amble, or create a new one in the terminal.",
      "Publish the new branch with an upstream when ready to share it.",
    ],
    commands: ["git status", "git switch -c feature/example", "git push -u origin feature/example"],
    caution:
      "Switching can be refused when local changes would be overwritten. Review the stash prompt instead of discarding edits. Detached HEAD means you are on a commit rather than a branch; create a branch to keep new commits reachable.",
    manual: "git-switch",
    related: ["stash", "worktrees", "merge"],
  },
  {
    id: "merge-or-rebase",
    title: "Merge or rebase?",
    summary: "Choose how to bring another branch's changes into your work.",
    inAmble:
      "The existing Git actions can update from the workspace's base branch. On supporting hosts, Git tools > Branches opens reviewed Merge into current branch or Rebase current branch onto this sheets. Pull request merge choices keep their forge and host owners.",
    steps: [
      "Merge joins histories and can add a merge commit. Existing commit identities are preserved, which suits shared branches.",
      "Rebase replays your commits on a new base, producing new commit identities and a linear history.",
      "Prefer the team's policy. Rebase your own unpublished work when appropriate; coordinate before rewriting commits others use.",
    ],
    commands: ["git log --oneline --graph --decorate -20"],
    caution:
      "Both operations can conflict. Neither is universally better. A forge's Rebase and merge button and a local git rebase have different effects and owners.",
    manual: "git-rebase",
    related: ["merge", "rebase", "conflicts", "pull-requests"],
  },
  {
    id: "merge",
    title: "Merge branches",
    summary: "Bring another branch into the currently checked-out branch.",
    inAmble:
      "On supporting hosts, open a branch's menu in Git tools > Branches and choose Merge into current branch. Review the receiving branch and reference before submitting. A conflict keeps the operation banner visible; resolve files in the existing editor, mark resolutions staged, then Continue or Abort.",
    steps: [
      "Commit or stash unfinished edits and switch to the branch that should receive the changes.",
      "Fetch if you need the latest remote version, then review both histories.",
      "Run the merge. If it conflicts, resolve the files, stage the resolutions and continue; otherwise inspect and test the result.",
    ],
    commands: [
      "git status",
      "git fetch origin",
      "git merge origin/main",
      "# After resolving conflicts:",
      "git add path/to/resolved-file",
      "git merge --continue",
      "# To cancel a merge in progress:",
      "git merge --abort",
    ],
    caution:
      "These are alternatives, not a script to run from top to bottom. --continue is for a stopped merge. --abort may not reconstruct uncommitted changes present before the merge, so start with a clean working tree. Merge direction matters: the current branch receives changes.",
    manual: "git-merge",
    related: ["merge-or-rebase", "conflicts", "stash"],
  },
  {
    id: "rebase",
    title: "Rebase onto a newer base",
    summary: "Replay your own commits after another branch's commits.",
    inAmble:
      "On supporting hosts, open a branch menu in Git tools > Branches and choose Rebase current branch onto this. Review the reference and history-rewrite effect. Resolve stopped conflicts in Files, stage resolutions in Changes, then Continue or Abort. Interactive rebase remains a terminal workflow. Existing base-update and forge merge actions keep their current behavior.",
    steps: [
      "Commit or stash edits. Stay on the feature branch whose commits you intend to replay.",
      "Fetch and review the target base, then rebase onto it.",
      "At each conflict, resolve and stage the files, then continue. Abort if you need to return to the original branch state.",
    ],
    commands: [
      "git fetch origin",
      "git rebase origin/main",
      "# After resolving a stopped rebase:",
      "git add path/to/resolved-file",
      "git rebase --continue",
      "# Or cancel the rebase:",
      "git rebase --abort",
    ],
    caution:
      "Rebase changes commit identities. Avoid rebasing a branch other people already depend on without coordinating. --skip drops the current patch; use it only after verifying you want that change omitted. Continue and abort are alternatives.",
    manual: "git-rebase",
    related: ["merge-or-rebase", "interactive-rebase", "conflicts", "recover"],
  },
  {
    id: "interactive-rebase",
    title: "Interactive rebase and squash",
    summary: "Reorder, combine or edit your unpublished commits.",
    inAmble:
      "Interactive rebase runs in the workspace terminal and its editor, not in a built-in GitHub page editor.",
    steps: [
      "Choose the correct base and keep a backup branch pointing at your current tip.",
      "Start interactive rebase. In its todo editor, keep pick, use reword to change a message, or squash/fixup to combine with the preceding commit.",
      "Save the todo, resolve any conflicts and inspect the resulting diff and history. Abort while the rebase is in progress if needed.",
    ],
    commands: [
      "git branch backup/before-rebase",
      "git rebase -i origin/main",
      "# Continue after resolving a stop, or cancel:",
      "git rebase --continue",
      "git rebase --abort",
    ],
    caution:
      "Fetch and inspect origin/main before using it as the base. Todo order matters; dropping a line can remove a commit. Rewriting published commits requires team coordination. The backup name must be unused.",
    manual: "git-rebase",
    related: ["rebase", "recover", "reset"],
  },
  {
    id: "conflicts",
    title: "Resolve conflicts",
    summary: "Choose the intended result when Git cannot combine edits automatically.",
    inAmble:
      "Use Files and Changes to inspect and edit exact conflict versions, retaining their existing reload/overwrite guards. Changes lists conflicts with Open to resolve and Mark resolved. Mark resolved stages the edited file; it does not combine versions for you. Its operation banner offers Continue or a guarded Abort for merge, rebase, cherry-pick and revert.",
    steps: [
      "Run git status to identify the operation and unresolved paths.",
      "Review both versions, edit the intended combined result and remove conflict markers. Handle delete/modify and binary conflicts deliberately.",
      "Stage each resolved path, then continue the operation named by git status. Test the result before pushing.",
    ],
    commands: [
      "git status",
      "git diff --name-only --diff-filter=U",
      "git add path/to/resolved-file",
      "# Choose only the matching operation:",
      "git merge --continue",
      "git rebase --continue",
      "git cherry-pick --continue",
    ],
    caution:
      "Ours and theirs can be surprising during rebase, where the rebased side changes perspective. Inspect the exact versions instead of choosing a label blindly. Marking a file resolved does not prove the combined code works.",
    manual: "git-merge",
    related: ["merge", "rebase", "cherry-pick"],
  },
  {
    id: "stash",
    title: "Stash unfinished changes",
    summary: "Temporarily set edits aside and restore them later.",
    inAmble:
      "Branch switching retains the existing stash/restore confirmation flow. On supporting hosts, Git tools > Stashes lists saved entries and offers Stash changes, Apply, guarded Pop and guarded Drop. Operations bind both the index and exact stash commit; stale entries are rejected.",
    steps: [
      "Review what will be saved; use -u when untracked files should be included.",
      "Give the stash a useful message, then switch or update your branch.",
      "Inspect the entry and apply it. Once you have verified the restored work, you can drop the saved entry.",
    ],
    commands: [
      'git stash push -u -m "Work in progress"',
      "git stash list",
      "git stash show -p 'stash@{0}'",
      "git stash apply 'stash@{0}'",
    ],
    caution:
      "apply keeps the entry; pop removes it after a successful application. Restoring may conflict. -u excludes ignored files, and a stash is not a durable backup. Shell quoting protects the braces in stash references.",
    manual: "git-stash",
    related: ["branches", "conflicts"],
  },
  {
    id: "cherry-pick",
    title: "Cherry-pick a commit",
    summary: "Copy one commit's change onto your current branch.",
    inAmble:
      "On supporting hosts, inspect a commit in History, open Commit actions and choose Cherry-pick. The sheet targets the current branch. For a merge commit, select its mainline parent and review the effect. Conflicts use the Git tools Continue/Abort banner.",
    steps: [
      "Start with a clean working tree on the receiving branch.",
      "Inspect the selected commit and cherry-pick its SHA.",
      "Resolve conflicts and continue, or abort the operation. Review for missing dependencies on other commits.",
    ],
    commands: [
      "git show COMMIT",
      "git cherry-pick COMMIT",
      "# For a stopped cherry-pick, choose one:",
      "git cherry-pick --continue",
      "git cherry-pick --abort",
    ],
    caution:
      "Cherry-pick creates a new commit identity. Picking a merge commit requires additional mainline reasoning; these examples are for a normal commit. Continue only after staging resolved paths.",
    manual: "git-cherry-pick",
    related: ["history", "conflicts", "revert"],
  },
  {
    id: "revert",
    title: "Undo with a revert",
    summary: "Add a new commit that reverses an earlier change.",
    inAmble:
      "On supporting hosts, inspect the target in History, open Commit actions and choose Revert. Review its effect before creating a reversing commit. Merge commits require a mainline parent. Conflicts use the Git tools Continue/Abort banner.",
    steps: [
      "Choose the exact commit and review the change it introduced.",
      "Start from a clean working tree, then run git revert with that SHA.",
      "Resolve any conflicts, inspect and test the reversing change, then share the new commit normally.",
    ],
    commands: [
      "git show COMMIT",
      "git revert COMMIT",
      "# For a stopped revert, choose one:",
      "git revert --continue",
      "git revert --abort",
    ],
    caution:
      "Revert preserves published history and is often suitable for shared branches. It may conflict. Reverting a merge needs a mainline parent and has consequences for future merges; consult the manual before doing that.",
    manual: "git-revert",
    related: ["reset", "history", "conflicts"],
  },
  {
    id: "reset",
    title: "Reset versus revert",
    summary: "Move a branch pointer or unstage a path with care.",
    inAmble:
      "On supporting hosts, History > Commit actions > Reset current branch to here offers soft, mixed and hard reset with explicit effects. Hard reset requires acknowledgement before discarding tracked edits. Changes > Unstage preserves working changes. Prefer revert for already shared commits.",
    steps: [
      "To unstage a path while preserving its edits, use git restore --staged.",
      "To undo only your latest unpublished commit while keeping its changes staged, inspect it, keep a backup branch and use a soft reset.",
      "Review git status afterward before creating a replacement commit.",
    ],
    commands: [
      "git restore --staged -- path/to/file",
      "# Alternative: undo the latest unpublished commit:",
      "git branch backup/before-reset",
      "git reset --soft HEAD~1",
    ],
    caution:
      "These examples are separate choices. HEAD~1 requires a parent commit. --mixed also unstages changes; --hard can discard tracked working-tree edits and obstructing untracked paths. Reflog is not a guarantee of recovering uncommitted files. Do not reset shared history casually.",
    manual: "git-reset",
    related: ["revert", "recover", "commits"],
  },
  {
    id: "recover",
    title: "Recover with reflog",
    summary: "Find an earlier local branch tip without immediately rewriting anything.",
    inAmble:
      "On supporting hosts, Git tools > More > Recovery shows up to 100 local reflog entries. Create branch here opens a reviewed recovery-branch form at the exact commit without resetting the current branch or changing files. Older entries may require the terminal.",
    steps: [
      "Stop making history changes and inspect the local reflog.",
      "Review the candidate SHA with git show.",
      "Create a new recovery branch at the verified SHA. Compare it with your current work before deciding what to restore.",
    ],
    commands: [
      "git reflog --date=local",
      "git show RECOVERY_SHA",
      "git branch recovery/example RECOVERY_SHA",
    ],
    caution:
      "Use an unused recovery branch name. Reflogs are local and expire; garbage collection can remove unreachable commits. They do not reliably recover uncommitted or untracked files. Avoid a hard reset as the first recovery step.",
    manual: "git-reflog",
    related: ["reset", "rebase", "history"],
  },
  {
    id: "tags",
    title: "Tag a version",
    summary: "Give an exact commit a release name.",
    inAmble:
      "On supporting hosts, Git tools > More > Tags lists local tags and offers New tag with an optional commit and annotation, plus guarded deletion. History's Commit actions can seed a tag at a selected SHA. Pushing tags remains a terminal workflow. Creating a Git tag does not publish an Amble release, deploy an app or upload a store build.",
    steps: [
      "Verify the commit you want to name and choose an unused tag.",
      "Create an annotated tag with a useful message.",
      "Push that specific tag only when you intend to share it.",
    ],
    commands: [
      "git tag --list",
      'git tag -a vX.Y.Z COMMIT -m "Release description"',
      "git push origin vX.Y.Z",
    ],
    caution:
      "Replace the example tag and COMMIT deliberately. Tags do not move with a branch. Renaming or deleting a published tag requires coordination and can affect automation.",
    manual: "git-tag",
    related: ["history", "sync"],
  },
  {
    id: "pull-requests",
    title: "Pull requests and merge requests",
    summary: "Review and integrate work through the project's forge.",
    inAmble:
      "The Pull request or Merge request destination keeps the existing timeline, checks, setup states and actions. Git actions offers create/view/merge choices only when supported and allowed by the owning host and forge.",
    steps: [
      "Review and commit your work, then push the branch.",
      "Use the available create or view action and confirm the receiving base branch.",
      "Review checks and discussion. Choose an offered merge method deliberately and follow the existing confirmation flow.",
    ],
    commands: ["git status", "git push"],
    caution:
      "A passing local test is not forge approval. Merge commits preserve branch history; squash combines the changes; rebase and merge replays commits according to forge behavior. Availability and permissions differ by repository and host. This help grants no access.",
    manual: "git-merge",
    related: ["merge-or-rebase", "sync", "commits"],
  },
  {
    id: "worktrees",
    title: "Work in separate worktrees",
    summary: "Use separate folders for simultaneous branches.",
    inAmble:
      "Worktrees lists registered workspaces for this project on the selected computer, with the current workspace first. Open a row or use the existing New flow. Archived/archiving workspaces and other projects are excluded; external Git worktrees are not listed here.",
    steps: [
      "Use New for an Amble-managed checkout and its normal registration.",
      "Switch between registered workspaces without abandoning their drafts or running work.",
      "Use the terminal to inspect external worktrees; they do not automatically become registered Amble workspaces.",
    ],
    commands: [
      "git worktree list",
      "# Optional external worktree, using an unused path and branch:",
      "git worktree add -b feature/parallel ../parallel-work main",
    ],
    caution:
      "Worktrees share Git objects and refs but have separate working directories and indexes. Git normally prevents the same branch being checked out twice. Review unfinished work before removal; never force removal merely to clear an error.",
    manual: "git-worktree",
    related: ["branches", "stash"],
  },
  {
    id: "glossary",
    title: "Git terms at a glance",
    summary: "Working tree, index, HEAD, upstream and other names.",
    inAmble:
      "Repository and Current branch identify your scope. Uncommitted changes refers to the working tree; Ahead/behind refers to the configured upstream. History's Ahead of base uses the workspace's base classification.",
    steps: [
      "Working tree: files you can edit. Index or staging area: the next commit's prepared snapshot.",
      "Commit: a recorded snapshot with a parent history. SHA: its object identifier. HEAD: the current checked-out commit, usually via a branch.",
      "Remote: a named other repository. Upstream: the branch used for tracking and default synchronization. Base: the branch your workspace or pull request compares against.",
    ],
    commands: ["git status", "git branch -vv", "git remote -v"],
    caution:
      "Remote addresses can contain sensitive information; inspect locally and redact before sharing. Upstream and base are not necessarily the same branch.",
    manual: "gitglossary",
    related: ["start", "sync", "merge-or-rebase"],
  },
];

export function searchGitHelp(query: string): readonly GitHelpTopic[] {
  const words = query.toLowerCase().trim().split(/\s+/u).filter(Boolean);
  return GIT_HELP_TOPICS.filter((topic) => {
    const text = [
      topic.title,
      topic.summary,
      topic.inAmble,
      ...topic.steps,
      ...topic.commands,
      topic.caution,
    ]
      .join(" ")
      .toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

export function gitHelpManualUrl(topic: GitHelpTopic): string {
  return `https://git-scm.com/docs/${topic.manual}`;
}
