import { describe, expect, it } from "vitest";
import {
  generativeUiToText,
  isRetiredCardTool,
  retiredCardText,
  stripGenerativeUiInstructions,
} from "./retired-generative-ui.js";

const fence = (body: string, label = "ui") => ["```" + label, body, "```"].join("\n");

describe("old Generative UI blocks", () => {
  it("reads a card as its words and leaves the prose around it", () => {
    const text = generativeUiToText(
      [
        "Shipped.",
        "",
        fence(`Card("Deploy finished", [
  Text("**web** shipped."),
  Row([Metric("Requests", "18.2k"), Metric("Errors", "0.02%", tone: "good")])
])`),
        "",
        "Anything else?",
      ].join("\n"),
    );
    expect(text).toContain("Shipped.");
    expect(text).toContain("Deploy finished");
    expect(text).toContain("Requests · 18.2k");
    expect(text).toContain("Errors · 0.02%");
    expect(text).toContain("Anything else?");
    expect(text).not.toMatch(/```|Card\(|Metric|tone|good/);
  });

  it("keeps a table's rows together and resolves names", () => {
    const text = generativeUiToText(
      fence(`$plans = ["Basic", "Pro"]
price = $plan == "Pro" ? 29 : 12
Card("Hosting", [
  Table(["Option", "Cost"], [["Workers", "$5/mo"], ["VPS", Badge("$6", tone: "good")]]),
  Choice($plan, $plans)
])`),
    );
    expect(text).toContain("Option | Cost");
    expect(text).toContain("Workers | $5/mo");
    expect(text).toContain("VPS | $6");
    expect(text).toContain("Basic | Pro");
    expect(text).not.toMatch(/Table|Choice|\$plans|\?/);
  });

  it("names an app block without showing its markup", () => {
    const text = generativeUiToText(
      fence("<html><title>Timer</title><button>Go</button></html>", "app"),
    );
    expect(text).toBe("_Interactive app: Timer_");
  });

  it("handles a block cut off mid-reply and one with nothing readable", () => {
    expect(generativeUiToText('```ui\nCard("Half", [Text("done')).toContain("Half");
    expect(generativeUiToText(fence("Changes()"))).toBe("_Interactive card_");
    expect(() => generativeUiToText(fence(`A(${"[".repeat(100_000)}`))).not.toThrow();
  });

  it("leaves other code alone", () => {
    for (const text of [
      fence('<ui version="4.0"></ui>'),
      fence('const a = Card("x");', "ts"),
      fence("run the app", "app"),
      "````markdown\n" + fence('Card("shown as an example")') + "\n````",
      "plain reply",
    ])
      expect(generativeUiToText(text)).toBe(text);
  });
});

describe("saved Generative UI instructions", () => {
  const saved = "[paseo-plugin-genui]\n\n# Inline UI\nany list of findings in it becomes ```ui.";

  it("are removed and nothing else is", () => {
    expect(stripGenerativeUiInstructions(`Be brief.\n\n${saved}\n\nUse tabs.`)).toBe(
      "Be brief.\n\nUse tabs.",
    );
    expect(stripGenerativeUiInstructions(saved)).toBe("");
    expect(stripGenerativeUiInstructions("Be brief.")).toBe("Be brief.");
  });
});

describe("old Bot card calls", () => {
  it("are recognised under a server prefix", () => {
    expect(isRetiredCardTool("mcp__amble__show_table")).toBe(true);
    expect(isRetiredCardTool("request_login")).toBe(false);
  });

  it("read as lines", () => {
    expect(
      retiredCardText({
        title: "Spend",
        basis: "own-knowledge",
        columns: ["Team", "Cost"],
        rows: [{ cells: ["Web", 12] }],
      }),
    ).toBe("Spend\nTeam | Cost\n- Web | 12");
    expect(
      retiredCardText({
        title: "Plan",
        items: [{ text: "Ship it", done: true }],
        options: [{ label: "Yes", description: "Go now" }],
        points: [{ label: "Done", value: 3, target: 5 }],
      }),
    ).toBe("Plan\n- ✓ Ship it\n- Yes: Go now\n- Done: 3 / 5");
    expect(retiredCardText("junk")).toBe("");
  });
});
