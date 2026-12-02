# DeepSeek Harness provider (optional preview)

This server-only Amble (formerly Amble) plugin registers DeepSeek Harness through `runAcpProvider`.
Use an Amble host containing the resume-only ACP fix from this integration. The manifest's
`>=0.10.0` foundation range is not evidence that a different host includes that fix.
The example is not builtin, automatically installed or enabled.

## Prepare the launcher

The inspected upstream source is
[`4b399c39a6d1479cd84ca591b4d7c88e24d38a96`](https://github.com/deepseek-ai/deepseek-harness/tree/4b399c39a6d1479cd84ca591b4d7c88e24d38a96)
(tag `dsh-v0.2.3-alpha.2`), reviewed 2026-11-24. Upstream publishes only prereleases: this is
the newest (npm `alpha`), chosen at the owner's request over `0.2.2-rc.5` (`latest`). Its Node
requirement is `^24.22.3 || >=26.13.1`; upgrade the host's Node before use (the previously pinned
`0.2.0-rc.2` accepted `^22.19.0 || >=24.0.0`). The published package pin is
`@deepseek-ai/dsh@0.2.3-alpha.2`; the source revision and npm artifact are separate inputs.
Review upstream setup and its safety notice first.

Install into a dedicated directory on the host, rather than running unpinned `npx`:

```sh
npm install --prefix /absolute/path/to/dsh-runtime --ignore-scripts --save-exact @deepseek-ai/dsh@0.2.3-alpha.2
```

Set `LYRE_DSH_ENTRYPOINT` in the environment of the process that starts the Amble host
to `/absolute/path/to/dsh-runtime/node_modules/@deepseek-ai/dsh/lib/bin.js`, then restart
that development host. On Windows use an absolute Windows path. A terminal assignment
does not change an already-running desktop application's environment. The launcher uses
`[process.execPath, entrypoint, "--profile", "acp"]`, avoiding npm `.cmd` shell shims.
It refuses a missing or relative entrypoint. If the artifact needs preparation, follow
upstream's pinned setup deliberately; this plugin never runs install or preparation commands.

Configure the upstream provider/model on that host using the
[Harness guide](https://github.com/deepseek-ai/deepseek-harness). Credentials belong to
Harness's host configuration, not plugin source, client bundles, examples or logs.

## Licence and upstream safety notice

DeepSeek Harness is MIT licensed, Copyright (c) 2026 DeepSeek; the upstream `LICENSE` and
`SAFETY.md` are unchanged between the previously inspected `639ed015` and the pinned
`4b399c39a6d1` (`0.2.3-alpha.2`), and the npm package declares MIT. No upstream code is copied
into this plugin. Upstream's
[SAFETY.md](https://github.com/deepseek-ai/deepseek-harness/blob/4b399c39a6d1479cd84ca591b4d7c88e24d38a96/SAFETY.md)
states Harness is experimental developer-preview software, has had no security audit and must not
be treated as secure or production-ready. It can run model-generated code and commands, load
third-party plugins and reach the network, processes, credentials and files it is given; sandboxing
and approval prompts reduce risk but do not guarantee isolation. Use least privilege, prefer a
disposable VM, container or dedicated environment, keep backups and review plugins and commands.
Amble adds no isolation of its own for this provider.

The `dsh --profile acp` entry and `lib/bin.js` bin are unchanged. On 2026-11-24 the real
`0.2.3-alpha.2` package, installed with `--ignore-scripts` into an empty directory outside
the repository, answered ACP `initialize` advertising `resume`, `close` and `list` session
capabilities, no `loadSession`, and HTTP-only MCP; `session/new` attempted the supplied MCP
server. Credentials and inference remain unverified.

## Validate and install

From an Amble checkout, using the CLI supplied with the updated host:

```sh
amble-foundation plugin check app/plugin-examples/deepseek-harness --json
amble-foundation plugin install /absolute/path/to/AmbleCode/app/plugin-examples/deepseek-harness
amble-foundation plugin ls
amble-foundation plugin logs deepseek-harness-example
```

Choose the target host explicitly. Review source and configured plugins before enabling
**Enable plugins** in its Plugins settings. Plugins are trusted, unsandboxed code.
After launcher setup, create an agent with **DeepSeek Harness (preview)** and test a
harmless prompt, permission denial, cancellation and restart/resume in an approved
disposable project before depending on it. Changes use the existing plugin reload flow.

## Verified behavior and limits

Local tests cover registration/launcher validation and real SDK protocol fixtures for
load preference, resume-only persistence, original identity/cwd/MCP/model propagation,
failure without replacement, resumed-session isolation, cancellation and cleanup.
SDK typechecking and the example's nonexecuting static check pass.

Harness initialization over ACP was probed against the real pinned package (see above);
credentials, session resume with a real model and inference are **not verified**.

At the inspected revision, Harness resumes sessions without transcript replay and does
not support session load or forks. Amble keeps its core-owned history independently.
Do not infer universal MCP transport or image support from the example: use capabilities
advertised by the exact running provider. Upstream is a rapidly changing developer preview.
