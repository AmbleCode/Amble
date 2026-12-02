import type { CloudBuildRuntimeInput } from "./types.js";

export const identifier = /^[A-Za-z0-9_-]{1,128}$/;
export const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export const object = (value: unknown): value is Record<string, unknown> =>
  !!value &&
  typeof value === "object" &&
  !Array.isArray(value) &&
  [Object.prototype, null].includes(Object.getPrototypeOf(value));
const only = (value: Record<string, unknown>, keys: string[]) =>
  Object.keys(value).every((key) => keys.includes(key));

function validArtifact(value: unknown): value is CloudBuildRuntimeInput["artifact"] {
  return (
    object(value) &&
    only(value, ["id", "sha256", "sizeBytes"]) &&
    typeof value.id === "string" &&
    identifier.test(value.id) &&
    typeof value.sha256 === "string" &&
    /^[a-f0-9]{64}$/.test(value.sha256) &&
    Number.isSafeInteger(value.sizeBytes) &&
    (value.sizeBytes as number) >= 1 &&
    (value.sizeBytes as number) <= 1024 ** 3
  );
}

function validArgument(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 256) return false;
  if (
    [...value].some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)
  )
    return false;
  return !/(?:--?(?:password|token|secret|api[-_]?key)(?:=|\s|$)|:\/\/[^/\s]+:[^/@]+@)/i.test(
    value,
  );
}

function validNode(value: unknown): value is CloudBuildRuntimeInput["node"] {
  return (
    object(value) &&
    only(value, ["kind", "entrypoint", "args"]) &&
    value.kind === "node" &&
    typeof value.entrypoint === "string" &&
    value.entrypoint.length <= 256 &&
    !value.entrypoint.startsWith("-") &&
    /^(?:[A-Za-z0-9_.-]+\/)*[A-Za-z0-9_.-]+\.(?:js|mjs|cjs)$/.test(value.entrypoint) &&
    !value.entrypoint.split("/").some((segment) => segment === "." || segment === "..") &&
    Array.isArray(value.args) &&
    value.args.length <= 16 &&
    value.args.every(validArgument)
  );
}

function validOptions(value: Record<string, unknown>) {
  if (
    value.requestId !== undefined &&
    (typeof value.requestId !== "string" || !uuid.test(value.requestId))
  )
    return false;
  if (
    value.database !== undefined &&
    (!object(value.database) ||
      !only(value.database, ["kind"]) ||
      value.database.kind !== "postgres")
  )
    return false;
  if (
    value.visibility !== undefined &&
    value.visibility !== "private" &&
    value.visibility !== "public"
  )
    return false;
  if (value.confirmPublic !== undefined && typeof value.confirmPublic !== "boolean") return false;
  return value.visibility !== "public" || value.confirmPublic === true;
}

export function validate(value: unknown): CloudBuildRuntimeInput | undefined {
  if (
    !object(value) ||
    !only(value, [
      "requestId",
      "releaseId",
      "artifact",
      "node",
      "database",
      "visibility",
      "confirmPublic",
    ]) ||
    typeof value.releaseId !== "string" ||
    !uuid.test(value.releaseId) ||
    !validArtifact(value.artifact) ||
    !validNode(value.node) ||
    !validOptions(value)
  )
    return undefined;
  // Construct a deterministic copy before awaits; caller edits cannot alter the approved release.
  return {
    requestId: (value.requestId as string | undefined) ?? value.releaseId,
    releaseId: value.releaseId,
    artifact: {
      id: value.artifact.id,
      sha256: value.artifact.sha256,
      sizeBytes: value.artifact.sizeBytes,
    },
    node: { kind: "node", entrypoint: value.node.entrypoint, args: [...value.node.args] },
    ...(value.database !== undefined ? { database: { kind: "postgres" as const } } : {}),
    visibility: value.visibility === "public" ? "public" : "private",
    confirmPublic: value.confirmPublic === true,
  };
}
