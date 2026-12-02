import type { ConnectorToolSummary } from "@getpaseo/protocol/connectors";
import { readableToolName } from "@/features/connections/app-tool-calls";

export { readableToolName };

function normalize(value: string): string {
  return value.normalize("NFKC").toLocaleLowerCase();
}

/** Every search word must appear in the tool's name, readable name, title or description. */
export function filterConnectorTools(
  tools: readonly ConnectorToolSummary[],
  query: string,
): ConnectorToolSummary[] {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...tools];
  return tools.filter((tool) => {
    const text = normalize(
      [tool.name, readableToolName(tool.name), tool.title ?? "", tool.description ?? ""].join(" "),
    );
    return words.every((word) => text.includes(word));
  });
}

export type ConnectorToolsState =
  | { kind: "offline" }
  | { kind: "olderHost" }
  | { kind: "denied" }
  | { kind: "loading" }
  | { kind: "error"; code: string }
  | { kind: "ready"; tools: readonly ConnectorToolSummary[]; partial: boolean };
