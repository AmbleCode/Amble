// Loads the TypeScript reference (packages/protocol/src/desktop-elevated-*.ts) without a
// build step. Node strips the types; only the ".js" import suffixes need rewriting.
import { createHash, createECDH } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { tmpdir } from "node:os";

const here = dirname(fileURLToPath(import.meta.url));
const protocolSource = resolve(here, "../../../../../../../protocol/src");

export async function loadReference() {
  const out = join(process.env.AMBLE_ELEVATED_TMP ?? tmpdir(), "amble-elevated-reference");
  mkdirSync(out, { recursive: true });
  for (const name of ["desktop-elevated-session", "desktop-elevated-crypto"]) {
    const text = readFileSync(join(protocolSource, `${name}.ts`), "utf8").replace(
      /from "\.\/([\w-]+)\.js"/g,
      'from "./$1.ts"',
    );
    writeFileSync(join(out, `${name}.ts`), text);
  }
  return {
    session: await import(pathToFileURL(join(out, "desktop-elevated-session.ts")).href),
    crypto: await import(pathToFileURL(join(out, "desktop-elevated-crypto.ts")).href),
  };
}

export const hex = (bytes) => Buffer.from(bytes).toString("hex");

/** A fixed P-256 key derived from a label, so the vectors are reproducible. */
export function fixedKey(label) {
  const d = createHash("sha256").update(`amble-elevated-input vector ${label}`).digest();
  const ecdh = createECDH("prime256v1");
  ecdh.setPrivateKey(d);
  const pub = ecdh.getPublicKey(); // 65-byte uncompressed
  return {
    d,
    pub,
    jwk: {
      kty: "EC",
      crv: "P-256",
      d: d.toString("base64url"),
      x: pub.subarray(1, 33).toString("base64url"),
      y: pub.subarray(33, 65).toString("base64url"),
      ext: true,
    },
  };
}

export const importPrivate = (key, usages, algorithm) =>
  globalThis.crypto.subtle.importKey(
    "jwk",
    key.jwk,
    { ...algorithm, namedCurve: "P-256" },
    false,
    usages,
  );

export const fixedChallenge = () =>
  createHash("sha256").update("amble-elevated-input vector challenge").digest();
