import { z } from "zod";
import { BrowserAutomationBrowserIdSchema } from "@getpaseo/protocol/browser-automation/rpc-schemas";
import type {
  PaseoToolConfig,
  PaseoToolExecutionContext,
  PaseoToolResult,
} from "../../../server/agent/tools/types.js";
import type { SiteLoginResult, SiteLogins } from "./service.js";

export interface RegisterSiteLoginToolOptions {
  registerTool: (
    name: string,
    config: PaseoToolConfig,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Inputs are validated by the catalog.
    handler: (input: any, context: PaseoToolExecutionContext) => Promise<PaseoToolResult>,
  ) => void;
  service: Pick<SiteLogins, "request" | "requestCode">;
  resolveCallerAgent: () => { id: string; cwd: string; workspaceId?: string } | null;
  /** The tab's current URL, read from the same Amble browser the agent is driving. */
  readTabUrl: (input: {
    agentId: string;
    cwd: string;
    workspaceId?: string;
    browserId: string;
  }) => Promise<string | null>;
}

const MESSAGES: Record<SiteLoginResult["status"], string> = {
  signed_in: "Signed in. Continue with the task.",
  code_entered:
    "The one-time code was entered and typed into the page. Take a fresh browser_snapshot to confirm, then continue.",
  user_signing_in_on_page:
    "The person chose to sign in on the page themselves. Use browser_wait for a signed-in marker, then continue.",
  cancelled: "The person dismissed the sign-in request. Do not ask again unless they request it.",
  expired: "The sign-in request timed out with no answer.",
  failed:
    "Sign-in could not be completed. Take a fresh browser_snapshot and tell the person what you see.",
};

export function registerSiteLoginTool(options: RegisterSiteLoginToolOptions): void {
  options.registerTool(
    "request_code",
    {
      title: "Ask the person for a one-time code",
      description:
        "Ask the person for a one-time code (SMS, authenticator or email) that the website open in an Amble browser tab is waiting for. " +
        "They enter it privately; you never receive it, only a status, and it is typed into the page's own code field. " +
        "A saved authenticator key for this site is used automatically and the current code is typed without a prompt. " +
        "Open the page that asks for the code first. Never ask for codes, passwords or recovery keys in chat.",
      inputSchema: {
        browserId: BrowserAutomationBrowserIdSchema,
        reason: z
          .string()
          .trim()
          .max(200)
          .optional()
          .describe("Short, plain reason shown to the person, e.g. 'the site texted a code'."),
        ignoreSaved: z
          .boolean()
          .optional()
          .describe("Skip a saved authenticator key, for when its codes were rejected."),
      },
    },
    async ({ browserId, reason, ignoreSaved }) => {
      const caller = options.resolveCallerAgent();
      if (!caller) return text("request_code needs an agent session.", "failed");
      const url = await options.readTabUrl({
        agentId: caller.id,
        cwd: caller.cwd,
        ...(caller.workspaceId ? { workspaceId: caller.workspaceId } : {}),
        browserId,
      });
      if (!url) return text("Could not read that browser tab. Use browser_list_tabs.", "failed");
      const result = await options.service.requestCode({
        context: {
          agentId: caller.id,
          cwd: caller.cwd,
          ...(caller.workspaceId ? { workspaceId: caller.workspaceId } : {}),
          browserId,
        },
        url,
        ...(reason ? { reason } : {}),
        ...(ignoreSaved ? { ignoreSaved } : {}),
      });
      return text(MESSAGES[result.status], result.status, result);
    },
  );
  options.registerTool(
    "request_login",
    {
      title: "Ask the person to sign in",
      description:
        "Ask the person to sign in to the website open in an Amble browser tab, when a task needs a login. " +
        "They enter credentials in a private Amble prompt; you never receive them, only a status. " +
        "Open the site's login page in the tab first. A previously saved login for the same site is used automatically. " +
        "A login from the person's password manager is used only after they approve it. " +
        "After a successful first sign-in Amble separately asks the person whether to remember it. " +
        "Never ask for passwords in chat and never type credentials with browser_fill.",
      inputSchema: {
        browserId: BrowserAutomationBrowserIdSchema,
        reason: z
          .string()
          .trim()
          .max(200)
          .optional()
          .describe("Short, plain reason shown to the person, e.g. 'needs this to keep going'."),
        ignoreSaved: z
          .boolean()
          .optional()
          .describe("Skip a saved login, for when it was rejected."),
      },
    },
    async ({ browserId, reason, ignoreSaved }) => {
      const caller = options.resolveCallerAgent();
      if (!caller) return text("request_login needs an agent session.", "failed");
      const url = await options.readTabUrl({
        agentId: caller.id,
        cwd: caller.cwd,
        ...(caller.workspaceId ? { workspaceId: caller.workspaceId } : {}),
        browserId,
      });
      if (!url) return text("Could not read that browser tab. Use browser_list_tabs.", "failed");
      const result = await options.service.request({
        context: {
          agentId: caller.id,
          cwd: caller.cwd,
          ...(caller.workspaceId ? { workspaceId: caller.workspaceId } : {}),
          browserId,
        },
        url,
        ...(reason ? { reason } : {}),
        ...(ignoreSaved ? { ignoreSaved } : {}),
      });
      const message =
        result.status === "signed_in" && result.identifierFilled === false
          ? `${MESSAGES.signed_in} The username box was not confirmed filled; take a browser_snapshot and, if the page still asks for it, tell the person.`
          : MESSAGES[result.status];
      return text(message, result.status, result);
    },
  );
}

function text(message: string, status: string, result?: SiteLoginResult): PaseoToolResult {
  return {
    content: [{ type: "text", text: message }],
    structuredContent: {
      ok: status === "signed_in" || status === "code_entered",
      status,
      ...result,
    },
  };
}
