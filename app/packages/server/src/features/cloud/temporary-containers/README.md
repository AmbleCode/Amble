# Temporary containers

Host settings → Containers inventories and manages Docker or Podman containers on
the daemon machine, and can create disposable environments. Each temporary container
expires on its own: Amble runs it detached with
`--rm` and a `sleep <ttl>` command, so the container stops and is deleted when its time
to live ends.

## Entry points

- `runtime.ts` owns the engine boundary. `ContainerCliRuntime` detects Docker, then
  Podman, and runs fixed argv arrays through `ContainerCommandRunner`; no client input
  reaches a shell. Detection is cached for 30 seconds.
- `service.ts` validates lifecycle and developer-tool input through the protocol schemas
  and maps runtime records to protocol records.
- `session.ts` re-checks `daemon.manage` at the feature boundary and emits only bounded
  errors and output.

## Safety posture

- The legacy temporary list and remove call remain label-restricted. Hosts advertising
  `containerManagement` may also list all containers and run the explicit, enum-bounded
  lifecycle actions start, stop, restart, pause, unpause and remove.
- Container IDs and container paths are schema-validated and every runtime call uses a
  fixed argv array. The explicit Run command tool executes its developer-provided command
  through `sh -lc` inside the selected container; no command is run in the host shell.
- No host path is mounted. Temporary containers are compute sandboxes, not project
  workspaces.
- Inventory responses contain bounded summaries only. Developer tools can explicitly read
  logs, command output and container files. Inspect is reduced to operational metadata:
  environment and label names remain visible, while their values and host mount sources
  are omitted. Every tool response is size-bounded.
- The runtime pulls the image on first use; the client timeout allows five minutes.
- The image must provide `sleep` (Alpine, Debian, Ubuntu and busybox images do). A
  distroless image fails at create with a bounded error.

## Permission and capability

All `sandbox.container.*` requests and responses, including lifecycle and developer tools,
require `daemon.manage`, because they invoke the host's container runtime. The host advertises
`server_info.features.temporaryContainers`; the app hides the settings tab without it.
`containerInventory` enables the older running-only list, and `containerManagement`
enables the all-container list, lifecycle actions and developer tools while keeping older
peers working.

## External acceptance gates

Source and fixtures do not prove a real container lifecycle. Before claiming support,
verify on a host with Docker and one with Podman: create from a small image, list the
created container with its expiry, remove it, confirm an unlabeled container survives
the legacy temporary `remove`, exercise every lifecycle action on an ordinary container,
confirm stopped containers remain visible, confirm resource usage is truthful when the
runtime supplies it, read logs and a container file, run a command, verify inspect redaction,
and confirm a temporary container disappears by itself after its ttl.
