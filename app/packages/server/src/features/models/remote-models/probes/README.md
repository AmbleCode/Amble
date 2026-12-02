# Offline Codex dynamic-tool isolation probe (2026-09-24)

## Owner source follow-up (2026-10-12)

The same probe accepts `--owner-source` when run with the repository's `tsx`
loader. That mode uses the production Codex source launch and thread/turn
controls, omits the dynamic probe tool, and rejects an unexpected execution
tool in the model catalog. It still uses a fresh temporary home, dummy key and
loopback fake Responses endpoint; it does not use a signed-in account.

The final 0.159.2 probe exposes only `request_user_input`, which the production
source adapter declines. A synthetic `skills.list` call fails as unsupported,
while local skill metadata remains visible/discoverable. This proves the
tested source configuration, not successful live inference or universal skill
isolation. The earlier blanket non-admission below describes the September
prototype. The Owner-only implementation and its 0.156 runtime floor are recorded
in [the October 12 handoff](../../../../../../../docs/implementation/owner-account-remote-models-20261012.md).

## September 24 prototype

This is a test-only probe, not a remote-model source adapter or an admission
switch. Run it with an installed Codex binary path:

```text
node codex-offline-tool-catalog.mjs <absolute-codex-binary-path> --simulate-skills
```

The probe creates a fresh temporary `CODEX_HOME`, `HOME`, `USERPROFILE`, and
working directory, passes a dummy provider key, and sends model requests only
to a loopback fake Responses server. It never uses the user's Codex login or a
paid model. The fake server makes one synthetic `skills.list` call and stops
before producing any command, file-change, or other native tool call. The probe
waits for its child to exit before deleting only its own temporary directory.
If the child cannot be stopped, it retains that directory and reports its path.

On the globally installed Codex **0.156.0**, `thread/start` and `turn/start`
both accepted `environments: []` together with one `dynamicTools` function.
With apps, goals, hooks, memories, multi-agent, personality, remote plugins,
shell, unified exec, skill dependency installation, and web search disabled in
the isolated config, the first model request still offered `request_user_input`,
the `skills` namespace (`list`, `read`), and the Amble probe function. A temporary
skill under that isolated home appeared by name in the first model input, and
`skills/list` discovered it. The synthetic `skills.list` function call produced
a `function_call_output` without a client `item/tool/call`; its result contained
an empty skill list for the tested authority. This proves the catalog is not
exclusive to `dynamicTools` and that local skill metadata can enter the model
context. It does **not** prove an arbitrary-path read or a source-host command
execution path. The offered `skills.read` schema takes a `package` and optional
`resource`, rather than an arbitrary path.

Amble's provider-install recipe pins Codex **0.154.0**. The Mac's actual binary
version and its behavior have not been checked. The prototype must remain
unavailable for production remote inference. A viable next experiment is a
dedicated source-side Codex profile that signs in through Codex itself while
containing no user/project skills, combined with verified client denial of
unexpected requests and a version-specific test showing all project tools run
through the Windows gateway. Do not copy or extract OAuth credentials. The
current remote-model wire contract returns one final response; interactive
dynamic-tool callbacks would need a separate bounded, authorized protocol
extension after the source isolation boundary is proven.

The local 0.156.0 generated app-server schema also describes
`environments: []` as disabling environment access at thread and turn level.
That description alone does not cover all built-in tools. See the official
[Codex app-server documentation](https://learn.chatgpt.com/docs/app-server)
and [configuration reference](https://learn.chatgpt.com/docs/config-file/config-reference).
