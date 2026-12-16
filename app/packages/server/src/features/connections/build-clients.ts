/**
 * OAuth client credentials of Amble's own app registrations. They are not in the source tree: the
 * server build writes them beside this module from environment variables that only official release
 * jobs have (`scripts/write-build-clients.mjs`). A build from source has no file and gets `{}`, so
 * the sign-ins that need them are not offered.
 *
 * Everything here can be read out of a downloaded app. The only secret allowed is one the provider
 * defines as non-confidential for installed apps (Google's Desktop client type).
 */
import { readFileSync } from "node:fs";
import { z } from "zod";

const value = z.string().trim().min(1).max(512).optional().catch(undefined);
const BuildClientsSchema = z.object({
  githubAppClientId: value,
  githubAppSlug: value,
  googleClientId: value,
  googleClientSecret: value,
  microsoftClientId: value,
});
export type BuildClients = z.infer<typeof BuildClientsSchema>;

export function readBuildClients(
  file: URL | string = new URL("./build-clients.json", import.meta.url),
): BuildClients {
  try {
    return BuildClientsSchema.parse(JSON.parse(readFileSync(file, "utf8")));
  } catch {
    return {};
  }
}
