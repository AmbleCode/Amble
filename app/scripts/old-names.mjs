// The earlier product names still in application code, and when they must be gone.
//
//   node scripts/old-names.mjs --write   records the names in the tree (only to remove some, or
//                                        after deciding that a new one is unavoidable)
//
// Policy, in old-names.json: no name may be added. Names people, devices or scripts can see
// (`expiring`) must be removed within `windowDays` of the day `release` is live in both phone
// stores (`storesLiveOn`: the later of the App Store and Google Play dates). Internal code
// identifiers are renamed in a later phase, and `permanent` names stay.
// old-names.test.mjs enforces this.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const APP_ROOT = fileURLToPath(new URL("..", import.meta.url));
export const POLICY_FILE = fileURLToPath(new URL("./old-names.json", import.meta.url));

const PATHS = [
  ":(glob)packages/*/src/**",
  ":(exclude,glob)**/*.test.*",
  ":(exclude,glob)**/*.e2e.*",
  ":(exclude,glob)**/*.md",
  ":(exclude,glob)**/i18n/**",
];

export function readPolicy() {
  return JSON.parse(readFileSync(POLICY_FILE, "utf8"));
}

/** Every distinct word in application code that still carries an earlier name. */
export function findOldNames() {
  const output = execFileSync(
    "git",
    [
      "grep",
      "-h",
      "-o",
      "-I",
      "-i",
      "-E",
      "[A-Za-z0-9_.-]*(lyre|paseo)[A-Za-z0-9_.-]*",
      "--",
      ...PATHS,
    ],
    { cwd: APP_ROOT, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 },
  );
  const names = output.split(/\r?\n/).map((name) => name.replace(/^[.-]+|[.-]+$/g, ""));
  return [...new Set(names.filter(Boolean))].sort();
}

export function isPermanent(name, policy) {
  return policy.permanent.some(({ pattern }) => new RegExp(pattern, "i").test(name));
}

/** Case matters: camelCase identifiers such as resolvePaseoHome are internal. */
export function isExpiring(name, policy) {
  return (
    !isPermanent(name, policy) && policy.expiring.some((p) => new RegExp(p.pattern).test(name))
  );
}

/** The first day on which a non-permanent name is a failure, or null before both stores are live. */
export function removalDeadline(policy) {
  if (!policy.storesLiveOn) return null;
  const live = Date.parse(`${policy.storesLiveOn}T00:00:00Z`);
  if (Number.isNaN(live)) throw new Error("storesLiveOn must be YYYY-MM-DD");
  return new Date(live + policy.windowDays * 86_400_000);
}

function isLaterVersion(version, than) {
  return version.localeCompare(than, "en", { numeric: true }) > 0;
}

/** What is wrong with the tree today; empty when the policy holds. */
export function checkOldNames({ policy, names, today, version }) {
  const problems = [];
  const known = new Set(policy.names);
  const added = names.filter((name) => !known.has(name) && !isPermanent(name, policy));
  if (added.length) {
    problems.push(`New earlier names are not allowed; use Amble: ${added.join(", ")}`);
  }
  if (!policy.storesLiveOn && isLaterVersion(version, policy.release)) {
    problems.push(
      `Record in old-names.json the day ${policy.release} was live in both phone stores (storesLiveOn).`,
    );
  }
  const deadline = removalDeadline(policy);
  if (deadline && today >= deadline) {
    const overdue = names.filter((name) => isExpiring(name, policy));
    if (overdue.length) {
      problems.push(
        `The window for earlier names ended ${deadline.toISOString().slice(0, 10)}; ` +
          `${overdue.length} remain, starting with: ${overdue.slice(0, 20).join(", ")}`,
      );
    }
  }
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv.includes("--write")) {
  const policy = readPolicy();
  policy.names = findOldNames().filter((name) => !isPermanent(name, policy));
  writeFileSync(POLICY_FILE, `${JSON.stringify(policy, null, 2)}\n`);
  process.stdout.write(`${policy.names.length} earlier names recorded\n`);
}
