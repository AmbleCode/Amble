# Put on my phone

Prepares a web app for phones (icon, offline use, notifications). Publishing stays with
`../store-submission/web-release.ts`.

- Vite apps use [vite-plugin-pwa](https://github.com/vite-pwa/vite-plugin-pwa) (MIT License,
  Copyright (c) 2020-present Anthony Fu), which uses [Workbox](https://github.com/GoogleChrome/workbox)
  (MIT License). It is installed into the person's project with npm; Amble does not bundle or
  redistribute either package.
- Plain HTML apps get the small worker in `assets.ts`. Other projects are not changed.
- Notifications use Amble's own Web Push sender (`server/push/web-push.ts`, built on Node.js
  `crypto`; its browser side follows CopilotKit/OpenBot's MIT web push). No new push library is
  added. This computer sends notifications only while it is on; no hosted service is involved.
- Keys and phone subscriptions stay under Amble's home folder (`phone-apps/`), never in the
  project. A phone code comes from a public page and is treated as untrusted input.
