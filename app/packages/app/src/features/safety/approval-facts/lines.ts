import type { ApprovalFacts } from "@getpaseo/protocol/approval-facts";

/** One sentence on a permission card: an i18n key, its English text and its values. */
export interface ApprovalFactLine {
  id: string;
  key: string;
  defaultValue: string;
  values?: Record<string, string>;
}

const MAX_SHOWN_RECIPIENTS = 5;

function sourceNote(source: "verified" | "configured" | "unknown"): string {
  if (source === "configured") return " This comes from settings and was not checked just now.";
  if (source === "unknown") return " Amble could not confirm this.";
  return "";
}

/** The sentences a card shows for the facts the host attached to a request. Pure. */
export function approvalFactLines(facts: ApprovalFacts): ApprovalFactLine[] {
  const lines: ApprovalFactLine[] = [];
  const runsOn = facts.runsOn;
  if (runsOn?.where === "this_computer") {
    lines.push({
      id: "runs-on",
      key: "agentStream.permission.facts.runsOnThisComputer",
      defaultValue: "Runs on this computer ({{name}}), outside Amble's sandbox.",
      values: { name: runsOn.computerName ?? "" },
    });
  } else if (runsOn?.where === "other_computer") {
    lines.push({
      id: "runs-on",
      key: "agentStream.permission.facts.runsOnOtherComputer",
      defaultValue: "Runs on another computer ({{name}}). Its owner is asked too.",
      values: { name: runsOn.computerName ?? "" },
    });
  } else if (runsOn?.where === "sandbox") {
    lines.push({
      id: "runs-on",
      key: "agentStream.permission.facts.runsInSandbox",
      defaultValue: "Runs in Amble's sandbox on this computer.{{note}}",
      values: { note: sourceNote(runsOn.source) },
    });
    if (runsOn.files?.scope === "listed" && runsOn.files.paths) {
      lines.push({
        id: "sandbox-files",
        key: "agentStream.permission.facts.sandboxFiles",
        defaultValue: "It can see: {{paths}}.",
        values: { paths: runsOn.files.paths.join(", ") },
      });
    } else {
      lines.push({
        id: "sandbox-files",
        key: "agentStream.permission.facts.sandboxFilesUnknown",
        defaultValue: "What the sandbox can see is not known.",
      });
    }
    const policy = runsOn.network?.policy ?? "unknown";
    lines.push({
      id: "sandbox-network",
      key: `agentStream.permission.facts.sandboxNetwork.${policy}`,
      defaultValue: {
        on: "The sandbox has network access.",
        off: "The sandbox has no network access.",
        unknown: "Whether the sandbox has network access is not known.",
      }[policy],
    });
  }
  if (facts.recipients && facts.recipients.length > 0) {
    const shown = facts.recipients
      .slice(0, MAX_SHOWN_RECIPIENTS)
      .map((recipient) =>
        recipient.shownAs
          ? `${recipient.value} (shown as "${recipient.shownAs}")`
          : recipient.value,
      );
    const more = facts.recipients.length - shown.length + (facts.recipientsCut ? 1 : 0);
    lines.push({
      id: "recipients",
      key: "agentStream.permission.facts.sendsTo",
      defaultValue: "Sends to: {{recipients}}{{more}}",
      values: {
        recipients: shown.join(", "),
        more: more > 0 ? ` and ${more} more` : "",
      },
    });
  }
  if (facts.sharedChat) {
    lines.push({
      id: "shared-chat",
      key: "agentStream.permission.facts.sharedChat",
      defaultValue: "This chat is shared. Only its owner can allow this; anyone can deny it.",
    });
    if (!facts.sharedChat.always) {
      lines.push({
        id: "shared-chat-always",
        key: "agentStream.permission.facts.sharedChatNoAlways",
        defaultValue: "Always allowing is not offered in a shared chat.",
      });
    }
  }
  return lines;
}
