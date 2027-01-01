import { parseInvitationDeepLink } from "./invitation-deep-link";

const LINK_VARIABLE = "AMBLE_TEST_PAIR_LINK";
const ISOLATION_VARIABLES = ["AMBLE_HOME", "PASEO_HOME", "PASEO_ELECTRON_USER_DATA_DIR"] as const;

/**
 * Local-only test pairing: a developer launches a scratch build with a fresh
 * `amble://pair#offer=` link from their own host in `AMBLE_TEST_PAIR_LINK`, and the
 * build enrolls through the normal invitation path (host confirmation included).
 *
 * The link is honored only when the build is fully isolated from the real daemon
 * home, so it can never be used on a normal install. It is removed from the process
 * environment on read so the daemon and agents spawned later do not inherit it.
 */
export function takeTestPairLink(env: NodeJS.ProcessEnv): string | null {
  const raw = env[LINK_VARIABLE];
  if (raw === undefined) return null;
  delete env[LINK_VARIABLE];
  if (ISOLATION_VARIABLES.some((name) => !env[name]?.trim())) return null;
  const link = parseInvitationDeepLink(raw);
  return link && /^[a-z-]+:\/\/pair#offer=/.test(link) ? link : null;
}
