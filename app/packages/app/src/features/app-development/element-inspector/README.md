# Element inspector

Pick a real element in a running app preview and describe it as a stable target for a
targeted edit. `element-inspector` owns only the descriptor and the in-guest selection
overlay; it does not own or replace the preview transport.

## What the transport allows

Element selection needs the preview surface to run a script inside the guest document.
The current surfaces differ:

| Surface                        | Transport                                                                                                | Element selection                  |
| ------------------------------ | -------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| Electron Studio preview        | resident `<webview>` owned by `desktop/browser/pane` (mounted by `features/app-development/app-preview`) | supported via `executeJavaScript`  |
| Electron private/remote viewer | admitted guest the host does not expose                                                                  | not supported (`private-viewer`)   |
| Web client private preview     | cross-origin private-loopback `<iframe>` (`desktop/browser/pane/index.web.tsx`)                          | not supported (`sandboxed-iframe`) |
| Native phone viewer            | native WebView owned by `modules/amble-client-preview`; no injection API                                 | not supported (`native-webview`)   |

`resolveElementInspectorSupport` returns this verdict. A surface that cannot cooperate
gets `{ supported: false, code: "ELEMENT_INSPECTOR_UNSUPPORTED", message: "Not supported by
this preview transport." }` instead of a silent no-op. The Electron browser pane gates the
selector on this verdict and shows the message when the surface cannot cooperate.

No transport work happens here: the guest, its lifecycle and its permissions stay with
`features/app-development/app-preview` and `features/mobile-viewer/client-preview`. `selector.ts` only builds the overlay
script and polls for its result through the webview the pane already owns.

## Descriptor

`buildElementDescriptor` normalizes a guest selection into a small, transport-neutral
`ElementDescriptor`: tag, id, classes, ancestor path, copyable selector, rounded bounding
box and a bounded text preview. `formatElementSelector` yields the copyable selector and
`formatElementDescriptor` yields a multi-line, copyable description. This is pure logic and
is covered by `descriptor.test.ts`.

The descriptor is user-selected app content, so it may be copied on explicit request. It
must not be placed in error messages or logs (`Design.md` §17 leak rules).
