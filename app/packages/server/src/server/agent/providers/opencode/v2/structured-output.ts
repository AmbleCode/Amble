// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { createRequire } from "node:module";
import type { Ajv } from "ajv";
import { z } from "zod";
import type { SessionMessageInfo } from "@opencode/client";

export const STRUCTURED_OUTPUT_TOOL = "amble_structured_output";
// COMPAT(amble-tool-prefix): the `lyre_` (v0.2.0-v0.2.4) and `paseo_` names stay recognized
// in saved sessions; remove after 2027-04-26.
export const LEGACY_STRUCTURED_OUTPUT_TOOLS = [
  "lyre_structured_output",
  "paseo_structured_output",
] as const;

export function isStructuredOutputTool(name: string): boolean {
  return (
    name === STRUCTURED_OUTPUT_TOOL ||
    (LEGACY_STRUCTURED_OUTPUT_TOOLS as readonly string[]).includes(name)
  );
}
const require = createRequire(import.meta.url);
let schemaCompiler: Ajv | undefined;

/** Ajv loads with the first structured turn, not with the daemon. */
function loadSchemaCompiler(): Ajv {
  if (!schemaCompiler) {
    const ajv = require("ajv") as typeof import("ajv");
    schemaCompiler = new ajv.Ajv({ strict: false, allErrors: true });
  }
  return schemaCompiler;
}

export function structuredOutput(input: unknown) {
  const schema = z.union([z.boolean(), z.record(z.string(), z.json())]).parse(input);
  const schemas = loadSchemaCompiler();
  const validate = schemas.compile(schema);
  return {
    schema,
    assert(history: SessionMessageInfo[]) {
      const start = history.findLastIndex((message) => message.type === "user");
      for (const message of history.slice(start + 1)) {
        if (message.type !== "assistant") continue;
        for (const part of message.content) {
          if (
            part.type !== "tool" ||
            !isStructuredOutputTool(part.name) ||
            part.state.status !== "completed"
          )
            continue;
          const result = part.state.metadata?.paseoStructuredOutput;
          if (result === undefined) continue;
          if (!validate(result))
            throw new Error(
              `Invalid OpenCode structured output: ${schemas.errorsText(validate.errors)}`,
            );
          return;
        }
      }
      throw new Error("OpenCode finished without submitting the required structured output");
    },
  };
}
