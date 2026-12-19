// Saved site sign-ins and password manager control RPC (Amble-owned).
// Amble-owned protocol additions.
// messages.ts imports these and adds them to its unions.
import { z } from "zod";

export const SiteLoginsListRequestMessageSchema = z.object({
  type: z.literal("site_logins.list.request"),
  requestId: z.string(),
});
export const SiteLoginsForgetRequestMessageSchema = z.object({
  type: z.literal("site_logins.forget.request"),
  requestId: z.string(),
  origin: z.string().min(1).max(512),
});
// Owner-only password manager control (ADR-0127). The master password is only ever a request
// field; no response, event or tool result carries it or any saved login.
export const PasswordManagersManageRequestMessageSchema = z.object({
  type: z.literal("password_managers.manage.request"),
  requestId: z.string(),
  action: z.enum(["status", "unlock", "lock", "set_enabled"]),
  manager: z.enum(["1password", "bitwarden"]).optional(),
  masterPassword: z.string().max(1024).optional(),
  enabled: z.boolean().optional(),
});
const SiteLoginSummarySchema = z.object({
  origin: z.string(),
  username: z.string(),
  savedAt: z.string(),
  /** Present from hosts that support saved authenticator keys. */
  hasTotp: z.boolean().optional(),
});

// Saved site sign-ins never include the password.
export const SiteLoginsListResponseMessageSchema = z.object({
  type: z.literal("site_logins.list.response"),
  payload: z.object({ requestId: z.string(), logins: z.array(SiteLoginSummarySchema) }),
});
export const PasswordManagersManageResponseMessageSchema = z.object({
  type: z.literal("password_managers.manage.response"),
  payload: z.object({
    requestId: z.string(),
    managers: z.array(
      z.object({
        id: z.enum(["1password", "bitwarden"]),
        detected: z.boolean(),
        enabled: z.boolean(),
        unlocked: z.boolean(),
        version: z.string().optional(),
        // COMPAT(passwordManagerNotAnswering): added in 0.2.5; older hosts omit it.
        // `detected` stays true, so older clients never ask to install an installed tool.
        notAnswering: z.boolean().optional(),
        // The tool is installed but nobody is signed in to it.
        signedOut: z.boolean().optional(),
      }),
    ),
    error: z.object({ code: z.string(), message: z.string() }).optional(),
  }),
});
export const SiteLoginsForgetResponseMessageSchema = z.object({
  type: z.literal("site_logins.forget.response"),
  payload: z.object({ requestId: z.string(), logins: z.array(SiteLoginSummarySchema) }),
});
