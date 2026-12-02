# Agent run options

Host-only run admission and attribution fields (image staging signals, initialization admissions,
notification policy, durable local owner, goal continuation and harness experiment inputs) are used
by `AgentManager` and the host around one run. They must never reach a provider adapter.

`providerRunOptions` removes exactly that key set and returns the provider-facing options. The
`AgentManager` calls it before every `session.createSession`, `resumeSession` and steer path; a field
that is present but `undefined` is still removed. Adding a host-only field means adding it to the
`HostOnlyRunOption` union and the destructuring together.
