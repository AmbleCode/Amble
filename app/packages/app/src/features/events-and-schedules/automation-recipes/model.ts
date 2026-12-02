import {
  createResearchBrief,
  researchChannelStateFromReport,
  researchRequestText,
  type ResearchBrief,
  type ResearchChannelId,
  type ResearchDepth,
  type ResearchPort,
  type ResearchRecommendation,
} from "./research";

export const automationRecipes = [
  {
    id: "test-review",
    title: "Test before review",
    owner: "Workspace scripts and review",
    text: "Inspect the current worktree changes and the project's test instructions. Identify the affected checks and run them through the existing authorized workspace scripts or command tools. Report their exact results, then review the changes. Keep failures and unavailable checks explicit; an agent statement is not test evidence.",
  },
  {
    id: "prepare-pr",
    title: "Prepare a pull request",
    owner: "Git tools and review",
    text: "Prepare a pull request for the current worktree changes. Inspect the diff, follow the repository's contribution instructions, run the affected checks and prepare an editable title and description with validation evidence. Keep commit, push, posting and publication with their existing explicit approval owners.",
  },
  {
    id: "use-skill",
    title: "Use a project skill",
    owner: "Skills and agent profiles",
    text: "Use the project skill named [skill name] for [task]. Read its current instructions and use the selected agent profile and provider. Report if the skill is unavailable. Preserve the host's tool permissions and project scope.",
  },
  {
    id: "workspace-script",
    title: "Run a workspace check",
    owner: "Workspace scripts",
    text: "Inspect the existing workspace scripts and run [script name] for the current project through its normal script owner. Report the command, outcome and useful output. Do not install dependencies, alter scripts or broaden permissions unless that action is explicitly authorized.",
  },
  {
    id: "fix-bug",
    title: "Fix a bug",
    owner: "Workspace, affected checks and project review",
    text: "Fix [bug] in the selected project and current worktree. Reproduce the reported failure and record actual evidence. Find its cause, implement a focused fix, and add a meaningful regression check. Select affected declared project checks through their existing execution owners; reuse valid receipts only when source and definition inputs still match. Report failed, unsupported and unavailable checks explicitly. Present the diff, reproduction and verification evidence for project review. Preserve drafts, project scope and current permissions. If Manager handles this request, delegate substantive work to existing assigned agents. Keep commit, push and publication with their explicit owners.",
  },
  {
    id: "build-feature",
    title: "Build a feature",
    owner: "Workspace, project decisions and project review",
    text: "Build [feature] in the selected project and current worktree. Confirm intended behavior and acceptance criteria, inspect current feature owners and reviewed project decisions, and plan the smallest complete implementation. Preserve existing behavior, drafts and permission boundaries. Implement meaningful behavior and denial checks. Run affected declared checks through their existing owners, reusing only evidence whose inputs still match. Present the diff, actual verification and remaining limits for review. If Manager handles this request, delegate substantive work. Pack selection does not change provider, model, permissions or Interface mode, or authorize publication.",
  },
  {
    id: "review-changes",
    title: "Review changes",
    owner: "Project review and verification receipts",
    text: "Review current worktree changes in the selected project. Inspect the exact diff and relevant project decisions, identify correctness, regression and authorization risks, and use the existing project review preset and independent reviewer owner where required. Check actual affected verification receipts against source and check-definition revisions; reuse current passes rather than rebuilding unchanged inputs. Keep absent, failed, unsupported and stale checks explicit. Return concrete findings with source references and separate verified checks from reviewer judgment. Preserve current work and drafts. If Manager handles this request, delegate the review. Keep merge, commit, push and publication behind their existing explicit owners.",
  },
  {
    id: "prepare-release",
    title: "Prepare a release",
    owner: "Release runbook, project review and publishing",
    text: "Prepare [release] for the selected project. Read its current release runbook and verification ledger, map changed areas and dependencies to declared checks, and reuse valid input-bound results. Run affected or explicitly required checks through existing execution owners, record attempts and actual evidence, and retain security, compatibility, independent-review and exact-artifact gates. Report unsupported checks and remaining dependencies. Prepare release notes and concrete release review for the existing publishing owner. If Manager handles this request, delegate substantive work. This request does not authorize signing, account access, installation, submission, upload or publication; retain each existing explicit approval boundary.",
  },
  {
    id: "research-first",
    title: "Research before building",
    owner: "Project modules, Amble tools and maintained references",
    text: "Research [task] before building it in the selected project. First check relevant existing project modules and feature owners, the available Amble tools and skills, and maintained package or reference options for the same need. Record the exact sources and revisions inspected, the searches run, and the coverage and gaps of each channel. Prefer the quick path for a small task: a bounded inspection of those existing owners, not broad web research and not another worker. Recommend one outcome with evidence: adopt an existing option, extend it, or build something new only when no maintained fit exists. Cite sources and state unsearched or unavailable channels explicitly, then continue the already-authorized task. Do not install packages, enable tools or skills, change provider/model/permission settings, or start providers while researching.",
  },
] as const;
export type AutomationRecipeId = (typeof automationRecipes)[number]["id"];
export interface EngineeringCheckReference {
  id: string;
  label: string;
  owner: "project-review" | "workspace-script";
  definitionRevision: string;
  availability: "available" | "unsupported" | "unavailable";
  receipt?: { id: string; status: "passed" | "failed" | "stale" | "unknown"; inputsMatch: boolean };
}
export const isEngineeringPack = (id: AutomationRecipeId) =>
  ["fix-bug", "build-feature", "review-changes", "prepare-release"].includes(id);
