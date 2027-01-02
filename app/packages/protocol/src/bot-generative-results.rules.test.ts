import { describe, expect, it } from "vitest";
import { GENERATIVE_RESULT_SCHEMAS, TableArgsSchema } from "./bot-generative-results.js";

describe("every problem at once", () => {
  const paths = (schema: { safeParse(value: unknown): unknown }, value: unknown) =>
    (
      schema.safeParse(value) as { error?: { issues: { path: PropertyKey[] }[] } }
    ).error?.issues.map((issue) => issue.path.join(".")) ?? [];

  it("reports cross-field problems beside a wrong type", () => {
    expect(
      paths(TableArgsSchema, {
        title: 4,
        basis: "read",
        columns: ["A", "A"],
        rows: [{ cells: ["x"] }],
      }),
    ).toEqual(["title", "sources", "columns", "rows"]);
  });

  it.each([null, 7, "text", [], {}, { fields: [null], rows: [null], points: [null], places: 3 }])(
    "refuses %j without throwing",
    (value) => {
      for (const [name, schema] of Object.entries(GENERATIVE_RESULT_SCHEMAS)) {
        expect(schema.safeParse(value).success, name).toBe(false);
      }
    },
  );
});
