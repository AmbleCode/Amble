import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, test } from "vitest";
import {
  decideReadinessApply,
  detectProjectReadiness,
  type ProjectReadinessReport,
} from "./readiness.js";
import {
  inspectProjectReadiness,
  inspectPreviewLaunch,
  prepareProjectReadiness,
} from "./inspect.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const roots: string[] = [];

async function fixture(files: Record<string, string>): Promise<string> {
  const root = await createTempDir("amble-readiness-", { cleanup: "manual" });
  roots.push(root);
  for (const [name, content] of Object.entries(files)) {
    const target = path.join(root, name);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, content);
  }
  return root;
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => removeTempDir(root)));
});

function pkg(input: {
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}): string {
  return JSON.stringify(input);
}

describe("heuristic project type detection", () => {
  test("detects Vite and applies the pinned loopback command", async () => {
    const root = await fixture({
      "package.json": pkg({ dependencies: { vite: "^5" }, scripts: { dev: "vite" } }),
    });
    const report = await inspectProjectReadiness(root);

    expect(report.projectType).toMatchObject({ value: "vite", confidence: "high" });
    expect(report.startCommand).toMatchObject({ value: "vite", confidence: "high" });
    expect(report.port).toMatchObject({ value: 5173, confidence: "high" });
    expect(report.webServable.value).toBe(true);
    expect(report.previewUrl.value).toBe("http://127.0.0.1:5173/");
    expect(report.recommendedScripts.value?.preview.command).toBe(
      "npm run dev -- --host 127.0.0.1 --port 5173 --strictPort",
    );
    expect(decideReadinessApply(report)).toMatchObject({ status: "apply" });
  });

  test("detects Next and uses its 3000 default", async () => {
    const root = await fixture({
      "package.json": pkg({ dependencies: { next: "15" }, scripts: { dev: "next dev" } }),
    });
    const report = await inspectProjectReadiness(root);

    expect(report.projectType.value).toBe("next");
    expect(report.port.value).toBe(3000);
    expect(report.recommendedScripts.value?.preview.command).toBe(
      "npm run dev -- --hostname 127.0.0.1 --port 3000",
    );
    expect(decideReadinessApply(report).status).toBe("apply");
  });

  test("detects Expo web and prefers the web script", async () => {
    const root = await fixture({
      "package.json": pkg({
        dependencies: { expo: "52", "react-native-web": "0.19", "react-dom": "18" },
        scripts: { web: "expo start --web", start: "expo start" },
      }),
    });
    const report = await inspectProjectReadiness(root);

    expect(report.projectType.value).toBe("expo");
    expect(report.startCommand.value).toBe("expo start --web");
    expect(report.port.value).toBe(8081);
    expect(report.webServable.value).toBe(true);
    expect(report.recommendedScripts.value?.preview.command).toBe(
      "npm run web -- --localhost --port 8081",
    );
    expect(decideReadinessApply(report).status).toBe("apply");
  });

  test("detects Create React App but flags the port as unconfirmed", async () => {
    const root = await fixture({
      "package.json": pkg({
        dependencies: { react: "18", "react-scripts": "5" },
        scripts: { start: "react-scripts start" },
      }),
    });
    const report = await inspectProjectReadiness(root);

    expect(report.projectType.value).toBe("cra");
    expect(report.port.value).toBe(3000);
    expect(report.recommendedScripts.value?.preview.command).toBe("npm run start");
    // CRA takes its port from the PORT env var, so the detector does not claim certainty.
    expect(decideReadinessApply(report).status).toBe("propose");
    expect(report.uncertain.some((item) => item.startsWith("port:"))).toBe(true);
  });

  test("detects Astro and its 4321 default", async () => {
    const root = await fixture({
      "package.json": pkg({ dependencies: { astro: "5" }, scripts: { dev: "astro dev" } }),
    });
    const report = await inspectProjectReadiness(root);

    expect(report.projectType.value).toBe("astro");
    expect(report.port.value).toBe(4321);
    expect(report.recommendedScripts.value?.preview.command).toBe(
      "npm run dev -- --host 127.0.0.1 --port 4321",
    );
    expect(decideReadinessApply(report).status).toBe("apply");
  });

  test("detects Nuxt and its 3000 default", async () => {
    const root = await fixture({
      "package.json": pkg({ dependencies: { nuxt: "3" }, scripts: { dev: "nuxt dev" } }),
    });
    const report = await inspectProjectReadiness(root);

    expect(report.projectType.value).toBe("nuxt");
    expect(report.port.value).toBe(3000);
    expect(report.recommendedScripts.value?.preview.command).toBe(
      "npm run dev -- --host 127.0.0.1 --port 3000",
    );
    expect(decideReadinessApply(report).status).toBe("apply");
  });

  test("detects SvelteKit through its Vite dev server", async () => {
    const root = await fixture({
      "package.json": pkg({
        devDependencies: { "@sveltejs/kit": "2", vite: "5" },
        scripts: { dev: "vite dev" },
      }),
    });
    const report = await inspectProjectReadiness(root);

    expect(report.projectType.value).toBe("svelte");
    expect(report.port.value).toBe(5173);
    expect(report.recommendedScripts.value?.preview.command).toBe(
      "npm run dev -- --host 127.0.0.1 --port 5173 --strictPort",
    );
    expect(decideReadinessApply(report).status).toBe("apply");
  });

  test("detects a static site and proposes the bundled static server", async () => {
    const root = await fixture({ "index.html": "<!doctype html><h1>App</h1>" });
    const report = await inspectProjectReadiness(root);

    expect(report.projectType).toMatchObject({ value: "static", confidence: "high" });
    expect(report.recommendedScripts.value?.preview.command).toBe(
      "paseo preview serve . --port 5173",
    );
    expect(decideReadinessApply(report).status).toBe("apply");
  });

  test("leaves an unrecognized directory as low-confidence manual work", async () => {
    const root = await fixture({ "README.md": "# Notes" });
    const report = await inspectProjectReadiness(root);

    expect(report.projectType).toMatchObject({ value: "unknown", confidence: "low" });
    expect(report.webServable.value).toBe(false);
    expect(report.recommendedScripts.value).toBeNull();
    expect(decideReadinessApply(report).status).toBe("manual");
  });

  test("detects Python and flags the missing start command", async () => {
    const root = await fixture({ "requirements.txt": "fastapi\nuvicorn\n" });
    const report = await inspectProjectReadiness(root);

    expect(report.projectType).toMatchObject({ value: "python", confidence: "high" });
    expect(report.webServable.value).toBe(true);
    expect(report.port.value).toBe(8000);
    expect(report.recommendedScripts.value).toBeNull();
    expect(decideReadinessApply(report).status).toBe("manual");
    expect(report.manualSteps.length).toBeGreaterThan(0);
  });

  test("detects Angular, Remix, Go, Rust and Docker", async () => {
    const angular = await inspectProjectReadiness(
      await fixture({
        "package.json": pkg({
          dependencies: { "@angular/core": "17" },
          scripts: { start: "ng serve" },
        }),
        "angular.json": "{}",
      }),
    );
    expect(angular.projectType.value).toBe("angular");
    expect(angular.port.value).toBe(4200);
    expect(angular.recommendedScripts.value?.preview.command).toBe(
      "npm run start -- --host 127.0.0.1 --port 4200",
    );

    const remix = await inspectProjectReadiness(
      await fixture({
        "package.json": pkg({
          devDependencies: { "@remix-run/dev": "2" },
          scripts: { dev: "remix vite:dev" },
        }),
      }),
    );
    expect(remix.projectType.value).toBe("remix");
    expect(remix.port.value).toBe(3000);

    const go = await inspectProjectReadiness(await fixture({ "go.mod": "module example\n" }));
    expect(go.projectType.value).toBe("go");
    expect(go.webServable.value).toBe(false);

    const rust = await inspectProjectReadiness(await fixture({ "Cargo.toml": "[package]\n" }));
    expect(rust.projectType.value).toBe("rust");
    expect(rust.webServable.value).toBe(false);

    const docker = await inspectProjectReadiness(
      await fixture({ "compose.yaml": "services: {}\n" }),
    );
    expect(docker.projectType.value).toBe("docker");
    expect(docker.webServable.value).toBe(false);
  });

  test("notes a Capacitor native shell while still serving the web layer", async () => {
    const root = await fixture({
      "package.json": pkg({
        dependencies: { vite: "5", "@capacitor/core": "6" },
        scripts: { dev: "vite" },
      }),
      "capacitor.config.ts": "export default {};\n",
    });
    const report = await inspectProjectReadiness(root);

    expect(report.projectType.value).toBe("vite");
    expect(report.blockers.some((blocker) => blocker.message.includes("Capacitor"))).toBe(true);
    // A warning does not stop the safe web service from being applied.
    expect(decideReadinessApply(report).status).toBe("apply");
  });
});

