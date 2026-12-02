# Explorer placement

Right-click the Explorer tab rail and choose **Move Explorer left** or **Move
Explorer right**. The change applies immediately and is remembered for this
computer/workspace on the viewing device. **Use automatic placement** restores
the existing rule: left while Studio is present, right otherwise.

`index.ts` owns only the explicit placement preference. The existing app-preview
side hook resolves that preference alongside Studio presence. The workspace shell
retains panel mounting, tabs, selection, width, resizing, focus and authorization.
Compact Explorer remains a full-screen overlay.

Preferences use the separate validated `workspace-explorer-placement` storage key;
the strict existing layout blob remains unchanged for older clients. Detached
windows use their own session storage, like their existing workspace layouts.

Verification and the retention map: [implementation record](../../../../../../docs/implementation/explorer-side-20261006.md).