export const isResearchRecipe = (id: AutomationRecipeId) => id === "research-first";

/** Each recipe keeps its own edited request across tab/recipe changes. No execution engine. */
export function openAutomationRecipes() {
  let state: {
    selected: AutomationRecipeId;
    drafts: Record<AutomationRecipeId, string>;
    version: number;
    checks: EngineeringCheckReference[];
    selectedChecks: Partial<Record<AutomationRecipeId, string[]>>;
    research: ResearchBrief;
    researchBusy: ResearchChannelId | null;
    researchError: string | null;
    researchVersion: number;
  } = {
    selected: automationRecipes[0].id,
    drafts: Object.fromEntries(
      automationRecipes.map((recipe) => [recipe.id, recipe.text]),
    ) as Record<AutomationRecipeId, string>,
    version: 0,
    checks: [],
    selectedChecks: {},
    research: createResearchBrief(),
    researchBusy: null,
    researchError: null,
    researchVersion: 0,
  };
  const listeners = new Set<() => void>();
  let researchGeneration = 0;
  const publish = (next: typeof state) => {
    state = next;
    listeners.forEach((listener) => listener());
  };
  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    select(id: AutomationRecipeId) {
      publish({ ...state, selected: id, version: state.version + 1 });
    },
    edit(text: string) {
      publish({ ...state, drafts: { ...state.drafts, [state.selected]: text } });
    },
    setChecks(checks: EngineeringCheckReference[]) {
      if (JSON.stringify(state.checks) !== JSON.stringify(checks)) publish({ ...state, checks });
    },
    selectCheck(id: string) {
      const selected = state.selectedChecks[state.selected] ?? [];
      publish({
        ...state,
        selectedChecks: {
          ...state.selectedChecks,
          [state.selected]: selected.includes(id)
            ? selected.filter((item) => item !== id)
            : [...selected, id],
        },
      });
    },
    setResearchBrief(patch: {
      depth?: ResearchDepth;
      query?: string;
      recommendation?: ResearchRecommendation | null;
      rationale?: string;
      manualSources?: string[];
    }) {
      const research = { ...state.research, ...patch };
      const invalidated =
        (patch.query !== undefined && patch.query !== state.research.query) ||
        (patch.depth !== undefined && patch.depth !== state.research.depth);
      if (invalidated) {
        researchGeneration++;
        publish({ ...state, research, researchBusy: null });
        return;
      }
      publish({ ...state, research });
    },
    async inspectResearchChannel(
      channel: ResearchChannelId,
      port: ResearchPort | null,
      active: boolean,
    ) {
      const query = state.research.query.trim();
      if (!active || !port || state.researchBusy || !query) return;
      const owned = ++researchGeneration;
      const ownedQuery = query;
      const ownedDepth = state.research.depth;
      publish({ ...state, researchBusy: channel, researchError: null });
      try {
        const result = await port.inspect({
          action: "inspect",
          channel,
          query: ownedQuery,
          depth: ownedDepth,
        });
        if (owned !== researchGeneration) return;
        if (state.research.query.trim() !== ownedQuery || state.research.depth !== ownedDepth) {
          publish({ ...state, researchBusy: null });
          return;
        }
        if (result.type !== "channel" || result.report.channel !== channel) {
          publish({ ...state, researchBusy: null, researchError: "RESEARCH_CHANNEL_MISMATCH" });
          return;
        }
        publish({
          ...state,
          researchBusy: null,
          researchVersion: state.researchVersion + 1,
          research: {
            ...state.research,
            channels: {
              ...state.research.channels,
              [channel]: researchChannelStateFromReport(result.report),
            },
          },
        });
      } catch (error) {
        if (owned !== researchGeneration) return;
        publish({
          ...state,
          researchBusy: null,
          researchError:
            error instanceof Error && /^RESEARCH_[A-Z_]+$/.test(error.message)
              ? error.message
              : "RESEARCH_INSPECTION_UNAVAILABLE",
        });
      }
    },
    toggleResearchSource(id: string) {
      const excluded = state.research.excludedSources;
      publish({
        ...state,
        research: {
          ...state.research,
          excludedSources: excluded.includes(id)
            ? excluded.filter((item) => item !== id)
            : [...excluded, id],
        },
      });
    },
    clearResearch() {
      researchGeneration++;
      publish({
        ...state,
        researchBusy: null,
        researchError: null,
        researchVersion: state.researchVersion + 1,
        research: {
          ...createResearchBrief(),
          depth: state.research.depth,
          query: state.research.query,
        },
      });
    },
    cancelResearch() {
      researchGeneration++;
      if (state.researchBusy) publish({ ...state, researchBusy: null });
    },
    request() {
      if (isResearchRecipe(state.selected))
        return researchRequestText(state.drafts[state.selected], state.research);
      const selected = state.selectedChecks[state.selected] ?? [];
      if (!isEngineeringPack(state.selected) || !selected.length)
        return state.drafts[state.selected].trim();
      const references = selected.map((id) => {
        const check = state.checks.find((row) => row.id === id);
        if (!check)
          return `${id}: unavailable (definition no longer supplied; do not invent a command)`;
        const receipt = check.receipt
          ? `; receipt ${check.receipt.id}: ${check.receipt.status}, inputs ${check.receipt.inputsMatch ? "match" : "do not match"}`
          : "; no verification receipt supplied";
        return `${check.label} [${check.id}] — owner ${check.owner}; definition ${check.definitionRevision}; ${check.availability}${receipt}`;
      });
      return `${state.drafts[state.selected].trim()}\n\nSelected declared check references (execution retains the existing owner):\n${references.join("\n")}\nA matching pass may be reused only after the current owner confirms its inputs. A reference is not evidence a check ran.`;
    },
    reset() {
      const recipe = automationRecipes.find((entry) => entry.id === state.selected)!;
      publish({
        ...state,
        drafts: { ...state.drafts, [recipe.id]: recipe.text },
        version: state.version + 1,
      });
    },
  };
}
export type AutomationRecipesModel = ReturnType<typeof openAutomationRecipes>;
