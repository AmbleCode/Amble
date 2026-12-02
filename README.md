# Amble

Amble (formerly Lyre) runs coding agents and your projects on a computer you own, and lets you
work with them from that computer or from a paired phone, tablet or browser.

This repository holds the Amble application: the host daemon, the desktop, mobile and web clients,
the command-line tool, the shared protocol and the extensions.

## What it does

- **Host.** A daemon on your computer starts and manages agent sessions: Claude Code, Codex,
  GitHub Copilot, OpenCode, Pi, Antigravity and Muse Code. You install each agent and sign in to
  it yourself. Amble does not include model access.
- **Clients.** An Electron desktop app for Windows, macOS and Linux, an Expo app for iOS, Android
  and the web, and a command-line client.
- **Workspace.** Conversations beside files, Git changes, terminals and previews of the app you are
  working on.
- **Connections.** Clients connect to the daemon directly (same computer, local network, or a
  network you set up) or through a relay.
- **Extensions.** Plugins and add-ons for the app and the host.

Features differ between platforms. Some need extra tools, accounts or a hosted service.

Agents, plugins, extensions and project scripts run code on your computer. Read
[SECURITY.md](SECURITY.md) before you expose a daemon to a network or install code you did not
write.

## Not in this repository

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

## Build from source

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

## Repository layout

| Path                                                   | Contents                                                   |
| ------------------------------------------------------ | ---------------------------------------------------------- |
| `app/packages/server`                                  | Host daemon: agents, projects, connections and permissions |
| `app/packages/app`                                     | Expo client for web, iOS, Android and the desktop window   |
| `app/packages/desktop`                                 | Electron desktop shell                                     |
| `app/packages/cli`                                     | Command-line client                                        |
| `app/packages/protocol`                                | Shared wire contract                                       |
| `app/packages/client`                                  | Client library for the daemon                              |
| `app/packages/relay`                                   | Encrypted channel used over a relay                        |
| `app/extensions`, `app/plugins`, `app/plugin-examples` | Extensions, built-in plugins and examples                  |
| `app/docs`                                             | Development and design documentation                       |
| `legal`, `LICENSES`                                    | Third-party notices and licence texts                      |
| `scripts`                                              | Build, packaging and licence check scripts                 |

## Contributing, support and security

- [Contributing](CONTRIBUTING.md) and [Code of Conduct](CODE_OF_CONDUCT.md)
- [Getting help](SUPPORT.md)
- [Reporting a vulnerability](SECURITY.md). Do not open a public issue for one.

## Licence

Copyright 2026 The Amble Authors.

Licensed under the [Apache License, Version 2.0](LICENSE). See [NOTICE](NOTICE). `app/LICENSE`,
[legal/third-party-notices.txt](legal/third-party-notices.txt) and the licence files beside
third-party code apply to the components they cover, which keep their own licences. Some
dependencies are not open source, so a built application is not wholly open source.

The Apache License does not grant rights to the Amble name or logos. See
[TRADEMARKS.md](TRADEMARKS.md).
