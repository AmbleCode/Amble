# Stream render diagnostics

Dispatch `foundation-performance.yml` with `profile_stream=true` to run only the
existing stream-smoothness scenario with test-only diagnostic instrumentation.
All its assertions remain active. This mode is **not release acceptance**, even
if those assertions pass: CPU sampling and post-commit traversal add overhead.
Normal scheduled/reusable/dispatch runs leave the input false and run all budgets
without this instrumentation.

To investigate failures specific to the normal test order, also set
`profile_stream_sequence=true`. This runs the unchanged cache and terminal
budgets before the instrumented stream scenario. It requires `profile_stream=true`
and still cannot count as release acceptance. Both diagnostic modes capture
`stream-diagnostic-processes.txt` immediately before stream setup: at most 1024
processes sorted by CPU usage, with PID, parent PID, elapsed time, CPU percentage
and command name only. Arguments and environment values are excluded. The file
stays outside Playwright's cleared output directory and joins the performance
artifact; it is diagnostic evidence, not a public release asset.

The performance artifact contains `DIAGNOSTIC-agent-stream-cpu.cpuprofile` and
`DIAGNOSTIC-agent-stream-fibers.json`, written to the test output directory before
assertions. The CPU profile samples JavaScript stacks every millisecond during
the same six-second measurement window. Fiber records capture stream section
commits costing at least 8ms (a diagnostic capture threshold, not a budget).
Records include component names, ancestry, flags, start times and raw durations;
they exclude props, message content and component state.

Estimated fiber self time subtracts immediate child durations. React bailout
fibers can retain previous timing fields, so inspect raw start times and flags
and corroborate suspected costs with the sampled CPU stacks. Traversal is bounded
to 200 slow commits, 4096 descendants per section, and 20000 searched root nodes.
The hook refuses to replace an existing React DevTools hook.
It exposes the renderer registry and scheduling callback required by Metro's
React Refresh initialization, retaining renderers injected before Refresh loads.

Run `node --test scripts/stream-render-diagnostics.test.mjs` for capture scoping,
data exclusion and hook ownership checks. A separate uninstrumented performance
run remains required after a product fix.
