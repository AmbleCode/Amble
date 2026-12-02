import { emptyDotsData, type DotsData } from "./model";
import type { DotsRepository } from "./repository";

const SEEDED_KEY = "amble-dots-preview-sample-v2";
const DAY = 86_400_000;
export interface PreviewSampleChatDraft {
  draftId: string;
  text: string;
}

/** Example bots, projects and chats for judging the layout in the test preview. */
export function previewSampleData(now: number): DotsData {
  const bot = (
    id: string,
    name: string,
    spaceId: string | null,
    extra: { instructions?: string; avatar?: { emoji: string; color: string } } = {},
  ) => ({
    id,
    name,
    instructions: extra.instructions ?? "",
    ...(extra.avatar ? { avatar: extra.avatar } : {}),
    spaceId,
    ...(spaceId ? { authorizedSpaceIds: [spaceId] } : {}),
  });
  const chat = (draftId: string, dotId: string, title: string, ageDays: number) => ({
    draftId,
    dotId,
    pageId: null,
    title,
    createdAt: now - ageDays * DAY,
    serverId: null,
    workspaceId: null,
    agentId: null,
  });
  const page = (id: string, spaceId: string, title: string, content: string) => ({
    id,
    spaceId,
    parentId: null,
    title,
    content,
    revision: 1,
    updatedAt: now - DAY,
  });
  return {
    ...emptyDotsData(),
    selectedDotId: "sample-seo",
    dots: [
      bot("sample-seo", "Growth: SEO and content", "sample-growth"),
      bot("sample-videos", "Growth: daily videos", "sample-growth"),
      bot("sample-jobs", "Music: auto job applier", null),
      bot("sample-research", "Research assistant", "sample-studio"),
      bot("sample-writer", "Writer", "sample-studio"),
      bot(
        "sample-editor",
        "Editor with a deliberately long name to check truncation",
        "sample-studio",
      ),
      bot("sample-new", "Brand new bot", null),
      bot("sample-mkt-seo", "Marketing · SEO/GEO", "sample-marketing", {
        instructions:
          "Draft search and answer-engine pages and meta copy. Cite every claim. Never post or publish.",
        avatar: { emoji: "🔎", color: "#3b82f6" },
      }),
      bot("sample-mkt-aso", "Marketing · ASO", "sample-marketing", {
        instructions: "Keep store listings accurate against the pricing facts. Draft only.",
        avatar: { emoji: "📱", color: "#10b981" },
      }),
      bot("sample-mkt-outreach", "Marketing · Outreach", "sample-marketing", {
        instructions: "Draft community replies with a claim checklist. Never send.",
        avatar: { emoji: "💬", color: "#f59e0b" },
      }),
      bot("sample-mkt-variants", "Marketing · Landing variants", "sample-marketing", {
        instructions: "Build noindex landing variants and report the measured difference.",
        avatar: { emoji: "🧪", color: "#a855f7" },
      }),
      bot("sample-mkt-analyst", "Marketing · Experiment analyst", "sample-marketing", {
        instructions: "Read experiment results and summarize what to keep. Plan mode only.",
        avatar: { emoji: "📊", color: "#ef4444" },
      }),
      bot("sample-mkt-coordinator", "Marketing · Coordinator", "sample-marketing", {
        instructions: "Review the other marketing bots' output each morning and list next steps.",
        avatar: { emoji: "🧭", color: "#14b8a6" },
      }),
    ],
    spaces: [
      { id: "sample-growth", name: "Growth plan", description: "" },
      { id: "sample-studio", name: "Content studio", description: "" },
      {
        id: "sample-marketing",
        name: "Marketing (repo)",
        description: "Shared notes and findings for the marketing bots.",
      },
    ],
    pages: [
      page("sample-p1", "sample-growth", "Weekly targets", "Sample page content"),
      page("sample-p2", "sample-growth", "Keyword list", "Sample page content"),
      page("sample-p3", "sample-studio", "Editorial calendar", "Sample page content"),
      page("sample-p4", "sample-marketing", "Pricing facts to quote", "Sample page content"),
    ],
    projects: [
      {
        id: "sample-proj-growth",
        name: "Growth",
        spaceId: "sample-growth",
        dotIds: ["sample-seo", "sample-videos"],
      },
      {
        id: "sample-proj-studio",
        name: "Content studio",
        spaceId: "sample-studio",
        dotIds: ["sample-research", "sample-writer", "sample-editor"],
      },
      {
        id: "sample-proj-jobs",
        name: "Job hunt (no Space yet)",
        spaceId: null,
        dotIds: ["sample-jobs"],
      },
      {
        id: "sample-proj-discover",
        name: "Marketing · Discoverability",
        spaceId: "sample-marketing",
        dotIds: ["sample-mkt-seo", "sample-mkt-aso"],
      },
      {
        id: "sample-proj-outreach",
        name: "Community replies",
        spaceId: "sample-marketing",
        dotIds: ["sample-mkt-outreach"],
      },
      {
        id: "sample-proj-experiments",
        name: "Marketing · Experiments",
        spaceId: "sample-marketing",
        dotIds: ["sample-mkt-variants", "sample-mkt-analyst", "sample-mkt-coordinator"],
      },
      { id: "sample-proj-empty", name: "Empty project", spaceId: null, dotIds: [] },
    ],
    tasks: { "sample-jobs": "Research a public page" },
    chats: [
      chat("sample-c1", "sample-seo", "Growth: SEO and content", 0.2),
      chat("sample-c2", "sample-seo", "Keyword gaps for the blog", 1),
      chat("sample-c3", "sample-seo", "Landing page rewrite", 2),
      chat("sample-c4", "sample-seo", "Backlink outreach ideas", 5),
      chat("sample-c5", "sample-videos", "Growth: daily videos", 0.5),
      chat("sample-c6", "sample-videos", "Shorts script batch", 3),
      chat("sample-c7", "sample-research", "Competitor scan", 1.5),
      chat("sample-c8", "sample-writer", "Draft the launch post", 0.8),
      chat("sample-c9", "sample-mkt-seo", "Weekly discoverability report", 0.1),
      chat("sample-c10", "sample-mkt-seo", "Alternatives page refresh", 2),
      chat("sample-c11", "sample-mkt-aso", "Store listing accuracy pass", 0.4),
      chat("sample-c12", "sample-mkt-outreach", "Reply drafts for this week", 1.2),
      chat("sample-c13", "sample-mkt-analyst", "Variant results", 3),
      chat("sample-c14", "sample-mkt-coordinator", "Morning review", 0.05),
    ],
  };
}

