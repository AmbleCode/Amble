# Real extension demo assets

These PNGs show the real extension UI. Browser fixtures use synthetic data and do not
establish installed-device, provider or live-account acceptance. The video image retains
its original installed capture provenance. No concept image is used.

| Extension           | Evidence                                                                                                                                                                                                       | SHA-256                                                            |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| amble-teams         | Browser fixture, 2f0d9ca247; teams.browser.test.tsx: scoped drafts at 1280/dark; synthetic team members.                                                                                                       | `69adce6027ad849c679fdd513ab8a3d13d1edbcd7bf05c445152653f9b8bb297` |
| amble-context       | Browser fixture, 2f0d9ca247; context.browser.test.tsx: real Context panel at 1440; synthetic saved excerpts; resized to 1280 wide.                                                                             | `692509e6aaa0c1436796986615017cfa4f55756605dfd390c14c81f126a75152` |
| terminal-appearance | Browser fixture; terminal-appearance/settings.browser.test.tsx: controls and reviewed import at 1100; initial real editor state with built-in sample output.                                                   | `39a4133215babb378e24fdc02a33440dc4b9546774df7d51a2c0d2ddb9df556a` |
| video-editor        | Installed Windows capture, 07ddbfa61a, 2026-11-05 09:34 -06:00. Original receipt is in ui-scrapbook/records. Cropped x=320,y=80,w=1080,h=820 to exclude workspace/chat chrome; generated test-pattern footage. | `03cf19f52258a18515085bd87372cda176c4ad2223ee794aa9f082119da1f90c` |
| amble-design        | Browser fixture, 2f0d9ca247; design-screenshots.browser.test.tsx: gallery populated 1280 dark; synthetic designs.                                                                                              | `55b6432caa57bd463fd08f652f77254f240c6bea76c1cee9b2c1db815c996b2e` |

Package copies live at `app/extensions/<id>/assets/demo/panel.png`. Catalog metadata
matches each manifest after the local image path is projected into the catalog namespace.
Static imports in `demo-media.ts` make the assets work offline. Each file is below 600 KiB.

VSCodium has no verified capture in this lane and keeps **No demo available yet**.
Other uncaptured catalog products explicitly set `demoUnavailable`. The VS Code Marketplace
Studio/Agents packages are separate products, not new Amble plugin catalog entries.

The retained detail flow is identity → demo → requirements → existing next action.
Agent operation details, Get started, checksum/source links and manual steps retain their
owners and remain reachable. Browsing does not activate the extension or grant authority.

Capture recipes use the owning browser tests listed above, with one worker and the
prepared dependencies. PNGs are optimized with ffmpeg compression level 9; only the stated
crop/resize is applied. The chosen captures are registered in the UI scrapbook.
