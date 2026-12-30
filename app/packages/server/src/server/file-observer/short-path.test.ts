import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { shortPath } from "../../test-utils/short-path.js";
import { createTempDir, removeTempDir } from "../../test-utils/temp-dir.js";
import { createFileObserver } from "./index.js";

const parents: string[] = [];

afterEach(async () => {
  await Promise.all(parents.splice(0).map((parent) => removeTempDir(parent)));
});

// A regression here aborts the test worker rather than failing an assertion.
test.runIf(process.platform === "win32").for(["exact", "changes"] as const)(
  "observes a root named by its 8.3 short path (precision: %s)",
  async (precision, context) => {
    const parent = await createTempDir("amble-short-path-");
    parents.push(parent);
    const directory = join(parent, "long directory name");
    await mkdir(directory);
    const root = shortPath(directory);
    context.skip(root === directory, "this volume does not generate 8.3 names");
    const observer = createFileObserver();
    const paths: string[] = [];
    const subscription = await observer.subscribe(
      root,
      (_error, events) => paths.push(...events.map((event) => event.path)),
      { precision },
    );
    try {
      await expect
        .poll(
          async () => {
            await writeFile(join(root, "created.txt"), String(Date.now()));
            return paths;
          },
          { timeout: 10_000 },
        )
        .toContain(join(root, "created.txt"));
    } finally {
      await subscription.unsubscribe();
    }
  },
);
