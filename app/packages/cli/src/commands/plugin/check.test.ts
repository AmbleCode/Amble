import { mkdtemp, rm, writeFile, access } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { checkPluginDirectory } from "@getpaseo/server/plugin-authoring";
import { scaffoldPluginDirectory } from "./scaffold.js";
import { runPluginCheckCommand } from "./check.js";
import { render } from "../../output/render.js";
import { createPluginCommand } from "./index.js";
import { resolveCliVersion } from "../../version.js";

const directories: string[] = [];
async function fixture() {
  const directory = await mkdtemp(path.join(process.cwd(), ".plugin-check-"));
  directories.push(directory);
  await scaffoldPluginDirectory(directory, { id: "check-fixture" });
  return directory;
}
afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(
    directories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, maxRetries: 5, retryDelay: 100 })),
  );
});

describe("local plugin check", () => {
  it("exposes templates and a local check with structured failing output", async () => {
    const command = createPluginCommand();
    expect(
      command.commands
        .find((item) => item.name() === "init")
        ?.options.some((option) => option.long === "--template"),
    ).toBe(true);
    const check = command.commands.find((item) => item.name() === "check");
    expect(check?.options.some((option) => option.long === "--host")).toBe(false);
    const directory = await fixture();
    await writeFile(path.join(directory, "amble-plugin.json"), "{");
    const stderr = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    const exit = vi.spyOn(process, "exit").mockImplementation(() => {
      throw new Error("test-exit");
    });
    await expect(
      command.parseAsync(["check", directory, "--json"], { from: "user" }),
    ).rejects.toThrow("test-exit");
    expect(exit).toHaveBeenCalledWith(1);
    expect(() => JSON.parse(String(stderr.mock.calls.at(-1)?.[0]))).not.toThrow();
  });
  it("reports static success in structured output", async () => {
    const result = await runPluginCheckCommand(await fixture());
    expect(result.data.status).toBe("static-check-passed");
    expect(JSON.parse(render(result, { format: "json" })).status).toBe("static-check-passed");
    expect(result.data.limitations).toContain("TypeScript typechecking remains required");
  });
  it("does not evaluate entries or execute manifest/package scripts", async () => {
    const directory = await fixture();
    const sentinel = path.join(directory, "EXECUTED");
    await writeFile(
      path.join(directory, "index.server.ts"),
      `import { writeFileSync } from "node:fs";\nwriteFileSync(${JSON.stringify(
        sentinel,
      )}, "executed");\nexport default function contribute() { return () => {}; }\n`,
    );
    const command = [
      process.execPath,
      "-e",
      `require('node:fs').writeFileSync(${JSON.stringify(sentinel)}, 'executed')`,
    ];
    await writeFile(
      path.join(directory, "amble-plugin.json"),
      JSON.stringify({ id: "check-fixture", requirements: { paseo: ">=0.8.0" }, build: [command] }),
    );
    await writeFile(
      path.join(directory, "package.json"),
      JSON.stringify({ scripts: { preinstall: command.join(" "), build: command.join(" ") } }),
    );
    expect((await checkPluginDirectory(directory, resolveCliVersion())).preparation).toBe(
      "not-executed",
    );
    await expect(access(sentinel)).rejects.toThrow();
  });
  it("rejects incompatible and malformed manifests", async () => {
    const directory = await fixture();
    await writeFile(
      path.join(directory, "amble-plugin.json"),
      JSON.stringify({ id: "check-fixture", requirements: { paseo: ">=99.0.0" } }),
    );
    await expect(checkPluginDirectory(directory, resolveCliVersion())).rejects.toThrow(
      "requires runtime",
    );
    await writeFile(path.join(directory, "amble-plugin.json"), "{");
    await expect(checkPluginDirectory(directory, resolveCliVersion())).rejects.toThrow();
  });
  it("rejects missing entries, syntax errors and client/server imports", async () => {
    const directory = await fixture();
    await writeFile(
      path.join(directory, "client/greeting.tsx"),
      `import { createGreeting } from "../server/greeting";\nexport const GreetingSurface = createGreeting;`,
    );
    await expect(checkPluginDirectory(directory, resolveCliVersion())).rejects.toThrow();
    await writeFile(path.join(directory, "client/greeting.tsx"), "export const broken = ;");
    await expect(checkPluginDirectory(directory, resolveCliVersion())).rejects.toThrow();
    await rm(path.join(directory, "index.client.tsx"));
    await rm(path.join(directory, "index.server.ts"));
    await expect(checkPluginDirectory(directory, resolveCliVersion())).rejects.toThrow(
      "entry points are missing",
    );
  });
});
