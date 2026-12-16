<p align="center">
  <a href="https://amblecode.com" target="_blank">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset=".github/assets/banner-dark.png">
      <source media="(prefers-color-scheme: light)" srcset=".github/assets/banner-light.png">
      <img src=".github/assets/banner-light.png" alt="Amble: your agents and projects, wherever you are" width="100%">
    </picture>
  </a>
</p>

<p align="center">
  <b>The open-source ADE (agentic development environment) you can make your own.</b><br>
  Use your agents and projects no matter where you are.
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-Apache_2.0-3B3B3B?labelColor=1A1A1A" alt="License: Apache 2.0"></a>
  <a href="https://amblecode.com" target="_blank"><img src="https://img.shields.io/badge/Website-amblecode.com-3B3B3B?labelColor=1A1A1A" alt="Website"></a>
  <a href="https://discord.gg/2DvqFBDa2V" target="_blank"><img src="https://img.shields.io/badge/Discord-Join-3B3B3B?logo=discord&logoColor=white&labelColor=1A1A1A" alt="Discord"></a>
  <a href="https://github.com/AmbleCode/Amble/discussions"><img src="https://img.shields.io/badge/Discussions-Ask_or_suggest-3B3B3B?labelColor=1A1A1A" alt="Discussions"></a>
</p>

<p align="center">
  <a href="https://github.com/AmbleCode/amble-releases/releases/latest"><b>Download</b></a> ·
  <a href="#-features">Features</a> ·
  <a href="#-how-it-works">How it works</a> ·
  <a href="#-getting-started">Build from source</a> ·
  <a href="FAQ.md">FAQ</a> ·
  <a href="#-community-and-support">Community</a>
</p>

<p align="center">
  <img src=".github/assets/workspace-agent-preview.webp" alt="An Amble workspace: an agent changes a demo restaurant site and runs its tests, with the live app preview beside the conversation" width="100%">
</p>

## 🧭 Why Amble

### Your workstation and your workspace don't have to be the same machine

Run your agents on a dedicated computer and reach them from whatever you have with you. The
workstation does the heavy work. Your phone, tablet or laptop is a lightweight window into it.

<table>
  <tr>
    <th width="50%">🖥️ Your workstation</th>
    <th width="50%">📱 Wherever you are</th>
  </tr>
  <tr>
    <td valign="top">
      Runs the agents, builds, terminals and your app.<br>
      Holds your code, files and credentials.<br>
      Keeps working when you walk away or close your laptop.
    </td>
    <td valign="top">
      Start and follow tasks.<br>
      Answer questions and approve actions.<br>
      Review changes and try the running app.
    </td>
  </tr>
</table>

Amble is an open-source, maintained and fully customizable ADE, built to give you the flexibility to
use your agents and projects wherever you are:

- **Your computer, your projects.** Code, files and terminals stay on a machine you own.
- **Your agents.** Claude Code, Codex, GitHub Copilot, OpenCode and more, signed in with your own
  accounts and keys.
- **Your setup.** Add plugins and extensions, bring custom providers, or fork it and change anything.
- **Any device.** Desktop, phone, tablet, web and command line.

Your agent says it's done? Open the running app and check, from your desk or your phone.

The workstation needs to stay on. Away from your own network, you connect through a relay or a
network you set up; the hosted relay may need a paid plan.
- **Extensions and plugins.** Design and Video Editor are optional add-ons you install from Settings > Plugins (or the first-run Plugins step); they are not part of the installer. Other add-ons install the same way.
## ✨ Features

<table>
  <tr>
    <td width="38%" valign="middle">
      <h3>🔔 Know what needs you</h3>
      Activity sorts your agents into what needs your input, what is ready to review and what is
      still working.
    </td>
    <td width="62%">
      <img src=".github/assets/activity.webp" alt="The Activity page: one agent needs input, one is ready to review and one is working" width="100%">
    </td>
  </tr>
  <tr>
    <td valign="middle">
      <h3>🔍 Review every change</h3>
      Read the diff beside the conversation, with files, terminals, commits and publishing close by.
    </td>
    <td>
      <img src=".github/assets/changes.webp" alt="A workspace showing the diff that adds a tip option, with the changed files list" width="100%">
    </td>
  </tr>
  <tr>
    <td valign="middle">
      <h3>📁 All your projects</h3>
      See every project, the computer it lives on and its latest work. Search, filter and pick up
      where you left off.
    </td>
    <td>
      <img src=".github/assets/projects.webp" alt="The Projects page: three demo projects marked working, needs input and ready to review" width="100%">
    </td>
  </tr>
  <tr>
    <td valign="middle">
      <h3>📱 From your phone</h3>
      The same projects and agents in a phone layout. Answer a question or open a review while you
      are away from your desk.
    </td>
    <td align="center">
      <img src=".github/assets/phone.webp" alt="Activity and Projects in the phone layout" width="80%">
    </td>
  </tr>
  <tr>
    <td valign="middle">
      <h3>🤖 Bots</h3>
      Specialist Bots for background work, grouped in projects, that you can hand tasks to.
    </td>
    <td>
      <img src=".github/assets/bots.webp" alt="The Bots page: four demo Bots, three grouped in a project" width="100%">
    </td>
  </tr>
