// Release check: fails unless every connection client ID is available to this job and present in
// the packaged app. Usage: node check-build-clients.mjs <path to the app's resources directory>
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { BUILD_CLIENT_VARIABLES } from "./build-client-variables.mjs";

const resources = process.argv[2];
if (!resources) throw new Error("Pass the packaged app's resources directory.");
const problems = [];
const wanted = new Map();
for (const [variable, key] of Object.entries(BUILD_CLIENT_VARIABLES)) {
  const value = process.env[variable]?.trim();
  // Release source protection minifies the module, which drops the quotes around the key.
  if (value)
    wanted.set(
      variable,
      [`"${key}":`, `${key}:`].map((prefix) => Buffer.from(prefix + JSON.stringify(value))),
    );
  else problems.push(`${variable} is not set in this job`);
}

function* files(path) {
  if (!existsSync(path)) return;
  if (statSync(path).isFile()) return void (yield path);
  for (const entry of readdirSync(path, { withFileTypes: true }))
    if (entry.isFile() || entry.isDirectory()) yield* files(join(path, entry.name));
}

const missing = new Set(wanted.keys());
for (const root of ["app.asar", "app.asar.unpacked"]) {
  for (const file of files(join(resources, root))) {
    if (missing.size === 0) break;
    const bytes = readFileSync(file);
    for (const variable of missing)
      if (wanted.get(variable).some((form) => bytes.includes(form))) missing.delete(variable);
  }
}
for (const variable of missing) problems.push(`${variable} is not in the packaged app`);
if (problems.length > 0) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`Packaged app contains: ${[...wanted.keys()].join(", ")}`);
