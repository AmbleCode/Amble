import { mkdtemp, writeFile, symlink, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test } from "vitest";
import { readPreviewAuthenticationConfiguration } from "./configuration.js";
const declaration = {
  version: 1,
  providers: [
    {
      id: "google",
      label: "Google",
      scripts: ["preview"],
      launch: { origin: "https://auth.example.com", path: "/start" },
      completion: { mode: "event", path: "/complete" },
    },
  ],
};
test("amble.json takes precedence over paseo.json", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "amble-preview-auth-config-"));
  try {
    await writeFile(
      path.join(root, "paseo.json"),
      JSON.stringify({ preview: { authentication: declaration } }),
    );
    await writeFile(path.join(root, "amble.json"), JSON.stringify({ scripts: {} }));
    expect(await readPreviewAuthenticationConfiguration(root)).toBeNull();
    await writeFile(
      path.join(root, "amble.json"),
      JSON.stringify({ preview: { authentication: declaration } }),
    );
    expect((await readPreviewAuthenticationConfiguration(root))?.configuration).toEqual(
      declaration,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
test("lyre.json is read when amble.json is absent and shadows paseo.json", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "amble-preview-auth-config-"));
  try {
    await writeFile(
      path.join(root, "paseo.json"),
      JSON.stringify({ preview: { authentication: declaration } }),
    );
    await writeFile(path.join(root, "lyre.json"), JSON.stringify({ scripts: {} }));
    expect(await readPreviewAuthenticationConfiguration(root)).toBeNull();
    await writeFile(
      path.join(root, "lyre.json"),
      JSON.stringify({ preview: { authentication: declaration } }),
    );
    expect((await readPreviewAuthenticationConfiguration(root))?.configuration).toEqual(
      declaration,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
test("protected configuration reads are bounded and fingerprint only validated metadata", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "amble-preview-auth-config-"));
  try {
    expect(await readPreviewAuthenticationConfiguration(root)).toBeNull();
    await writeFile(
      path.join(root, "paseo.json"),
      JSON.stringify({ preview: { authentication: declaration } }),
    );
    const initial = await readPreviewAuthenticationConfiguration(root);
    expect(initial?.configuration).toEqual(declaration);
    await writeFile(
      path.join(root, "paseo.json"),
      JSON.stringify({ unused: true, preview: { authentication: declaration } }),
    );
    expect((await readPreviewAuthenticationConfiguration(root))?.fingerprint).toBe(
      initial?.fingerprint,
    );
    for (const content of [
      "{",
      " ".repeat(65537),
      JSON.stringify({
        preview: {
          authentication: {
            ...declaration,
            providers: [
              {
                ...declaration.providers[0],
                launch: { origin: "https://127.0.0.1", path: "/start" },
              },
            ],
          },
        },
      }),
    ]) {
      await writeFile(path.join(root, "paseo.json"), content);
      await expect(readPreviewAuthenticationConfiguration(root)).rejects.toThrow(
        "PREVIEW_AUTH_SETUP_REQUIRED",
      );
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
test("project configuration cannot follow an external file link", async (context) => {
  const root = await mkdtemp(path.join(tmpdir(), "amble-preview-auth-link-"));
  const outside = await mkdtemp(path.join(tmpdir(), "amble-preview-auth-outside-"));
  try {
    const file = path.join(outside, "outside.json");
    await writeFile(file, JSON.stringify({ preview: { authentication: declaration } }));
    try {
      await symlink(file, path.join(root, "paseo.json"), "file");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EPERM") context.skip();
      else throw error;
    }
    await expect(readPreviewAuthenticationConfiguration(root)).rejects.toThrow(
      "PREVIEW_AUTH_SETUP_REQUIRED",
    );
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  }
});
