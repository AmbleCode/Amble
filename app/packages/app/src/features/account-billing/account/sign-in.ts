import type { AccountBridge } from "@/desktop/host";

/**
 * Sign-in capability surface. Password sign-in is optional on the bridge: a host
 * that does not implement it (or an older preload) keeps only the email-code
 * method. When present, the credential crosses one narrow IPC call and is never
 * persisted, logged or returned in account status.
 */
export type AccountSignInBridge = AccountBridge;
