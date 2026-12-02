<p align="center">
  <img src="app/packages/app/assets/images/amble-symbol.png" alt="Amble" width="96" height="96">
</p>

# Amble

**Run coding agents and your projects on a computer you own, and reach them from any paired device.**

Amble (formerly Lyre) has a host daemon that starts and manages agent sessions on your computer, and
clients that talk to it: a desktop app, a phone, tablet and web app, and a command-line tool. Your
projects stay on your computer. You choose how a client connects.

This repository holds the Amble application. You can fork it, contribute to it or suggest where it
should go (see [Community and support](#community-and-support)).

## Features

Features differ between platforms. Some need extra tools, accounts or a hosted service.

- **Agents on your computer.** Claude Code, Codex, GitHub Copilot, OpenCode, Pi, Antigravity and
  Muse Code. You install each agent and sign in to it yourself; Amble includes no model access.
  See [providers](app/docs/providers.md) and [custom providers](app/docs/custom-providers.md).
- **Projects.** Your most recent project first, with the computer it lives on, search and filters.
- **Activity.** What needs your input, what is ready to review and what is working.
- **Workspace.** The conversation beside files, Git changes, terminals and an interactive preview of
  the app you are working on, with a Publish tab for building and releasing it.
- **Bots.** Specialist Bots for background work, grouped in projects, that you can hand tasks to.
- **Remote Desktop.** View and control a paired computer's desktop.
- **Several accounts and keys per provider,** with ordered fallback and automatic switching.
- **Schedules.** Start an agent on a schedule, with exact time zones.
- **Share an app.** Invite a person to use one app of yours, without access to your agents, source
  or terminals.
- **Extensions and plugins.** Design and Video Editor are bundled; other add-ons install on demand.
  See [plugins](app/docs/plugins.md).
- **Permissions.** Owner and Viewer roles, checked on the host. See
  [permissions](app/docs/permissions.md).

Agents, plugins, extensions and project scripts run code on your computer. Read
[SECURITY.md](SECURITY.md) before you expose a daemon to a network or install code you did not
write.

## How it works

```
 desktop app ──┐
 phone, tablet ├── direct (same computer, local network, a network you set up)
 and web app   │   or through a relay, encrypted end to end ──►  host daemon ──►  agents,
 CLI ──────────┘                                                 (your computer)  projects, files
```

The host daemon owns agents, projects, files, terminals and permissions. Clients show what the
daemon reports and send it requests. A relay only forwards encrypted traffic. More in
[architecture](app/docs/architecture.md) and [connected hosts](app/docs/connected-hosts.md).

| Piece                                                   | Where it lives                                         |
| ------------------------------------------------------- | ------------------------------------------------------ |
| Host daemon: agents, projects, connections, permissions | `app/packages/server`                                  |
| App for web, iOS, Android and the desktop window        | `app/packages/app`                                     |
| Desktop shell (Electron)                                | `app/packages/desktop`                                 |
| Command-line client                                     | `app/packages/cli`                                     |
| Shared wire contract between all of them                | `app/packages/protocol`                                |
| Client library for the daemon                           | `app/packages/client`                                  |
| Relay client and encryption                             | `app/packages/relay`                                   |
| Extensions, built-in plugins and examples               | `app/extensions`, `app/plugins`, `app/plugin-examples` |
| Development and design documentation                    | `app/docs`                                             |
| Third-party notices and licence texts                   | `legal`, `LICENSES`                                    |
| Build, packaging and licence check scripts              | `scripts`                                              |

### Not in this repository

- The relay service. The client and encryption library that the apps use to talk through a relay
  is included in `app/packages/relay`.
- Amble Cloud (hosted computers) and the services behind accounts, subscriptions, billing and
  hosted voice.
- The website.
- Signing keys, store listings and the release pipelines for official builds.

Building from source grants no access to a hosted service and no paid plan. Hosted services have
their own terms.

Some defaults in the source point at services run for Amble, including the relay
(`relay.amblecode.com`) and the web app (`app.amblecode.com`). Until Amble has its own plugin
suite, the default plugin registry is one run by a third party (`plugins.paseo.sh`); you can
configure another. To run a daemon without a relay, set
`PASEO_RELAY_ENABLED=false`, or set `daemon.relay.enabled` to `false` in the daemon's
`config.json`. Some environment variables, package names and file names keep earlier names so that
existing installations keep working.

## Getting started

You need Git, Node.js 24.19.0 (see `.nvmrc`; the root manifest accepts 22.13.0 or later) and npm 11.

```sh
git clone https://github.com/AmbleCode/Amble.git
cd Amble
npm run install:app
cd app
npm run build:server
npm run build:app-deps
```

Then start a development daemon and the web client.

On macOS and Linux, in two terminals inside `app/`:

```sh
npm run dev:server   # daemon on 127.0.0.1:6768
npm run dev:app      # web and Expo client on http://localhost:8081
```

On Windows, one command inside `app\` starts both:

```powershell
npm run dev:win
```

[CONTRIBUTING.md](CONTRIBUTING.md) covers the desktop app, mobile builds, tests and platform
prerequisites.

## Documentation

- [Contributing](CONTRIBUTING.md): setup, ports, builds, tests, where code goes, pull requests.
- [Architecture](app/docs/architecture.md), [data model](app/docs/data-model.md),
  [protocol compatibility](app/docs/protocol-compatibility.md) and the rest of [`app/docs`](app/docs).
- [Providers](app/docs/providers.md), [plugins](app/docs/plugins.md),
  [permissions](app/docs/permissions.md).
- [Security policy](SECURITY.md).

Some documents in `app/docs` still use an earlier name for the project.

## Community and support

| For                                              | Go to                                                                        |
| ------------------------------------------------ | ---------------------------------------------------------------------------- |
| A bug                                            | [GitHub Issues](https://github.com/AmbleCode/Amble/issues/new/choose)        |
| An idea, a question or the direction of Amble    | [GitHub Discussions](https://github.com/AmbleCode/Amble/discussions)         |
| Chat with people using and building Amble        | [Discord](https://discord.gg/2DvqFBDa2V)                                     |
| An account, plan or hosted service               | [support@lyrestudio.net](mailto:support@lyrestudio.net)                      |
| A security problem (never a public issue)        | [SECURITY.md](SECURITY.md)                                                   |
| Sending a change                                 | [CONTRIBUTING.md](CONTRIBUTING.md) and [Code of Conduct](CODE_OF_CONDUCT.md) |

More in [SUPPORT.md](SUPPORT.md). Community help is given when people have time; there is no
guaranteed response time.

## Licence

Copyright 2026 The Amble Authors.

Licensed under the [Apache License, Version 2.0](LICENSE). See [NOTICE](NOTICE). Amble is based on
[Paseo](https://github.com/getpaseo/paseo) (Apache-2.0, Copyright Mohamed Boudra). Its licence is in
[app/LICENSE](app/LICENSE) and the files Amble changed are listed in
[app/MODIFICATIONS.md](app/MODIFICATIONS.md). [legal/third-party-notices.txt](legal/third-party-notices.txt)
and the licence files beside third-party code apply to the components they cover, which keep their
own licences. Some dependencies are not open source, so a built application is not wholly open
source.

The Apache License does not grant rights to the Amble name or logos. See
[TRADEMARKS.md](TRADEMARKS.md).
