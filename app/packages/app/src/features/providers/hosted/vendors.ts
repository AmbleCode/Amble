// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// Names and wording for hosted agents. No host connection code, so the Add provider list can use it.
import type { HostedProviderVendor } from "@getpaseo/protocol/external-bots";
import type { HostedProvider } from "./state";

export const vendors = {
  "grok-bot": { label: "Grok Bot (hosted)", wake: "Grok Bot routine webhook" },
  chatgpt: { label: "ChatGPT dots (hosted)", wake: null },
  gemini: { label: "Gemini (hosted)", wake: null },
  muse: { label: "Meta Muse (hosted)", wake: null },
  "claude-duet": { label: "Claude Duet (hosted)", wake: null },
  "claude-code-routine": {
    label: "Claude Code scheduled task (hosted)",
    wake: "Routine API trigger",
  },
  other: { label: "Other hosted agent", wake: null },
} satisfies Record<HostedProviderVendor, { label: string; wake: string | null }>;

const vendorDescriptions: Record<HostedProviderVendor, string> = {
  "grok-bot": "Runs in Grok, not on this computer.",
  chatgpt: "Runs in ChatGPT, not on this computer.",
  gemini: "Runs in Gemini, not on this computer.",
  muse: "Runs in Meta AI, not on this computer.",
  "claude-duet": "Runs in Claude, not on this computer.",
  "claude-code-routine":
    "Runs in Anthropic's cloud on a schedule. Regular Claude Code runs on this computer.",
  other: "Any hosted agent that accepts a custom connector.",
};

export function hostedVendorName(vendor: HostedProviderVendor): string {
  return vendors[vendor].label.replace(" (hosted)", "");
}

export interface HostedCatalogEntry {
  id: string;
  vendor: HostedProviderVendor;
  title: string;
  description: string;
}

/** One Add provider card for each kind of hosted agent. */
export const hostedCatalogEntries: HostedCatalogEntry[] = (
  Object.keys(vendors) as HostedProviderVendor[]
).map((vendor) => ({
  id: `hosted-${vendor}`,
  vendor,
  title: hostedVendorName(vendor),
  description: vendorDescriptions[vendor],
}));

export function hostedProviderHint(provider: HostedProvider, connectorEnabled: boolean): string {
  if (!connectorEnabled) return "Connector off";
  if (provider.paused || !provider.enabled) return "Disabled";
  if (provider.lastError) return "Wake failed. Waiting for check-in.";
  if (!provider.lastSeenAt) return "Waiting for first check-in";
  return provider.wakeMethod === "check-in" ? "Check-in only" : "Wake configured";
}
