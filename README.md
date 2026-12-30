<p align="center">
  <a href="https://amblecode.com" target="_blank">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset=".github/assets/banner-dark.png">
      <source media="(prefers-color-scheme: light)" srcset=".github/assets/banner-light.png">
      <img src=".github/assets/banner-light.png" alt="Amble: your agents and projects, wherever you are" width="100%">
    </picture>
  </a>
</p>

<h1 align="center">Your agent says it's done. See if it is.</h1>

<p align="center">
  Amble puts the app Claude Code or Codex is building on your phone, live, so you can try it before you merge it.
</p>

<p align="center">
  <a href="https://github.com/AmbleCode/amble-releases/releases/latest"><img src="https://img.shields.io/github/v/release/AmbleCode/amble-releases?style=flat&logo=github&label=Release&color=3B3B3B&labelColor=1A1A1A" alt="Latest release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-PolyForm_Shield_1.0.0-3B3B3B?labelColor=1A1A1A" alt="License: PolyForm Shield 1.0.0 (source available)"></a>
  <a href="https://amblecode.com" target="_blank"><img src="https://img.shields.io/badge/Website-amblecode.com-3B3B3B?labelColor=1A1A1A" alt="Website"></a>
  <a href="https://discord.gg/2DvqFBDa2V" target="_blank"><img src="https://img.shields.io/badge/Discord-Join-3B3B3B?logo=discord&logoColor=white&labelColor=1A1A1A" alt="Discord"></a>
  <a href="https://github.com/AmbleCode/Amble/discussions"><img src="https://img.shields.io/badge/Discussions-Ask_or_suggest-3B3B3B?labelColor=1A1A1A" alt="Discussions"></a>
</p>

<p align="center">
  <a href="https://github.com/AmbleCode/amble-releases/releases/latest"><b>Download</b></a> ·
  <a href="#-two-ways-to-work">Two ways to work</a> ·
  <a href="#-on-your-phone">On your phone</a> ·
  <a href="#-features">Features</a> ·
  <a href="#-how-it-works">How it works</a> ·
  <a href="#-getting-started">Build from source</a> ·
  <a href="#-community-and-support">Community</a>
</p>

<p align="center">
  <img src=".github/assets/workspace-agent-preview.webp" alt="Two Amble windows showing a live web app preview and agent conversations across a Mac and a Windows PC" width="100%">
</p>

## 🔀 Two ways to work

**Workspace** is where you work. Claude Code, Codex and others run as their own tools, and you drive
each task. Amble adds its own tools and only a short note about them, and keeps no memory unless you
turn it on.

**Bots** are always-on specialists. Each has its own memory, can run on a schedule or a webhook while
you are away, and you can message or call it. Your computer has to stay on.

Both can use Amble's tools, and you choose which are on.

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce) and (max-width: 600px) and (prefers-color-scheme: dark)" srcset=".github/assets/two-ways-phone-dark-still.svg">
    <source media="(prefers-reduced-motion: reduce) and (max-width: 600px)" srcset=".github/assets/two-ways-phone-light-still.svg">
    <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset=".github/assets/two-ways-dark-still.svg">
    <source media="(prefers-reduced-motion: reduce)" srcset=".github/assets/two-ways-light-still.svg">
    <source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset=".github/assets/two-ways-phone-dark.svg">
    <source media="(max-width: 600px)" srcset=".github/assets/two-ways-phone-light.svg">
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/two-ways-dark.svg">
    <img src=".github/assets/two-ways-light.svg" alt="You, on phone, desktop or web, reach two paths. Workspace: your agent CLI, where you drive each task. Bots: specialists with their own memory, woken by a schedule, webhook or call. Both use the Amble tools you pick, on your computer." width="100%">
  </picture>
</p>

## 📱 On your phone

<p align="center">
  <img src=".github/assets/phones-work.webp" alt="Amble on a phone: agents running in parallel, two saved computers, a terminal and the Publish screen" width="100%">
</p>

<p align="center">
  <img src=".github/assets/phones-tools.webp" alt="Amble on a phone: a live app preview, the Remote Desktop menu and Bots" width="100%">
</p>

<p align="center"><sub>Demo projects and Bots. Screens are from the iPhone app and the web app at phone size.</sub></p>

## Why Amble

