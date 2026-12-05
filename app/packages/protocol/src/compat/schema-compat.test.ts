import { describe, expect, it } from "vitest";
import { compareMessageUnions } from "./schema-compat.js";

// One-message unions in the JSON Schema forms zod 4.4 and zod 4.6 emit for the same Zod schema.
const union = (payload: Record<string, unknown>, required: string[] = ["value"]) => ({
  anyOf: [
    {
      type: "object",
      properties: {
        type: { type: "string", const: "m" },
        payload: { type: "object", properties: payload, required },
      },
      required: ["type", "payload"],
    },
  ],
});

const reasons = (writer: Record<string, unknown>, reader: Record<string, unknown>) =>
  compareMessageUnions(writer, reader).incompatible.flatMap((entry) => entry.reasons);

describe("compareMessageUnions across JSON Schema emitter versions", () => {
  const anyOfNullable = union({ value: { anyOf: [{ type: "string" }, { type: "null" }] } });
  const arrayNullable = union({ value: { type: ["string", "null"] } });
  const stringOnly = union({ value: { type: "string" } });

  it("treats a type array like the equivalent anyOf, in both directions", () => {
    expect(reasons(arrayNullable, anyOfNullable)).toEqual([]);
    expect(reasons(anyOfNullable, arrayNullable)).toEqual([]);
  });

  it("still reports a writer type the reader does not accept", () => {
    expect(reasons(arrayNullable, stringOnly)).toEqual([
      "m.payload.value: writer may send null, reader accepts string",
    ]);
  });

  const metadata = { type: "object", properties: { id: { type: "string" } } };
  const statusBranch = {
    type: "object",
    properties: { state: { type: "string", enum: ["on", "off"] } },
    required: ["state"],
  };

  it("accepts a writer intersection when one member fits the reader", () => {
    const writer = union({ value: { allOf: [statusBranch, metadata] } });
    const reader = union({
      value: {
        type: "object",
        properties: { state: { type: "string", enum: ["on", "off"] }, id: { type: "string" } },
        required: ["state"],
      },
    });
    expect(reasons(writer, reader)).toEqual([]);
  });

  it("reports a writer intersection when no member fits the reader", () => {
    const writer = union({ value: { allOf: [statusBranch, metadata] } });
    const reader = union({
      value: { type: "object", properties: { other: { type: "string" } }, required: ["other"] },
    });
    expect(reasons(writer, reader)).toEqual([
      "m.payload.value.other: reader requires it, writer may omit it",
    ]);
  });

  it("requires the writer to fit every member of a reader intersection", () => {
    const writer = union({
      value: { type: "object", properties: { state: { type: "string", enum: ["on", "up"] } } },
    });
    const reader = union({ value: { allOf: [statusBranch, metadata] } });
    expect(reasons(writer, reader)).toEqual([
      "m.payload.value.state: reader requires it, writer may omit it",
      'm.payload.value.state: value "up" not in reader enum',
    ]);
  });

  it("does not count a required reader property with a default as missing", () => {
    const writer = union({ value: { type: "object", properties: {}, required: [] } });
    const caught = union({
      value: {
        type: "object",
        properties: { state: { default: "idle", type: "string" } },
        required: ["state"],
      },
    });
    const plain = union({
      value: { type: "object", properties: { state: { type: "string" } }, required: ["state"] },
    });
    expect(reasons(writer, caught)).toEqual([]);
    expect(reasons(writer, plain)).toEqual([
      "m.payload.value.state: reader requires it, writer may omit it",
    ]);
  });
});
