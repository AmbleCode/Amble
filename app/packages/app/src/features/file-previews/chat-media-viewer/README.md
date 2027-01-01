# Chat media viewer

Opens generated or workspace images, videos and audio recordings that a chat link points at. A
file link is classified once in `assistant-file-links/dispatch.ts`; media paths publish a request
through `store.ts`, and the single `ChatMediaViewerHost` mounted inside `RootProviders` in
`app/_layout.tsx` resolves it.

## Shape

- `store.ts` holds one active request (`serverId`, `workspaceRoot`, `path`, `kind`, `label`) and
  nothing else. The host is mounted once so multiple agent panes cannot stack duplicate overlays.
- `viewer.tsx` resolves through the existing surfaces rather than adding new transports:
  images go through `useAssistantImage` (the same assistant-image source and attachment preview
  path as inline chat images). One `AttachmentLightbox` presentation stays mounted through
  acquisition, decode, failure and retry. Its placeholder mounts the image binding so decode
  success or failure can settle the hook before revealing fit/zoom/pan and the lightbox close
  action. Retry starts a fresh acquisition for the same host and path without replacing the
  native modal. Loading and errors remain closable; the existing preview idle timer starts
  when the image is ready. Videos go
  through `useLocalVideoSource` (the direct-route gate and one-time download token) and play in
  `LocalVideoViewer`. Audio recordings open the shared artifact sheet, which reads a bounded
  session copy and plays it through `expo-audio`; the same player serves composer attachments.
- Video dialogs reserve screen-bounded height and give the player the remaining
  space below the header. The existing contained player scales portrait and
  landscape frames without cropping; controls remain inside that space as the
  window resizes. Loading uses the same area; blocked/error and image states keep
  their content-sized presentation.
- Unavailable, unsupported, deleted and relay-blocked files render an explicit message with a
  close action instead of a silent no-op.

## Boundaries

- Video bytes stay off the relay. `canOpenVideoOnRoute` still refuses a relay route; the viewer
  shows the existing "host or local connection" explanation.
- Reading an out-of-workspace path needs host authorization. The chat link dispatch shows the
  outside-workspace toast before opening anything; this module does not bypass that boundary.
- Image resolution and video token issuance are owned by their existing modules; this feature
  only composes them and owns the overlay lifecycle.

## Image presentation regression

`presentation.test.tsx` checks native modal component identity and dismissal through image
loading, success, failure and retry using the real shared lightbox with native API fixtures.
`image.browser.test.tsx` exercises the real image acquisition, attachment storage, PNG decode
and zoomable viewer with a fixture file gateway at compact and desktop widths. These checks
do not establish UIKit behavior or physical iPhone acceptance. See the
[October 18 implementation record](../../../../../../docs/implementation/iphone-chat-image-lockout-20261018.md).
