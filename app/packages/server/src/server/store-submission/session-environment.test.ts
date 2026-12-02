import { afterEach, expect, test, vi } from "vitest";
import type pino from "pino";
import { execCommand } from "../../utils/spawn.js";
import { StoreSubmissionSession } from "./session.js";

vi.mock("../../utils/spawn.js", () => ({
  execCommand: vi.fn(async () => ({ stdout: "", stderr: "" })),
}));

vi.mock("node:fs", async (importOriginal) => {
  const original = await importOriginal<typeof import("node:fs")>();
  const tree: Record<string, string[]> = {
    "C:\\": [],
    "C:\\Program Files\\Eclipse Adoptium": ["jdk-17-test"],
    "C:\\Program Files\\Eclipse Adoptium\\jdk-17-test\\bin": [],
    "C:\\tool-test\\Android\\Sdk": [],
    "C:\\tool-test\\Android\\Sdk\\platform-tools": [],
  };
  return {
    ...original,
    existsSync: (path: string) => path in tree,
    readdirSync: (path: string) => tree[path] ?? [],
    readFileSync: () => {
      throw new Error("No project files");
    },
  };
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

test.skipIf(process.platform !== "win32")(
  "passes discovered Android SDK and JDK homes to the commands the host runs",
  async () => {
    vi.stubEnv("ANDROID_HOME", undefined);
    vi.stubEnv("ANDROID_SDK_ROOT", undefined);
    vi.stubEnv("JAVA_HOME", undefined);
    vi.stubEnv("LOCALAPPDATA", "C:\\tool-test");
    vi.stubEnv("ProgramFiles", "C:\\Program Files");
    const session = new StoreSubmissionSession({
      host: { emit: vi.fn() },
      logger: { error: vi.fn() } as unknown as pino.Logger,
    });

    await session.handleInspectRequest({
      type: "publish.store.inspect.request",
      cwd: "C:\\project",
      platform: "android",
      sourceChoice: "current-tree",
      requestId: "discovered-tools",
    });

    expect(execCommand).toHaveBeenCalledWith(
      "java",
      ["-version"],
      expect.objectContaining({
        envOverlay: expect.objectContaining({
          ANDROID_HOME: "C:\\tool-test\\Android\\Sdk",
          ANDROID_SDK_ROOT: "C:\\tool-test\\Android\\Sdk",
          JAVA_HOME: "C:\\Program Files\\Eclipse Adoptium\\jdk-17-test",
        }),
      }),
    );
  },
);
