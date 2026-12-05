import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { chromium } from "playwright";
import { rewriteStudioJavaScriptAssetRoots } from "../src/studio/asset-rewrite.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const archive = resolve(root, "../app/src/features/file-previews/archive-preview");
const resourceRoot = "https://resources.lyre.invalid/extension/dist/studio";
const runtime =
  (process.env.AMBLE_ARCHIVE_BROWSER_LEGACY ?? process.env.LYRE_ARCHIVE_BROWSER_LEGACY) === "1"
    ? "web"
    : "vscode";
const example = readFileSync(join(archive, "fixtures/test_read_format_7zip_lzma1.7z"));
const decoder = readFileSync(resolve(root, "../app/public/archive-preview/decoder.js"));

test("the shipped public decoder matches the current bounded worker source", async () => {
  const expected = await build({
    entryPoints: [join(archive, "libarchive.worker.ts")],
    bundle: true,
    write: false,
    format: "iife",
    platform: "browser",
    minify: true,
    target: "es2020",
    external: ["fs", "path", "crypto"],
    define: { "process.versions.node": "undefined" },
  });
  assert.deepEqual(decoder, Buffer.from(expected.outputFiles[0].contents));
});

async function fixture({ corruptWasm = false, holdDecoder = false } = {}) {
  const compiled = await build({
    stdin: {
      contents: `import { createArchiveRuntime } from ${JSON.stringify(join(archive, `runtime.${runtime}.ts`))};
        const active = new AbortController();
        globalThis.archiveFixture = {
          scan: (bytes, selected) => createArchiveRuntime(active.signal).scan(new Uint8Array(bytes), selected),
          abort: () => active.abort()
        };`,
      resolveDir: root,
      loader: "ts",
    },
    bundle: true,
    write: false,
    format: "iife",
    platform: "browser",
  });
  const wasm = Buffer.from(
    readFileSync(resolve(root, "../app/public/archive-preview/libarchive.wasm")),
  );
  if (corruptWasm) wasm[wasm.length - 1] ^= 1;
  const source = rewriteStudioJavaScriptAssetRoots(compiled.outputFiles[0].text);
  const csp =
    "default-src 'none'; script-src 'nonce-archive-fixture' 'wasm-unsafe-eval'; connect-src https://resources.lyre.invalid; worker-src blob:";
  const html = `<!doctype html><meta http-equiv="Content-Security-Policy" content="${csp}"><script nonce="archive-fixture">Object.defineProperty(globalThis, '__AMBLE_STUDIO_RESOURCE_ROOT__', {value:${JSON.stringify(resourceRoot)}});${source.replaceAll("</script", "<\\/script")}</script>`;
  const server = createServer((_request, response) => {
    response.setHeader("Content-Type", "text/html");
    response.end(html);
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const diagnostics = [];
  page.on("pageerror", (error) => diagnostics.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") diagnostics.push(message.text());
  });
  await page
    .context()
    .addCookies([
      { name: "archive-fixture", value: "do-not-forward", url: "https://resources.lyre.invalid" },
    ]);
  const requests = [];
  let release;
  const released = new Promise((done) => {
    release = done;
  });
  await page.route("https://resources.lyre.invalid/**", async (route) => {
    requests.push(route.request());
    const url = route.request().url();
    if (holdDecoder && url.endsWith("/decoder.js")) {
      await released;
      if (route.request().failure()) return;
    }
    const headers = { "access-control-allow-origin": origin };
    if (url === `${resourceRoot}/archive-preview/decoder.js`)
      await route.fulfill({
        contentType: "application/javascript",
        headers,
        body: decoder,
      });
    else if (url === `${resourceRoot}/archive-preview/libarchive.wasm`)
      await route.fulfill({ contentType: "application/wasm", headers, body: wasm });
    else await route.fulfill({ status: 404, headers, body: "Not available" });
  });
  await page.goto(origin);
  await page.evaluate(() => {
    const create = URL.createObjectURL.bind(URL),
      revoke = URL.revokeObjectURL.bind(URL);
    const live = new Set();
    globalThis.blobFixture = { live, created: 0, revoked: 0 };
    URL.createObjectURL = (value) => {
      const url = create(value);
      live.add(url);
      globalThis.blobFixture.created++;
      return url;
    };
    URL.revokeObjectURL = (url) => {
      live.delete(url);
      globalThis.blobFixture.revoked++;
      revoke(url);
    };
  });
  return {
    page,
    requests,
    release,
    async close() {
      if (diagnostics.length) console.error(JSON.stringify({ diagnostics }));
      release();
      await browser.close();
      await new Promise((done) => server.close(done));
    },
  };
}

test("a different-origin packaged Blob worker decodes real 7Z data and releases its URLs", async () => {
  const f = await fixture();
  try {
    const result = await f.page.evaluate(
      async (bytes) => {
        const first = await globalThis.archiveFixture.scan(bytes);
        const member = first.members.find((value) => !value.directory && value.size > 0);
        const selected = await globalThis.archiveFixture.scan(bytes, member.path);
        return {
          members: first.members.length,
          selected: selected.selected.length,
          live: globalThis.blobFixture.live.size,
          created: globalThis.blobFixture.created,
          revoked: globalThis.blobFixture.revoked,
        };
      },
      [...example],
    );
    assert(result.members > 0 && result.selected > 0);
    assert.equal(result.live, 0);
    assert.equal(result.created, 2);
    assert.equal(result.revoked, 2);
    for (const request of f.requests) assert.equal((await request.allHeaders()).cookie, undefined);
  } finally {
    await f.close();
  }
});

test("a packaged WASM substitution is refused by the actual worker", async () => {
  const f = await fixture({ corruptWasm: true });
  try {
    const result = await f.page.evaluate(
      async (bytes) => {
        try {
          await globalThis.archiveFixture.scan(bytes);
          return { accepted: true };
        } catch (error) {
          return { code: error.code, live: globalThis.blobFixture.live.size };
        }
      },
      [...example],
    );
    assert.equal(result.code, "ARCHIVE_RUNTIME_FAILED");
    assert.equal(result.live, 0);
  } finally {
    await f.close();
  }
});

test("cancelling pending packaged assets rejects promptly and creates no late worker", async () => {
  const f = await fixture({ holdDecoder: true });
  try {
    await f.page.evaluate(
      (bytes) => {
        globalThis.pendingArchive = globalThis.archiveFixture
          .scan(bytes)
          .catch((error) => error.code);
      },
      [...example],
    );
    await f.page.waitForFunction(() => typeof globalThis.pendingArchive !== "undefined");
    await f.page.evaluate(() => globalThis.archiveFixture.abort());
    assert.equal(await f.page.evaluate(() => globalThis.pendingArchive), "ARCHIVE_CANCELLED");
    f.release();
    await f.page.waitForTimeout(50);
    assert.deepEqual(
      await f.page.evaluate(() => ({
        live: globalThis.blobFixture.live.size,
        created: globalThis.blobFixture.created,
      })),
      { live: 0, created: 0 },
    );
  } finally {
    await f.close();
  }
});
