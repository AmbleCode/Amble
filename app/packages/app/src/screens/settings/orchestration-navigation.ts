export const ORCHESTRATION_SECTIONS = ["local", "cross-host", "remote-agent"] as const;
export type OrchestrationSettingsSection = (typeof ORCHESTRATION_SECTIONS)[number];
const directions: Record<string, number> = {
  ArrowRight: 1,
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1,
};

/** Settings search reveals the group owning the control, without changing a run mode. */
export function orchestrationSectionForAnchor(
  anchor: string | undefined,
): OrchestrationSettingsSection | null {
  if (anchor === "remote-models-section") return "remote-agent";
  if (
    anchor === "orchestration-across-computers" ||
    anchor === "peer-connection-section" ||
    anchor === "cross-host-open-task"
  )
    return "cross-host";
  if (
    anchor &&
    [
      "orchestration-section",
      "host-page-inject-mcp-card",
      "host-page-append-system-prompt-edit",
      "host-agent-skills-card",
    ].includes(anchor)
  )
    return "local";
  return null;
}

export function nextOrchestrationSection(
  current: OrchestrationSettingsSection,
  key: string,
): OrchestrationSettingsSection | null {
  if (key === "Home") return ORCHESTRATION_SECTIONS[0];
  if (key === "End") return ORCHESTRATION_SECTIONS[2];
  const direction = directions[key];
  if (direction === undefined) return null;
  const index = ORCHESTRATION_SECTIONS.indexOf(current);
  return ORCHESTRATION_SECTIONS[
    (index + direction + ORCHESTRATION_SECTIONS.length) % ORCHESTRATION_SECTIONS.length
  ];
}
