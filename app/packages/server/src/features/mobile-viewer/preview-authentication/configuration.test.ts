import { writeFile, symlink } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "vitest";
import { readPreviewAuthenticationConfiguration } from "./configuration.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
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
  const root = await createTempDir("amble-preview-auth-config-", { cleanup: "manual" });
  try {
    await writeFile(
      path.join(root, "amble.json"),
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
    await removeTempDir(root);
  }
});
test("amble.json is read when amble.json is absent and shadows paseo.json", async () => {
  const root = await createTempDir("amble-preview-auth-config-", { cleanup: "manual" });
  try {
    await writeFile(
      path.join(root, "amble.json"),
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
    await removeTempDir(root);
  }
});
test("protected configuration reads are bounded and fingerprint only validated metadata", async () => {
  const root = await createTempDir("amble-preview-auth-config-", { cleanup: "manual" });
  try {
    expect(await readPreviewAuthenticationConfiguration(root)).toBeNull();
    await writeFile(
      path.join(root, "amble.json"),
      JSON.stringify({ preview: { authentication: declaration } }),
    );
    const initial = await readPreviewAuthenticationConfiguration(root);
    expect(initial?.configuration).toEqual(declaration);
    await writeFile(
      path.join(root, "amble.json"),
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
      await writeFile(path.join(root, "amble.json"), content);
      await expect(readPreviewAuthenticationConfiguration(root)).rejects.toThrow(
        "PREVIEW_AUTH_SETUP_REQUIRED",
      );
    }
  } finally {
    await removeTempDir(root);
  }
});
test("project configuration cannot follow an external file link", async (context) => {
  const root = await createTempDir("amble-preview-auth-link-", { cleanup: "manual" });
  const outside = await createTempDir("amble-preview-auth-outside-", { cleanup: "manual" });
  try {
    const file = path.join(outside, "outside.json");
    await writeFile(file, JSON.stringify({ preview: { authentication: declaration } }));
    try {
      await symlink(file, path.join(root, "amble.json"), "file");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EPERM") context.skip();
      else throw error;
    }
    await expect(readPreviewAuthenticationConfiguration(root)).rejects.toThrow(
      "PREVIEW_AUTH_SETUP_REQUIRED",
    );
  } finally {
    await removeTempDir(root);
    await removeTempDir(outside);
  }
});
