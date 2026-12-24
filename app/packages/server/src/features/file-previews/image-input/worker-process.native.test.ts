import { afterAll, beforeAll, expect, test } from "vitest";
import { build } from "esbuild";
import sharp from "sharp";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { spawn } from "node:child_process";
import { NativeImageWorker } from "./worker-process.js";
import { pngCrc, preflightImages } from "./preflight.js";
import { removeTempDir } from "../../../test-utils/temp-dir.js";

// Explicitly scheduled native resource window; ordinary unit runs never launch it.
const native = test.runIf(
  process.platform === "win32" &&
    process.arch === "x64" &&
    process.env.AMBLE_TEST_IMAGE_NATIVE === "1",
);
const feature = fileURLToPath(new URL(".", import.meta.url));
const helperPath = path.resolve(
  feature,
  "../../../../dist/server/features/file-previews/image-input/native/windows/ImageInputHost.exe",
);
const png =
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAGUlEQVR4nAXBAQEAAAjDIKI9ms0niOTQKg9AGAe6dfu8vgAAAABJRU5ErkJggg==";
// Synthetic 1x1 grayscale baseline JPEG: unit quantization, DC0 and EOB Huffman tables.
const jpeg =
  "/9j/2wBDAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/wAALCAABAAEBAREA/8QAJgABAAAAAAAAAAAAAAAAAAAAABABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQAAPwA//9k=";
let scratch: string;
let workerPath: string;

native("the bounded worker decodes still and animated GIF and WebP", async () => {
  const frame = (background: string) =>
    sharp({ create: { width: 6, height: 4, channels: 3, background } })
      .png()
      .toBuffer();
  const pages = await Promise.all([frame("red"), frame("blue")]);
  const animated = () => sharp(pages, { join: { animated: true } });
  const images = await Promise.all(
    [
      ["image/gif", sharp(pages[0]).gif()] as const,
      ["image/gif", animated().gif()] as const,
      ["image/webp", sharp(pages[0]).webp()] as const,
      ["image/webp", animated().webp()] as const,
    ].map(async ([mimeType, encoder]) => ({
      mimeType,
      data: (await encoder.toBuffer()).toString("base64"),
    })),
  );
  await expect(
    new NativeImageWorker({ helperPath, workerPath }).validate(
      images,
      new AbortController().signal,
    ),
  ).resolves.toBeUndefined();
});

native(
  "production image supervisor extra boundaries reject pre-abort, launch failure and excessive output",
  async () => {
    const early = new AbortController();
    early.abort();
    await expect(
      new NativeImageWorker({ helperPath, workerPath }).validate([], early.signal),
    ).rejects.toMatchObject({ code: "IMAGE_ATTACHMENT_VALIDATION_CANCELED" });
    await expect(
      new NativeImageWorker({
        helperPath,
        workerPath,
        executable: path.join(scratch, "missing-runtime.exe"),
      }).validate([], new AbortController().signal),
    ).rejects.toMatchObject({ code: "IMAGE_ATTACHMENT_CHECKER_FAILED" });
    for (const stream of ["stdout", "stderr"]) {
      const entry = await fixture(
        "excess-" + stream,
        `process.stdin.resume(); process.${stream}.write('x'.repeat(8192)); process.stdout.write('IMAGE_VALIDATION_OK\\n');`,
      );
      await expect(
        new NativeImageWorker({ helperPath, workerPath: entry }).validate(
          [],
          new AbortController().signal,
        ),
      ).rejects.toMatchObject({ code: "IMAGE_ATTACHMENT_CHECKER_FAILED" });
    }
  },
);

