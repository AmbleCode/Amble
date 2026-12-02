import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { downloadSpeechArchive } from "./acquire-speech-runtime.mjs";

const url = "https://example.test/pinned-no-tts.tar.bz2";

async function destination(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), "amble-speech-download-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  return path.join(root, "archive");
}

test("retries transient responses before writing, cancels rejected bodies and shares one deadline", async (t) => {
  const output = await destination(t);
  const rejected = [new Response("busy", { status: 503 }), new Response("busy", { status: 429 })];
  const signals = [];
  let requests = 0;
  let waits = 0;
  await downloadSpeechArchive(url, output, {
    fetchArchive: async (requested, { signal }) => {
      assert.equal(requested, url);
      signals.push(signal);
      assert.equal(await readFile(output).catch((error) => error.code), "ENOENT");
      return rejected[requests++] ?? new Response("exact archive bytes");
    },
    waitForRetry: async (milliseconds, value, { signal }) => {
      waits++;
      assert.equal(milliseconds, 1000);
      assert.equal(value, undefined);
      assert.equal(signal, signals[0]);
    },
  });
  assert.equal(requests, 3);
  assert.equal(waits, 2);
  assert.equal(new Set(signals).size, 1);
  assert.ok(rejected.every((response) => response.bodyUsed));
  assert.equal(await readFile(output, "utf8"), "exact archive bytes");
});

test("recovers from a transient fetch network failure", async (t) => {
  const output = await destination(t);
  let requests = 0;
  await downloadSpeechArchive(url, output, {
    fetchArchive: async () => {
      if (++requests === 1) throw new TypeError("network failure");
      return new Response("archive");
    },
    waitForRetry: async () => {},
  });
  assert.equal(requests, 2);
  assert.equal(await readFile(output, "utf8"), "archive");
});

for (const failure of ["network", "status"]) {
  test(`exhausted ${failure} retries leave no output and a bounded request count`, async (t) => {
    const output = await destination(t);
    let requests = 0;
    let waits = 0;
    await assert.rejects(
      downloadSpeechArchive(url, output, {
        fetchArchive: async () => {
          requests++;
          if (failure === "network") throw new TypeError("private transport details");
          return new Response("busy", { status: 502 });
        },
        waitForRetry: async () => {
          waits++;
        },
      }),
      { message: "NATIVE_SPEECH_ARCHIVE_DOWNLOAD_FAILED" },
    );
    assert.equal(requests, 3);
    assert.equal(waits, 2);
    await assert.rejects(readFile(output), { code: "ENOENT" });
  });
}

for (const failure of ["404", "AbortError", "TimeoutError", "application", "bodyless"]) {
  test(`does not retry terminal ${failure} failures`, async (t) => {
    const output = await destination(t);
    let requests = 0;
    await assert.rejects(
      downloadSpeechArchive(url, output, {
        fetchArchive: async () => {
          requests++;
          if (failure === "404") return new Response("missing", { status: 404 });
          if (failure === "bodyless") return new Response(null);
          if (failure === "application") throw new Error("private application details");
          throw new DOMException("cancelled", failure);
        },
        waitForRetry: async () => {
          assert.fail("terminal failure retried");
        },
      }),
      { message: "NATIVE_SPEECH_ARCHIVE_DOWNLOAD_FAILED" },
    );
    assert.equal(requests, 1);
    await assert.rejects(readFile(output), { code: "ENOENT" });
  });
}

test("cancellation during backoff prevents another request", async (t) => {
  const output = await destination(t);
  let requests = 0;
  await assert.rejects(
    downloadSpeechArchive(url, output, {
      fetchArchive: async () => {
        requests++;
        return new Response("busy", { status: 503 });
      },
      waitForRetry: async () => {
        throw new DOMException("cancelled", "AbortError");
      },
    }),
    { name: "AbortError" },
  );
  assert.equal(requests, 1);
  await assert.rejects(readFile(output), { code: "ENOENT" });
});

test("the single 120s budget remains expired after backoff", async (t) => {
  const output = await destination(t);
  const deadline = new AbortController();
  let deadlines = 0;
  let requests = 0;
  await assert.rejects(
    downloadSpeechArchive(url, output, {
      createDeadline: (milliseconds) => {
        assert.equal(milliseconds, 120000);
        deadlines++;
        return deadline.signal;
      },
      fetchArchive: async () => {
        requests++;
        return new Response("busy", { status: 503 });
      },
      waitForRetry: async () => {
        deadline.abort();
      },
    }),
    /NATIVE_SPEECH_ARCHIVE_DOWNLOAD_FAILED/,
  );
  assert.equal(deadlines, 1);
  assert.equal(requests, 1);
  await assert.rejects(readFile(output), { code: "ENOENT" });
});

test("deadline aborts body transfer and removes only the partial owned file", async (t) => {
  const output = await destination(t);
  const deadline = new AbortController();
  let requests = 0;
  await assert.rejects(
    downloadSpeechArchive(url, output, {
      createDeadline: () => deadline.signal,
      fetchArchive: async () => {
        requests++;
        return new Response(
          new ReadableStream({
            pull(controller) {
              controller.enqueue(new Uint8Array([1, 2, 3]));
              deadline.abort();
            },
          }),
        );
      },
      waitForRetry: async () => {
        assert.fail("body timeout retried");
      },
    }),
    { name: "AbortError" },
  );
  assert.equal(requests, 1);
  await assert.rejects(readFile(output), { code: "ENOENT" });
});

test("the archive byte cap is terminal and removes owned output", async (t) => {
  const output = await destination(t);
  let requests = 0;
  await assert.rejects(
    downloadSpeechArchive(url, output, {
      fetchArchive: async () => {
        requests++;
        const chunk = new Uint8Array(1024 * 1024);
        let chunks = 0;
        return new Response(
          new ReadableStream({
            pull(controller) {
              controller.enqueue(chunk);
              if (++chunks === 129) controller.close();
            },
          }),
        );
      },
      waitForRetry: async () => {
        assert.fail("size failure retried");
      },
    }),
    /NATIVE_SPEECH_ARCHIVE_TOO_LARGE/,
  );
  assert.equal(requests, 1);
  await assert.rejects(readFile(output), { code: "ENOENT" });
});

test("does not retry a failed body stream or overwrite an existing destination", async (t) => {
  const output = await destination(t);
  let requests = 0;
  const fetchArchive = async () => {
    requests++;
    return new Response(
      new ReadableStream({
        start(controller) {
          controller.error(new Error("body failed"));
        },
      }),
    );
  };
  await assert.rejects(
    downloadSpeechArchive(url, output, {
      fetchArchive,
      waitForRetry: async () => {
        assert.fail("body failure retried");
      },
    }),
    /body failed/,
  );
  assert.equal(requests, 1);
  await assert.rejects(readFile(output), { code: "ENOENT" });
  const existing = await destination(t);
  await writeFile(existing, "preserve");
  await assert.rejects(
    downloadSpeechArchive(url, existing, {
      fetchArchive: async () => new Response("replacement"),
    }),
    { code: "EEXIST" },
  );
  assert.equal(await readFile(existing, "utf8"), "preserve");
});

test("rejects an insecure URL before a request", async (t) => {
  const output = await destination(t);
  await assert.rejects(
    downloadSpeechArchive("http://example.test/archive", output, {
      fetchArchive: async () => {
        assert.fail("insecure request");
      },
    }),
    /NATIVE_SPEECH_ARCHIVE_URL_INVALID/,
  );
});