function addNew<T extends { id: string }>(existing: readonly T[], added: readonly T[]): T[] {
  const ids = new Set(existing.map((row) => row.id));
  return [...existing, ...added.filter((row) => !ids.has(row.id))];
}

/**
 * Test-preview only (`EXPO_PUBLIC_AMBLE_TEST_HOST_BRIDGE=1`): add the samples next to whatever
 * is saved, once. Nothing existing is changed or removed, and deleting the samples later does
 * not bring them back.
 */
export function seedPreviewSample(repository: DotsRepository): void {
  if (process.env.EXPO_PUBLIC_AMBLE_TEST_HOST_BRIDGE !== "1" || typeof window === "undefined")
    return;
  if (!repository.getSnapshot().ready) return;
  try {
    if (window.localStorage.getItem(SEEDED_KEY)) return;
    const sample = previewSampleData(Date.now());
    const added = repository.change((current) => ({
      ...current,
      dots: addNew(current.dots, sample.dots),
      spaces: addNew(current.spaces, sample.spaces),
      pages: addNew(current.pages, sample.pages),
      projects: addNew(current.projects ?? [], sample.projects ?? []),
      chats: addNew(
        current.chats.map((chat) => ({ ...chat, id: chat.draftId })),
        sample.chats.map((chat) => ({ ...chat, id: chat.draftId })),
      ).map(({ id: _id, ...chat }) => chat),
      tasks: { ...sample.tasks, ...current.tasks },
      selectedDotId: current.selectedDotId ?? sample.selectedDotId,
    }));
    if (added) window.localStorage.setItem(SEEDED_KEY, "1");
  } catch {
    // Storage unavailable: leave the store untouched.
  }
}

/**
 * Sample chats are layout fixtures. Without their own saved draft they cannot open, so every
 * unbound sample row gets a draft with its title; each row then opens as an individual chat and
 * sending creates its own agent through the existing creation owners. Bound chats are untouched.
 */
export function previewSampleChatDrafts(data: DotsData): PreviewSampleChatDraft[] {
  if (process.env.EXPO_PUBLIC_AMBLE_TEST_HOST_BRIDGE !== "1") return [];
  return data.chats
    .filter((chat) => chat.dotId.startsWith("sample-") && !chat.agentId && !chat.serverId)
    .map((chat) => ({ draftId: chat.draftId, text: chat.title }));
}

/** Never overwrites someone's existing draft, including one they deliberately emptied. */
export function seedPreviewChatDrafts(
  data: DotsData,
  hasDraft: (draftId: string) => boolean,
  writeDraft: (draft: PreviewSampleChatDraft) => void,
): number {
  let written = 0;
  for (const draft of previewSampleChatDrafts(data)) {
    if (hasDraft(draft.draftId)) continue;
    writeDraft(draft);
    written++;
  }
  return written;
}
