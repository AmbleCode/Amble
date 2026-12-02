/** Static family copy only; lifecycle, drafts and confirmation stay in their existing owners. */
const deletion = {
  cleanup: {
    submit: "Clean up merged remote branch",
    effect:
      "Delete {{ref}} ({{oid}}), merged into {{baseRef}} ({{baseOid}}), from remote {{remote}}, destination {{destination}}, under unprotected policy {{revision}}. The base branch, local branches and files are preserved.",
    testId: "git-remote-cleanup",
    title: "Merged remote branch cleanup",
    help: "Select one branch and a base on the same remote. Cleanup requires an explicit unprotected decision and locally available commits proving the branch merged into that base.",
    retry: "Inspect the branch and base again before another cleanup.",
    inspect: "Inspect merged remote branch",
    review: "Review remote branch cleanup",
  },
  tag: {
    submit: "Delete remote tag",
    effect:
      "Delete {{ref}} ({{oid}}) from remote {{remote}}, destination {{destination}}, under unprotected policy {{revision}}. This removes only the selected remote tag. Local tags and files are preserved.",
    testId: "git-remote-tag-deletion",
    title: "Remote tag deletion",
    help: "Only an explicitly unprotected tag on this exact remote destination can be deleted.",
    retry: "Inspect this remote tag again before another deletion.",
    inspect: "Inspect remote tag deletion",
    review: "Review remote tag deletion",
  },
  branch: {
    submit: "Delete remote branch",
    effect:
      "Delete {{ref}} ({{oid}}) from remote {{remote}}, destination {{destination}}, under unprotected policy {{revision}}. This removes only the remote branch. Local branches and files are preserved.",
    testId: "git-remote-deletion",
    title: "Remote branch deletion",
    help: "Only an explicitly unprotected branch on this exact remote destination can be deleted.",
    retry: "Inspect this remote branch again before another deletion.",
    inspect: "Inspect remote branch deletion",
    review: "Review remote branch deletion",
  },
} as const;
const protection = {
  tag: {
    testId: "git-remote-tag-protection",
    submit: "Save remote tag protection",
    effect:
      "Mark {{ref}} ({{oid}}) on remote {{remote}}, destination {{destination}}, as {{status}}. This changes tag protection for this destination only and preserves the remote tag.",
    operationKind: "remoteTagProtectionSet",
    title: "Remote tag protection",
    help: "Tag decisions apply to this remote destination and full tag ref. Branch decisions grant no tag authority.",
    refLabel: "Full tag ref",
    refHint: "For example, refs/tags/v1.0.0",
    retry: "Inspect this remote tag again before another protection change.",
  },
  branch: {
    testId: "git-remote-protection",
    submit: "Save remote protection",
    effect:
      "Mark {{ref}} ({{oid}}) on remote {{remote}}, destination {{destination}}, as {{status}}. This changes protection for this destination only and preserves the remote branch.",
    operationKind: "remoteProtectionSet",
    title: "Remote branch protection",
    help: "Decisions apply to this remote destination and full branch ref. Local branch decisions grant no remote authority.",
    refLabel: "Full remote branch ref",
    refHint: "For example, refs/heads/topic",
    retry: "Inspect this remote again before another protection change.",
  },
} as const;
export function remoteDeletionPresentation(cleanup: boolean, tag: boolean) {
  if (cleanup) return deletion.cleanup;
  return tag ? deletion.tag : deletion.branch;
}
export function remoteProtectionPresentation(tag: boolean) {
  return tag ? protection.tag : protection.branch;
}
