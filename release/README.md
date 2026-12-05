# Release inputs

Files the release workflows read, kept in the public tree so a release can run in
`AmbleCode/Amble` on standard hosted runners.

- `notes/X.Y.Z.md` — the reviewed notes for one desktop version. The first line must be
  `# Version X.Y.Z`; the desktop release refuses to publish without it. Start from
  `notes/_template.md` or `notes/_maintenance-template.md`.
- `built-extension-acceptance.json` — exact-input acceptance for the bundled extension downloads,
  written when the packages are accepted for a version.
