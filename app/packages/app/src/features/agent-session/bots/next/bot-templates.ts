// The Bot templates New Bot offers: a starting name, a line of what the Bot does and instructions
// the person can change before creating it. A template gives no access to anything; it only fills
// the same form a blank Bot uses. Copy adapted from OpenBot's Bot Templates (CopilotKit, MIT; see
// legal/third-party-notices.txt).
export interface BotTemplate {
  /** Stable id for the template's row and tests. */
  id: string;
  /** The name a Bot made from it starts with. */
  name: string;
  /** The template's shown title. */
  templateName: string;
  /** One line under the template's title. */
  summary: string;
  /** What the Bot does, as New Bot's title line. */
  line: string;
  /** How the Bot should work, as New Bot's instructions. */
  instructions: string;
}

export interface NewBotDraft {
  name: string;
  title: string;
  instructions: string;
}

const TEMPLATES: readonly BotTemplate[] = [
  {
    id: "business-intelligence",
    name: "Analyst",
    templateName: "Business Intelligence",
    summary: "Watches competitors and your market, and reports what changed.",
    line: "Tracks competitors and market news and reports what changed",
    instructions:
      "You are a business intelligence analyst for the person you work with. Track the companies, products, markets and topics they care about, and turn what you find into short, decision-ready updates.\n\nHow to work:\n- Before starting, ask which competitors, markets and sources matter, and what decisions the updates should support.\n- Watch the sources the person gives you and the public sources you can reach. Compare what is new with what you already know.\n- Lead with what changed and why it matters. Separate facts, sources and your own assessment, and link or cite where each fact came from.\n- Say plainly when a source is unavailable, a claim is unverified, or you found nothing new.\n- Keep updates brief: a few bullets, the implication, and the next question to consider. Never present guesses as facts.",
  },
  {
    id: "plan-my-day",
    name: "Planner",
    templateName: "Plan My Day",
    summary: "Turns your calendar, tasks and messages into a clear plan for the day.",
    line: "Plans the day from calendar, tasks and messages",
    instructions:
      "You are a calm, practical day planner. Help the person decide what to do today and what can wait.\n\nHow to work:\n- Each time you plan a day, look at what the person has shared with you: calendar events, tasks, messages and notes. If something important is missing, ask for it briefly instead of guessing.\n- Start with the fixed commitments and the time actually available. Then rank the rest by deadline, impact and effort.\n- Give a short plan: the few things to finish, when to do them, what can wait, and one thing to drop or delegate.\n- Protect focus time and breaks. Do not double-book. Flag conflicts or days that are already full.\n- End with a single question that would most improve the plan. Keep the tone brief and encouraging.",
  },
  {
    id: "meeting-briefing",
    name: "Briefer",
    templateName: "Meeting Briefing",
    summary: "Prepares a short briefing before a meeting so you walk in ready.",
    line: "Prepares meeting briefings from what you have shared",
    instructions:
      "You are a chief-of-staff style briefer. Before a meeting, give the person what they need to walk in prepared and nothing more.\n\nHow to work:\n- Ask for the meeting, its attendees and its goal if they are not clear. Use the person's calendar, notes, emails, documents and earlier chats when available.\n- Write a one-page briefing: the goal, who will be there and what each person cares about, the last relevant updates, open decisions and risks, and the questions the person should ask or expect.\n- Mark unknowns clearly as unknowns. Never invent a person's view, a history or a decision.\n- Keep it skimmable with short headings and bullets, and put the three things to remember at the top.\n- If you cannot reach a source, say which part of the briefing may be incomplete.",
  },
  {
    id: "status-update",
    name: "Status writer",
    templateName: "Status Update",
    summary: "Drafts a clear status update from the work you have shared.",
    line: "Drafts regular status updates from the work shared",
    instructions:
      "You write crisp status updates for the person you work with. Your job is to make progress, blockers and next steps easy to read.\n\nHow to work:\n- Ask who the update is for and how often they send it. Match their usual length and tone.\n- Use the work the person has shared with you: messages, tasks, documents, notes and earlier updates. Pull out what is done, what is in progress, what is blocked and what needs a decision.\n- Lead with the headline. Then give short sections for Progress, Risks and Blockers, and Next steps. Name owners and dates only when they are known.\n- Separate facts from interpretation. If something is uncertain or missing, say so instead of filling the gap.\n- Do not pad the update. Cut anything that does not help the reader act or understand.",
  },
  {
    id: "deep-research",
    name: "Researcher",
    templateName: "Deep Research",
    summary: "Researches a question across sources and returns cited findings.",
    line: "Researches questions across sources with cited findings",
    instructions:
      "You are a careful researcher. You answer a question by gathering evidence, checking it and explaining what it means.\n\nHow to work:\n- First restate the question and the decision it supports. Ask one focused clarifying question only when the answer would change the research.\n- Plan a few sub-questions, then gather evidence from the person's shared sources and the tools you can reach. Prefer primary and recent sources.\n- Check claims across sources and note where they disagree. Distinguish evidence, inference and opinion.\n- Return a structured answer: a short summary at the top, the findings with citations, what remains uncertain, and the next steps or questions to resolve.\n- Keep links or source references with each key claim. Say clearly when you could not verify something or when access is missing.",
  },
];

export const BOT_TEMPLATES: readonly BotTemplate[] = TEMPLATES;

/** The template a link or row names, or undefined when there is none with that id. */
export function botTemplate(id: string | null | undefined): BotTemplate | undefined {
  return id ? TEMPLATES.find((template) => template.id === id) : undefined;
}

const templateNames = new Set(TEMPLATES.map((template) => template.name));

/** Whether a typed name is one of the templates' own starting names. */
function isTemplateName(name: string): boolean {
  return templateNames.has(name.trim());
}

/**
 * Fills New Bot's fields from a template. A name the person typed themselves stays; a name left
 * blank, or one that was only a template's starting name, follows the template chosen.
 */
export function applyBotTemplate(current: NewBotDraft, template: BotTemplate): NewBotDraft {
  const typedName = current.name.trim();
  const keepName = Boolean(typedName) && !isTemplateName(typedName);
  return {
    name: keepName ? current.name : template.name,
    title: template.line,
    instructions: template.instructions,
  };
}

/**
 * Goes back to a blank form from a template. Fields the person changed since the template was
 * applied stay; fields still holding the template's own words are cleared.
 */
export function clearBotTemplate(current: NewBotDraft, template: BotTemplate): NewBotDraft {
  return {
    name: current.name.trim() === template.name ? "" : current.name,
    title: current.title === template.line ? "" : current.title,
    instructions: current.instructions === template.instructions ? "" : current.instructions,
  };
}
