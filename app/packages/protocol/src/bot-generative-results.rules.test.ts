import { describe, expect, it } from "vitest";
import {
  FormArgsSchema,
  GENERATIVE_RESULT_SCHEMAS,
  TableArgsSchema,
  asksForSecret,
} from "./bot-generative-results.js";

describe("the secret-word filter", () => {
  it.each([
    "Token budget",
    "token_budget",
    "tokenBudget",
    "Max tokens",
    "How many tokens a day?",
    "Secret Santa budget",
    "Secret ingredient",
    "Verification preferences",
    "Verification status",
    "Pin colour",
    "Pin color",
    "Map pin",
    "Drop a pin near the venue",
    "Pin this message for the team?",
  ])("allows %s", (text) => {
    expect(asksForSecret(text)).toBe(false);
    expect(
      FormArgsSchema.safeParse({
        title: text,
        description: text,
        fields: [{ id: "a", label: text, help: text, type: "text" }],
      }).success,
    ).toBe(true);
  });

  it.each([
    "Token",
    "API token",
    "Paste your GitHub token",
    "access_token",
    "accessToken",
    "Token value",
    "Token limit code",
    "Secret",
    "Client secret",
    "Secret answer",
    "Secret Santa password",
    "Verification",
    "Verification code",
    "Verification status code",
    "PIN",
    "Your PIN",
    "PIN code",
    "Card pin",
    "Pin number",
    "Map pin code",
    "Top secret key",
    "Token budget and your API token",
  ])("refuses %s", (text) => {
    expect(asksForSecret(text)).toBe(true);
  });

  it.each(["title", "description", "submitLabel"])("still reads the form's %s", (key) => {
    const form = { title: "Setup", fields: [{ id: "a", label: "Value", type: "text" }] };
    expect(FormArgsSchema.safeParse({ ...form, [key]: "Enter your PIN" }).success).toBe(false);
  });
});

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

  it("reports a credential beside a malformed field", () => {
    expect(
      paths(FormArgsSchema, {
        title: "Setup",
        fields: [
          { id: "a", label: "A", type: "select" },
          { label: "Password", type: "date" },
        ],
      }),
    ).toEqual(
      expect.arrayContaining(["fields.0.options", "fields.1.id", "fields.1.type", "fields"]),
    );
  });

  it.each([null, 7, "text", [], {}, { fields: [null], rows: [null], points: [null], places: 3 }])(
    "refuses %j without throwing",
    (value) => {
      for (const [name, schema] of Object.entries(GENERATIVE_RESULT_SCHEMAS)) {
        if (name === "show_activity_report" && JSON.stringify(value) === "{}") continue;
        expect(schema.safeParse(value).success, name).toBe(false);
      }
    },
  );
});
