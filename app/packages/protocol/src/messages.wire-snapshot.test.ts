import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync, gzipSync } from "node:zlib";
import { describe, expect, test } from "vitest";
import { z } from "zod";
import { generateSamples, toInputJsonSchema } from "./compat/sample-generator.js";
import * as messages from "./messages.js";

const snapshotPath = fileURLToPath(
  new URL("../tests/fixtures/wire-snapshot.json.gz", import.meta.url),
);

function isZodSchema(value: unknown): value is z.ZodType {
  return typeof value === "object" && value !== null && "_zod" in value;
}

function toInputJsonSchemaSafe(schema: z.ZodType): unknown {
  try {
    return toInputJsonSchema(schema);
  } catch (err) {
    return { __inputError: err instanceof Error ? err.message : String(err) };
  }
}

function toOutputJsonSchemaSafe(schema: z.ZodType): unknown {
  try {
    return z.toJSONSchema(schema, {
      io: "output",
      unrepresentable: "any",
      cycles: "ref",
      reused: "inline",
    });
  } catch (err) {
    return { __outputError: err instanceof Error ? err.message : String(err) };
  }
}

function optionTypeLiterals(schema: { options: readonly unknown[] }): string[] {
  return schema.options.map((opt) => {
    const shape = (opt as { shape?: { type?: { value?: unknown } } }).shape;
    return String(shape?.type?.value ?? "?");
  });
}

interface WireSample {
  mode: "min" | "max";
  type: string;
  value: unknown;
  parsed: unknown;
}

interface WireSnapshot {
  exports: Record<string, "schema" | "function" | "other">;
  discriminators: {
    SessionInboundMessageSchema: string[];
    SessionOutboundMessageSchema: string[];
    WSInboundMessageSchema: string[];
    WSOutboundMessageSchema: string[];
  };
  inputJsonSchemas: Record<string, unknown>;
  outputJsonSchemas: Record<string, unknown>;
  inboundSamples: WireSample[];
  outboundSamples: WireSample[];
}

function safeParseOption(unionSchema: z.ZodType, option: z.ZodType, value: unknown): unknown {
  try {
    return unionSchema.parse(value);
  } catch {
    return option.parse(value);
  }
}

function collectUnionSamples(unionSchema: { options: readonly z.ZodType[] }): WireSample[] {
  const out: WireSample[] = [];
  for (const option of unionSchema.options) {
    const type = String(
      (option as { shape?: { type?: { value?: unknown } } }).shape?.type?.value ?? "?",
    );
    try {
      const samples = generateSamples(option);
      const seenModes = new Set<string>();
      for (const sample of samples) {
        if (seenModes.has(sample.mode)) continue;
        seenModes.add(sample.mode);
        out.push({
          mode: sample.mode,
          type,
          value: sample.value,
          parsed: safeParseOption(unionSchema as unknown as z.ZodType, option, sample.value),
        });
      }
    } catch (err) {
      out.push({
        mode: "min",
        type,
        value: null,
        parsed: { __sampleError: err instanceof Error ? err.message : String(err) },
      });
    }
  }
  return out;
}

function buildCurrentSnapshot(): WireSnapshot {
  const exports: WireSnapshot["exports"] = {};
  const inputJsonSchemas: Record<string, unknown> = {};
  const outputJsonSchemas: Record<string, unknown> = {};

  for (const key of Object.keys(messages).sort()) {
    const value = (messages as Record<string, unknown>)[key];
    if (isZodSchema(value)) {
      exports[key] = "schema";
      inputJsonSchemas[key] = toInputJsonSchemaSafe(value);
      outputJsonSchemas[key] = toOutputJsonSchemaSafe(value);
    } else if (typeof value === "function") {
      exports[key] = "function";
    } else {
      exports[key] = "other";
    }
  }

  return {
    exports,
    discriminators: {
      SessionInboundMessageSchema: optionTypeLiterals(messages.SessionInboundMessageSchema),
      SessionOutboundMessageSchema: optionTypeLiterals(messages.SessionOutboundMessageSchema),
      WSInboundMessageSchema: optionTypeLiterals(messages.WSInboundMessageSchema),
      WSOutboundMessageSchema: optionTypeLiterals(messages.WSOutboundMessageSchema),
    },
    inputJsonSchemas,
    outputJsonSchemas,
    inboundSamples: collectUnionSamples(messages.SessionInboundMessageSchema),
    outboundSamples: collectUnionSamples(messages.SessionOutboundMessageSchema),
  };
}

if (process.env.WIRE_SNAPSHOT_WRITE === "1") {
  const snap = buildCurrentSnapshot();
  mkdirSync(dirname(snapshotPath), { recursive: true });
  writeFileSync(snapshotPath, gzipSync(JSON.stringify(snap), { level: 9 }));
}

describe("messages wire snapshot", () => {
  const snapshot = JSON.parse(
    gunzipSync(readFileSync(snapshotPath)).toString("utf8"),
  ) as WireSnapshot;
  const current = buildCurrentSnapshot();

  test("snapshot fixture exists", () => {
    expect(existsSync(snapshotPath)).toBe(true);
  });

  test("exported runtime symbols match snapshot", () => {
    expect(current.exports).toEqual(snapshot.exports);
  });

  test("union discriminators and order match snapshot", () => {
    expect(current.discriminators).toEqual(snapshot.discriminators);
  });

  test("every exported schema input JSON Schema matches snapshot", () => {
    for (const [name, expected] of Object.entries(snapshot.inputJsonSchemas)) {
      expect(current.inputJsonSchemas[name], `input schema mismatch for ${name}`).toEqual(expected);
    }
    expect(Object.keys(current.inputJsonSchemas).sort()).toEqual(
      Object.keys(snapshot.inputJsonSchemas).sort(),
    );
  });

  test("every exported schema output JSON Schema matches snapshot", () => {
    for (const [name, expected] of Object.entries(snapshot.outputJsonSchemas)) {
      expect(current.outputJsonSchemas[name], `output schema mismatch for ${name}`).toEqual(
        expected,
      );
    }
  });

  test("all snapshotted inbound message samples parse identically", () => {
    expect(snapshot.inboundSamples.length).toBeGreaterThan(200);
    for (const sample of snapshot.inboundSamples) {
      if (sample.value === null) continue;
      expect(
        messages.SessionInboundMessageSchema.parse(sample.value),
        `inbound sample mismatch for ${sample.type}:${sample.mode}`,
      ).toEqual(sample.parsed);
    }
  });

  test("all snapshotted outbound message samples parse identically", () => {
    expect(snapshot.outboundSamples.length).toBeGreaterThan(200);
    for (const sample of snapshot.outboundSamples) {
      if (sample.value === null) continue;
      expect(
        messages.SessionOutboundMessageSchema.parse(sample.value),
        `outbound sample mismatch for ${sample.type}:${sample.mode}`,
      ).toEqual(sample.parsed);
    }
  });
});
