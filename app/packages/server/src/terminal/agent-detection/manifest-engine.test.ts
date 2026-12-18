import { describe, expect, it } from "vitest";
import {
  DEFAULT_KNOWN_AGENT_IDLE_FALLBACK,
  bundledManifestIds,
  explainAgentLabelWithOsc,
  explainAgentWithOsc,
  explainToJson,
  loadManifest,
  manifestAgentIdFromKey,
  parseAgentManifestToml,
  region,
  type DetectionInput,
} from "./manifest-engine.js";

const GROK_INPUT: DetectionInput = { screen: "", oscTitle: "", oscProgress: "" };

describe("Herdr detection manifests", () => {
  it("loads and compiles every bundled manifest", () => {
    const ids = bundledManifestIds();
    expect(ids).toHaveLength(22);
    expect(ids).toContain("grok");
    expect(ids).toContain("muse");
    expect(ids).toContain("antigravity");
    expect(ids).toContain("github-copilot");
    const agents = ids.map((id) => manifestAgentIdFromKey(id));
    expect(agents).not.toContain(null);
    for (const agent of agents) {
      if (!agent) continue;
      const loaded = loadManifest(agent);
      expect(loaded).not.toBeNull();
      expect(loaded!.manifest.rules.length).toBeGreaterThan(0);
      expect(loaded!.manifest.version).toMatch(/^\d{4}\.\d{2}\.\d{2}\.\d+$/);
    }
  });

  it("rejects unknown manifest keys", () => {
    expect(() =>
      parseAgentManifestToml(
        'id = "grok"\nversion = "1"\nunknown = true\n[[rules]]\nid = "r"\nstate = "idle"\n',
      ),
    ).toThrow(/unknown key/);
  });
});

describe("Grok state detection", () => {
  it("detects working from the title spinner and OSC progress", () => {
    expect(
      explainAgentWithOsc("grok", {
        screen: "some earlier output",
        oscTitle: "⠋ grok",
        oscProgress: "",
      }).state,
    ).toBe("working");
    const progress = explainAgentWithOsc("grok", {
      screen: "",
      oscTitle: "",
      oscProgress: "4;1;-1",
    });
    expect(progress.state).toBe("working");
    expect(progress.matchedRule?.id).toBe("osc_progress_working");
  });

  it("detects stuck approval dialogs from the title and the screen", () => {
    const title = explainAgentWithOsc("grok", {
      screen: "",
      oscTitle: "⚠ Action Required - grok",
      oscProgress: "",
    });
    expect(title.state).toBe("blocked");
    expect(title.visibleBlocker).toBe(true);
    expect(title.matchedRule?.id).toBe("osc_title_blocked");

    const dialog = explainAgentWithOsc("grok", {
      screen: "┃  2 (○) Yes, proceed\n┃  3 (○) No, reject",
      oscTitle: "",
      oscProgress: "",
    });
    expect(dialog.state).toBe("blocked");
    expect(dialog.matchedRule?.id).toBe("option_dialog_blocked");
  });

  it("does not treat a startup braille logo as working without the stop chip", () => {
    const explain = explainAgentWithOsc("grok", {
      screen: "⠋ welcome\nsome startup art",
      oscTitle: "grok",
      oscProgress: "",
    });
    expect(explain.state).toBe("idle");
    expect(explain.matchedRule?.id).toBe("osc_title_idle");
  });

  it("detects the working status line [stop] chip and idle footer", () => {
    const working = explainAgentWithOsc("grok", {
      screen: "⠧ Waiting on subagent… 2.8s   13s ⇣29.7k [stop]",
      oscTitle: "",
      oscProgress: "",
    });
    expect(working.state).toBe("working");
    expect(working.matchedRule?.id).toBe("spinner_status_working");

    const idle = explainAgentWithOsc("grok", {
      screen: "⟩\nCtrl+.:shortcuts",
      oscTitle: "",
      oscProgress: "",
    });
    expect(idle.state).toBe("idle");
    expect(idle.matchedRule?.id).toBe("prompt_hints_idle");
  });
});

