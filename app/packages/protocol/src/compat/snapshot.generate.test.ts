import { mkdirSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { describe, test } from "vitest";
import { generateSamples, toInputJsonSchema } from "./sample-generator.js";

/**
 * Regenerates tests/fixtures/compat/previous-release-*.json.gz from the previous release's
 * protocol source (release 0.2.3, tag `amble-v0.2.3`). Skipped unless COMPAT_OLD_SRC points at a
 * directory containing that release's `messages.ts` (and its imports), for example:
 *
 *   git archive amble-v0.2.3 app/packages/protocol/src | tar -x -C app/packages/protocol/.compat-old --strip-components=3
 *   COMPAT_OLD_SRC=.compat-old/src npx vitest run src/compat/snapshot.generate.test.ts
 *
 * The extracted directory must live under packages/protocol so `zod` resolves. Delete the
 * extracted release's own test files first; vitest would otherwise collect them.
 */
const source = process.env.COMPAT_OLD_SRC;

describe.skipIf(!source)("regenerate previous-release compatibility fixtures", () => {
  test("write fixtures", async () => {
    const old = (await import(
      /* @vite-ignore */ new URL(`../../${source}/messages.ts`, import.meta.url).href
    )) as Record<string, never>;
    const samples: Record<string, unknown[]> = {};
    for (const name of [
      "SessionInboundMessageSchema",
      "SessionOutboundMessageSchema",
      "WSInboundMessageSchema",
      "WSOutboundMessageSchema",
    ]) {
      const byKey = new Map<string, unknown>();
      for (const sample of generateSamples(old[name])) {
        const key = `${sample.type}:${sample.mode}`;
        if (!byKey.has(key)) byKey.set(key, sample.value);
      }
      samples[name] = [...byKey.values()];
    }
    const out = new URL("../../tests/fixtures/compat/", import.meta.url);
    mkdirSync(out, { recursive: true });
    writeFileSync(
      new URL("previous-release-samples.json.gz", out),
      gzipSync(JSON.stringify(samples), { level: 9 }),
    );
    writeFileSync(
      new URL("previous-release-schemas.json.gz", out),
      gzipSync(
        JSON.stringify({
          inbound: toInputJsonSchema(old.SessionInboundMessageSchema),
          outbound: toInputJsonSchema(old.SessionOutboundMessageSchema),
        }),
        { level: 9 },
      ),
    );
  }, 300_000);
});
