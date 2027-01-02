// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { z } from "zod";

import type { PaseoToolDefinition, AmbleToolOutputSchema, AmbleToolResult } from "./types.js";

// Identity-owned host metadata only: result objects carry no authority properties.
const outputGuards = new WeakMap<AmbleToolResult, () => void>();
export function retainAmbleToolOutputGuard(
  result: AmbleToolResult,
  assertCurrent: () => void,
): void {
  const prior = outputGuards.get(result);
  const captured = assertCurrent;
  outputGuards.set(
    result,
    prior
      ? () => {
          prior();
          captured();
        }
      : captured,
  );
}
export function assertAmbleToolOutputCurrent(result: AmbleToolResult): void {
  outputGuards.get(result)?.();
}

const EMPTY_OBJECT_JSON_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {},
};

function formatStructuredContentForModel(structuredContent: unknown): string {
  if (
    !structuredContent ||
    typeof structuredContent !== "object" ||
    Array.isArray(structuredContent)
  ) {
    return JSON.stringify(structuredContent);
  }

  const record = structuredContent as Record<string, unknown>;
  const summary: string[] = [];
  for (const [key, value] of Object.entries(record)) {
    if (!Array.isArray(value)) {
      continue;
    }
    summary.push(`${key}_count=${value.length}`);
  }

  const json = JSON.stringify(structuredContent);
  return summary.length > 0 ? `${summary.join("\n")}\n\n${json}` : json;
}

export function addModelVisibleStructuredContent(result: AmbleToolResult): AmbleToolResult {
  assertAmbleToolOutputCurrent(result);
  if (result.structuredContent === undefined || result.content.length > 0) {
    return result;
  }

  const visible: AmbleToolResult = {
    ...result,
    content: [
      {
        type: "text",
        text: formatStructuredContentForModel(result.structuredContent),
      },
    ],
  };
  const guard = outputGuards.get(result);
  if (guard) retainAmbleToolOutputGuard(visible, guard);
  return visible;
}

// Native host tools must advertise the schema the agent MCP endpoint serves.
// @modelcontextprotocol/server converts tool input schemas with zod's
// standard JSON Schema hook at the draft 2020-12 target, so do the same here.
export function serializeAmbleToolInputParameters(
  tool: PaseoToolDefinition,
): Record<string, unknown> {
  if (tool.inputSchema === undefined) {
    return { ...EMPTY_OBJECT_JSON_SCHEMA };
  }
  const schema =
    tool.inputSchema instanceof z.ZodType ? tool.inputSchema : z.object(tool.inputSchema);
  return {
    type: "object",
    ...z.toJSONSchema(schema, { target: "draft-2020-12", io: "input" }),
  };
}

export function toAmbleToolOutputZodSchema(
  outputSchema: AmbleToolOutputSchema,
): z.ZodType<Record<string, unknown>> {
  return outputSchema instanceof z.ZodType ? outputSchema : z.object(outputSchema);
}

export function serializeAmbleToolOutputSchema(
  tool: PaseoToolDefinition,
): Record<string, unknown> | undefined {
  if (tool.outputSchema === undefined) {
    return undefined;
  }
  const json = z.toJSONSchema(toAmbleToolOutputZodSchema(tool.outputSchema), {
    target: "draft-2020-12",
    io: "output",
  });
  return json.type === undefined ? { type: "object", ...json } : json;
}
