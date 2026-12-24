import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import type { CDPSession, Page } from "@playwright/test";
import { AdRecorder, adOutputDirectory } from "./ad-recorder";

class FakeCDP extends EventEmitter {
  detached = 0;
  commands: string[] = [];
  failCommand?: string;
  async send(command: string): Promise<void> {
    this.commands.push(command);
    if (command === this.failCommand) throw new Error("synthetic CDP failure");
  }
  async detach(): Promise<void> {
    this.detached++;
  }
}

async function fixture(writeFrame?: (file: string, data: Uint8Array) => Promise<void>) {
  const directory = await mkdtemp(path.join(os.tmpdir(), "amble-ad-recorder-test-"));
  const cdp = new FakeCDP();
  const page = {
    addInitScript: async () => {},
    evaluate: async () => 1,
    viewportSize: () => ({ width: 320, height: 240 }),
    context: () => ({ newCDPSession: async () => cdp as unknown as CDPSession }),
  } as unknown as Page;
  const recorder = new AdRecorder(page, directory, "mouse", writeFrame);
  return {
    cdp,
    recorder,
    frame: (sessionId: number, data = Buffer.from(`frame ${sessionId}`).toString("base64")) =>
      cdp.emit("Page.screencastFrame", { sessionId, data }),
    frames: async () => JSON.parse(await readFile(path.join(directory, "frames.json"), "utf8")),
    metadata: async () => JSON.parse(await readFile(path.join(directory, "events.json"), "utf8")),
    close: async () => {
      await recorder.stop().catch(() => {});
      await rm(directory, { recursive: true, force: true });
    },
  };
}

test("output overrides resolve from the repository rather than the caller's cwd", () => {
  const previous = process.env.AMBLE_AD_OUTPUT_DIR;
  const cwd = process.cwd();
  try {
    delete process.env.AMBLE_AD_OUTPUT_DIR;
    const defaultRoot = path.dirname(adOutputDirectory("captures"));
    process.chdir(os.tmpdir());
    assert.equal(adOutputDirectory("flows"), path.join(defaultRoot, "flows"));
    process.env.AMBLE_AD_OUTPUT_DIR = "output/alternate-ad";
    assert.equal(path.basename(path.dirname(adOutputDirectory("flows"))), "alternate-ad");
    process.env.AMBLE_AD_OUTPUT_DIR = os.tmpdir();
    assert.equal(adOutputDirectory("captures"), path.join(os.tmpdir(), "captures"));
  } finally {
    process.chdir(cwd);
    if (previous === undefined) delete process.env.AMBLE_AD_OUTPUT_DIR;
    else process.env.AMBLE_AD_OUTPUT_DIR = previous;
  }
});

test("stop drains bounded writes, removes the frame listener and detaches exactly once", async () => {
  let release!: () => void;
  const blocked = new Promise<void>((resolve) => {
    release = resolve;
  });
  let written = 0;
  const f = await fixture(async (file, bytes) => {
    written++;
    await blocked;
    await writeFile(file, bytes);
  });
  try {
    await f.recorder.start();
    for (let i = 0; i < 20; i++) f.frame(i);
    await new Promise<void>((resolve) => setImmediate(resolve));
    assert.equal(written, 8);
    let stopped = false;
    const stop = f.recorder.stop().then(() => {
      stopped = true;
      return undefined;
    });
    await new Promise<void>((resolve) => setImmediate(resolve));
    assert.equal(stopped, false);
    assert.equal(f.cdp.listenerCount("Page.screencastFrame"), 0);
    assert.equal(f.cdp.detached, 1);
    release();
    await stop;
    await f.recorder.stop();
    assert.equal(f.cdp.detached, 1);
    assert.equal((await f.frames()).length, 8);
    assert.equal((await f.metadata()).droppedFrames, 12);
    assert.equal((await f.metadata()).evidence, "browser-harness-synthetic");
    assert.equal(
      f.cdp.commands.filter((command) => command === "Page.screencastFrameAck").length,
      20,
    );
  } finally {
    release();
    await f.close();
  }
});

test("oversized frames are dropped before the frame writer allocates their bytes", async () => {
  let written = 0;
  const f = await fixture(async () => {
    written++;
  });
  try {
    await f.recorder.start();
    f.frame(1, "A".repeat(45 * 1024 * 1024));
    await f.recorder.stop();
    assert.equal(written, 0);
    assert.deepEqual(await f.frames(), []);
    assert.equal((await f.metadata()).droppedFrames, 1);
  } finally {
    await f.close();
  }
});

test("a failed frame write is observed and still flushes metadata and disposes CDP", async () => {
  const f = await fixture(async () => {
    throw new Error("synthetic disk failure");
  });
  try {
    await f.recorder.start();
    f.frame(1);
    await assert.rejects(f.recorder.stop(), /capture failed/);
    assert.deepEqual(await f.frames(), []);
    assert.equal((await f.metadata()).captureFailed, true);
    assert.equal(f.cdp.detached, 1);
    assert.equal(f.cdp.listenerCount("Page.screencastFrame"), 0);
  } finally {
    await f.close();
  }
});

for (const command of ["Page.startScreencast", "Page.stopScreencast"]) {
  test(`a failed ${command} command still removes listeners and detaches CDP`, async () => {
    const f = await fixture();
    f.cdp.failCommand = command;
    try {
      if (command === "Page.startScreencast")
        await assert.rejects(f.recorder.start(), /synthetic CDP failure/);
      else {
        await f.recorder.start();
        await assert.rejects(f.recorder.stop(), /capture failed/);
      }
      assert.equal(f.cdp.detached, 1);
      assert.equal(f.cdp.listenerCount("Page.screencastFrame"), 0);
      assert.equal((await f.metadata()).captureFailed, true);
    } finally {
      await f.close();
    }
  });
}
