import {
  GENERATIVE_RESULT_SCHEMAS,
  GENERATIVE_RESULT_SHOWN,
  type ChoicesArgs,
  type GenerativeResultEnvelope,
  type GenerativeResultTool,
} from "@getpaseo/protocol/bot-generative-results";
import type { PaseoToolDefinition } from "../../../../server/agent/tools/types.js";
import { checkedImageCard } from "./image-card.js";

/**
 * Charts, tables, cards, questions and forms a Bot draws in its own conversation (ADR-0347),
 * with portions Copyright (c) 2026 CopilotKit (MIT). Each tool is render-only: it checks the Bot's arguments against the shared schema and
 * returns them. It writes nothing, reads nothing and starts nothing; the app draws the card from
 * the result after checking it again.
 */
export const GENERATIVE_RESULT_INVALID = "BOT_GENERATIVE_RESULT_INVALID";
const DETAIL_MAX = 1500;

type Register = (
  name: string,
  config: Omit<PaseoToolDefinition, "name" | "handler" | "group" | "scope" | "permission">,
  handler: PaseoToolDefinition["handler"],
) => void;

interface ToolText {
  title: string;
  description: string;
  shown: string;
}

const NEVER_INVENT =
  "Draw only figures you have: never make up rows, points or sources. The card shows only what you send; it cannot open links or load anything.";

export const GENERATIVE_RESULT_TOOL_TEXT: Record<GenerativeResultTool, ToolText> = {
  show_bar_chart: {
    title: "Show a bar chart",
    description: `Show values as a bar chart in this conversation. Use when comparing a handful of named things: teams, months, categories. Not for a trend over time, which is show_line_chart. ${NEVER_INVENT}`,
    shown: "The bar chart is now on screen for the person.",
  },
  show_line_chart: {
    title: "Show a line chart",
    description: `Show one or more series over an ordered axis, usually time, in this conversation. Every series has exactly one value per label. Set filled for volume or accumulation. ${NEVER_INVENT}`,
    shown: "The line chart is now on screen for the person.",
  },
  show_pie_chart: {
    title: "Show a donut chart",
    description: `Show how a whole is divided, as a donut with a legend, in this conversation. Use only when the parts sum to something meaningful; above about six parts use show_bar_chart. ${NEVER_INVENT}`,
    shown: "The donut chart is now on screen for the person.",
  },
  show_progress: {
    title: "Show progress against targets",
    description: `Show values against their targets as progress bars in this conversation: budget spent against budget, done against planned. ${NEVER_INVENT}`,
    shown: "The progress chart is now on screen for the person.",
  },
  show_table: {
    title: "Show a table",
    description: `Show a sortable table in this conversation, to compare records, plans or other structured facts when a list would be hard to compare. Up to eight columns and 100 rows, exactly one cell per column. Use numbers for quantities so sorting is numeric. ${NEVER_INVENT}`,
    shown: "The table is now on screen for the person.",
  },
  show_record: {
    title: "Show a record",
    description: `Show one record, such as a person, an order or a ticket, as labelled fields in this conversation. ${NEVER_INVENT}`,
    shown: "The record is now on screen for the person.",
  },
  show_metrics: {
    title: "Show headline figures",
    description: `Show up to six headline figures, each with an optional change, in this conversation. ${NEVER_INVENT}`,
    shown: "The figures are now on screen for the person.",
  },
  show_checklist: {
    title: "Show a checklist",
    description:
      "Show a read-only checklist of what is done and what is left, in this conversation. Mark done only what you know is done. To ask the person something, use show_choices or show_form.",
    shown: "The checklist is now on screen for the person.",
  },
  show_notice: {
    title: "Show a notice",
    description:
      "Show one result or warning that deserves attention as a card in this conversation. Not for ordinary replies.",
    shown: "The notice is now on screen for the person.",
  },
  show_quote: {
    title: "Show a quotation",
    description:
      "Show an exact quotation with who said it, in this conversation. Quote only words you have in front of you; never paraphrase or invent a quotation.",
    shown: "The quotation is now on screen for the person.",
  },
  show_choices: {
    title: "Ask the person to choose",
    description:
      "Offer two to eight options as buttons in this conversation. Set multiple when several can be right, and other when the person may need to type their own answer. Use only when the options lead to materially different work and nothing you can read settles it. This does not wait: the person's pick arrives as their next message, so end your turn after showing it. It approves nothing; permissions are still asked as usual.",
    shown:
      "The choices are on screen. The person's answer arrives as their next message; end your turn now.",
  },
  show_review: {
    title: "Ask the person to review options",
    description:
      "Show one to eight options for the person to review, such as logo ideas or layouts. The person marks each Approve, Change or Skip, can add a note under each, and sends the whole review once as their next message. This does not wait and approves nothing: end your turn after showing it and wait for their review.",
    shown:
      "The review card is on screen. The person's review arrives as their next message; end your turn now.",
  },
  show_form: {
    title: "Ask the person to fill in a form",
    description:
      "Collect up to eight pieces of information in a short form in this conversation. Never ask for passwords, codes, keys or card or account numbers; use request_login for sign-ins. This does not wait: the answers arrive as the person's next message, so end your turn after showing it.",
    shown:
      "The form is on screen. The person's answers arrive as their next message; end your turn now.",
  },
  show_activity_report: {
    title: "Show a Bot activity report",
    description:
      "Show how many runs each Bot started over recent days, read by the app from this computer's own activity record. You choose the period; you are not given the figures.",
    shown:
      "The report card is on screen. The app fills it for the owner from this computer's activity record. You were not given the figures.",
  },
  show_places: {
    title: "Show places and a map",
    description: `Show one to eight places in this conversation, with the address, your own note, and ratings, hours or prices you found, each with its source. Give lat and lon for every place you can locate so the card can draw them; never guess coordinates. Add a route to offer directions between two of them. The app draws a map only after the person asks for one. ${NEVER_INVENT}`,
    shown: "The places are on screen. A map opens only if the person taps Show map.",
  },
  show_page: {
    title: "Show a published page in the conversation",
    description:
      "Show a page you already published with publish_artifact, inside this conversation, so the person can use it without leaving the chat. Publish first and pass the id it returned as artifactId. The page runs in the same sandbox as the artifacts gallery: no network and no app access, and it keeps its own saved data. Use this for an interactive page, not for an ordinary reply.",
    shown:
      "The page is on screen in the conversation. It runs sandboxed and cannot reach the network or the app.",
  },
  show_image: {
    title: "Show an image in the conversation",
    description:
      "Show a local image file from this computer in this conversation as a picture card, such as a screenshot you took or an image in the images, screenshots, cache, paseo-attachments, desktop-attachments or uploads folder. Give an absolute path or a ~/ path. Supported types: png, jpg, jpeg, gif, webp, bmp, ico, up to 16 MB. The host checks the file is inside those folders before the card is shown. Do not use for ordinary replies, web links or images outside those folders.",
    shown:
      "The image is on screen in the conversation. Put anything else the person needs in your reply.",
  },
};

