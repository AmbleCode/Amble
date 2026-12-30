// Amble: the cards agents may use are split into a core set and extra cards, each behind a switch
// in Settings > Appearance. The switches limit what agents are told and what render_ui accepts.
// The renderer draws every card whatever they say, so earlier chats keep working.
import type { Program } from "./core/ast";
import { COMPONENTS, type ComponentName } from "./core/catalog";

export const CORE_CARDS: ReadonlySet<ComponentName> = new Set<ComponentName>([
  "Card", "Row", "Stack", "Grid", "Tabs", "Details", "Divider", "Text", "Callout", "Badge", "Metric",
  "KeyValue", "Icon", "Image", "List", "Table", "Chart", "Diagram", "Code", "Diff", "Steps",
  "Timeline", "Tree", "Progress", "Choice", "Select", "Toggle", "Slider", "Input", "TextArea",
  "Button", "Form", "Checklist", "OptionCards", "FollowUps", "Changes", "PullRequest", "Tests",
  "Logs", "Plan", "Decision", "Board", "Map",
]);

export interface CardSwitches {
  readonly coreCards: boolean;
  /** Only counts while coreCards is on. */
  readonly extraCards: boolean;
}

export const DEFAULT_CARD_SWITCHES: CardSwitches = { coreCards: true, extraCards: false };

export function allowedCards({ coreCards, extraCards }: CardSwitches): ReadonlySet<ComponentName> {
  if (!coreCards) return new Set();
  return extraCards ? new Set(Object.keys(COMPONENTS) as ComponentName[]) : CORE_CARDS;
}

/** Every catalog card the spec names, including ones in branches that do not run right now. */
export function cardsIn(program: Program): ComponentName[] {
  const found = new Set<ComponentName>();
  const walk = (value: unknown): void => {
    if (value === null || typeof value !== "object") return;
    const node = value as { type?: unknown; name?: unknown };
    if (node.type === "call" && typeof node.name === "string" && Object.hasOwn(COMPONENTS, node.name)) {
      found.add(node.name as ComponentName);
    }
    Object.values(value).forEach(walk);
  };
  walk(program);
  return [...found];
}

export const CARDS_OFF_MESSAGE = "Generative UI cards are turned off in Settings > Appearance.";

export function turnedOffProblem(names: readonly ComponentName[]): string {
  return `Turned off in Settings > Appearance: ${names.join(", ")}. Use only components from the Inline UI reference.`;
}