native(
  "production image supervisor parent EOF terminates its child before late output",
  async () => {
    const ready = path.join(scratch, "eof-ready");
    const late = path.join(scratch, "eof-late");
    const entry = await fixture(
      "parent-eof",
      `import fs from 'node:fs'; process.stdin.resume(); fs.writeFileSync(${JSON.stringify(ready)},'ready'); setTimeout(()=>{fs.writeFileSync(${JSON.stringify(late)},'late');process.stdout.write('IMAGE_VALIDATION_OK\\n');},1000);`,
    );
    const processChild = spawn(helperPath, [process.execPath, entry, "node"], {
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
      env: { SystemRoot: process.env.SystemRoot },
    });
    let stdout = "";
    processChild.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    processChild.stderr.resume();
    processChild.stdin.on("error", () => undefined);
    const exit = new Promise<void>((resolve) => {
      processChild.once("close", () => resolve());
    });
    processChild.stdin.write("[]\n");
    try {
      const deadline = Date.now() + 5000;
      while ((await readFile(ready, "utf8").catch(() => "")) !== "ready") {
        if (Date.now() >= deadline) throw new Error("FIXTURE_DID_NOT_START");
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      processChild.stdin.destroy();
      await exit;
      expect(stdout.trim()).toBe('{"status":"canceled"}');
      await new Promise((resolve) => setTimeout(resolve, 1100));
      expect(await readFile(late, "utf8").catch(() => "")).toBe("");
    } finally {
      processChild.stdin.destroy();
      if (processChild.exitCode === null) processChild.kill();
      await exit;
    }
  },
);

native("production image supervisor decodes in packaged daemon Electron mode", async () => {
  const executable = path.resolve(
    feature,
    "../../../../../../node_modules/electron/dist/electron.exe",
  );
  const worker = new NativeImageWorker({ helperPath, workerPath, executable, electron: true });
  await expect(
    worker.validate(
      [
        { data: png, mimeType: "image/png" },
        { data: jpeg, mimeType: "image/jpeg" },
      ],
      new AbortController().signal,
    ),
  ).resolves.toBeUndefined();
});

beforeAll(async () => {
  if (process.env.AMBLE_TEST_IMAGE_NATIVE !== "1" || process.platform !== "win32") return;
  scratch = await mkdtemp(path.join(feature, ".native-test-"));
  workerPath = path.join(scratch, "worker.mjs");
  await build({
    entryPoints: [path.join(feature, "worker.ts")],
    outfile: workerPath,
    bundle: true,
    platform: "node",
    format: "esm",
    packages: "external",
    logLevel: "silent",
  });
});
afterAll(async () => {
  if (!scratch) return;
  const relative = path.relative(feature, scratch);
  if (!relative.startsWith(".native-test-") || relative.includes(path.sep))
    throw new Error("TEST_CLEANUP_SCOPE");
  await removeTempDir(scratch);
});

native(
  "production image supervisor fully decodes still PNG and JPEG through its bounded child",
  async () => {
    const worker = new NativeImageWorker({ helperPath, workerPath });
    await expect(
      worker.validate(
        [
          { data: png, mimeType: "image/png" },
          { data: jpeg, mimeType: "image/jpeg" },
        ],
        new AbortController().signal,
      ),
    ).resolves.toBeUndefined();
  },
);

native(
  "production image supervisor denies a corrupt middle decode without partial success",
  async () => {
    const bytes = Buffer.from(png, "base64");
    const data = Buffer.from("not a zlib stream");
    const idat = Buffer.alloc(data.length + 12);
    idat.writeUInt32BE(data.length);
    idat.write("IDAT", 4);
    data.copy(idat, 8);
    idat.writeUInt32BE(pngCrc(idat.subarray(4, -4)), idat.length - 4);
    const bad = Buffer.concat([bytes.subarray(0, 33), idat, bytes.subarray(-12)]).toString(
      "base64",
    );
    const images = [png, bad, png].map((value) => ({ data: value, mimeType: "image/png" }));
    expect(preflightImages(images)).toHaveLength(3);
    await expect(
      new NativeImageWorker({ helperPath, workerPath }).validate(
        images,
        new AbortController().signal,
      ),
    ).rejects.toMatchObject({ code: "IMAGE_ATTACHMENT_INVALID" });
  },
);

async function fixture(name: string, code: string): Promise<string> {
  const entry = path.join(scratch, name + ".mjs");
  await writeFile(entry, code);
  return entry;
}

native("production image supervisor cancellation waits for owned process teardown", async () => {
  const ready = path.join(scratch, "cancel-ready");
  const entry = await fixture(
    "cancel",
    `import fs from 'node:fs'; process.stdin.resume(); fs.writeFileSync(${JSON.stringify(ready)},'ready'); setInterval(()=>{},1000);`,
  );
  const controller = new AbortController();
  const result = new NativeImageWorker({ helperPath, workerPath: entry }).validate(
    [],
    controller.signal,
  );
  const rejected = expect(result).rejects.toMatchObject({
    code: "IMAGE_ATTACHMENT_VALIDATION_CANCELED",
  });
  const deadline = Date.now() + 5000;
  while (true) {
    if ((await readFile(ready, "utf8").catch(() => "")) === "ready") break;
    if (Date.now() >= deadline) throw new Error("FIXTURE_DID_NOT_START");
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  controller.abort();
  await rejected;
});

native("production image supervisor denies child process creation", async () => {
  const entry = await fixture(
    "process-limit",
    `import {spawnSync} from 'node:child_process'; process.stdin.resume(); const child=spawnSync(process.execPath,['-e','process.exit(0)'],{env:{},windowsHide:true,timeout:1000}); if(child.error || child.status!==0) process.stdout.write('IMAGE_VALIDATION_OK\\n'); else process.exitCode=1;`,
  );
  await expect(
    new NativeImageWorker({ helperPath, workerPath: entry }).validate(
      [],
      new AbortController().signal,
    ),
  ).resolves.toBeUndefined();
});

native(
  "production image supervisor enforces native committed-memory and deadline limits",
  async () => {
    const memory = await fixture(
      "memory-limit",
      `process.stdin.resume(); const retained=[]; for(let n=0;n<40;n++) retained.push(Buffer.alloc(16*1024*1024,0xa5)); process.stdout.write('IMAGE_VALIDATION_OK\\n');`,
    );
    await expect(
      new NativeImageWorker({ helperPath, workerPath: memory }).validate(
        [],
        new AbortController().signal,
      ),
    ).rejects.toMatchObject({ code: "IMAGE_ATTACHMENT_CHECKER_FAILED" });
    const timeout = await fixture("timeout", "process.stdin.resume(); setInterval(()=>{},1000);");
    const started = Date.now();
    await expect(
      new NativeImageWorker({ helperPath, workerPath: timeout }).validate(
        [],
        new AbortController().signal,
      ),
    ).rejects.toMatchObject({ code: "IMAGE_ATTACHMENT_CHECKER_FAILED" });
    expect(Date.now() - started).toBeLessThan(16000);
  },
  25000,
);

native(
  "production image supervisor cannot publish early success from a worker that remains alive",
  async () => {
    const ready = path.join(scratch, "early-ready");
    const entry = await fixture(
      "early",
      `import fs from 'node:fs'; process.stdin.resume(); process.stdout.write('IMAGE_VALIDATION_OK\\n'); fs.writeFileSync(${JSON.stringify(ready)},'ready'); setInterval(()=>{},1000);`,
    );
    const controller = new AbortController();
    let completed = false;
    const result = new NativeImageWorker({ helperPath, workerPath: entry }).validate(
      [],
      controller.signal,
    );
    void result.then(
      () => {
        completed = true;
        return undefined;
      },
      () => {
        completed = true;
        return undefined;
      },
    );
    const rejected = expect(result).rejects.toMatchObject({
      code: "IMAGE_ATTACHMENT_VALIDATION_CANCELED",
    });
    const deadline = Date.now() + 5000;
    while ((await readFile(ready, "utf8").catch(() => "")) !== "ready") {
      if (Date.now() >= deadline) throw new Error("FIXTURE_DID_NOT_START");
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    expect(completed).toBe(false);
    controller.abort();
    await rejected;
  },
);

native("production image supervisor admits concurrent requests on one owner", async () => {
  // Codec-free fixture proves real supervisor/process concurrency independently
  // of the installed decoder. Full image decoding remains covered above.
  const entry = await fixture(
    "concurrent",
    "process.stdin.resume(); setTimeout(() => process.stdout.write('IMAGE_VALIDATION_OK\\n'), 200);",
  );
  const worker = new NativeImageWorker({ helperPath, workerPath: entry });
  await expect(
    Promise.all([
      worker.validate([], new AbortController().signal),
      worker.validate([], new AbortController().signal),
    ]),
  ).resolves.toEqual([undefined, undefined]);
});

native(
  "production image supervisor recovers after a deadline failure without replacing its owner",
  async () => {
    const entry = await fixture(
      "deadline-recovery",
      "process.stdin.resume(); setInterval(()=>{},1000);",
    );
    const worker = new NativeImageWorker({ helperPath, workerPath: entry });
    await expect(worker.validate([], new AbortController().signal)).rejects.toMatchObject({
      code: "IMAGE_ATTACHMENT_CHECKER_FAILED",
    });
    // Only rewrite the owned fixture after the failed process has been torn down.
    await writeFile(
      entry,
      "process.stdin.resume(); process.stdout.write('IMAGE_VALIDATION_OK\\n');",
    );
    await expect(worker.validate([], new AbortController().signal)).resolves.toBeUndefined();
  },
  25000,
);
