import { expect, test } from "vitest";
import type { PluginHandlerContext } from "@amble/plugin/server";
import { resolveLaunch } from "./launch.js";

test("uses the selected host's managed command and Claude home without inherited session markers", async () => {
  const context = {
    paseo: {
      config: {
        get: async () => ({
          config: {
            providers: {
              claude: {
                command: { mode: "replace", argv: ["managed-node", "managed-claude"] },
                env: { CLAUDE_CONFIG_DIR: "selected-home", CLAUDECODE: "old-session" },
              },
            },
          },
        }),
      },
    },
  } as unknown as PluginHandlerContext;
  const result = await resolveLaunch(context);
  expect(result.command).toBe("managed-node");
  expect(result.args).toEqual(["managed-claude"]);
  expect(result.env.CLAUDE_CONFIG_DIR).toBe("selected-home");
  expect(result.env.CLAUDECODE).toBeUndefined();
});

test("accepts public provider override command arrays", async () => {
  const context = {
    paseo: {
      config: {
        get: async () => ({
          config: { providers: { claude: { command: ["managed-node", "managed-claude"] } } },
        }),
      },
    },
  } as unknown as PluginHandlerContext;
  const result = await resolveLaunch(context);
  expect(result.command).toBe("managed-node");
  expect(result.args).toEqual(["managed-claude"]);
});
