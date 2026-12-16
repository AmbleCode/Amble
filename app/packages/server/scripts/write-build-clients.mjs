// Writes Amble's own OAuth client IDs into the compiled server, from the environment of an official
// release job. With none set it writes nothing, so a build from source offers no such sign-in.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { BUILD_CLIENT_VARIABLES } from "./build-client-variables.mjs";

const file = fileURLToPath(
  new URL("../dist/server/features/connections/build-clients.json", import.meta.url),
);
const clients = {};
for (const [variable, key] of Object.entries(BUILD_CLIENT_VARIABLES)) {
  const value = process.env[variable]?.trim();
  if (value) clients[key] = value;
}
rmSync(file, { force: true });
const keys = Object.keys(clients);
if (keys.length > 0) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(clients)}\n`);
}
// Names only. Values stay out of build logs.
console.log(`Connection client IDs in this build: ${keys.length > 0 ? keys.join(", ") : "none"}`);
