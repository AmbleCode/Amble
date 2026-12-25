import { mkdirSync, writeFileSync, symlinkSync, realpathSync } from "node:fs";
import path from "node:path";
import pino from "pino";
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  ompAccountEnvironment,
  ompHomeKey,
  ompCliIdentity,
  checkedOmpSessionFile,
  createOmpContinuationResolver,
  protectOmpAccountRuntime,
  ompAccountLogger,
} from "./continuation.js";
import { createTempDirSync, removeTempDirSync } from "../../../../test-utils/temp-dir.js";

describe("omp checked native account continuation", () => {
  let root: string, home: string, project: string, file: string;
  beforeEach(() => {
    root = createTempDirSync("amble-omp-account-fixture-", { cleanup: "manual" });
    home = path.join(root, "account");
    project = path.join(root, "project");
    mkdirSync(path.join(home, "sessions", "project"), { recursive: true });
    mkdirSync(project);
    file = path.join(home, "sessions", "project", "fixture.jsonl");
    writeFileSync(
      file,
      JSON.stringify({ type: "session", id: "native-session", cwd: project }) + "\n",
    );
  });
  afterEach(() => removeTempDirSync(root));
  test("keeps original native file and requires exact session/project/known origin", async () => {
    const resolver = createOmpContinuationResolver(() => [home]);
    const input = {
      homeKey: ompHomeKey(home),
      sessionId: "native-session",
      sessionFile: file,
      cwd: project,
    };
    expect(await resolver(input)).toEqual({ path: realpathSync(file), home });
    await expect(resolver({ ...input, homeKey: "f".repeat(64) })).rejects.toThrow(
      "OMP_ACCOUNT_CONTINUATION_UNAVAILABLE",
    );
    await expect(resolver({ ...input, sessionId: "other-session" })).rejects.toThrow(
      "OMP_ACCOUNT_CONTINUATION_UNAVAILABLE",
    );
    const other = path.join(root, "other");
    mkdirSync(other);
    await expect(resolver({ ...input, cwd: other })).rejects.toThrow(
      "OMP_ACCOUNT_CONTINUATION_UNAVAILABLE",
    );
    expect(ompHomeKey(home)).not.toContain(home);
  });
  test("rejects escaping session roots and symlinked files without path leaks", async () => {
    const outside = path.join(root, "outside");
    mkdirSync(outside);
    const escaped = path.join(outside, "escape.jsonl");
    writeFileSync(
      escaped,
      JSON.stringify({ type: "session", id: "native-session", cwd: project }) + "\n",
    );
    const linkedDir = path.join(home, "sessions", "linked");
    symlinkSync(outside, linkedDir, process.platform === "win32" ? "junction" : "dir");
    const resolver = createOmpContinuationResolver(() => [home]);
    const input = {
      homeKey: ompHomeKey(home),
      sessionId: "native-session",
      sessionFile: path.join(linkedDir, "escape.jsonl"),
      cwd: project,
    };
    expect(checkedOmpSessionFile(home, input.sessionId, input.sessionFile, project)).toBeNull();
    const error = await resolver(input).catch((caught) => caught as Error);
    expect(String(error)).not.toContain(root);
    expect(checkedOmpSessionFile(home, "native-session", escaped, project)).toBeNull();
  });
  test("rejects missing/truncated/malformed native headers", () => {
    writeFileSync(file, "{");
    expect(checkedOmpSessionFile(home, "native-session", file, project)).toBeNull();
    writeFileSync(
      file,
      " ".repeat(65536) + JSON.stringify({ type: "session", id: "native-session", cwd: project }),
    );
    expect(checkedOmpSessionFile(home, "native-session", file, project)).toBeNull();
    expect(
      checkedOmpSessionFile(
        home,
        "native-session",
        path.join(home, "sessions", "missing.jsonl"),
        project,
      ),
    ).toBeNull();
  });
  test("identity requires host verification, valid explicit service and no API fallback", () => {
    const env = ompAccountEnvironment(home, "anthropic", { ANTHROPIC_API_KEY: "fixture-key" });
    expect(ompCliIdentity(env)).toBeUndefined();
    expect(
      ompCliIdentity({ ...env, AMBLE_NATIVE_ACCOUNT_VERIFIED: "1" }, undefined, ["omp"]),
    ).toEqual({
      cliAccountSource: "omp",
      cliAccountService: "anthropic",
      cliAccountKey: ompHomeKey(home),
    });
    expect(ompCliIdentity({ ...env, AMBLE_NATIVE_ACCOUNT_VERIFIED: "1" })).toBeUndefined();
    expect(
      ompCliIdentity({ ...env, AMBLE_NATIVE_ACCOUNT_VERIFIED: "1" }, undefined, [
        "omp",
        "--api-key=fixture-secret",
      ]),
    ).toBeUndefined();
    expect(
      ompCliIdentity(
        {
          ...env,
          AMBLE_NATIVE_ACCOUNT_VERIFIED: "1",
          ANTHROPIC_API_KEY: "fixture-key",
        },
        undefined,
        ["omp"],
      ),
    ).toBeUndefined();
    expect(
      ompCliIdentity(
        {
          ...env,
          AMBLE_NATIVE_ACCOUNT_VERIFIED: "1",
          AMBLE_NATIVE_ACCOUNT_SERVICE: "",
        },
        undefined,
        ["omp"],
      ),
    ).toBeUndefined();
    expect(() => ompAccountEnvironment(home, "../other", {})).toThrow();
    expect(
      ompAccountEnvironment(home, "a".repeat(100), {}).AMBLE_NATIVE_ACCOUNT_SERVICE,
    ).toHaveLength(100);
    expect(() => ompAccountEnvironment(home, "a".repeat(101), {})).toThrow();
  });
  test.each([
    ["quota exceeded", "The selected account reached its usage limit."],
    ["rate limit", "The selected account reached a rate limit."],
    ["Insufficient credits", "The selected account reached its usage limit."],
    ["invalid x-api-key", "Authentication failed for the selected account."],
  ])(
    "redacts native %s failures, event errors and logger output while retaining auth categories",
    async (failure, reason) => {
      let receive: (event: unknown) => void = () => {};
      const native = {
        request: async () => {
          throw new Error(root + ` native-stderr ${failure} fixture-secret`);
        },
        onEvent: (callback: (event: unknown) => void) => {
          receive = callback;
          return () => {};
        },
      };
      const protectedRuntime = protectOmpAccountRuntime(native);
      await expect(protectedRuntime.request()).rejects.toMatchObject({
        message: `OMP_ACCOUNT_CONTINUATION_UNAVAILABLE: ${reason}`,
      });
      const event = vi.fn();
      protectedRuntime.onEvent(event);
      receive({
        type: "process_exit",
        error: root + " native-stderr authentication failed fixture-secret",
      });
      expect(JSON.stringify(event.mock.calls)).toContain("Authentication failed");
      expect(JSON.stringify(event.mock.calls)).not.toContain(root);
      expect(JSON.stringify(event.mock.calls)).not.toContain("fixture-secret");
      const output: string[] = [];
      const logger = ompAccountLogger(
        pino(
          { level: "debug" },
          {
            write: (chunk) => {
              output.push(chunk);
            },
          },
        ),
      );
      logger.debug({ err: new Error(root + " fixture-secret") }, "native-stderr");
      expect(output.join("")).not.toContain(root);
      expect(output.join("")).not.toContain("fixture-secret");
    },
  );

  test("OMP permits only native metadata preamble and rejects malformed header", async () => {
    writeFileSync(
      file,
      JSON.stringify({ type: "title", title: "Fixture" }) +
        "\n" +
        JSON.stringify({ type: "session", id: "native-session", cwd: project }) +
        "\n",
    );
    expect(checkedOmpSessionFile(home, "native-session", file, project)).toBe(realpathSync(file));
    writeFileSync(
      file,
      JSON.stringify({ type: "message", message: { role: "user" } }) +
        "\n" +
        JSON.stringify({ type: "session", id: "native-session", cwd: project }) +
        "\n",
    );
    expect(checkedOmpSessionFile(home, "native-session", file, project)).toBeNull();
  });
  test("profile and auth broker cannot override selected native home", () => {
    const env = ompAccountEnvironment(home, "anthropic", {
      OMP_PROFILE: "other",
      PI_PROFILE: "other",
      OMP_AUTH_BROKER_URL: "https://fixture.invalid",
      ANTHROPIC_API_KEY: "fixture-key",
    });
    expect(env).toMatchObject({
      PI_CODING_AGENT_DIR: home,
      OMP_PROFILE: "default",
      PI_PROFILE: "default",
      OMP_AUTH_BROKER_URL: "",
      ANTHROPIC_API_KEY: "",
    });
  });
  test("removed original writer remains reopenable only as a canonical retained UUID child", async () => {
    const managed = path.join(root, "omp-accounts");
    const removed = path.join(managed, `cli-account-${randomUUID()}`);
    const selected = path.join(managed, `cli-account-${randomUUID()}`);
    mkdirSync(path.join(removed, "sessions"), { recursive: true });
    mkdirSync(selected);
    const originalFile = path.join(removed, "sessions", "original.jsonl");
    const bytes = JSON.stringify({ type: "session", id: "original-writer", cwd: project }) + "\n";
    writeFileSync(originalFile, bytes);
    const input = {
      homeKey: ompHomeKey(removed),
      sessionId: "original-writer",
      sessionFile: originalFile,
      cwd: project,
    };
    await expect(createOmpContinuationResolver(() => [selected])(input)).rejects.toThrow(
      "OMP_ACCOUNT_CONTINUATION_UNAVAILABLE",
    );
    const restored = await createOmpContinuationResolver(() => [selected], managed)(input);
    expect(restored).toEqual({ home: removed, path: realpathSync(originalFile) });
    const linked = path.join(managed, `cli-account-${randomUUID()}`);
    symlinkSync(home, linked, process.platform === "win32" ? "junction" : "dir");
    await expect(
      createOmpContinuationResolver(
        () => [selected],
        managed,
      )({
        ...input,
        homeKey: ompHomeKey(linked),
        sessionId: "native-session",
        sessionFile: path.join(linked, "sessions", "project", "fixture.jsonl"),
      }),
    ).rejects.toThrow("OMP_ACCOUNT_CONTINUATION_UNAVAILABLE");
    const unknown = path.join(managed, "unmanaged-origin");
    mkdirSync(path.join(unknown, "sessions"), { recursive: true });
    const unknownFile = path.join(unknown, "sessions", "original.jsonl");
    writeFileSync(unknownFile, bytes);
    await expect(
      createOmpContinuationResolver(
        () => [selected],
        managed,
      )({ ...input, homeKey: ompHomeKey(unknown), sessionFile: unknownFile }),
    ).rejects.toThrow("OMP_ACCOUNT_CONTINUATION_UNAVAILABLE");
  });
});
