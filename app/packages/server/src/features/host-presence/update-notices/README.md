# Update notices (host)

`implementedHostFeatures` advertises capabilities the host serves and clients gate on.
`current-host-flags.test.ts` reads them from a real daemon, and
`scripts/check-amble-host-features.mjs` fails when a client gates on a capability no host code
sets.
