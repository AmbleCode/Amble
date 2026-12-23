import { writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test, vi } from "vitest";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { OpenCodeAgentClient } from "./opencode-agent.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

// PATH shell probes are unrelated to these storage checks and vary by test machine.
vi.mock("./diagnostic-utils.js", async (original) => ({
  ...(await original<typeof import("./diagnostic-utils.js")>()),
  buildCommandResolutionDiagnosticRows: async () => [],
}));

test.each([false, true])(
  "diagnostic checks configured storage (incompatible: %s)",
  async (incompatible) => {
    const root = await createTempDir("amble-opencode-diagnostic-", { cleanup: "manual" });
    const script = path.join(root, "fake-opencode.cjs");
    const dataHome = path.join(root, "private-data");
    await writeFile(
      script,
      `
    if (process.env.XDG_DATA_HOME !== ${JSON.stringify(dataHome)}) {
      process.stderr.write('wrong storage'); process.exit(2);
    }
    if (process.argv.includes('--version')) console.log('1.18.30');
    else if (${incompatible}) {
      process.stderr.write(${JSON.stringify("private-output\nDatabase is not empty and has no session table")});
      process.exit(1);
    } else console.log('fixture login');
  `,
    );
    const client = new OpenCodeAgentClient(createTestLogger(), {
      command: { mode: "replace", argv: [process.execPath, script] },
      env: { XDG_DATA_HOME: dataHome },
    });
    try {
      const { diagnostic } = await client.getDiagnostic();
      expect(diagnostic).toContain("Version: 1.18.30");
      expect(diagnostic).not.toContain("wrong storage");
      if (incompatible) {
        expect(diagnostic).toContain("Database compatibility:");
        expect(diagnostic).toContain("Keep the existing database");
        expect(diagnostic).toContain("separate history");
        expect(diagnostic).not.toContain("private-output");
      } else {
        expect(diagnostic).toContain("fixture login");
        expect(diagnostic).not.toContain("Database compatibility:");
      }
    } finally {
      await client.shutdown();
      await removeTempDir(root);
    }
  },
);
