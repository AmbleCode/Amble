import { describe, expect, test } from "vitest";
import { compileElicitationForm, readElicitationContent } from "./index.js";

const schema = {
  type: "object",
  properties: {
    name: { type: "string", title: "Name" },
    region: { type: "string", enum: ["north, east", "south"] },
    enabled: { type: "boolean", default: true },
    optional: { type: "boolean" },
  },
  required: ["name", "region", "enabled"],
};
const form = () => compileElicitationForm(schema, "Choose settings")!;
const response = (answers: Record<string, unknown>) => ({
  behavior: "allow" as const,
  updatedInput: { answers },
});

describe("bounded MCP form contract", () => {
  test("uses unique property headers, preserves enum commas and returns native primitive content", () => {
    const compiled = form();
    expect(compiled.questions.map((question) => question.header)).toEqual([
      "name",
      "region",
      "enabled",
      "optional",
    ]);
    expect(compiled.questions[0]).toMatchObject({
      options: [],
      allowOther: true,
      multiSelect: false,
    });
    expect(compiled.questions[2].options).toEqual([{ label: "Yes" }, { label: "No" }]);
    expect(
      readElicitationContent(
        compiled,
        response({ name: "Amble", region: "north, east", enabled: "No", optional: "Leave unset" }),
      ),
    ).toEqual({ name: "Amble", region: "north, east", enabled: false });
  });
  test("does not automatically submit defaults", () => {
    expect(readElicitationContent(form(), response({ name: "Amble", region: "south" }))).toBeNull();
  });
  test.each([
    {},
    { name: "", region: "south", enabled: "Yes" },
    { name: " ", region: "south", enabled: "Yes" },
    { name: "Amble", region: "other", enabled: "Yes" },
    { name: "Amble", region: "south", enabled: true },
    { name: "Amble", region: "south", enabled: "true" },
    { name: "Amble", region: "south", enabled: "Yes", injected: "data" },
    { name: "x".repeat(4001), region: "south", enabled: "Yes" },
  ])("rejects missing, forged, blank, wrongly typed or oversized answers %j", (answers) => {
    expect(readElicitationContent(form(), response(answers))).toBeNull();
  });
  test("uses captured definitions despite changed client schema", () => {
    expect(
      readElicitationContent(form(), {
        ...response({ name: "Amble", region: "other", enabled: "Yes" }),
        updatedInput: {
          answers: { name: "Amble", region: "other", enabled: "Yes" },
          requestedSchema: { type: "object" },
        },
      }),
    ).toBeNull();
  });
  test("optional enum skip cannot collide with a real option", () => {
    const compiled = compileElicitationForm(
      {
        type: "object",
        properties: { choice: { type: "string", enum: ["Leave unset", "(Leave unset)"] } },
      },
      "Choose",
    )!;
    expect(compiled.questions[0].options.at(-1)?.label).toBe("((Leave unset))");
    expect(readElicitationContent(compiled, response({ choice: "Leave unset" }))).toEqual({
      choice: "Leave unset",
    });
    expect(readElicitationContent(compiled, response({ choice: "((Leave unset))" }))).toEqual({});
  });
  test("empty object remains a confirmation and denial contains no values", () => {
    const compiled = compileElicitationForm({ type: "object", properties: {} }, "Confirm")!;
    expect(compiled.questions).toEqual([]);
    expect(readElicitationContent(compiled, { behavior: "allow" })).toEqual({});
    expect(readElicitationContent(compiled, { behavior: "deny" })).toBeNull();
  });
  test.each([
    { type: "array", items: {} },
    { type: "object", properties: { field: { type: "string", not: null } }, required: ["field"] },
    { type: "object", properties: {}, required: ["absent"] },
    { type: "object", properties: {}, additionalProperties: true },
    {
      type: "object",
      properties: { field: { type: "number", multipleOf: 2 } },
      required: ["field"],
    },
    { type: "object", properties: { field: { type: "number" } } },
    { type: "object", properties: { field: { type: "number", enum: [1] } }, required: ["field"] },
    { type: "object", properties: { field: { type: "string", minimum: 1 } }, required: ["field"] },
    {
      type: "object",
      properties: { field: { type: "integer", minimum: 5, maximum: 1 } },
      required: ["field"],
    },
    {
      type: "object",
      properties: { field: { type: "integer", minimum: 1, default: 0 } },
      required: ["field"],
    },
    { type: "object", properties: { field: { type: "object" } }, required: ["field"] },
    {
      type: "object",
      properties: { field: { type: "string", maxLength: 4 } },
      required: ["field"],
    },
    {
      type: "object",
      properties: { field: { type: "string", format: "email" } },
      required: ["field"],
    },
    {
      type: "object",
      properties: { field: { type: "string", format: "password" } },
      required: ["field"],
    },
    { type: "object", properties: { field: { type: "string", enum: ["x", "x"] } } },
    { type: "object", properties: { field: { type: "string", enum: [" x"] } } },
    {
      type: "object",
      properties: { field: { type: "string", enum: ["x"], enumNames: ["Title"] } },
    },
    { type: "object", properties: { field: { type: "boolean", default: "true" } } },
    { type: "object", properties: { field: { type: "string" } } },
    { type: "object", properties: { constructor: { type: "boolean" } } },
    {
      type: "object",
      properties: Object.fromEntries(
        Array.from({ length: 13 }, (_, i) => [`f${i}`, { type: "boolean" }]),
      ),
    },
  ])("declines unsupported schemas instead of ignoring constraints %j", (unsupported) => {
    expect(compileElicitationForm(unsupported, "Choose")).toBeNull();
  });
  test("accepts nullable native metadata without inventing constraints", () => {
    expect(
      compileElicitationForm(
        {
          type: "object",
          $schema: null,
          required: ["field"],
          properties: {
            field: {
              type: "string",
              format: null,
              minLength: null,
              maxLength: null,
              title: null,
              description: null,
              default: null,
            },
          },
        },
        "Enter",
      ),
    ).not.toBeNull();
  });
  describe("bounded numbers", () => {
    const numeric = compileElicitationForm(
      {
        type: "object",
        properties: {
          seats: { type: "integer", minimum: 1, maximum: 10 },
          ratio: { type: "number", maximum: 1 },
        },
        required: ["seats", "ratio"],
      },
      "Size",
    )!;
    test("asks as free text and returns typed numbers", () => {
      expect(numeric.questions[0]).toMatchObject({ allowOther: true, options: [] });
      expect(readElicitationContent(numeric, response({ seats: "3", ratio: "0.5" }))).toEqual({
        seats: 3,
        ratio: 0.5,
      });
    });
    test.each([
      { seats: "0", ratio: "0.5" },
      { seats: "11", ratio: "0.5" },
      { seats: "2.5", ratio: "0.5" },
      { seats: "3", ratio: "1.5" },
      { seats: "abc", ratio: "0.5" },
      { seats: "Infinity", ratio: "0.5" },
      { seats: "0x10", ratio: "0.5" },
      { seats: "", ratio: "0.5" },
    ])("rejects out-of-range or non-numeric answers %j", (answers) => {
      expect(readElicitationContent(numeric, response(answers))).toBeNull();
    });
  });
});
