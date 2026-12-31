import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, vi } from "vitest";
import { createPaseoApi } from "@getpaseo/client";
import { DaemonClient } from "../test-utils/daemon-client.js";
import { createTestPaseoDaemon } from "../test-utils/paseo-daemon.js";

// First-party plugins declare `requirements.paseo` against the shipped runtime line (server package version).
const FIRST_PARTY_FOUNDATION_VERSION = "0.11.2";
import {
  shelfSchema,
  resultSchema,
} from "../../../../../extensions/amble-context/shared/actions.js";
import { createTempDir, removeTempDir } from "../../test-utils/temp-dir.js";

const directory = fileURLToPath(
  new URL("../../../../../extensions/amble-context/", import.meta.url),
);
test("Context compiles, installs in an isolated owner host, persists across reload, and refuses old client execution", async () => {
  const root = await createTempDir("amble-context-runtime-", { cleanup: "manual" });
  const workspaceDirectory = path.join(root, "workspace");
  await mkdir(workspaceDirectory);
  // Connections are a paid feature, so this host remembers a paid plan.
  const paseoHomeRoot = path.join(root, "host");
  await mkdir(path.join(paseoHomeRoot, ".paseo"), { recursive: true });
  await writeFile(
    path.join(paseoHomeRoot, ".paseo", "connections-plan.json"),
    JSON.stringify({ plan: "paid", paidUntil: Date.now() + 3_600_000 }),
  );
  const host = await createTestPaseoDaemon({
    paseoHomeRoot,
    daemonVersion: "0.1.6",
    foundationVersion: FIRST_PARTY_FOUNDATION_VERSION,
    pluginsEnabled: true,
  });
  const client = new DaemonClient({ url: `ws://127.0.0.1:${host.port}/ws`, appVersion: "0.1.6" });
  const legacy = new DaemonClient({
    url: `ws://127.0.0.1:${host.port}/ws`,
    appVersion: "0.1.6",
    capabilities: { plugin_requirement_capabilities: false },
  });
  try {
    await client.connect();
    await legacy.connect();
    expect(await client.installDirectoryPlugin(directory)).toMatchObject({
      id: "amble-context",
      status: "running",
    });
    const workspaceId = (
      await client.createWorkspace({ source: { kind: "directory", path: workspaceDirectory } })
    ).workspace!.id;
    expect(
      shelfSchema.parse(
        await client.invokePluginRpc("amble-context", "context.list", { workspaceId }),
      ).items,
    ).toEqual([]);
    expect(
      resultSchema.parse(
        await client.invokePluginRpc("amble-context", "context.preview", {
          workspaceId,
          url: "https://example.com/unsupported",
        }),
      ),
    ).toMatchObject({ status: "unavailable", code: "unsupported_link" });
    // This temporary host has only a dummy credential and a stub transport: no provider request.
    const credentials = path.join(host.paseoHome, "integrations");
    await mkdir(credentials, { recursive: true });
    await writeFile(
      path.join(credentials, "slack.json"),
      JSON.stringify({ token: "xoxb-context-fixture" }),
    );
    const transport = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (!url.startsWith("https://slack.com/api/conversations."))
        throw new Error("Unexpected fixture request");
      return new Response(
        JSON.stringify({
          ok: true,
          messages: [{ ts: "1728000000.000000", user: "U1", text: "Fixture source text" }],
        }),
        { headers: { "content-type": "application/json" } },
      );
    });
    const preview = resultSchema.parse(
      await client.invokePluginRpc("amble-context", "context.preview", {
        workspaceId,
        url: "https://acme.slack.com/archives/C01234567/p1728000000000000",
      }),
    );
    expect(preview.status).toBe("resolved");
    if (preview.status !== "resolved") throw new Error("Fixture did not resolve");
    expect(preview.review.document.markdown).toContain("Fixture source text");
    for (let attempt = 0; attempt < 2; attempt++) {
      expect(
        shelfSchema.parse(
          await client.invokePluginRpc("amble-context", "context.save", {
            workspaceId,
            id: preview.review.id,
          }),
        ).items,
      ).toHaveLength(1);
    }
    expect(transport).toHaveBeenCalledTimes(2);
    await client.reloadPlugin("amble-context");
    expect(
      shelfSchema.parse(
        await client.invokePluginRpc("amble-context", "context.list", { workspaceId }),
      ).items,
    ).toEqual([preview.review]);
    const attachments = (await client.invokePluginRpc("amble-context", "context.search", {
      workspaceId,
      query: "Fixture",
    })) as { items: { text: string; url: string }[] };
    expect(attachments.items).toHaveLength(1);
    expect(attachments.items[0].text).toContain(preview.review.document.markdown);
    expect(attachments.items[0].url).toBe(preview.review.document.url);
    expect(await legacy.getPluginCatalog()).toEqual([]);
    await expect(
      legacy.invokePluginRpc("amble-context", "context.list", { workspaceId }),
    ).rejects.toThrow("PLUGIN_CLIENT_INCOMPATIBLE");
    const api = createPaseoApi(client);
    expect(await api.integrations!.read("https://example.com/unsupported")).toMatchObject({
      status: "unavailable",
      code: "unsupported_link",
    });
    await api.dispose();
    await client.removePlugin("amble-context");
    expect((await client.fetchWorkspaces()).entries.some((entry) => entry.id === workspaceId)).toBe(
      true,
    );
  } finally {
    vi.restoreAllMocks();
    await legacy.close();
    await client.close();
    await host.close();
    await removeTempDir(root);
  }
}, 90_000);
