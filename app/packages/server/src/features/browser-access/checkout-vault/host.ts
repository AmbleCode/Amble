import type {
  AgentPermissionRequest,
  AgentPermissionResponse,
  AgentProvider,
} from "@getpaseo/protocol/agent-types";
import {
  CHECKOUT_REQUEST_PREFIX,
  CHECKOUT_VAULT_METADATA_KEY,
  readCheckoutSubmission,
  type CheckoutVault,
  type CheckoutVaultEvent,
} from "./service.js";

export { CHECKOUT_VAULT_METADATA_KEY };

const ACTION_IDS: ReadonlySet<string> = new Set(["submit", "dismiss"]);

export interface CheckoutPromptManager {
  getAgent(agentId: string): { provider: AgentProvider } | null;
  publishSitePrompt(agentId: string, request: AgentPermissionRequest): Promise<void>;
  resolveSitePrompt(
    agentId: string,
    requestId: string,
    resolution: AgentPermissionResponse,
  ): Promise<void>;
}

function hostOf(origin: string): string {
  try {
    return new URL(origin).host;
  } catch {
    return origin;
  }
}

function formatUsd(amount: number): string {
  return Number.isInteger(amount) ? `$${amount}` : `$${amount.toFixed(2)}`;
}

function detailsPrompt(
  provider: AgentProvider,
  event: Extract<CheckoutVaultEvent, { type: "requested" }>,
): AgentPermissionRequest {
  const host = hostOf(event.origin);
  const card = event.kind === "card";
  const amount = typeof event.amountUsd === "number" ? formatUsd(event.amountUsd) : null;
  const purchase = [event.merchant, amount].filter(Boolean).join(" · ");
  const description = [
    event.reason ??
      (card
        ? "This agent needs a card to fill the checkout."
        : "This agent needs a delivery address to fill the checkout."),
    purchase ? `Purchase: ${purchase}` : null,
  ]
    .filter(Boolean)
    .join("\n");
  return {
    id: event.requestId,
    provider,
    name: card ? "checkout_card" : "checkout_address",
    kind: "other",
    title: card ? `Use a card on ${host}?` : `Fill an address on ${host}?`,
    description,
    metadata: {
      [CHECKOUT_VAULT_METADATA_KEY]: {
        step: "details",
        kind: event.kind,
        origin: event.origin,
        host,
        ...(event.reason ? { reason: event.reason } : {}),
        ...(event.merchant ? { merchant: event.merchant } : {}),
        ...(typeof event.amountUsd === "number" ? { amountUsd: event.amountUsd } : {}),
        savedCards: event.savedCards ?? [],
        savedAddresses: event.savedAddresses ?? [],
        notice: card
          ? `Only ${host} gets these details. The security code is never saved and the agent never sees them. Amble fills the form but never presses Pay; you still confirm the payment.`
          : `Only ${host} gets these details. The agent never sees them. Amble fills the form but you still place the order.`,
      },
    },
    actions: [
      { id: "submit", label: "Fill checkout", behavior: "allow", variant: "primary" },
      { id: "dismiss", label: "Dismiss", behavior: "deny", variant: "secondary" },
    ],
  };
}

function safeResolution(
  event: Extract<CheckoutVaultEvent, { type: "resolved" }>,
): AgentPermissionResponse {
  switch (event.state) {
    case "filled":
    case "uncertain":
      return { behavior: "allow", selectedActionId: "submit" };
    case "cancelled":
      return { behavior: "deny", selectedActionId: "dismiss" };
    case "expired":
      return { behavior: "deny", message: "Checkout details timed out." };
    case "failed":
      return { behavior: "deny", message: "Checkout details could not be filled." };
  }
}

/** Turns service events into prompts on the shared host prompt stream. */
export function createCheckoutPromptBridge(manager: CheckoutPromptManager) {
  return (agentId: string, event: CheckoutVaultEvent): void => {
    void (async () => {
      const agent = manager.getAgent(agentId);
      if (!agent) return;
      if (event.type === "requested") {
        await manager.publishSitePrompt(agentId, detailsPrompt(agent.provider, event));
        return;
      }
      await manager.resolveSitePrompt(agentId, event.requestId, safeResolution(event));
    })().catch(() => undefined);
  };
}

function safeEcho(response: AgentPermissionResponse): AgentPermissionResponse {
  const actionId =
    response.selectedActionId && ACTION_IDS.has(response.selectedActionId)
      ? { selectedActionId: response.selectedActionId }
      : {};
  return response.behavior === "allow"
    ? { behavior: "allow", ...actionId }
    : { behavior: "deny", ...actionId };
}

/**
 * Handles an answer to a checkout card. Claims every id this feature ever issued (pending or
 * settled) so updatedInput with card details never reaches the provider or gets echoed.
 */
export async function handleCheckoutPromptResponse(
  deps: { service: CheckoutVault },
  agentId: string,
  requestId: string,
  response: AgentPermissionResponse,
): Promise<AgentPermissionResponse | null> {
  if (!deps.service.isRequest(requestId)) return null;
  if (response.behavior === "deny" || response.selectedActionId === "dismiss") {
    await deps.service.cancel(agentId, requestId);
    return { behavior: "deny", selectedActionId: "dismiss" };
  }
  const pending = deps.service.hasPending(agentId, requestId);
  if (!pending) return safeEcho(response);
  const kind = deps.service.kindOf(agentId, requestId);
  const submission = kind
    ? readCheckoutSubmission(kind, response.updatedInput as Record<string, unknown> | undefined)
    : null;
  if (!submission) {
    return {
      behavior: "deny",
      message: "Enter the checkout details in Amble, or dismiss the card.",
    };
  }
  const result = await deps.service.submit(agentId, requestId, submission).catch(() => null);
  if (!result) {
    return {
      behavior: "deny",
      message: "The checkout details were not filled. Check the card and try again.",
    };
  }
  if (result.status === "filled" || result.status === "uncertain") {
    return { behavior: "allow", selectedActionId: "submit" };
  }
  return { behavior: "deny", selectedActionId: "dismiss" };
}

export { CHECKOUT_REQUEST_PREFIX };