describe("readiness confidence and blockers", () => {
  test("reads an explicit port from config before falling back to the default", async () => {
    const root = await fixture({
      "package.json": pkg({ dependencies: { vite: "5" }, scripts: { dev: "vite" } }),
      "vite.config.ts": "export default { server: { port: 6000 } };\n",
    });
    const report = await inspectProjectReadiness(root);

    expect(report.port).toMatchObject({ value: 6000, confidence: "high" });
    expect(report.recommendedScripts.value?.preview.port).toBe(6000);
  });

  test("reads a port from the start command", async () => {
    const root = await fixture({
      "package.json": pkg({ dependencies: { vite: "5" }, scripts: { dev: "vite --port 6100" } }),
    });
    const report = await inspectProjectReadiness(root);

    expect(report.port.value).toBe(6100);
  });

  test("blocks a dev server bound to a non-loopback address", async () => {
    const root = await fixture({
      "package.json": pkg({
        dependencies: { vite: "5" },
        scripts: { dev: "vite --host 192.168.1.10" },
      }),
    });
    const report = await inspectProjectReadiness(root);

    expect(report.blockers.some((blocker) => blocker.kind === "bind-address")).toBe(true);
    expect(report.mobileReady).toBe(false);
    expect(decideReadinessApply(report).status).toBe("manual");
  });

  test("blocks an HTTPS dev server", async () => {
    const root = await fixture({
      "package.json": pkg({ dependencies: { vite: "5" }, scripts: { dev: "vite" } }),
      "vite.config.ts": "export default { server: { https: true } };\n",
    });
    const report = await inspectProjectReadiness(root);

    expect(report.blockers.some((blocker) => blocker.kind === "https")).toBe(true);
    expect(decideReadinessApply(report).status).toBe("manual");
  });

  test("warns on a custom HMR host without blocking the preview", async () => {
    const root = await fixture({
      "package.json": pkg({ dependencies: { vite: "5" }, scripts: { dev: "vite" } }),
      "vite.config.ts": "export default { server: { hmr: { host: 'dev.example.com' } } };\n",
    });
    const report = await inspectProjectReadiness(root);

    expect(report.blockers.some((blocker) => blocker.kind === "hmr-host")).toBe(true);
    expect(decideReadinessApply(report).status).toBe("apply");
  });

  test("uses the detected package manager for the command", async () => {
    const root = await fixture({
      "package.json": pkg({ dependencies: { vite: "5" }, scripts: { dev: "vite" } }),
      "pnpm-lock.yaml": "lockfileVersion: 9\n",
    });
    const report = await inspectProjectReadiness(root);

    expect(report.packageManager.value).toBe("pnpm");
    expect(report.recommendedScripts.value?.preview.command).toBe(
      "pnpm run dev --host 127.0.0.1 --port 5173 --strictPort",
    );
  });

  test("never auto-applies a low-confidence unknown project", async () => {
    const report = detectProjectReadiness({
      packageJson: null,
      files: new Set(),
      fileContents: {},
    });
    expect(decideReadinessApply(report)).toMatchObject({ status: "manual" });
  });
});

