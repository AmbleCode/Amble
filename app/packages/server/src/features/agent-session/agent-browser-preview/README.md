# agent-browser-preview

Which browser tab each agent is driving right now (ADR-0362). It wraps the browser tools broker's
`execute`, so `browser_*` tools and Bot `computer_*` actions are both seen, and reads pixels only with
the secret-safe `live_frame` command. State is in memory. The Owner check is the live browser host's
(`features/agent-session/bots/live-browser/host.ts`).
