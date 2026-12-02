# Local build publishing

This feature builds a saved, owner-approved recipe from the current workspace
files and serves a checked release from host-private storage. It is independent
of development preview and agent lifecycles. It does not install dependencies,
create a worktree, publish a public website or upload to an app store.

## Checked build export

The v0.1.7 cloud source increment uses `withBuildRelease` for a callback-scoped
read of a specific static or server release. The caller supplies live publishing
authorization. The manager pins the release for the callback, checks project
scope and authorization around reads, and verifies captured file sizes/hashes
through the filesystem gateway. Consumers receive metadata and named file bytes,
never filesystem paths, start commands or runtime-created data. Changed output,
links, downloadable installers and closed callbacks deny access. This interface
does not create cloud accounts, transfer files or alter local serving lifecycle.

## Ownership

Import `index.ts`. `createLocalPublishManager` receives the existing project and
workspace registries, automation authorization, logger and optional clock,
scheduler, storage and limits. Bootstrap owns initialization and disposal; the
manager owns its timers, subprocesses, loopback listeners and release storage.
Session owns `publish.manage` admission. Private preview remains the viewer
authorization and transport owner.

The reserved target is `amble-local-publish:<appId>` inside the existing
workspace/script target identity. Unknown or retired reserved IDs must fail
closed. They must never fall through to development startup. A target change
notification retires sessions when its runtime changes; a failed candidate does
not disturb the working release.

## Recipes and lifecycle

- `static` serves website files with GET/HEAD, MIME types, ETags and optional
  document-only SPA fallback. Package files are excluded from ordinary HTTP.
- `server` starts a self-contained release from its snapshot directory, injects
  production loopback host/port environment and requires a successful local HTTP
  health probe before promotion. Project code remains trusted local code.
- `files` serves an information page. Artifact bytes require separate explicit
  download authority through the private preview boundary.

Commands are structured executable/argument arrays without a shell. Suggestions
read metadata only and do not execute project configuration. The owner approves
the output directory and commands; automatic execution cannot be enabled by a
project file. Server snapshots must include their required runtime files.

A successful candidate is persisted before replacing the current runtime.
Failures leave the last good release serving. History contains up to five
successful releases; `lastBuild` contains the latest attempt. Rollback starts the
selected release using that release's saved recipe.

Automatic builds default to manual. Explicit intervals are 5 to 10,080 minutes
of elapsed host time. The host runs one build at a time, coalesces due intervals
and returns the current run for a duplicate build of the same app. Another manual
build receives `LOCAL_PUBLISH_BUSY`. Stop stops serving, aborts the candidate and
pauses automation. Start serves the retained release; saving interval settings
explicitly resumes automation. Viewer opens never build or undo Stop.

## Scope, storage and downloads

Configuration is revision checked and bound to the approved canonical workspace
directory and project. Archive, removal, retargeting and authorization withdrawal
fence pending operations. Retired app IDs cannot inherit older sharing grants.
Artifact capture uses the existing filesystem gateway and rejects escaped roots,
links/junctions, private credential paths, special files and changing output.

Default limits live in `types.ts`: eight apps per workspace, 32 per host, 20,000
files per release, 1 GiB per release and 4 GiB retained storage. Ordinary files
are limited to 64 MiB; downloadable package files may be up to 512 MiB. Download
descriptors are bounded to 256 files and chunks to 32 KiB. File identities and
captured hashes are checked on reads. No filesystem path or listener port appears
in the management DTOs.

Runtime-written server data is retained. Reaching capacity reports a diagnostic;
the manager does not silently delete server data. Storage is under
`<paseoHome>/local-publish-v1`, separate from project source.

## Verification

`service.test.ts` uses disposable projects, real static HTTP, production server
processes and package bytes. The source implementation record tracks exact
checks, denial coverage and qualification limits:
[implementation record](../../../../../../docs/implementation/local-build-publishing-20261001.md).
These fixtures do not establish installed desktop, physical-device, mixed-release
or off-network delivery acceptance.

## Exact saved builds for viewers

The reserved `amble-local-publish:<appId>@<releaseId>` selects an exact retained
snapshot. `fixed-runtimes.ts` owns its bounded listener slots, cancellation and
disposal through the same approved `startReleaseRuntime` implementation. It never
changes the current release or executes a build. Stop and scope retirement close
both moving and exact listeners. A durable viewer choice protects its release
through the injected `isReleasePinned` predicate; bootstrap restores that choice
after ordinary initialization. Files-only packages are excluded. Exact listeners
have a 32-slot host limit. The optional version catalog describes only saved
snapshots on this computer. See the viewer selection record for follow-up evidence.
