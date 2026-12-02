export const researchChannels = [
  {
    id: "project-modules",
    label: "Project modules",
    hint: "Existing project modules, feature owners and reviewed project guidance.",
    labelKey: "researchChannelProject",
    hintKey: "researchChannelProjectHint",
  },
  {
    id: "amble-tools-skills",
    label: "Amble tools and skills",
    hint: "Available Amble tools, skills, profiles and trusted plugin capabilities.",
    labelKey: "researchChannelTools",
    hintKey: "researchChannelToolsHint",
  },
  {
    id: "package-references",
    label: "Packages and references",
    hint: "Maintained dependencies, reference implementations and maintained documentation.",
    labelKey: "researchChannelPackages",
    hintKey: "researchChannelPackagesHint",
  },
] as const;

export type ResearchChannelId = (typeof researchChannels)[number]["id"];
export type ResearchDepth = "quick" | "standard";
export type ResearchAvailability = "unchecked" | "available" | "unsupported" | "unavailable";
export type ResearchCoverage = "none" | "partial" | "complete";
export type ResearchRecommendation = "adopt" | "extend" | "build";
export type ResearchSourceKind = "project" | "tool" | "skill" | "package" | "reference";

export interface ResearchSourceReference {
  id: string;
  label: string;
  kind: ResearchSourceKind;
  revision: string | null;
  url: string | null;
}

export interface ResearchChannelReport {
  channel: ResearchChannelId;
  availability: Exclude<ResearchAvailability, "unchecked">;
  coverage: ResearchCoverage;
  query: string;
  sources: ResearchSourceReference[];
  gaps: string[];
}

export interface ResearchInspectRequest {
  action: "inspect";
  channel: ResearchChannelId;
  query: string;
  depth: ResearchDepth;
}

export interface ResearchInspectResult {
  type: "channel";
  report: ResearchChannelReport;
}

export interface ResearchPort {
  inspect(input: ResearchInspectRequest): Promise<ResearchInspectResult>;
}

export interface ResearchChannelState {
  availability: ResearchAvailability;
  coverage: ResearchCoverage;
  query: string;
  sources: ResearchSourceReference[];
  gaps: string[];
  origin: "inspection" | "manual" | null;
}

export interface ResearchBrief {
  depth: ResearchDepth;
  query: string;
  channels: Record<ResearchChannelId, ResearchChannelState>;
  recommendation: ResearchRecommendation | null;
  rationale: string;
  manualSources: string[];
  excludedSources: string[];
}

const MAX_SOURCES_PER_CHANNEL = 20;
const MAX_GAPS_PER_CHANNEL = 12;

export function createResearchChannelState(): ResearchChannelState {
  return {
    availability: "unchecked",
    coverage: "none",
    query: "",
    sources: [],
    gaps: [],
    origin: null,
  };
}

export function createResearchBrief(): ResearchBrief {
  return {
    depth: "quick",
    query: "",
    channels: Object.fromEntries(
      researchChannels.map((channel) => [channel.id, createResearchChannelState()]),
    ) as Record<ResearchChannelId, ResearchChannelState>,
    recommendation: null,
    rationale: "",
    manualSources: [],
    excludedSources: [],
  };
}

export function researchChannelStateFromReport(
  report: ResearchChannelReport,
): ResearchChannelState {
  const seen = new Set<string>();
  const sources = report.sources
    .filter((source) => {
      if (!source.id.trim() || seen.has(source.id)) return false;
      seen.add(source.id);
      return true;
    })
    .slice(0, MAX_SOURCES_PER_CHANNEL);
  const gaps = report.gaps.map((gap) => gap.trim()).filter(Boolean);
  if (report.sources.length > sources.length)
    gaps.push(`Only the first ${sources.length} sources are recorded.`);
  if (gaps.length > MAX_GAPS_PER_CHANNEL) {
    const omitted = gaps.length - MAX_GAPS_PER_CHANNEL;
    gaps.splice(MAX_GAPS_PER_CHANNEL, omitted, `Additional gaps not shown (${omitted}).`);
  }
  return {
    availability: report.availability,
    coverage: report.coverage,
    query: report.query,
    sources,
    gaps,
    origin: "inspection",
  };
}

