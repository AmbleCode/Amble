---
name: inspecting-amble-desktop
description: "Read the live DOM and CSS of the Amble desktop app while developing it."
version: 1.0.0
author: Amble Contributors
license: MIT
platforms: [linux, macos, windows]
---

> Rewritten for Amble from `inspecting-hermes-desktop-dom` in Hermes Agent by Nous Research (MIT).

# Inspecting the Amble desktop app

For people working on Amble's own code. The desktop app is Electron, so a script can read what
DevTools reads over the Chrome DevTools Protocol: whether an element rendered, its size, which
style won. It cannot tell you whether something looks good. Use a screenshot for that.

## 1. Start a dev build with a known port

From `app/packages/desktop` in an Amble checkout:

```bash
# macOS / Linux
PASEO_ELECTRON_REMOTE_DEBUGGING_PORT=9333 npm run dev
```

```powershell
# Windows
$env:PASEO_ELECTRON_REMOTE_DEBUGGING_PORT = "9333"; npm run dev:win
```

Without the variable the dev build picks a random port and prints
`DevTools listening on ws://127.0.0.1:<port>/...`. Use that port.

If the person already has Amble open, don't restart it to get a port: they would lose their
session. Start your own dev build instead. Never open a debugging port on any address but
`127.0.0.1`, and never on an installed app they use day to day: the port gives full control of it.

## 2. Read from it

`scripts/eval.mjs` in this skill's folder evaluates one expression in the page. It needs Node 22
or newer and nothing else.

```bash
node scripts/eval.mjs 9333 "document.title"
node scripts/eval.mjs 9333 "document.querySelectorAll('[data-testid]').length"
node scripts/eval.mjs 9333 "getComputedStyle(document.querySelector('[data-testid=quick-access-bar]')).width"
```

If there are several windows, it prints them and uses the first. Pass part of a URL as a third
argument to pick another.

## 3. Find things

Amble's components carry `testID`, which renders as `data-testid`. Search the source for
`testID=` to get a stable selector before inventing one.

When a style "isn't applying", read the node before editing call sites:

```bash
node scripts/eval.mjs 9333 "(() => { const e = document.querySelector('[data-testid=quick-access-bar]'); const s = getComputedStyle(e); return { classes: e.className, display: s.display, width: s.width, parent: e.parentElement.className } })()"
```

Return a small object. Never return `outerHTML` of a whole page.
