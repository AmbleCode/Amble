# Desktop permissions

The existing notification and microphone checks own their own request actions.
`desktop-security-readiness.ts` reads Linux sandbox and macOS remote desktop
readiness through the trusted Electron command bridge. `desktop-security-status.tsx`
shows the Linux launch warning and settings rows. No read prompts for macOS
permissions. The input helper is a different process, so its grant is displayed
as Not checked until a control session tests it.
