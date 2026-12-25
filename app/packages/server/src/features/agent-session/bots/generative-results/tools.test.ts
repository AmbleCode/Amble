import { expect, test } from "vitest";
import { BOT_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/bot-creation";
import type { PaseoToolDefinition } from "../../../../server/agent/tools/types.js";
import { registerBotsAgentToolsInScope, type BotsAgentToolsPort } from "../agent-tools/tools.js";
import { GENERATIVE_RESULT_INVALID, showGenerativeResult, showImageResult } from "./tools.js";
import { mkdir, realpath, symlink, truncate, writeFile } from "node:fs/promises";
import path from "node:path";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";

const descriptor = {
  version: 1,
  dotId: "dot-a",
  name: "A",
  instructions: "You are A",
  createdAt: 1,
};
const port = {
  authorize: async () => true,
  candidates: async () => ({
    agents: [
      { agentId: "owner", labels: {}, status: "idle", provider: "claude" },
      {
        agentId: "bot-a",
        labels: { [BOT_AGENT_DESCRIPTOR_LABEL]: JSON.stringify(descriptor) },
        status: "idle",
        provider: "codex",
      },
    ],
  }),
} as unknown as BotsAgentToolsPort;

function tools(callerAgentId: string) {
  const map = new Map<string, PaseoToolDefinition>();
  registerBotsAgentToolsInScope({ callerAgentId, agentSchemas: true }, port, (name, config, h) => {
    map.set(name, { name, ...config, handler: h });
  });
  return map;
}

const bar = {
  title: "Revenue by team",
  basis: "given",
  points: [
    { label: "Sales", value: 120 },
    { label: "Support", value: 45 },
  ],
};

test("a Bot's chart comes back checked, and nothing else is returned or written", async () => {
  const result = await tools("bot-a").get("show_bar_chart")!.handler(bar, {});
  expect(result).toEqual({
    content: [],
    structuredContent: {
      type: "shown",
      component: "show_bar_chart",
      value: bar,
      note: "The bar chart is now on screen for the person.",
    },
  });
});

test("a places card comes back checked, and a route must name its places", async () => {
  const places = {
    title: "Vienna",
    basis: "given",
    places: [
      { name: "Café Central", lat: 48.2104, lon: 16.3656 },
      { name: "Albertina", lat: 48.2047, lon: 16.3683 },
    ],
  };
  const result = await tools("bot-a").get("show_places")!.handler(places, {});
  expect(result.structuredContent).toMatchObject({
    type: "shown",
    component: "show_places",
    value: places,
  });
  await expect(
    tools("bot-a")
      .get("show_places")!
      .handler({ ...places, route: { to: 2 } }, {}),
  ).rejects.toThrow("BOT_GENERATIVE_RESULT_INVALID");
  await expect(
    tools("bot-a")
      .get("show_places")!
      .handler({ ...places, places: [{ name: "Half", lat: 1 }] }, {}),
  ).rejects.toThrow("lat");
});

test("a page card comes back checked and takes only a published id", async () => {
  const result = await tools("bot-a").get("show_page")!.handler({ artifactId: "art_01J" }, {});
  expect(result.structuredContent).toMatchObject({
    type: "shown",
    component: "show_page",
    value: { artifactId: "art_01J" },
  });
  await expect(
    tools("bot-a").get("show_page")!.handler({ artifactId: "../etc" }, {}),
  ).rejects.toThrow("BOT_GENERATIVE_RESULT_INVALID");
});

test("only a Bot may draw: an ordinary agent is refused before its arguments are read", async () => {
  await expect(tools("owner").get("show_table")!.handler({}, {})).rejects.toThrow(
    "BOT_AGENT_SETUP_DENIED",
  );
});

test("no drawing tools without the Bots tool scope or in a voice-only session", () => {
  const none = new Map<string, unknown>();
  registerBotsAgentToolsInScope({ callerAgentId: "bot-a", agentSchemas: false }, port, (name) =>
    none.set(name, true),
  );
  registerBotsAgentToolsInScope(
    { callerAgentId: "bot-a", agentSchemas: true, voiceOnly: true },
    port,
    (name) => none.set(name, true),
  );
  expect([...none.keys()]).toEqual([]);
});

test.each([
  ["unknown field", { ...bar, html: "<b>x</b>" }],
  [
    "too many bars",
    { ...bar, points: Array.from({ length: 25 }, (_, i) => ({ label: `${i}`, value: i })) },
  ],
  ["blank title", { ...bar, title: "   " }],
  ["direction override", { ...bar, title: "evil‮txt" }],
  ["not a number", { ...bar, points: [{ label: "A", value: "12" }] }],
  ["infinity", { ...bar, points: [{ label: "A", value: Number.POSITIVE_INFINITY }] }],
  ["read without sources", { ...bar, basis: "read" }],
  ["a javascript address", { ...bar, sources: [{ title: "x", url: "javascript:alert(1)" }] }],
  [
    "an address with sign-in parts",
    { ...bar, sources: [{ title: "x", url: "https://u:p@a.example/" }] },
  ],
])("a bar chart with %s is refused with the code", (_, args) => {
  expect(() => showGenerativeResult("show_bar_chart", args)).toThrow(GENERATIVE_RESULT_INVALID);
});

test("the refusal names the field so the Bot can correct it", () => {
  expect(() =>
    showGenerativeResult("show_line_chart", {
      title: "Signups",
      basis: "given",
      labels: ["W1", "W2", "W3"],
      series: [{ name: "Signups", values: [1, 2] }],
    }),
  ).toThrow(`${GENERATIVE_RESULT_INVALID}: series: Every series needs exactly one value per label`);
});

test("the refusal lists every problem at once, including past a wrong type", () => {
  expect(() =>
    showGenerativeResult("show_table", {
      title: 4,
      basis: "read",
      columns: ["A", "A"],
      rows: [{ cells: ["only one"] }],
    }),
  ).toThrow(
    `${GENERATIVE_RESULT_INVALID}: title: Invalid input: expected string, received number; sources: Name the sources you read; columns: Column labels must be unique; rows: Every row needs exactly one cell per column`,
  );
});

test("pie, progress and table bounds", () => {
  expect(() =>
    showGenerativeResult("show_pie_chart", {
      title: "Split",
      basis: "given",
      points: [{ label: "A", value: 0 }],
    }),
  ).toThrow(GENERATIVE_RESULT_INVALID);
  expect(() =>
    showGenerativeResult("show_progress", {
      title: "Budget",
      basis: "given",
      points: [{ label: "Spent", value: 5, target: 0 }],
    }),
  ).toThrow(GENERATIVE_RESULT_INVALID);
  const table = {
    title: "Teams",
    columns: ["Team", "Hours"],
    rows: [{ cells: ["Product", 24] }],
  };
  expect(showGenerativeResult("show_table", table).value).toEqual(table);
  expect(() => showGenerativeResult("show_table", { ...table, columns: ["A", "A"] })).toThrow(
    GENERATIVE_RESULT_INVALID,
  );
  expect(() =>
    showGenerativeResult("show_table", { ...table, rows: [{ cells: ["Product"] }] }),
  ).toThrow(GENERATIVE_RESULT_INVALID);
  const wide = "x".repeat(300);
  expect(() =>
    showGenerativeResult("show_table", {
      ...table,
      rows: Array.from({ length: 100 }, () => ({ cells: [wide, 1] })),
    }),
  ).toThrow(`${GENERATIVE_RESULT_INVALID}: rows: Keep the table under 20000 characters`);
});

test("questions say the answer comes later, and never claim an approval", () => {
  const choices = {
    title: "Which environment should this go to?",
    options: [{ label: "Staging" }, { label: "Production", description: "Live customers" }],
  };
  expect(showGenerativeResult("show_choices", choices).note).toContain("next message");
  expect(() =>
    showGenerativeResult("show_choices", {
      ...choices,
      options: [{ label: "Same" }, { label: "Same" }],
    }),
  ).toThrow(GENERATIVE_RESULT_INVALID);
  expect(() =>
    showGenerativeResult("show_choices", { ...choices, options: [{ label: "Only one" }] }),
  ).toThrow(GENERATIVE_RESULT_INVALID);
});

test("pick-several and Other travel beside the value, which older apps check strictly", () => {
  const options = [{ label: "Lint" }, { label: "Tests" }];
  expect(
    showGenerativeResult("show_choices", { title: "Fix?", options, multiple: true, other: true }),
  ).toMatchObject({
    value: { title: "Fix?", options },
    choice: { multiple: true, other: true },
  });
  const plain = showGenerativeResult("show_choices", { title: "Fix?", options, multiple: false });
  expect(plain.value).toEqual({ title: "Fix?", options });
  expect(plain).not.toHaveProperty("choice");
});

const form = {
  title: "Book the room",
  fields: [
    { id: "day", label: "Which day", type: "text", required: true },
    { id: "size", label: "Room size", type: "select", options: ["Small", "Large"] },
  ],
};

test("a form comes back checked", () => {
  expect(showGenerativeResult("show_form", form).value).toEqual(form);
});

test.each([
  ["a password label", { id: "value", label: "Your password", type: "text" }],
  ["a secret id", { id: "api_key", label: "Value", type: "text" }],
  ["a one-time code", { id: "value", label: "One-time code", type: "number" }],
  ["a PIN in the help", { id: "value", label: "Value", help: "Your PIN", type: "text" }],
  ["a card number", { id: "value", label: "Card number", type: "text" }],
])("a form asking for %s is refused", (_, field) => {
  expect(() => showGenerativeResult("show_form", { title: "Sign in", fields: [field] })).toThrow(
    "request_login",
  );
});

test.each([
  ["a select without options", { id: "a", label: "A", type: "select" }],
  ["a password type", { id: "a", label: "A", type: "password" }],
  ["a minimum above its maximum", { id: "a", label: "A", type: "number", min: 2, max: 1 }],
])("a form with %s is refused", (_, field) => {
  expect(() => showGenerativeResult("show_form", { title: "T", fields: [field] })).toThrow(
    GENERATIVE_RESULT_INVALID,
  );
});

test("ordinary words that contain a short secret word are allowed", () => {
  const fields = [{ id: "topping", label: "Shipping option", type: "text" }];
  expect(() => showGenerativeResult("show_form", { title: "Hotpot", fields })).not.toThrow();
});

test("cards and the report are bounded", () => {
  expect(() =>
    showGenerativeResult("show_metrics", {
      title: "This month",
      basis: "read",
      metrics: [{ label: "Sales", value: "120" }],
    }),
  ).toThrow(GENERATIVE_RESULT_INVALID);
  expect(() => showGenerativeResult("show_activity_report", { days: 91 })).toThrow(
    GENERATIVE_RESULT_INVALID,
  );
  expect(showGenerativeResult("show_activity_report", {}).note).toContain("not given the figures");
  expect(() =>
    showGenerativeResult("show_record", {
      title: "Order",
      fields: [{ label: "Id", value: "1" }],
      link: "https://example.com",
    }),
  ).toThrow(GENERATIVE_RESULT_INVALID);
});

test("an image card accepts only an allowed local image and stamps its host mtime", async () => {
  const root = await createTempDir("amble-card-image-", { cleanup: "manual" });
  const previous = process.env.AMBLE_HOME;
  process.env.AMBLE_HOME = root;
  try {
    await mkdir(path.join(root, "images"), { recursive: true });
    await mkdir(path.join(root, "uploads"), { recursive: true });
    const image = path.join(root, "images", "shot.png");
    await writeFile(image, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const canonical = await realpath(image);
    const result = await tools("bot-a")
      .get("show_image")!
      .handler({ path: image, title: "Preview", mtime: 1 }, {});
    expect(result.structuredContent).toMatchObject({
      type: "shown",
      component: "show_image",
      value: { path: canonical, title: "Preview" },
    });
    const value = (result.structuredContent as { value: { mtime: number } }).value;
    expect(value.mtime).toBeGreaterThan(1);

    await expect(
      tools("bot-a")
        .get("show_image")!
        .handler({ path: path.join(root, "images", "missing.png") }, {}),
    ).rejects.toThrow(`${GENERATIVE_RESULT_INVALID}: path: image file not found`);
    await expect(
      tools("bot-a").get("show_image")!.handler({ path: "../../etc/passwd.png" }, {}),
    ).rejects.toThrow("invalid local image path");
    await expect(
      tools("bot-a")
        .get("show_image")!
        .handler({ path: path.join(root, "images", "shot.gif") }, {}),
    ).rejects.toThrow("image file not found");
    await expect(
      tools("bot-a")
        .get("show_image")!
        .handler({ path: path.join(root, "images", "note.txt") }, {}),
    ).rejects.toThrow("not an allowed image type");

    const outside = await createTempDir("amble-card-outside-", { cleanup: "manual" });
    try {
      const secret = path.join(outside, "secret.png");
      await writeFile(secret, Buffer.from([1, 2, 3]));
      await expect(tools("bot-a").get("show_image")!.handler({ path: secret }, {})).rejects.toThrow(
        "outside this computer's",
      );
      const linked = path.join(root, "images", "link.png");
      try {
        await symlink(secret, linked);
        await expect(
          tools("bot-a").get("show_image")!.handler({ path: linked }, {}),
        ).rejects.toThrow("outside this computer's");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EPERM") throw error;
      }
      const upload = path.join(root, "uploads", "upload.png");
      await writeFile(upload, Buffer.from([1]));
      await expect(
        tools("bot-a").get("show_image")!.handler({ path: upload }, {}),
      ).resolves.toMatchObject({ structuredContent: { component: "show_image" } });
    } finally {
      await removeTempDir(outside);
    }

    const empty = path.join(root, "cache", "empty.png");
    await mkdir(path.dirname(empty), { recursive: true });
    await writeFile(empty, "");
    await expect(showImageResult({ path: empty })).rejects.toThrow("empty image file");
    const huge = path.join(root, "cache", "huge.png");
    await writeFile(huge, Buffer.from([1]));
    await truncate(huge, 16 * 1024 * 1024 + 1);
    await expect(showImageResult({ path: huge })).rejects.toThrow("over 16 MB");
    const folder = path.join(root, "cache", "folder.png");
    await mkdir(folder, { recursive: true });
    await expect(showImageResult({ path: folder })).rejects.toThrow("not a regular file");
  } finally {
    if (previous === undefined) delete process.env.AMBLE_HOME;
    else process.env.AMBLE_HOME = previous;
    await removeTempDir(root);
  }
});
