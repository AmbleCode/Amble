import { mkdir, writeFile, symlink } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { startStaticPreview } from "./static.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const roots: string[] = [];
const servers: Awaited<ReturnType<typeof startStaticPreview>>[] = [];
afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((resolve) => {
          server.closeAllConnections();
          server.close(() => resolve());
        }),
    ),
  );
  await Promise.all(roots.splice(0).map((root) => removeTempDir(root)));
});
async function fixture() {
  const root = await createTempDir("amble-static-", { cleanup: "manual" });
  roots.push(root);
  await writeFile(join(root, "index.html"), "<h1>Static app</h1>");
  const server = await startStaticPreview(root, 0);
  servers.push(server);
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Expected TCP listener");
  return { root, port: address.port, url: `http://127.0.0.1:${address.port}` };
}

test("serves current static assets on loopback without caching or directory listings", async () => {
  const { root, url } = await fixture();
  const response = await fetch(url);
  expect(await response.text()).toBe("<h1>Static app</h1>");
  expect(response.headers.get("cache-control")).toBe("no-store");
  await writeFile(join(root, "index.html"), "<h1>Updated app</h1>");
  expect(await (await fetch(url)).text()).toBe("<h1>Updated app</h1>");
  expect(await (await fetch(url, { method: "HEAD" })).text()).toBe("");
  await mkdir(join(root, "empty"));
  expect((await fetch(`${url}/empty/`)).status).toBe(404);
  expect((await fetch(url, { method: "POST" })).status).toBe(405);
});

test("denies private metadata, malformed paths and symlinks outside the served root", async () => {
  const { root, url } = await fixture();
  await writeFile(join(root, "amble.json"), '{"private":true}');
  await writeFile(join(root, "paseo.json"), '{"private":true}');
  const outside = await createTempDir("amble-static-outside-", { cleanup: "manual" });
  roots.push(outside);
  await writeFile(join(outside, "index.html"), "private outside content");
  await symlink(outside, join(root, "outside"), "junction");
  for (const resource of [
    "/amble.json",
    "/paseo.json",
    "/%zz",
    "/%2e%2e%2fsecret.json",
    "/outside/",
  ]) {
    const response = await fetch(`${url}${resource}`);
    expect(response.status).toBe(404);
    expect(await response.text()).toBe("PREVIEW_STATIC_UNAVAILABLE");
  }
});

test("serves Flutter OpenType font assets while retaining file and path denials", async () => {
  const { root, url } = await fixture();
  await mkdir(join(root, "assets/fonts"), { recursive: true });
  await writeFile(join(root, "assets/fonts/MaterialIcons-Regular.otf"), Buffer.from([0, 1, 2, 3]));
  const response = await fetch(`${url}/assets/fonts/MaterialIcons-Regular.otf`);
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toBe("font/otf");
  expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array([0, 1, 2, 3]));
  await writeFile(join(root, "assets/private.bin"), "private");
  expect((await fetch(`${url}/assets/private.bin`)).status).toBe(404);
  const outside = await createTempDir("amble-font-outside-", { cleanup: "manual" });
  roots.push(outside);
  await writeFile(join(outside, "secret.otf"), "outside");
  await symlink(outside, join(root, "outside"), "junction");
  expect((await fetch(`${url}/outside/secret.otf`)).status).toBe(404);
});

test("an occupied port fails without replacing the existing server", async () => {
  const { root, url, port } = await fixture();
  await expect(startStaticPreview(root, port)).rejects.toMatchObject({ code: "EADDRINUSE" });
  expect(await (await fetch(url)).text()).toBe("<h1>Static app</h1>");
});