You ask for a fix. The agent says checkout works. You read the diff and it looks right. Then a customer taps Pay and nothing happens, because nobody ever tapped Pay.

| What you get | Why it matters |
|:-|:-|
| A live preview on your phone | You test the button instead of reading the code for it |
| The chat next to the app | You see what's broken and send it back right there |
| Your own computer | Your project stays in the folder it's already in |
| Your own agents | Keep Claude Code or Codex and the plan you already pay for |
| A link to just the app | Send it to a client without giving them your code |

**Good for you if**
- **You build solo:** check the fix from the couch
- **You freelance:** let the client try it before you invoice
- **You design:** see how it feels on a real phone without asking a developer

**Before you try it**
- Your computer has to stay on
- It's free on your home Wi-Fi. Away from home is $15/month, or bring your own Tailscale
- It's best for web apps today. Native app preview is experimental

Free and source available. **[amblecode.com](https://amblecode.com)**

Amble is also meant to combine a lot of the best features from other existing AI Harness Solutions out there, to create a platform that can support many types of AI Development. 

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
      <h3>🤖 Bots</h3>
      Specialist Bots for background work, grouped in projects, that you can hand tasks to.
    </td>
    <td>
      <img src=".github/assets/bots.webp" alt="The Bots page: four demo Bots, three grouped in a project" width="100%">
    </td>
  </tr>
</table>

<sub>Screenshots use demo projects and Bots.</sub>

### 🧩 And more

| | |
| --- | --- |
| 🖥️ **Remote Desktop** | View and control a paired computer's desktop. |
| 🔑 **Several accounts and keys** | Ordered fallback and automatic switching for each provider. |
| ⏰ **Schedules** | Start an agent on a schedule, with exact time zones. |
| 🔗 **Share an app** | Invite a person to use one app of yours, without access to your agents, source or terminals. |
| 🧰 **Extensions and plugins** | Design, Video Editor and the other add-ons install on demand, and update between app releases. See [plugins](app/docs/plugins.md). |
| 🛡️ **Permissions** | Owner and Viewer access, checked on the host. See [permissions](app/docs/permissions.md). |

Features differ between platforms. Some need extra tools, accounts or a hosted service. You install
each agent and sign in to it yourself; Amble includes no model access. See
[providers](app/docs/providers.md) and [custom providers](app/docs/custom-providers.md).

Agents, plugins, extensions and project scripts run code on your computer. Read
[SECURITY.md](SECURITY.md) before you expose a daemon to a network or install code you did not
write.

## 🌐 Host it on a server

Run Amble on a VPS or home server and use the full app from any browser, with no desktop app:

```bash
docker run -d --name amble -p 127.0.0.1:6767:6767 \
  -e AMBLE_PASSWORD=a-long-password -v amble-home:/home/paseo \
  ghcr.io/amblecode/amble:latest-agents
```

For HTTPS and hosting providers, see [running Amble in Docker](app/docs/docker.md).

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
(`relay.amblecode.com`) and the web app (`app.amblecode.com`). The default plugin registry is
Amble's own, [amble-plugins](https://github.com/AmbleCode/amble-plugins); you can configure another.
To run a daemon without a relay, turn off Amble's relay setting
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

Copyright (c) 2026 Lyre LLC, a Texas limited liability company.

Amble is **source available**, not open source. Amble's own code is under the
[PolyForm Shield License 1.0.0](LICENSE): you may use, change and share it for any purpose except
providing a product that competes with Amble or with another product offered using it. The licence
text decides; this sentence is only a summary.

That restriction covers only Amble's own work. This product includes third-party code licensed under
the Apache License 2.0: see [NOTICE](NOTICE) and [app/LICENSE](app/LICENSE); changed files are listed
in [app/MODIFICATIONS.md](app/MODIFICATIONS.md). The plugin SDK, protocol, client and relay
packages, the plugin examples and the add-ons that have their own repositories remain under Apache-2.0.
[NOTICE](NOTICE), [legal/third-party-notices.txt](legal/third-party-notices.txt) and the licence
files beside third-party code apply to the components they cover, which keep their own licences.

Versions published before this change were released under the Apache License 2.0 and remain
available under it.

Neither licence grants rights to the Amble name or logos. See
[TRADEMARKS.md](TRADEMARKS.md).
