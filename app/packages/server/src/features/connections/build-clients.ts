/**
 * OAuth client IDs of Amble's own app registrations. They are not in the source tree: the server
 * build writes them into the compiled `build-client-values.js` from environment variables that only official release jobs
 * have (`scripts/write-build-clients.mjs`). A build from source has no file and gets `{}`, so the
 * sign-ins that need one are not offered. Client secrets never go here.
 */
import { z } from "zod";
import { BUILD_CLIENT_VALUES } from "./build-client-values.js";

const value = z.string().trim().min(1).max(512).optional().catch(undefined);
const BuildClientsSchema = z.object({
  githubAppClientId: value,
  githubAppSlug: value,
  googleClientId: value,
  microsoftClientId: value,
});
export type BuildClients = z.infer<typeof BuildClientsSchema>;

export function readBuildClients(values: unknown = BUILD_CLIENT_VALUES): BuildClients {
  return BuildClientsSchema.safeParse(values).data ?? {};
}
