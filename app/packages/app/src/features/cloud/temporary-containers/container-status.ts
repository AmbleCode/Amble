import type { TemporaryContainerStatus } from "@getpaseo/protocol/temporary-containers";

/**
 * How the runtime's own `status` text describes container health. Docker and
 * Podman append `(healthy)`, `(unhealthy)` or `(health: starting)` to the status
 * of a container that declares a health check. Anything else has no health data,
 * and the UI must not invent one.
 */
export type ContainerHealth = "healthy" | "unhealthy" | "starting";

export function parseContainerHealth(status: string): ContainerHealth | null {
  const normalized = status.toLowerCase();
  if (normalized.includes("(unhealthy)")) return "unhealthy";
  if (normalized.includes("(healthy)")) return "healthy";
  if (normalized.includes("(health: starting)") || normalized.includes("(health:starting)")) {
    return "starting";
  }
  return null;
}

/**
 * A container is a Amble temporary container when the runtime reported the expiry
 * label Amble writes at create time. The running inventory lists every container,
 * so this is what marks the Amble-created subset there.
 */
export function isTemporaryContainer(container: TemporaryContainerStatus): boolean {
  return container.expiresAt !== null;
}

export function isContainerRunning(container: TemporaryContainerStatus): boolean {
  return container.state === "running";
}

/**
 * The runtime state is free text. `running` is the one state with a translated
 * label; every other state is shown in the runtime's own word so an uncommon
 * state is reported rather than guessed.
 */
export function describeContainerState(state: string): {
  running: boolean;
  label: string | null;
} {
  const trimmed = state.trim();
  if (trimmed.length === 0) return { running: false, label: null };
  if (trimmed === "running") return { running: true, label: null };
  return { running: false, label: `${trimmed.charAt(0).toUpperCase()}${trimmed.slice(1)}` };
}

export function matchesContainerQuery(container: TemporaryContainerStatus, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (needle.length === 0) return true;
  return [container.name, container.image, container.ports ?? ""].some((value) =>
    value.toLowerCase().includes(needle),
  );
}
