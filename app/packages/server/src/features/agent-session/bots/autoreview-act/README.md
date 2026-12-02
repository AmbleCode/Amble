# Auto-review act (gated)

ADR-0185, record `docs/implementation/stage9-autoreview-act-20261123.md`, threat model section 11. **Inert until the Owner adds the sign-off
record.** The only thing it can do is skip one Owner preview prompt for one `navigate` that the Bot's own allow rule already names.

- `service.ts`: `tryAutoAllow` (seven gates, then an audit append before it takes effect), the streak, the limits (counted from the
  verified chain), and the Owner operations `enable`, `disable`, `killAll`, `status`.
- `signoff.ts`: reads `<paseoHome>/song/autoreview-shadow/act-signoff.json`. Amble never writes it.
- `store.ts`: `settings.json`, read fresh on every decision.
- `rpc.ts`: Owner-only request on `song.computer.request` (`autoreview_*`). No agent tool exists.
- The seam is `computer-actions/service.ts` `holdForApproval`: anything but `true` from the decider asks the Owner as before.

It holds no port to the browser, connections, approvals or agents (`rpc.test.ts` checks the imports). It is a convenience, not a security
boundary: a writer with the host account can forge the chain and the settings.

Tests: `service.test.ts` (gates, limits, streak, kill), `rpc.test.ts` (Owner only, scope, no agent reach),
`../computer-actions/act-effect.test.ts` (real outcome identical when off, unsigned, in the shadow period, tampered or throwing).
