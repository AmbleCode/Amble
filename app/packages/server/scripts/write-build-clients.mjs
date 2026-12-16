// Writes Amble's own OAuth client IDs into the compiled server, from the environment of an official
// release job. With none set it writes nothing, so a build from source offers no such sign-in.
import { existsSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { BUILD_CLIENT_VARIABLES } from "./build-client-variables.mjs";

const file = fileURLToPath(
  new URL("../dist/server/features/connections/build-client-values.js", import.meta.url),
);
if (!existsSync(file)) throw new Error("Compiled build-client-values.js is missing.");
const clients = {};
for (const [variable, key] of Object.entries(BUILD_CLIENT_VARIABLES)) {
  const value = process.env[variable]?.trim();
  if (value) clients[key] = value;
}
// Always written, so a previous build's values cannot survive into this one.
writeFileSync(file, `export const BUILD_CLIENT_VALUES = ${JSON.stringify(clients)};\n`);
const keys = Object.keys(clients);
// Names only. Values stay out of build logs.
console.log(`Connection client IDs in this build: ${keys.length > 0 ? keys.join(", ") : "none"}`);