function formatSource(source: ResearchSourceReference) {
  const revision = source.revision ? ` · revision ${source.revision}` : "";
  const url = source.url ? ` · ${source.url}` : "";
  return `${source.label} [${source.id}] · ${source.kind}${revision}${url}`;
}

function originText(origin: ResearchChannelState["origin"]) {
  if (origin === "inspection") return "reported by inspection";
  if (origin === "manual") return "recorded manually";
  return "not inspected";
}

function formatChannel(brief: ResearchBrief, channelId: ResearchChannelId) {
  const definition = researchChannels.find((channel) => channel.id === channelId)!;
  const channel = brief.channels[channelId];
  let text = `${definition.label}: ${channel.availability} · ${channel.coverage} · ${originText(channel.origin)}`;
  if (channel.query) text += `\n  Search: ${channel.query}`;
  if (channel.availability === "unchecked")
    text += "\n  Unknown: not checked; do not treat this as no existing option.";
  if (channel.availability === "unavailable")
    text += "\n  Unavailable: do not treat this as no existing option.";
  if (channel.availability === "unsupported")
    text += "\n  Unsupported by the existing owner; record the limitation.";
  const included = channel.sources.filter((source) => !brief.excludedSources.includes(source.id));
  if (included.length)
    text += `\n  Sources:\n${included.map((source) => `  - ${formatSource(source)}`).join("\n")}`;
  else if (channel.sources.length) text += "\n  No source included in this request.";
  else if (channel.availability === "available") text += "\n  No matching source recorded.";
  if (channel.gaps.length) text += `\n  Gaps: ${channel.gaps.join("; ")}`;
  const excluded = channel.sources.length - included.length;
  if (excluded)
    text += `\n  ${excluded} source${excluded === 1 ? "" : "s"} excluded from this request.`;
  return text;
}

const recommendationLabels: Record<ResearchRecommendation, string> = {
  adopt: "Adopt existing",
  extend: "Extend existing",
  build: "Build new",
};

function formatRecommendation(brief: ResearchBrief) {
  if (!brief.recommendation) return "not chosen; use the existing task direction.";
  return `${recommendationLabels[brief.recommendation]} — ${brief.rationale.trim() || "no reason recorded"}`;
}

export function researchRequestText(draft: string, brief: ResearchBrief) {
  const topic = brief.query.trim() || "Use the task named in the edited request above.";
  const path =
    brief.depth === "quick"
      ? "Quick path — bounded inspection of existing owners only; no broad web research and no additional worker."
      : "Standard path — inspect existing owners and maintained references; no broad web research and no additional worker.";
  const channels = researchChannels.map((channel) => formatChannel(brief, channel.id)).join("\n");
  const includedSources = researchChannels.flatMap((channel) =>
    brief.channels[channel.id].sources.filter(
      (source) => !brief.excludedSources.includes(source.id),
    ),
  );
  const manualSources = brief.manualSources.map((source) => source.trim()).filter(Boolean);
  const sourceLines = [
    ...includedSources.map((source) => `- ${formatSource(source)}`),
    ...manualSources.map((source) => `- ${source} (recorded by you)`),
  ];
  const hasSources = sourceLines.length > 0;
  const sources = hasSources
    ? `Recorded sources:\n${sourceLines.join("\n")}`
    : "No structured sources recorded. Support a recommendation with the source you inspected or the gap that prevented one.";
  const unsupported =
    brief.recommendation && !hasSources
      ? "\nWarning: no recorded source supports this recommendation."
      : "";
  return `${draft.trim()}

Research brief (recorded coverage, not execution evidence):
Topic: ${topic}
Path: ${path}
${channels}
Recommendation: ${formatRecommendation(brief)}${unsupported}
${sources}

Recorded coverage is context for the existing task authority, not a new approval gate. This brief does not install packages, enable tools or skills, change provider/model/permission settings, or start providers.`;
}
