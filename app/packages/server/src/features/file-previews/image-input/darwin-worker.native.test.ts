import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from "node:child_process";
import { deflateSync } from "node:zlib";
import { pngCrc } from "./preflight.js";

const feature = fileURLToPath(new URL(".", import.meta.url));
const png =
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAGUlEQVR4nAXBAQEAAAjDIKI9ms0niOTQKg9AGAe6dfu8vgAAAABJRU5ErkJggg==";
const jpeg =
  "/9j/2wBDAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/wAALCAABAAEBAREA/8QAJgABAAAAAAAAAAAAAAAAAAAAABABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQAAPwA//9k=";
const runtimes = [
  { name: "Node", executable: process.execPath, mode: "node" },
  {
    name: "Electron",
    executable: path.resolve(
      feature,
      "../../../../../../node_modules/electron/dist/Electron.app/Contents/MacOS/Electron",
    ),
    mode: "electron",
  },
];

interface CompletedWorker {
  code: number | null;
  output: string;
}
interface RunningWorker {
  child: ChildProcessWithoutNullStreams;
  result: Promise<CompletedWorker>;
}

describe.skipIf(process.platform !== "darwin" || process.env.LYRE_TEST_IMAGE_NATIVE !== "1")(
  "Mac image containment and decoding",
  () => {
    let scratch: string;
    let helper: string;
    let guard: string;
    let checkpoint: string;
    let worker: string;
    const running = new Set<ChildProcessWithoutNullStreams>();

    beforeAll(async () => {
      scratch = fs.mkdtempSync(path.join(feature, ".mac-native-test-"));
      helper = path.join(scratch, "ImageInputHost");
      guard = path.join(scratch, "ImageInputGuard.node");
      checkpoint = path.join(scratch, "checkpoint.node");
      const headers = path.resolve(path.dirname(process.execPath), "../../include/node");
      for (const [source, target, addon] of [
        ["native/macos/ImageInputHost.c", helper, false],
        ["native/macos/ImageInputGuard.c", guard, true],
        ["fixtures/macos-native-checkpoint.c", checkpoint, true],
      ] as const) {
        const args = ["clang", "-Wall", "-Wextra", "-Werror", "-O2"];
        if (addon) args.push("-bundle", "-undefined", "dynamic_lookup", "-I", headers);
        args.push(path.join(feature, source), "-o", target);
        const built = spawnSync("/usr/bin/xcrun", args, { timeout: 30_000, encoding: "utf8" });
        expect({ code: built.status, error: built.stderr }).toEqual({ code: 0, error: "" });
      }
      worker = path.join(scratch, "worker.mjs");
      fs.mkdirSync(path.join(scratch, "native/macos"), { recursive: true });
      fs.copyFileSync(guard, path.join(scratch, "native/macos/ImageInputGuard.node"));
      await build({
        entryPoints: [path.join(feature, "worker.ts")],
        outfile: worker,
        bundle: true,
        platform: "node",
        format: "esm",
        packages: "external",
        logLevel: "silent",
      });
    });

    afterAll(async () => {
      for (const child of running) {
        child.stdin.destroy();
        child.kill("SIGTERM");
        await new Promise<void>((resolve) => child.once("close", () => resolve()));
      }
      if (
        !scratch ||
        path.dirname(scratch) !== feature.replace(/\/$/, "") ||
        !path.basename(scratch).startsWith(".mac-native-test-")
      )
        throw new Error("Invalid owned native fixture directory");
      fs.rmSync(scratch, { recursive: true });
    });

    function initialization() {
      return `import {createRequire} from 'node:module'; const require=createRequire(import.meta.url); require(${JSON.stringify(guard)}).initialize(Number(process.env.LYRE_IMAGE_SUPERVISOR_PID));`;
    }

    function fixture(name: string, source: string, guarded = true) {
      const entry = path.join(scratch, name + ".mjs");
      fs.writeFileSync(entry, (guarded ? initialization() : "") + "\n" + source);
      return entry;
    }

    function launch(
      runtime: (typeof runtimes)[number],
      entry: string,
      images: unknown = [],
    ): RunningWorker {
      const child = spawn(helper, [runtime.executable, entry, runtime.mode], {
        env: {},
        stdio: ["pipe", "pipe", "pipe"],
      });
      running.add(child);
      const result = new Promise<CompletedWorker>((resolve, reject) => {
        let output = "";
        const timer = setTimeout(() => {
          child.kill("SIGKILL");
          reject(new Error("Native owner exceeded cleanup deadline"));
        }, 16_000);
        child.stdout.on("data", (outputChunk: Buffer) => {
          output += outputChunk.toString();
        });
        child.stderr.resume();
        child.stdin.on("error", () => undefined);
        child.once("error", reject);
        child.once("close", (code) => {
          clearTimeout(timer);
          running.delete(child);
          resolve({ code, output: output.trim() });
        });
      });
      child.stdin.write(JSON.stringify(images) + "\n");
      return { child, result };
    }

    async function marker(filename: string) {
      const deadline = Date.now() + 7000;
      while (Date.now() < deadline) {
        if (fs.existsSync(filename)) {
          const contents = fs.readFileSync(filename, "utf8");
          if (contents.length) return contents;
        }
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
      throw new Error("Native checkpoint was not reached");
    }

    async function gone(pid: number) {
      const deadline = Date.now() + 12_000;
      while (Date.now() < deadline) {
        try {
          process.kill(pid, 0);
        } catch (error) {
          if (error instanceof Error && "code" in error && error.code === "ESRCH") return;
          throw error;
        }
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      throw new Error("Owned decoder process survived teardown");
    }

    for (const runtime of runtimes) {
      test(`${runtime.name}: native fork/spawn denial and the 512 MiB allocation ceiling`, async () => {
        const processes = fixture(
          "processes-" + runtime.name,
          `for await(const chunk of process.stdin) {} if(!require(${JSON.stringify(checkpoint)}).processDenial()) process.exit(3); process.stdout.write('IMAGE_VALIDATION_OK\\n');`,
        );
        expect(await launch(runtime, processes).result).toEqual({
          code: 0,
          output: '{"status":"valid"}',
        });
        const memory = fixture(
          "memory-" + runtime.name,
          "for await(const chunk of process.stdin) {} const blocks=[]; for(let n=0;n<600;n++) blocks.push(Buffer.alloc(1024*1024,0xa5)); process.stdout.write('IMAGE_VALIDATION_OK\\n');",
        );
        expect(await launch(runtime, memory).result).toEqual({
          code: 2,
          output: '{"status":"unavailable"}',
        });
      });

      test(`${runtime.name}: complete still PNG/JPEG decoding and corrupt-middle denial`, async () => {
        const images = [
          { data: png, mimeType: "image/png" },
          { data: jpeg, mimeType: "image/jpeg" },
        ];
        expect(await launch(runtime, worker, images).result).toEqual({
          code: 0,
          output: '{"status":"valid"}',
        });
        const bytes = Buffer.from(png, "base64");
        const bad = Buffer.concat([
          bytes.subarray(0, 33),
          chunk("IDAT", Buffer.from("invalid zlib")),
          bytes.subarray(-12),
        ]).toString("base64");
        expect(
          await launch(runtime, worker, [
            images[0],
            { data: bad, mimeType: "image/png" },
            images[1],
          ]).result,
        ).toEqual({ code: 1, output: '{"status":"invalid"}' });
      });

      for (const action of ["cancel", "supervisor-loss"] as const) {
        test(`${runtime.name}: ${action} during a held libvips instruction`, async () => {
          const prefix = path.join(scratch, runtime.name + "-" + action);
          const image = largePng();
          const entry = fixture(
            runtime.name + "-" + action,
            `
          import fs from 'node:fs';
          const chunks=[]; for await(const chunk of process.stdin) chunks.push(chunk);
          const [{data}]=JSON.parse(Buffer.concat(chunks));
          const {default:sharp}=await import('sharp');
          if(sharp.versions.sharp!=='0.35.5') process.exit(3);
          sharp.cache(false); sharp.concurrency(1);
          fs.writeFileSync(${JSON.stringify(prefix + ".started")},String(process.pid));
          require(${JSON.stringify(checkpoint)}).arm(${JSON.stringify(prefix + ".held")});
          await sharp(Buffer.from(data,'base64'),{failOn:'warning',limitInputPixels:16777216}).rotate().toColourspace('srgb').ensureAlpha().raw().toBuffer();
          fs.writeFileSync(${JSON.stringify(prefix + ".completed")},'unexpected');
          process.stdout.write('IMAGE_VALIDATION_OK\\n');
        `,
          );
          const execution = launch(runtime, entry, [
            { data: image.toString("base64"), mimeType: "image/png" },
          ]);
          const held = JSON.parse(await marker(prefix + ".held"));
          expect(BigInt("0x" + held.pc) >= BigInt("0x" + held.begin)).toBe(true);
          expect(BigInt("0x" + held.pc) < BigInt("0x" + held.end)).toBe(true);
          expect(fs.readFileSync(prefix + ".started", "utf8")).toBe(String(held.pid));
          expect(fs.existsSync(prefix + ".completed")).toBe(false);
          if (action === "cancel") execution.child.stdin.destroy();
          else execution.child.kill("SIGKILL");
          const completed = await execution.result;
          expect(completed.output).not.toContain('"valid"');
          await gone(held.pid);
          expect(fs.existsSync(prefix + ".completed")).toBe(false);
        }, 20_000);
      }

      test(`${runtime.name}: supervisor loss before guard readiness retains the kernel deadline`, async () => {
        const ready = path.join(scratch, runtime.name + "-startup");
        const entry = fixture(
          runtime.name + "-startup",
          `import fs from 'node:fs'; fs.writeFileSync(${JSON.stringify(ready)},String(process.pid)); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,20000);`,
          false,
        );
        const execution = launch(runtime, entry);
        const pid = Number(await marker(ready));
        execution.child.kill("SIGKILL");
        expect((await execution.result).output).not.toContain('"valid"');
        await gone(pid);
      }, 20_000);
    }
  },
);

function chunk(type: string, bytes: Buffer) {
  const result = Buffer.alloc(bytes.length + 12);
  result.writeUInt32BE(bytes.length);
  result.write(type, 4);
  bytes.copy(result, 8);
  result.writeUInt32BE(pngCrc(result.subarray(4, -4)), result.length - 4);
  return result;
}

function largePng() {
  const dimension = 4096;
  const header = Buffer.alloc(13);
  header.writeUInt32BE(dimension);
  header.writeUInt32BE(dimension, 4);
  header[8] = 8;
  header[9] = 6;
  const pixels = Buffer.alloc((dimension * 4 + 1) * dimension, 0x7f);
  for (let row = 0; row < dimension; row++) pixels[row * (dimension * 4 + 1)] = 0;
  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(pixels)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
