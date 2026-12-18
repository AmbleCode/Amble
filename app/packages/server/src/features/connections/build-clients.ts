/**
 * OAuth client credentials of Amble's own app registrations. They are not in the source tree: the
 * server build writes them into the compiled `build-client-values.js` from environment variables
 * that only official release jobs have (`scripts/write-build-clients.mjs`). A build from source gets
 * `{}`, so the sign-ins that need them are not offered.
 *
 * Everything here can be read out of a downloaded app. The only secret allowed is one the provider
 * defines as non-confidential for installed apps (Google's Desktop client type).
 */
import { z } from "zod";
import { BUILD_CLIENT_VALUES } from "./build-client-values.js";

const value = z.string().trim().min(1).max(512).optional().catch(undefined);
const BuildClientsSchema = z.object({
  githubAppClientId: value,
  githubAppSlug: value,
  googleClientId: value,
  googleClientSecret: value,
  microsoftClientId: value,
});
export type BuildClients = z.infer<typeof BuildClientsSchema>;

export function readBuildClients(values: unknown = BUILD_CLIENT_VALUES): BuildClients {
  return BuildClientsSchema.safeParse(values).data ?? {};
}
