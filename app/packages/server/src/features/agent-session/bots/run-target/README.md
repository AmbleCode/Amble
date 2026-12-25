# Bot run target

Public entry: `index.ts`. Decides where one due Bot run happens. Construction starts
no timer, listener, process or provider.

`runOn` is optional on a stored schedule and on a responsibility. Absent means this
computer. A Cloud placement asks the trusted control-plane port to start the Cloud
computer; it never becomes a local run. A Cloud host (`AMBLE_CLOUD_COMPUTER_ID`) is
the Cloud computer, so a Cloud placement runs there.

The host validates a placement before saving it. Only an existing Bot conversation
may target Cloud; a new-agent schedule cannot create an agent remotely. An invalid
stored placement fails closed as a skipped occurrence, never as a local fallback.

`cloudRunAvailable` is true only with a `waker` or `isCloudHost`. The host advertises
`botRunTarget` from that value, so a local host with no waker does not offer the choice.
A previously saved Cloud choice stays saved, is skipped with
`BOT_RUN_TARGET_SKIPPED`, and is never silently run on the local computer.

## Offline and unavailable targets

An offline, unavailable or refused Cloud target records a `BOT_RUN_TARGET_SKIPPED`
entry in saved run history and raises a visible notice. A recurring schedule moves
its cursor past the skipped occurrence; a one-shot completes. A skipped occurrence
never counts toward `maxRuns`, and a manual Run now never moves the recurrence
cursor. The run is never silently dropped and never moved to another computer.

The notice is bounded and carries no prompt, objective or source content. The host
composition owns the notice surface; today it appends a conversation notification
when the Bot is loaded, and saved run history remains the durable record.

## Approvals park

A pending owner approval parks the wake before any Cloud start request. The run is
saved as a `parked` skip and the person is told; a Cloud computer is not started and
does not stay on waiting for a person. The model, runtime and control plane never
approve. A provider-native permission prompt is different: a Cloud Bot run denies
it through the provider and appends one visible report, so it never waits either.

## Unknown limits

The control-plane start is designed in
[the wake record](../../../../../../../docs/implementation/bots-cloud-wake-20261125.md).
Source tests use injected ports. No live Cloud provider, entitlement check, wake,
idle stop, allowance meter, push delivery, installed peer or previous-peer pairing
is established here.
