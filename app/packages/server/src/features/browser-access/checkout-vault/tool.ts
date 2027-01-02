import { z } from "zod";
import { BrowserAutomationBrowserIdSchema } from "@getpaseo/protocol/browser-automation/rpc-schemas";
import type {
  AmbleToolConfig,
  AmbleToolExecutionContext,
  AmbleToolResult,
} from "../../../server/agent/tools/types.js";
import type { CheckoutVault, CheckoutVaultResult } from "./service.js";

export interface RegisterCheckoutVaultToolOptions {
  registerTool: (
    name: string,
    config: AmbleToolConfig,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Inputs are validated by the catalog.
    handler: (input: any, context: AmbleToolExecutionContext) => Promise<AmbleToolResult>,
  ) => void;
  service: Pick<CheckoutVault, "request">;
  resolveCallerAgent: () => { id: string; cwd: string; workspaceId?: string } | null;
  readTabUrl: (input: {
    agentId: string;
    cwd: string;
    workspaceId?: string;
    browserId: string;
  }) => Promise<string | null>;
}

function reasonMessage(result: CheckoutVaultResult): string {
  if (result.status === "failed") {
    switch (result.reason) {
      case "origin_mismatch":
        return "The browser tab changed or is not a single web page Amble can match. Open the checkout page again.";
      case "browser_unavailable":
        return "That Amble browser tab is not available. Use browser_list_tabs.";
      case "no_checkout_form":
        return "No matching checkout fields were found on the page. Take a fresh browser_snapshot and open the checkout form that asks for the details.";
      case "fill_failed":
        return "The details could not be typed into the page. Nothing was saved; take a fresh browser_snapshot and let the person check the form.";
      case "invalid_details":
        return "The checkout details were not accepted. Ask the person to check them in the card.";
      case "claim_unavailable":
        return "This checkout request was already used. Do not retry the fill; ask the person to check the page.";
      case "no_prompt":
        return "No Amble prompt is available in this chat for the person to approve checkout details.";
    }
  }
  return "";
}

const MESSAGES: Record<CheckoutVaultResult["status"], string> = {
  filled:
    "The checkout details were filled into the page. Review the form, then press Pay or Place order yourself. With Amble permissions on, the person is asked to approve that press; with them off it goes through at once.",
  uncertain:
    "Some checkout details may have been filled, but Amble could not confirm the result. Do not retry the fill; take a fresh browser_snapshot and let the person check the page.",
  cancelled: "The person dismissed the checkout request. Do not ask again unless they request it.",
  expired: "The checkout request timed out with no answer.",
  failed: "",
};

function text(result: CheckoutVaultResult): AmbleToolResult {
  const message = result.status === "failed" ? reasonMessage(result) : MESSAGES[result.status];
  return {
    content: [{ type: "text", text: message }],
    structuredContent: { ok: result.status === "filled", ...result },
  };
}

export function registerCheckoutVaultTool(options: RegisterCheckoutVaultToolOptions): void {
  options.registerTool(
    "request_payment_card",
    {
      title: "Fill a payment card at checkout",
      description:
        "Ask the person to choose a saved card or enter a card privately, then type it into the checkout form open in an Amble browser tab. " +
        "The card number, expiry and security code go only to the page's own fields; the agent never sees them, and the security code is never saved. " +
        "The tool only fills the form; it never presses Pay. Open the checkout page and confirm the merchant and amount first. " +
        "Never ask for card numbers or security codes in chat and never type them with browser_fill.",
      inputSchema: {
        browserId: BrowserAutomationBrowserIdSchema,
        reason: z
          .string()
          .trim()
          .max(200)
          .optional()
          .describe("Short, plain reason shown to the person, e.g. 'to finish the order'."),
        merchant: z
          .string()
          .trim()
          .max(200)
          .optional()
          .describe("The shop or site shown to the person on the card, e.g. 'Acme Store'."),
        amountUsd: z
          .number()
          .min(0)
          .max(100000)
          .optional()
          .describe("The checkout total in USD shown to the person on the card, when known."),
      },
    },
    async ({ browserId, reason, merchant, amountUsd }) => {
      const caller = options.resolveCallerAgent();
      if (!caller) return text({ status: "failed", kind: "card", origin: "", reason: "no_prompt" });
      const url = await options.readTabUrl({
        agentId: caller.id,
        cwd: caller.cwd,
        ...(caller.workspaceId ? { workspaceId: caller.workspaceId } : {}),
        browserId,
      });
      if (!url) {
        return {
          content: [
            { type: "text", text: "Could not read that browser tab. Use browser_list_tabs." },
          ],
          structuredContent: { ok: false, status: "failed", reason: "browser_unavailable" },
        };
      }
      const result = await options.service.request({
        context: {
          agentId: caller.id,
          cwd: caller.cwd,
          ...(caller.workspaceId ? { workspaceId: caller.workspaceId } : {}),
          browserId,
        },
        kind: "card",
        url,
        ...(reason ? { reason } : {}),
        ...(merchant ? { merchant } : {}),
        ...(typeof amountUsd === "number" ? { amountUsd } : {}),
      });
      return text(result);
    },
  );

  options.registerTool(
    "request_delivery_address",
    {
      title: "Fill a delivery address",
      description:
        "Ask the person to choose a saved delivery address or enter one privately, then type it into the shipping address form open in an Amble browser tab. " +
        "The agent never sees the saved details. The tool only fills the form; it never presses Place order. " +
        "Open the checkout page first and never ask for addresses in chat and never type them with browser_fill.",
      inputSchema: {
        browserId: BrowserAutomationBrowserIdSchema,
        reason: z
          .string()
          .trim()
          .max(200)
          .optional()
          .describe("Short, plain reason shown to the person, e.g. 'to ship the order'."),
      },
    },
    async ({ browserId, reason }) => {
      const caller = options.resolveCallerAgent();
      if (!caller)
        return text({ status: "failed", kind: "address", origin: "", reason: "no_prompt" });
      const url = await options.readTabUrl({
        agentId: caller.id,
        cwd: caller.cwd,
        ...(caller.workspaceId ? { workspaceId: caller.workspaceId } : {}),
        browserId,
      });
      if (!url) {
        return {
          content: [
            { type: "text", text: "Could not read that browser tab. Use browser_list_tabs." },
          ],
          structuredContent: { ok: false, status: "failed", reason: "browser_unavailable" },
        };
      }
      const result = await options.service.request({
        context: {
          agentId: caller.id,
          cwd: caller.cwd,
          ...(caller.workspaceId ? { workspaceId: caller.workspaceId } : {}),
          browserId,
        },
        kind: "address",
        url,
        ...(reason ? { reason } : {}),
      });
      return text(result);
    },
  );
}
