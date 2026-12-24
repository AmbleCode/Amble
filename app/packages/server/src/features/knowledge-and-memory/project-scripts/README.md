# Project script discovery

Public entry: `features/knowledge-and-memory/project-scripts/index.ts` exposes
`discoverProjectScripts(root)` and `selectDefaultProjectScripts(catalog)`. The caller supplies an already authorized project
root. Discovery reads metadata through the existing file-explorer gateway; it
never runs a task runner, imports project code, expands remote includes, installs
dependencies or starts an app.

`utils/worktree.ts::readWorkspaceScriptConfig` combines these defaults with the
saved `amble.json` or `paseo.json` for script status and launch. Both the workspace Scripts menu
and `script list/start` use this same effective configuration. Discoveries refresh
at the next explicit list/snapshot or launch, including for projects added before this
feature. Root package scripts retain their names; nested scripts use names such
as `apps/web:dev`. Other task runners use names such as `make:dev` and `task:test`.

The daemon injects one `createScriptDefinitionSource` into workspace display
consumers. Passive workspace/script updates may reuse definitions for at most
500 ms, with 64 entries, 256 KiB per entry and 2 MiB total serialized bytes.
Large definitions still work through fresh reads. Successful project saves clear
reuse before responding; explicit reads replace it with current definitions.
Lifecycle, health, URLs and idle state are projected live. Execution and admission
never use passive definitions. No watcher or polling timer is added. See the
[host demand work record](../../../../../../docs/implementation/host-demand-work-20261015.md).

Catalogs of at most five scripts remain intact. Larger catalogs contribute up to
five defaults: root preview services and conventional dev/start/serve/run,
build/test/lint/typecheck/check/format names precede variants and nested tasks.
Unknown maintenance names do not fill unused slots. The full bounded catalog is
still available to project settings through the optional `scriptDiscovery` field
on the existing authorized config read response.

Saved entries take precedence, including an empty entry used to suppress a
discovered command. Discovery does not rewrite config or expose defaults as saved
editor drafts. Project settings shows the searchable, scrollable catalog alongside
saved scripts and in Add script. Selecting one creates an editable draft; only
the existing project Save writes it. Default entries are labeled and can be
customized there. Explicit saved entries are never subject to the five-default
limit. A saved service prevents inferred
preview services from replacing the person's existing app choice. The raw config
reader, revision checks, worktree setup/teardown and terminal hooks are unchanged.

Each discovery uses one bounded directory inventory per visited directory to skip
known-absent optional metadata. Inventories live only for that discovery: the next
list, snapshot or launch sees fresh files. A directory larger than the inventory
limit or an unavailable listing falls back to protected reads for unlisted names.
Existing files and link targets still pass through the same scoped read/type/byte checks. See the
[daemon stall investigation](../../../../../../docs/implementation/daemon-text-stalls-20261005.md).

A complete parent inventory also skips probes beneath absent directories. Files
and directory links listed by the parent still use protected reads; incomplete
or unavailable inventories retain the original fallback. Parent inference is
bounded to eight path components. The optimization lasts only for one discovery.
See the [host resource investigation](../../../../../../docs/implementation/host-resource-diagnosis-20261015.md).

## Sources

| Project metadata                                            | Linked command                                                                                                  |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `package.json` scripts                                      | Selected package manager's `run <name>`                                                                         |
| npm/Yarn/Bun workspaces and `pnpm-workspace.yaml`           | Each declared package's scripts, with the runner's directory option                                             |
| GNUmakefile, Makefile, makefile                             | Literal named targets through `make -f`                                                                         |
| justfile, Justfile, .justfile                               | Public recipes with no parameters, honoring platform attributes                                                 |
| Taskfile YAML                                               | Tasks with commands/dependencies, excluding internal tasks, required input variables and incompatible platforms |
| `deno.json`/`deno.jsonc`                                    | String and object-form tasks through `deno task`                                                                |
| `composer.json`                                             | Named Composer scripts, retaining Composer's own execution behavior                                             |
| Procfile.dev, otherwise Procfile                            | Named process command bodies                                                                                    |
| dev/start/serve/run launch files at root, scripts/ or bin/  | `.sh`, `.ps1`, `.py`, Windows `.cmd`/`.bat`, or a recognized interpreter shebang                                |
| `manage.py`; `go.mod` + `main.go`; Cargo.toml + src/main.rs | Django development server, `go run .`, `cargo run`                                                              |
| Compose YAML with declared services                         | `docker compose -f <file> up`                                                                                   |

Package-manager selection prefers a supported `packageManager` declaration, then
lockfile presence, then the containing workspace's manager, then npm. Large or
binary lockfiles need no content read. Nested commands use `--prefix`, `--dir` or
`--cwd`, so restarting a script does not accumulate relative `cd` operations.

Recognized web packages reuse app-preview's existing confidence and blocker gate
to expose a supervised preview service. Existing project commands remain
available separately. An inferred preview gets a distinct name if the project
already declares `preview`. Nested previews use the existing host port allocator
and `AMBLE_PORT`, avoiding duplicate framework-default ports. Other commands stay
ordinary scripts; their presence does not prove HTTP availability or grant app
sharing. The existing service launch, health checks, private viewer, stop controls
and execution diagnostics remain authoritative.

## Limits and authority

Discovery supports literal names and common `*`/`**` workspace patterns. It skips
unsafe shell argument names, generated/dependency trees and external links.
Dynamic Make/Just includes, imported Taskfiles, parameterized recipes and other
ecosystem formats need explicit configuration. Wildcard traversal visits at most
128 directories, four levels deep, and returns at most 64 packages. A directory
inventory examines at most 512 entries. Individual metadata reads are capped at
128 KiB, total content at 4 MiB and discovered commands at 512. Missing, malformed,
unreadable or oversized optional metadata is skipped; other sources still work.

Required runtimes, task runners and project dependencies must already be
available on the selected computer. Discovery does not check their installation
or promise that a command will succeed. Run failures use the existing terminal
and script diagnostics. App-only viewers receive no new script authority;
workspace permissions, approved-project checks, service-only restrictions and
automation locks stay at their existing host boundaries.

Primary format references: [Task schema](https://taskfile.dev/docs/reference/schema),
[Just private recipes](https://just.systems/man/en/private-recipes.html),
[Deno tasks](https://docs.deno.com/runtime/reference/cli/task/).
