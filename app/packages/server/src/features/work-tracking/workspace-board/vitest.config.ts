import { defineConfig } from "vitest/config";
import path from "node:path";

const denialMutant =
  process.env.WORKSPACE_BOARD_DENIAL_MUTANT === "1"
    ? [
        {
          name: "workspace-board-denial-differential",
          transform(code: string, id: string) {
            if (
              !id
                .replaceAll("\\", "/")
                .endsWith("features/work-tracking/workspace-board/service.ts")
            ) {
              return undefined;
            }
            // Expected-red differential: removes only the denial assertions at load
            // time. It never edits a production source file.
            return code.replaceAll(
              "await authority.assertDeveloper();",
              "await Promise.resolve();",
            );
          },
        },
      ]
    : [];

export default defineConfig({
  plugins: denialMutant,
  resolve: {
    alias: {
      "@getpaseo/protocol/workspace-board": path.resolve(
        __dirname,
        "../../../../../protocol/src/workspace-board.ts",
      ),
    },
  },
  test: {
    include: [
      "app/packages/server/src/features/work-tracking/workspace-board/*.test.ts",
      "app/packages/protocol/src/workspace-board.test.ts",
      "app/packages/app/src/features/work-tracking/workspace-board/model.test.ts",
      "app/packages/app/src/features/work-tracking/workspace-board/host-models.test.ts",
    ],
    environment: "node",
    maxWorkers: 1,
    fileParallelism: false,
  },
});