describe("Muse Code state detection", () => {
  it("detects idle from the prompt and footer", () => {
    const explain = explainAgentWithOsc("muse", {
      screen: "⟩\nmodel · medium · /repo",
      oscTitle: "muse",
      oscProgress: "",
    });
    expect(explain.state).toBe("idle");
    expect(explain.visibleIdle).toBe(true);
  });

  it("detects working from esc to interrupt", () => {
    const explain = explainAgentWithOsc("muse", {
      screen: "◆ Working (2m · esc to interrupt)",
      oscTitle: "",
      oscProgress: "",
    });
    expect(explain.state).toBe("working");
    expect(explain.visibleWorking).toBe(true);
  });

  it("detects blocked workspace trust and approval dialogs", () => {
    const trust = explainAgentWithOsc("muse", {
      screen: "Do you trust this workspace?\nTrust and continue",
      oscTitle: "",
      oscProgress: "",
    });
    expect(trust.state).toBe("blocked");
    expect(trust.matchedRule?.id).toBe("workspace_trust_blocked");

    const approval = explainAgentWithOsc("muse", {
      screen: "Allow this stage once\nAlways allow in this workspace",
      oscTitle: "",
      oscProgress: "",
    });
    expect(approval.state).toBe("blocked");
    expect(approval.matchedRule?.id).toBe("blocked_approval");
  });

  it("skips state updates for picker menus", () => {
    const explain = explainAgentWithOsc("muse", {
      screen: "enter confirm\nesc go back",
      oscTitle: "",
      oscProgress: "",
    });
    expect(explain.state).toBe("unknown");
    expect(explain.skipStateUpdate).toBe(true);
    expect(explain.skippedUpdateReason).toBe("matched_rule:menu_overlay");
  });
});

describe("explain output", () => {
  it("falls back to idle for a known agent with no matching rule", () => {
    const explain = explainAgentWithOsc("grok", {
      screen: "ordinary shell output",
      oscTitle: "",
      oscProgress: "",
    });
    expect(explain.state).toBe("idle");
    expect(explain.matchedRule).toBeNull();
    expect(explain.fallbackReason).toBe(DEFAULT_KNOWN_AGENT_IDLE_FALLBACK);
    expect(explain.evaluatedRules.length).toBeGreaterThan(0);
  });

  it("reports unknown labels explicitly", () => {
    const explain = explainAgentLabelWithOsc("not-an-agent", GROK_INPUT);
    expect(explain.agent).toBe("not-an-agent");
    expect(explain.state).toBe("unknown");
    expect(explain.fallbackReason).toBe("unknown_agent");
  });

  it("serializes explain data with evidence", () => {
    const json = explainToJson(
      explainAgentWithOsc("grok", {
        screen: "",
        oscTitle: "⚠ Action Required - grok",
        oscProgress: "",
      }),
    );
    expect(json.manifest_source).toBe("bundled");
    expect(json.state).toBe("blocked");
    expect(json.manifest_version).toMatch(/^2026/);
    expect(json.matched_rule).toMatchObject({ id: "osc_title_blocked", region: "osc_title" });
    expect(Array.isArray(json.evaluated_rules)).toBe(true);
  });
});

describe("screen regions", () => {
  const input: DetectionInput = {
    screen: ["top-a", "top-b", "", "line-1", "line-2", "", "line-3", "line-4", ""].join("\n"),
    oscTitle: "title",
    oscProgress: "4;1;-1",
  };

  it("selects bottom and top non-empty windows", () => {
    expect(region(input, "bottom_non_empty_lines(2)")).toBe("line-3\nline-4\n");
    expect(region(input, "top_non_empty_lines(2)")).toBe("top-a\ntop-b\n");
    expect(region(input, "osc_title")).toBe("title");
    expect(region(input, "osc_progress")).toBe("4;1;-1");
  });

  it("extracts text after the last horizontal rule", () => {
    const screen = ["above", "──────", "footer one", "", "footer two"].join("\n");
    expect(region({ ...input, screen }, "after_last_horizontal_rule")).toBe(
      "footer one\n\nfooter two",
    );
  });
});