describe("readiness report shape and purity", () => {
  test("exposes the structured report fields", async () => {
    const report = await inspectProjectReadiness(await fixture({ "index.html": "<h1>Hi</h1>" }));
    expect(Object.keys(report).sort()).toEqual(
      [
        "blockers",
        "manualSteps",
        "mobileReady",
        "packageManager",
        "port",
        "previewUrl",
        "projectType",
        "recommendedScripts",
        "startCommand",
        "uncertain",
        "webServable",
      ].sort(),
    );
    const findingKeys: (keyof ProjectReadinessReport)[] = [
      "projectType",
      "startCommand",
      "port",
      "webServable",
      "previewUrl",
      "recommendedScripts",
    ];
    for (const key of findingKeys) {
      const finding = report[key] as { confidence: string; reason: string };
      expect(["high", "medium", "low"]).toContain(finding.confidence);
      expect(finding.reason.length).toBeGreaterThan(0);
    }
  });

  test("the detector is synchronous and imports no AI or provider module", async () => {
    const report = detectProjectReadiness({
      packageJson: { dependencies: { vite: "5" }, scripts: { dev: "vite" } },
      files: new Set(),
      fileContents: {},
    });
    expect(report).not.toBeInstanceOf(Promise);

    const source = await readFile(
      fileURLToPath(new URL("./readiness.ts", import.meta.url)),
      "utf8",
    );
    // The pure detector has no imports at all, so it cannot reach a model or network.
    expect(source).not.toMatch(/^\s*import\s/m);
    expect(source).not.toMatch(/(?:from|require\()\s*["'](?:openai|@anthropic-ai|@ai-sdk|ai)["']/);
  });
});

describe("readiness drives the existing preview plan", () => {
  test("planning a Nuxt project uses the detected 3000 port, not the requested 5173", async () => {
    const root = await fixture({
      "package.json": pkg({ dependencies: { nuxt: "3" }, scripts: { dev: "nuxt dev" } }),
    });
    expect(await inspectPreviewLaunch(root, 5173)).toEqual({
      status: "ready",
      scripts: {
        preview: {
          type: "service",
          port: 3000,
          command: "npm run dev -- --host 127.0.0.1 --port 3000",
        },
      },
    });
  });

  test("planning an unconfirmed CRA project returns a manual reason", async () => {
    const root = await fixture({
      "package.json": pkg({
        dependencies: { react: "18", "react-scripts": "5" },
        scripts: { start: "react-scripts start" },
      }),
    });
    const plan = await inspectPreviewLaunch(root, 5173);
    expect(plan.status).toBe("manual");
  });
});

describe("prepareProjectReadiness in the add flow", () => {
  test("writes a Amble-side amble.json for a high-confidence web project", async () => {
    const root = await fixture({
      "package.json": pkg({ dependencies: { vite: "5" }, scripts: { dev: "vite" } }),
    });
    const result = await prepareProjectReadiness(root);

    expect(result.applied).toBe(true);
    expect(result.configPath).toBe(path.join(root, "amble.json"));
    const config = JSON.parse(await readFile(path.join(root, "amble.json"), "utf8"));
    expect(config).toEqual({
      scripts: {
        preview: {
          type: "service",
          port: 5173,
          command: "npm run dev -- --host 127.0.0.1 --port 5173 --strictPort",
        },
      },
    });
  });

  test("never overwrites an existing paseo.json", async () => {
    const existing = '{"scripts":{"custom":{"command":"do-not-change"}}}';
    const root = await fixture({
      "package.json": pkg({ dependencies: { vite: "5" }, scripts: { dev: "vite" } }),
      "paseo.json": existing,
    });
    const result = await prepareProjectReadiness(root);

    expect(result.applied).toBe(false);
    expect(result.decision.status).not.toBe("apply");
    expect(await readFile(path.join(root, "paseo.json"), "utf8")).toBe(existing);
  });

  test("does not write config for an unknown project or touch its source", async () => {
    const packageJson = pkg({ dependencies: { leftpad: "1" } });
    const root = await fixture({
      "package.json": packageJson,
      "src/index.js": "export const x = 1;\n",
    });
    const result = await prepareProjectReadiness(root);

    expect(result.applied).toBe(false);
    await expect(readFile(path.join(root, "amble.json"))).rejects.toMatchObject({ code: "ENOENT" });
    expect(await readFile(path.join(root, "package.json"), "utf8")).toBe(packageJson);
    expect(await readFile(path.join(root, "src/index.js"), "utf8")).toBe("export const x = 1;\n");
  });
});