</table>

<sub>Screenshots use demo projects and Bots. Phone screens are the web app at phone size.</sub>

### 🧩 And more

<table>
  <tr>
    <td width="50%" valign="top">
      <b>🖥️ Remote Desktop</b><br>
      View and control a paired computer's desktop.
    </td>
    <td width="50%" valign="top">
      <b>🔑 Several accounts and keys</b><br>
      Ordered fallback and automatic switching for each provider.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <b>⏰ Schedules</b><br>
      Start an agent on a schedule, with exact time zones.
    </td>
    <td width="50%" valign="top">
      <b>🔗 Share an app</b><br>
      Invite a person to use one app of yours, without access to your agents, source or terminals.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <b>🧰 Extensions and plugins</b><br>
      Design, Video Editor and the other add-ons install on demand, and update between app releases. See <a href="app/docs/plugins.md">plugins</a>.
    </td>
    <td width="50%" valign="top">
      <b>🛡️ Permissions</b><br>
      Owner and Viewer access, checked on the host. See <a href="app/docs/permissions.md">permissions</a>.
    </td>
  </tr>
</table>

Features differ between platforms. Some need extra tools, accounts or a hosted service. You install
each agent and sign in to it yourself; Amble includes no model access. See
[providers](app/docs/providers.md) and [custom providers](app/docs/custom-providers.md).

Agents, plugins, extensions and project scripts run code on your computer. Read
[SECURITY.md](SECURITY.md) before you expose a daemon to a network or install code you did not
write.

## ⚙️ How it works

A host daemon on your computer starts and manages agent sessions. The desktop app, phone, tablet,
web app and command-line tool are clients that talk to it. You choose how they connect.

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

Building from source grants no access to a hosted service and no paid plan. Hosted services have
their own terms.

Some defaults in the source point at services run for Amble, including the relay
(`relay.amblecode.com`) and the web app (`app.amblecode.com`). Amble's plugin list is its own and
ships with the app; no third-party plugin registry is contacted unless you configure one with
`AMBLE_PLUGIN_REGISTRY`. To run a daemon without a relay, turn off Amble's relay setting
(the environment variable `PASEO_RELAY_ENABLED=false`), or set `daemon.relay.enabled` to `false` in the daemon's
`config.json`. Some environment variables, package names and file names keep earlier names so that
existing installations keep working.

## 🚀 Getting started

You need Git, Node.js 24.19.0 (see `.nvmrc`; the app workspace accepts 22.16.0 or later) and npm 11.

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

## 📖 Documentation

- [Contributing](CONTRIBUTING.md): setup, ports, builds, tests, where code goes, pull requests.
- [Architecture](app/docs/architecture.md), [data model](app/docs/data-model.md),
  [protocol compatibility](app/docs/protocol-compatibility.md) and the rest of [`app/docs`](app/docs).
- [Providers](app/docs/providers.md), [plugins](app/docs/plugins.md),
  [permissions](app/docs/permissions.md).
- [FAQ](FAQ.md): accounts, costs, privacy and what is open source.
- [Security policy](SECURITY.md).

Some documents in `app/docs` still use an earlier name for the project.

## 🤝 Community and support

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

## 📄 Licence

Copyright 2026 Amble Contributors.

Licensed under the [Apache License, Version 2.0](LICENSE). See [NOTICE](NOTICE). This product includes
software from the [Paseo project](https://github.com/getpaseo/paseo), licensed under the Apache License 2.0
([app/LICENSE](app/LICENSE)); changed files are listed in [app/MODIFICATIONS.md](app/MODIFICATIONS.md). [legal/third-party-notices.txt](legal/third-party-notices.txt)
and the licence files beside third-party code apply to the components they cover, which keep their
own licences. Some dependencies are not open source, so a built application is not wholly open
source.

The Apache License does not grant rights to the Amble name or logos. See
[TRADEMARKS.md](TRADEMARKS.md).
