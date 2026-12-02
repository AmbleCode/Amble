import { expect, test } from "vitest";
import { classifyPreview } from "./classification.js";
import { planPreviewService } from "./launch.js";

const preview = classifyPreview({
  metadata: { dependencies: { vite: "1" }, scripts: { dev: "vite" } },
  files: new Set(),
});

test("proposes the bundled static service without installing a package", () => {
  const staticPreview = classifyPreview({ metadata: {}, files: new Set(["dist/index.html"]) });
  expect(planPreviewService({ preview: staticPreview, command: null, port: 5173 })).toEqual({
    status: "ready",
    scripts: {
      preview: { type: "service", port: 5173, command: "paseo preview serve dist --port 5173" },
    },
  });
});

test("proposes a loopback service with the same explicit application and proxy port", () => {
  expect(planPreviewService({ preview, command: "vite", port: 5173 })).toEqual({
    status: "ready",
    scripts: {
      preview: {
        type: "service",
        port: 5173,
        command: "npm run dev -- --host 127.0.0.1 --port 5173 --strictPort",
      },
    },
  });
});

test.each(["pnpm", "yarn", "bun"] as const)(
  "%s forwards arguments without npm's separator",
  (packageManager) => {
    expect(
      planPreviewService({ preview: { ...preview, packageManager }, command: "vite", port: 5173 }),
    ).toMatchObject({
      status: "ready",
      scripts: {
        preview: { command: `${packageManager} run dev --host 127.0.0.1 --port 5173 --strictPort` },
      },
    });
  },
);

test.each(["vite && other", "node server.js", "concurrently npm:dev:web npm:dev:server"])(
  "preserves the project's complete command without appending flags: %s",
  (command) => {
    expect(
      planPreviewService({
        preview,
        command,
        port: 5173,
        scripts: { "dev:server": "node api.js" },
      }),
    ).toEqual({
      status: "ready",
      scripts: { preview: { type: "service", port: 5173, command: "npm run dev" } },
    });
  },
);

test("detects separate frontend/backend scripts and keeps explicit ports", () => {
  expect(
    planPreviewService({
      preview,
      command: "vite --port 9000",
      port: 5173,
      scripts: { "dev:server": "node api.js --port 9001" },
    }),
  ).toEqual({
    status: "ready",
    scripts: {
      preview: { type: "service", port: 9000, command: "npm run dev" },
      backend: { type: "service", port: 9001, command: "npm run dev:server" },
    },
  });
});

test("rejects absent commands and unsafe script names", () => {
  expect(planPreviewService({ preview, command: null, port: 5173 }).status).toBe("manual");
  expect(
    planPreviewService({
      preview: { ...preview, script: "dev & other" },
      command: "vite",
      port: 5173,
    }).status,
  ).toBe("manual");
});

test("preserves existing configuration and native boundaries", () => {
  expect(
    planPreviewService({
      preview: { ...preview, hasPaseoConfig: true },
      command: "vite",
      port: 5173,
    }).status,
  ).toBe("manual");
  expect(
    planPreviewService({
      preview: { ...preview, kind: "native-required" },
      command: "vite",
      port: 5173,
    }).status,
  ).toBe("manual");
});

test.each([0, 65536, 1.5, NaN])("rejects invalid port %s", (port) => {
  expect(() => planPreviewService({ preview, command: "vite", port })).toThrow(RangeError);
});