/** Every problem with the arguments, in words the Bot can act on, so one retry can fix them all. */
function describeProblems(issues: readonly { path: PropertyKey[]; message: string }[]): string {
  const lines = issues.map((issue) => {
    const where = issue.path.map(String).join(".");
    return where ? `${where}: ${issue.message}` : issue.message;
  });
  return [...new Set(lines)].join("; ").slice(0, DETAIL_MAX);
}

/** Checks one component's arguments. Throws the diagnostic code with every problem. */
export function showGenerativeResult(
  component: GenerativeResultTool,
  raw: unknown,
): GenerativeResultEnvelope {
  const parsed = GENERATIVE_RESULT_SCHEMAS[component].safeParse(raw);
  if (!parsed.success)
    throw new Error(`${GENERATIVE_RESULT_INVALID}: ${describeProblems(parsed.error.issues)}`);
  const shown = {
    type: GENERATIVE_RESULT_SHOWN,
    component,
    note: GENERATIVE_RESULT_TOOL_TEXT[component].shown,
  } as const;
  if (component === "show_image")
    throw new Error("show_image needs the host file check; use showImageResult");
  if (component !== "show_choices") return { ...shown, value: parsed.data };
  const { multiple, other, ...value } = parsed.data as ChoicesArgs;
  if (!multiple && !other) return { ...shown, value };
  return {
    ...shown,
    value,
    choice: { ...(multiple ? { multiple } : {}), ...(other ? { other } : {}) },
  };
}

/** Checks a show_image argument against the host filesystem before showing it. */
export async function showImageResult(
  raw: unknown,
  options: { paseoHome?: string } = {},
): Promise<GenerativeResultEnvelope> {
  try {
    const value = await checkedImageCard(raw, options);
    return {
      type: GENERATIVE_RESULT_SHOWN,
      component: "show_image",
      value,
      note: GENERATIVE_RESULT_TOOL_TEXT.show_image.shown,
    };
  } catch (error) {
    const described =
      error instanceof Error && "issues" in error
        ? describeProblems((error as { issues: { path: PropertyKey[]; message: string }[] }).issues)
        : error instanceof Error
          ? `path: ${error.message}`
          : "path: invalid image";
    throw new Error(`${GENERATIVE_RESULT_INVALID}: ${described}`, { cause: error });
  }
}

/**
 * Registers the drawing tools for a Bot caller. `requireBotCaller` is the Bot-only check the other
 * Bot tools use, run before the arguments are read.
 */
export function registerGenerativeResultTools(
  register: Register,
  requireBotCaller: () => Promise<string>,
) {
  for (const component of Object.keys(GENERATIVE_RESULT_SCHEMAS) as GenerativeResultTool[]) {
    const text = GENERATIVE_RESULT_TOOL_TEXT[component];
    register(
      component,
      {
        title: text.title,
        description: text.description,
        inputSchema: GENERATIVE_RESULT_SCHEMAS[component],
      },
      async (raw) => {
        await requireBotCaller();
        return {
          content: [],
          structuredContent:
            component === "show_image"
              ? await showImageResult(raw)
              : showGenerativeResult(component, raw),
        };
      },
    );
  }
}
