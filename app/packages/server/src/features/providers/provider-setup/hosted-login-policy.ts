import type { ProviderSetupState } from "@getpaseo/protocol/provider-setup";
import { readAmbleEnv } from "../../../utils/amble-env.js";

/**
 * Amble Cloud computers run on Amble-operated infrastructure with durable storage, so a
 * subscription login (Claude, ChatGPT and other provider sign-ins) completed there would
 * leave its refresh token on Amble's servers. The usual hosted-environment practice is to
 * bring your own API key as a secret and keep consumer sign-ins on the person's own
 * computer, so this host refuses to start a native sign-in.
 */
export const HOSTED_LOGIN_UNAVAILABLE =
  "Signing in with a provider subscription is not offered on Amble Cloud computers, because the login would be stored on Amble's servers. Add an API key for this provider instead, or sign in on your own computer.";

/** True when this daemon is an Amble Cloud computer (the cloud runtime is configured). */
export function isHostedCloudComputer(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(
    readAmbleEnv(env, "CLOUD_COMPUTER_ID") ||
    readAmbleEnv(env, "CLOUD_RUNTIME_URL") ||
    readAmbleEnv(env, "CLOUD_RUNTIME_TOKEN"),
  );
}

/**
 * Turn a state that would have offered browser sign-in into one that explains the
 * alternative. States that already proved authentication, or never offered a login
 * (saved keys, unverifiable sources, missing CLI), pass through unchanged.
 */
export function withoutHostedLogin(state: ProviderSetupState): ProviderSetupState {
  if (!state.canLogin || state.auth === "authenticated") return state;
  return {
    ...state,
    canLogin: false,
    canLoginWithCode: undefined,
    acceptsAuthorizationCode: undefined,
    verificationUrl: undefined,
    userCode: undefined,
    login: "idle",
    instructions: HOSTED_LOGIN_UNAVAILABLE,
  };
}
