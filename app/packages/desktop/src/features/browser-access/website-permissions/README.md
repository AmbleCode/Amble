# Website permissions

`index.ts` installs the request and check handlers for Studio browser websites
and visible private app previews. Installation and disposal belong to the
existing browser session and preview lease owners.

Sanitized clipboard writes are permitted for a live HTTP(S) requesting frame in
the exact session. This lets an app's existing Copy button copy error messages
and stack traces without a device-consent dialog. Clipboard reads, legacy paste
API permission and unknown capabilities remain denied. Missing, detached,
ambiguous or mismatched frames and disposed owners also deny writes.

Camera, microphone and notifications retain their document-scoped native consent.
The dialog names each requested device and warns that microphone or camera access
records from this computer and should be allowed only for a trusted page. Hidden
host-rendered previews retain their separate denial policy; they do not copy into a
remote viewer's clipboard through this module.

See the [copy regression record](../../../../../../docs/implementation/preview-error-copy-20261006.md)
and [existing desktop security record](../../../../../../docs/security/security-fixes-desktop-2026-10-03.md).

Run the feature's `index.test.ts` suite from `app/`, and
`node packages/desktop/e2e/preview-clipboard.e2e.cjs` for an isolated Electron Copy
button check using the production policy. The smoke test restores the clipboard
and uses a temporary browser profile.
