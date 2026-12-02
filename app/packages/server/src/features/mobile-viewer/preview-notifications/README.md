# Preview notifications

`index.ts` owns the model-free transition detector that turns projected workspace
script snapshots into at most one `ready` and one `failed` event per workspace per
health emission. It owns no timers, transport, workspace registry or push store.

Rules:

- Only service scripts (`type !== "script"`) produce events.
- `ready` requires a transition into `lifecycle: "running"` with `health: "healthy"`.
  A first observation is recorded as the baseline and never notifies, so daemon
  startup does not page the user about already-running services.
- `failed` requires a transition from `running` to `stopped` with a non-zero
  `exitCode`. Clean exits do not notify.
- When several services change at once, the script named `preview` wins; otherwise
  the first changed script in projection order is used.

Delivery composes through the host push service with no prompt sources, so
`notificationPreferences` semantics apply: `All activity` clients receive preview
notifications, `My prompts only` and `Off` clients do not. Payloads and deep-link
data are built by `@getpaseo/protocol/preview-notification`; the client routes
`preview: <scriptName>` into the workspace preview surface. Physical-device banner
delivery and tap behavior remain part of device acceptance, not this source check.
