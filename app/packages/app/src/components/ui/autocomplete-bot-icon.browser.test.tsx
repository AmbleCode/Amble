import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Autocomplete, type AutocompleteOption } from "./autocomplete";

// The look itself (pet, character or orb) has its own tests; here the row only has to ask for it.
vi.mock("@/features/agent-session/bots/mascot", () => ({
  DotMascot: ({
    identity,
    still,
    size,
    choice,
  }: {
    identity: string;
    still?: boolean;
    size?: number;
    choice?: string;
  }) => (
    <span
      data-testid="bot-look"
      data-identity={identity}
      data-still={String(still)}
      data-size={size}
      data-choice={choice ?? ""}
    />
  ),
}));

beforeEach(() => vi.stubGlobal("React", React));

let root: Root | null = null;
let container: HTMLDivElement | null = null;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
});

const OPTIONS: AutocompleteOption[] = [
  {
    id: "tag:bot:rimuru",
    label: "@Rimuru",
    description: "Bot",
    icon: "bot",
    botId: "rimuru",
    botChoice: "mypet:rimuru",
  },
  {
    id: "tag:bot:ada",
    label: "@Ada",
    description: "Bot",
    icon: "bot",
    botId: "ada",
  },
  {
    id: "tag:worker:w1",
    label: "@Helper",
    description: "Worker in this chat",
    icon: "bot",
  },
];

function mount() {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  act(() =>
    root!.render(<Autocomplete options={OPTIONS} selectedIndex={0} onSelect={() => undefined} />),
  );
  return container;
}

it("shows each Bot's own look, held still, and keeps the generic icon for a worker", () => {
  const view = mount();
  const looks = [...view.querySelectorAll<HTMLElement>('[data-testid="bot-look"]')];
  expect(looks.map((look) => look.dataset.identity).toSorted()).toEqual(["ada", "rimuru"]);
  for (const look of looks) expect(look.dataset.still).toBe("true");
  expect(looks.find((look) => look.dataset.identity === "rimuru")?.dataset.choice).toBe(
    "mypet:rimuru",
  );
  expect(looks.find((look) => look.dataset.identity === "ada")?.dataset.choice).toBe("");
  // The worker row has no Bot look, so it gets none of its own.
  expect(looks).toHaveLength(2);
  expect(view.textContent).toContain("@Helper");
});
