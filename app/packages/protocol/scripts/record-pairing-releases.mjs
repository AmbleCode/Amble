// Records what each released Amble accepts in a pairing code, read from its release tag, so
// src/pairing-releases.test.ts can hold today's code against every app already on people's phones.
// Run it with the tags fetched; it only writes releases that have no fixture yet.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const protocol = join(dirname(fileURLToPath(import.meta.url)), "..");
const fixtures = join(protocol, "fixtures", "pairing");
/** The first public release. */
const FIRST = [0, 2, 4];

function git(...args) {
  return execFileSync("git", args, {
    cwd: protocol,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });
}

function source(tag, file) {
  try {
    return git("show", `${tag}:app/packages/protocol/src/${file}`);
  } catch {
    return null;
  }
}

const quoted = (text) =>
  [...text.matchAll(/^\s*"([^"]+)"|\[?"([^"]+)"/gm)].map((m) => m[1] ?? m[2]);

function block(text, start, end, tag) {
  const from = text?.indexOf(start) ?? -1;
  const to = from < 0 ? -1 : text.indexOf(end, from);
  if (to < 0) throw new Error(`${tag}: could not read "${start}"`);
  return text.slice(from + start.length, to);
}

function record(tag) {
  const permissions = quoted(
    block(source(tag, "daemon-permissions.ts"), "DAEMON_PERMISSIONS = [", "] as const", tag),
  );
  const enrollmentKinds = quoted(
    block(source(tag, "lyre-wire-names.ts"), "OWNER_V1_KINDS = [", "] as const", tag),
  );
  const offer = source(tag, "connection-offer.ts");
  const start = offer.includes("const OwnerEnrollmentSchema")
    ? "const OwnerEnrollmentSchema"
    : "enrollment: z";
  const enrollmentKeys = [...block(offer, start, ".strict()", tag).matchAll(/^\s+(\w+):/gm)].map(
    (m) => m[1],
  );
  // v0.2.8 and v0.2.9 left desktop.control out of a code and then named it in the reply.
  const codeOmits =
    source(tag, "desktop-control-compat.ts") && !source(tag, "invitation-permissions.ts")
      ? ["desktop.control"]
      : [];
  return { release: tag, permissions, enrollmentKinds, enrollmentKeys, codeOmits };
}

const released = git("tag", "--list", "v*")
  .split("\n")
  .filter((tag) => /^v\d+\.\d+\.\d+$/.test(tag))
  .filter((tag) => {
    const parts = tag.slice(1).split(".").map(Number);
    const at = parts.findIndex((part, index) => part !== FIRST[index]);
    return at < 0 || parts[at] > FIRST[at];
  });
if (released.length === 0) throw new Error("No release tags here. Fetch them first.");

mkdirSync(fixtures, { recursive: true });
for (const tag of released) {
  const file = join(fixtures, `${tag}.json`);
  if (existsSync(file)) continue;
  writeFileSync(file, `${JSON.stringify(record(tag), null, 2)}\n`);
  console.log(`recorded ${tag}`);
}
