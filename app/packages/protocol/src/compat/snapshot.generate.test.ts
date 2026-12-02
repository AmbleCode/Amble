import { mkdirSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { describe, test } from "vitest";
import { generateSamples, toInputJsonSchema } from "./sample-generator.js";

/**
 * Regenerates tests/fixtures/compat/pre-paseo-*.json.gz from a previous release's protocol
 * source. Skipped unless COMPAT_OLD_SRC points at a directory containing that release's
 * `messages.ts` (and its imports), for example:
 *
 *   git archive <ref> app/packages/protocol/src | tar -x -C app/packages/protocol/.compat-old --strip-components=3
 *   COMPAT_OLD_SRC=.compat-old/src npx vitest run src/compat/snapshot.generate.test.ts
 *
 * The extracted directory must live under packages/protocol so `zod` resolves.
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
      new URL("pre-paseo-samples.json.gz", out),
      gzipSync(JSON.stringify(samples), { level: 9 }),
    );
    writeFileSync(
      new URL("pre-paseo-schemas.json.gz", out),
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
