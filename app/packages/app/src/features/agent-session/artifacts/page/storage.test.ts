import { describe, expect, it } from "vitest";
import type { ArtifactsAction, ArtifactsResult } from "@getpaseo/protocol/artifacts";
import type { ArtifactsPorts } from "../client";
import { createPageStorage, PAGE_STORAGE_MAX_PENDING } from "./storage";

function fakeHost(options: { supported?: boolean; fail?: ArtifactsResult } = {}) {
  const data = new Map<string, string>();
  const sent: ArtifactsAction[] = [];
  const ports: ArtifactsPorts = {
    supports: () => true,
    supportsPageData: () => options.supported !== false,
    newRequestId: () => "r",
    async request({ action }) {
      sent.push(action);
      if (action.op === "data.get") {
        const entries = [...data].map(([key, value]) => ({ key, value }));
        return { kind: "data", artifactId: "p", entries };
      }
      if (options.fail) return options.fail;
      if (action.op === "data.set") data.set(action.key, action.value);
      if (action.op === "data.remove") data.delete(action.key);
      return { kind: "data_changed", artifactId: "p" };
    },
  };
  return { ports, data, sent };
}

const storageFor = (host: ReturnType<typeof fakeHost>, readOnly = false) =>
  createPageStorage({ ports: host.ports, artifactId: "p", readOnly });

describe("page storage", () => {
  it("reads once and writes to the host before showing a change", async () => {
    const host = fakeHost();
    const storage = storageFor(host);
    const [missing, saved] = await Promise.all([
      storage.answer({ op: "get", key: "a" }),
      storage.answer({ op: "set", key: "a", value: '{"n":1}' }),
    ]);
    expect(missing.ok).toBe(true);
    expect(saved).toEqual({ ok: true, value: null });
    expect(await storage.answer({ op: "get", key: "a" })).toEqual({ ok: true, value: '{"n":1}' });
    expect(await storage.answer({ op: "keys" })).toEqual({ ok: true, value: '["a"]' });
    await storage.answer({ op: "remove", key: "a" });
    expect(await storage.answer({ op: "get", key: "a" })).toEqual({ ok: true, value: null });
    expect(host.sent.filter((action) => action.op === "data.get")).toHaveLength(1);
  });

  it("refuses writes on an older version and bad calls without asking the host", async () => {
    const host = fakeHost();
    const storage = storageFor(host, true);
    expect(await storage.answer({ op: "set", key: "a", value: "1" })).toEqual({
      ok: false,
      error: "read_only",
    });
    expect(await storage.answer({ op: "get", key: ".." })).toEqual({ ok: false, error: "bad_key" });
    expect(await storage.answer({ op: "send", text: "hi" })).toEqual({
      ok: false,
      error: "bad_request",
    });
    expect(host.sent).toEqual([]);
  });

  it("keeps what the host took when it refuses a change", async () => {
    const host = fakeHost({ fail: { kind: "error", code: "ARTIFACTS_LIMIT", message: "full" } });
    const storage = storageFor(host);
    expect(await storage.answer({ op: "set", key: "a", value: "1" })).toEqual({
      ok: false,
      error: "too_large",
    });
    expect(await storage.answer({ op: "get", key: "a" })).toEqual({ ok: true, value: null });
  });

  it("is unavailable on a host without page data", async () => {
    const host = fakeHost({ supported: false });
    expect(await storageFor(host).answer({ op: "keys" })).toEqual({
      ok: false,
      error: "unavailable",
    });
    expect(host.sent).toEqual([]);
  });

  it("refuses a page that piles up calls", async () => {
    const storage = storageFor(fakeHost());
    const calls = Array.from({ length: PAGE_STORAGE_MAX_PENDING + 1 }, () =>
      storage.answer({ op: "keys" }),
    );
    const answers = await Promise.all(calls);
    expect(answers.at(-1)).toEqual({ ok: false, error: "unavailable" });
    expect(answers.filter((answer) => answer.ok)).toHaveLength(PAGE_STORAGE_MAX_PENDING);
  });
});
