# Project application launch admission

Public entry: `index.ts` exports `resolveProjectToolDocument`. Session injects live
Owner admission, registered project/workspace lookup and the existing Explorer
gateway. The feature owns no registry, process, capture or provider runtime.

Updated 2026-10-15 for explicit application-only registration. Scoped follow-up
checks pass; the [independent selection review](../../../../../../plans/project-tools/reviews/implementation-selection.md)
is Accepted with zero findings. Earlier results retain their input scope.

Resolve only a registered nonarchived project and, when supplied, its active
matching workspace. Use the workspace directory for the selected worktree. An
omitted relative file selects that directory. The filesystem gateway supplies
canonical contained file/directory identity; Desktop independently rechecks it.
Recheck the project, workspace and authority after resolution before returning a
host-only launch document. The existing stream control plane retains exact-source
control admission, capability checks and grant revalidation around dispatch.

The same public entry exports `projectToolConfigForRecipient`. Session composes
it at the current-recipient delivery boundary for config read/write responses
and changed-config pushes. Only current Owners receive saved launch arguments;
projection never mutates the host's configuration. Session integration tests
cover Owner/read-only reads, pushes, and privilege withdrawal.

`resolve.test.ts` covers real gateway file/folder resolution, current worktree,
authorization ordering, sibling/archived scopes, traversal, external junctions,
late revocation and replacement. No test launches an external application or
establishes physical capture/input acceptance.

`registerProjectToolApp` and `supportsProjectToolRegistration` are exported for
the installed-app follow-up. Registration accepts a current host catalog handle
and active project ID, derives a supported profile through the shared classifier,
and synchronously reads/patches the existing config after async authority/project
rechecks. It reuses eligible profiles without expanding restricted assignments.
Optional `applicationOnly: true` explicitly bypasses profile classification for a
catalog target that still passes absolute Windows `.exe` or macOS `.app`
validation. It saves no `projectTool`, launch profile or guessed document arguments.
Without the flag, unknown identities retain the existing rejection. The host
resolves its own catalog entry; clients never supply an executable or argv.
New entries use only `projectIds: [input.projectId]`, retaining unrelated config and
other projects' assignments.
The response contains the actual opaque saved source ID, including legacy IDs;
registration never launches or starts a viewer. `register.test.ts` covers
concurrent duplicate registration, retained config, current authority, project
changes, unavailable/unknown apps and source capacity. Follow-up cases cover
explicit application-only saves, default unknown-app denial, invalid-target denial,
duplicate reuse and another project's retained assignment. Session tests verify
the Owner boundary and capability-dependent admission. The follow-up passes 14
registration, 9 protocol, 4 selected SDK and 6 selected Session cases, plus final
Server types, architecture, style and source checks in the newest
[test ledger section](../../../../../../docs/releases/release-test-ledger.md).
These qualify the scoped source implementation; installed application/document/video,
physical-device and mixed-release acceptance remain unverified in the
[implementation record](../../../../../../docs/implementation/project-tools-20261015.md).
