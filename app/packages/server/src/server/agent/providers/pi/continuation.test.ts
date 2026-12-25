import { mkdirSync, writeFileSync, symlinkSync, realpathSync } from "node:fs";
import path from "node:path";
import pino from "pino";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  piAccountEnvironment,
  piHomeKey,
  piCliIdentity,
  checkedPiSessionFile,
  createPiContinuationResolver,
  protectPiAccountRuntime,
  piAccountLogger,
} from "./continuation.js";
import { createTempDirSync, removeTempDirSync } from "../../../../test-utils/temp-dir.js";

describe("pi checked native account continuation", () => {
  let root: string, home: string, project: string, file: string;
  beforeEach(() => {
    root = createTempDirSync("amble-pi-account-fixture-", { cleanup: "manual" });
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
    const resolver = createPiContinuationResolver(() => [home]);
    const input = {
      homeKey: piHomeKey(home),
      sessionId: "native-session",
      sessionFile: file,
      cwd: project,
    };
    expect(await resolver(input)).toEqual({ path: realpathSync(file), home });
    await expect(resolver({ ...input, homeKey: "f".repeat(64) })).rejects.toThrow(
      "PI_ACCOUNT_CONTINUATION_UNAVAILABLE",
    );
    await expect(resolver({ ...input, sessionId: "other-session" })).rejects.toThrow(
      "PI_ACCOUNT_CONTINUATION_UNAVAILABLE",
    );
    const other = path.join(root, "other");
    mkdirSync(other);
    await expect(resolver({ ...input, cwd: other })).rejects.toThrow(
      "PI_ACCOUNT_CONTINUATION_UNAVAILABLE",
    );
    expect(piHomeKey(home)).not.toContain(home);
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
    const resolver = createPiContinuationResolver(() => [home]);
    const input = {
      homeKey: piHomeKey(home),
      sessionId: "native-session",
      sessionFile: path.join(linkedDir, "escape.jsonl"),
      cwd: project,
    };
    expect(checkedPiSessionFile(home, input.sessionId, input.sessionFile, project)).toBeNull();
    const error = await resolver(input).catch((caught) => caught as Error);
    expect(String(error)).not.toContain(root);
    expect(checkedPiSessionFile(home, "native-session", escaped, project)).toBeNull();
  });
  test("rejects missing/truncated/malformed native headers", () => {
    writeFileSync(file, "{");
    expect(checkedPiSessionFile(home, "native-session", file, project)).toBeNull();
    writeFileSync(
      file,
      " ".repeat(65536) + JSON.stringify({ type: "session", id: "native-session", cwd: project }),
    );
    expect(checkedPiSessionFile(home, "native-session", file, project)).toBeNull();
    expect(
      checkedPiSessionFile(
        home,
        "native-session",
        path.join(home, "sessions", "missing.jsonl"),
        project,
      ),
    ).toBeNull();
  });
  test("identity requires host verification, valid explicit service and no API fallback", () => {
    const env = piAccountEnvironment(home, "anthropic", { ANTHROPIC_API_KEY: "fixture-key" });
    expect(piCliIdentity(env)).toBeUndefined();
    expect(piCliIdentity({ ...env, AMBLE_NATIVE_ACCOUNT_VERIFIED: "1" })).toEqual({
      cliAccountSource: "pi",
      cliAccountService: "anthropic",
      cliAccountKey: piHomeKey(home),
    });
    expect(
      piCliIdentity({
        ...env,
        AMBLE_NATIVE_ACCOUNT_VERIFIED: "1",
        ANTHROPIC_API_KEY: "fixture-key",
      }),
    ).toBeUndefined();
    expect(
      piCliIdentity({
        ...env,
        AMBLE_NATIVE_ACCOUNT_VERIFIED: "1",
        AMBLE_NATIVE_ACCOUNT_SERVICE: "",
      }),
    ).toBeUndefined();
    expect(() => piAccountEnvironment(home, "../other", {})).toThrow();
    expect(
      piAccountEnvironment(home, "a".repeat(100), {}).AMBLE_NATIVE_ACCOUNT_SERVICE,
    ).toHaveLength(100);
    expect(() => piAccountEnvironment(home, "a".repeat(101), {})).toThrow();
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
      const protectedRuntime = protectPiAccountRuntime(native);
      await expect(protectedRuntime.request()).rejects.toMatchObject({
        message: `PI_ACCOUNT_CONTINUATION_UNAVAILABLE: ${reason}`,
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
      const logger = piAccountLogger(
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
});
