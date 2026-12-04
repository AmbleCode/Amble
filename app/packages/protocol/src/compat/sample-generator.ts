import { z } from "zod";

/**
 * Builds representative wire messages from a zod schema's input JSON schema.
 *
 * Used by the cross-version compatibility checks: samples generated from the previous
 * release's schemas are replayed against the current schemas, and the reverse. Every
 * generated sample is validated against its own schema first, so a sample can only
 * describe something the originating peer would really accept or send.
 *
 * Two shapes per object: "min" (required properties only) and "max" (every property).
 * Unions produce one sample per branch.
 */
type Json = Record<string, unknown>;

const MAX_DEPTH = 7;
const MAX_VARIANTS = 24;

function isObject(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function toInputJsonSchema(schema: z.ZodType): Json {
  return z.toJSONSchema(schema, {
    io: "input",
    unrepresentable: "any",
    cycles: "ref",
    reused: "inline",
  }) as Json;
}

class Generator {
  constructor(private readonly root: Json) {}

  private resolve(node: Json): Json {
    const ref = node.$ref;
    if (typeof ref !== "string") return node;
    const parts = ref.replace(/^#\/?/, "").split("/").filter(Boolean);
    let current: unknown = this.root;
    for (const part of parts) {
      if (!isObject(current)) return {};
      current = current[part.replace(/~1/g, "/").replace(/~0/g, "~")];
    }
    return isObject(current) ? current : {};
  }

  variants(rawNode: unknown, mode: "min" | "max", depth: number): unknown[] {
    if (!isObject(rawNode)) return [undefined];
    const node = this.resolve(rawNode);
    if (depth > MAX_DEPTH) return [undefined];
    if ("const" in node) return [node.const];
    if (Array.isArray(node.enum)) return mode === "max" ? node.enum.slice(0, 4) : [node.enum[0]];
    const branches = (Array.isArray(node.anyOf) ? node.anyOf : node.oneOf) as unknown[] | undefined;
    if (Array.isArray(branches)) {
      const out: unknown[] = [];
      for (const branch of branches) {
        for (const value of this.variants(branch, mode, depth + 1)) {
          if (value !== undefined) out.push(value);
          if (out.length >= MAX_VARIANTS) return out;
        }
      }
      return out.length > 0 ? out : [undefined];
    }
    if (Array.isArray(node.allOf)) {
      const merged: Json = {};
      for (const part of node.allOf) {
        const resolved = isObject(part) ? this.resolve(part) : {};
        Object.assign(merged, resolved, {
          properties: {
            ...(isObject(merged.properties) ? merged.properties : {}),
            ...(isObject(resolved.properties) ? resolved.properties : {}),
          },
          required: [
            ...(Array.isArray(merged.required) ? merged.required : []),
            ...(Array.isArray(resolved.required) ? resolved.required : []),
          ],
        });
      }
      return this.variants(merged, mode, depth + 1);
    }
    const type = Array.isArray(node.type)
      ? (node.type.find((candidate) => candidate !== "null") ?? "null")
      : node.type;
    switch (type) {
      case "object":
        return this.objectVariants(node, mode, depth);
      case "array": {
        const item = this.variants(node.items, mode, depth + 1);
        const minItems = typeof node.minItems === "number" ? node.minItems : 0;
        if (mode === "min" && minItems === 0) return [[]];
        const usable = item.filter((value) => value !== undefined);
        if (usable.length === 0) return [[]];
        return [Array.from({ length: Math.max(1, minItems) }, () => usable[0])];
      }
      case "string":
        return [this.string(node)];
      case "integer":
      case "number": {
        const min = typeof node.minimum === "number" ? node.minimum : undefined;
        const exMin = typeof node.exclusiveMinimum === "number" ? node.exclusiveMinimum : undefined;
        const max = typeof node.maximum === "number" ? node.maximum : undefined;
        let value = min ?? (exMin === undefined ? 1 : exMin + 1);
        if (max !== undefined && value > max) value = max;
        return [value];
      }
      case "boolean":
        return mode === "max" ? [true, false] : [false];
      case "null":
        return [null];
      default:
        return mode === "max" ? ["x"] : [undefined];
    }
  }

  private string(node: Json): string {
    const format = node.format;
    if (format === "uuid") return "123e4567-e89b-42d3-a456-426614174000";
    if (format === "date-time") return "2026-01-01T00:00:00.000Z";
    if (format === "email") return "a@example.com";
    if (format === "uri" || format === "url") return "https://example.com/x";
    const minLength = typeof node.minLength === "number" ? node.minLength : 1;
    const base = "x".repeat(Math.max(1, minLength));
    return typeof node.maxLength === "number" ? base.slice(0, node.maxLength) : base;
  }

  private objectVariants(node: Json, mode: "min" | "max", depth: number): unknown[] {
    const properties = isObject(node.properties) ? node.properties : {};
    const required = new Set(Array.isArray(node.required) ? (node.required as string[]) : []);
    const keys = Object.keys(properties).filter((key) => mode === "max" || required.has(key));
    if (keys.length === 0 && isObject(node.additionalProperties)) {
      const inner = this.variants(node.additionalProperties, mode, depth + 1).filter(
        (value) => value !== undefined,
      );
      return mode === "max" && inner.length > 0 ? [{ k: inner[0] }] : [{}];
    }
    const perKey = keys.map((key) => ({
      key,
      values: this.variants(properties[key], mode, depth + 1).filter(
        (value) => value !== undefined,
      ),
    }));
    const count = Math.min(
      MAX_VARIANTS,
      Math.max(1, ...perKey.map((entry) => entry.values.length)),
    );
    const out: unknown[] = [];
    for (let index = 0; index < count; index += 1) {
      const sample: Json = {};
      let complete = true;
      for (const { key, values } of perKey) {
        if (values.length === 0) {
          if (required.has(key)) complete = false;
          continue;
        }
        sample[key] = values[index % values.length];
      }
      if (complete) out.push(sample);
    }
    return out.length > 0 ? out : [{}];
  }
}

export interface GeneratedSample {
  readonly mode: "min" | "max";
  readonly type: string | undefined;
  readonly value: unknown;
}

export function generateSamples(schema: z.ZodType): GeneratedSample[] {
  const root = toInputJsonSchema(schema);
  const generator = new Generator(root);
  const samples: GeneratedSample[] = [];
  const seen = new Set<string>();
  const topBranches = root.anyOf ?? root.oneOf;
  const top = Array.isArray(topBranches) ? (topBranches as unknown[]) : [root];
  for (const mode of ["min", "max"] as const) {
    const values = top.flatMap((branch) => generator.variants(branch, mode, 0));
    for (const value of values) {
      if (value === undefined) continue;
      // A sample must be one the originating peer would accept. An older release can carry a
      // schema that throws instead of returning a verdict (song.bot-desktop.response declared two
      // `open` results in one discriminated union), so that one message cannot be replayed; the
      // structural comparison still covers it.
      let accepted = false;
      try {
        accepted = schema.safeParse(value).success;
      } catch {
        accepted = false;
      }
      if (!accepted) continue;
      const key = JSON.stringify(value);
      if (seen.has(key)) continue;
      seen.add(key);
      const type = isObject(value) && typeof value.type === "string" ? value.type : undefined;
      samples.push({ mode, type, value });
    }
  }
  return samples;
}
