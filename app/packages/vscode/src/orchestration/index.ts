import type { OrchestrationModelDto, OrchestrationPatchDto } from "../contracts";

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function identifier(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.trim().length > 0 &&
    value.length <= 256 &&
    Array.from(value).every(
      (character) => character.charCodeAt(0) >= 32 && character.charCodeAt(0) !== 127,
    )
  );
}
function model(value: unknown): value is OrchestrationModelDto {
  return (
    record(value) &&
    Object.keys(value).length === 2 &&
    Object.hasOwn(value, "provider") &&
    Object.hasOwn(value, "model") &&
    identifier(value.provider) &&
    identifier(value.model)
  );
}

/** This panel can patch only model orchestration, never keys/env or other host config. */
export function parseOrchestrationPatch(value: unknown): OrchestrationPatchDto | undefined {
  if (!record(value)) return;
  const keys = Object.keys(value);
  if (
    !keys.length ||
    keys.some((key) => !["enabled", "maxWorkers", "orchestrator", "subAgents"].includes(key))
  )
    return;
  if (Object.hasOwn(value, "enabled") && typeof value.enabled !== "boolean") return;
  if (
    Object.hasOwn(value, "maxWorkers") &&
    (typeof value.maxWorkers !== "number" ||
      !Number.isInteger(value.maxWorkers) ||
      value.maxWorkers < 1 ||
      value.maxWorkers > 10)
  )
    return;
  if (
    Object.hasOwn(value, "orchestrator") &&
    value.orchestrator !== null &&
    !model(value.orchestrator)
  )
    return;
  if (
    Object.hasOwn(value, "subAgents") &&
    (!Array.isArray(value.subAgents) ||
      value.subAgents.length > 128 ||
      !value.subAgents.every(model))
  )
    return;
  return structuredClone(value) as OrchestrationPatchDto;
}
