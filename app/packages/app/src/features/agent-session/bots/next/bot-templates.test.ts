import { describe, expect, it } from "vitest";
import {
  applyBotTemplate,
  BOT_TEMPLATES,
  botTemplate,
  clearBotTemplate,
  type BotTemplate,
  type NewBotDraft,
} from "./bot-templates";

const BLANK: NewBotDraft = { name: "", title: "", instructions: "" };
const template = (id: string): BotTemplate => {
  const found = botTemplate(id);
  if (!found) throw new Error(`Missing template ${id}`);
  return found;
};

describe("Bot templates", () => {
  it("offers the approved templates with stable ids and their own starting names", () => {
    expect(BOT_TEMPLATES.map((entry) => entry.id)).toEqual([
      "business-intelligence",
      "market-watch",
      "plan-my-day",
      "meeting-briefing",
      "status-update",
      "deep-research",
      "assistant",
      "inbox-triage",
      "community-monitor",
      "operations",
      "meeting-recap",
      "design-critic",
      "qa-walker",
      "pr-supervisor",
      "daily-newspaper",
      "decision-coach",
      "study-coach",
      "refund-tracker",
    ]);
    expect(BOT_TEMPLATES.map((entry) => entry.templateName)).toEqual([
      "Business Intelligence",
      "Market Watch",
      "Plan My Day",
      "Meeting Briefing",
      "Status Update",
      "Deep Research",
      "General Assistant",
      "Inbox Triage",
      "Community Monitor",
      "Operations",
      "Meeting Recap",
      "Design Critic",
      "Product QA",
      "Pull Request Watch",
      "Daily Newspaper",
      "Decision Coach",
      "Study Coach",
      "Refund Tracker",
    ]);
    expect(new Set(BOT_TEMPLATES.map((entry) => entry.name)).size).toBe(BOT_TEMPLATES.length);
    for (const entry of BOT_TEMPLATES) {
      expect(entry.summary.trim()).not.toBe("");
      expect(entry.needs.trim()).not.toBe("");
      expect(entry.examples.length).toBeGreaterThan(0);
      expect(entry.line.trim()).not.toBe("");
      // New Bot's own limits; a template can never make an unsaveable Bot.
      expect(entry.name.length).toBeLessThanOrEqual(160);
      expect(entry.line.length).toBeLessThanOrEqual(2000);
      expect(entry.instructions.length).toBeLessThanOrEqual(16000);
    }
  });

  it("finds a template by id and ignores a missing one", () => {
    expect(template("plan-my-day").templateName).toBe("Plan My Day");
    expect(botTemplate(null)).toBeUndefined();
    expect(botTemplate("not-a-template")).toBeUndefined();
  });

  it("fills a blank form with the template's name, line and instructions", () => {
    const plan = template("plan-my-day");
    expect(applyBotTemplate(BLANK, plan)).toEqual({
      name: "Planner",
      title: plan.line,
      instructions: plan.instructions,
    });
  });

  it("keeps a name the person typed themselves", () => {
    const plan = template("plan-my-day");
    const filled = applyBotTemplate({ name: "  My helper ", title: "", instructions: "" }, plan);
    expect(filled.name).toBe("  My helper ");
    expect(filled.title).toBe(plan.line);
    expect(filled.instructions).toBe(plan.instructions);
  });

  it("changes to the new template's starting name when the old template's name was left in place", () => {
    const plan = template("plan-my-day");
    const research = template("deep-research");
    const first = applyBotTemplate(BLANK, plan);
    expect(applyBotTemplate(first, research).name).toBe("Researcher");
  });

  it("replaces the template's fields when another template is chosen", () => {
    const first = applyBotTemplate(BLANK, template("plan-my-day"));
    const next = applyBotTemplate(first, template("deep-research"));
    expect(next.title).toBe(template("deep-research").line);
    expect(next.instructions).toBe(template("deep-research").instructions);
  });

  it("clears the template's own words and keeps edits made since", () => {
    const plan = template("plan-my-day");
    const filled = applyBotTemplate(BLANK, plan);
    expect(clearBotTemplate(filled, plan)).toEqual(BLANK);

    const edited = { ...filled, name: "Mine", title: "My title", instructions: "My notes" };
    expect(clearBotTemplate(edited, plan)).toEqual(edited);
  });

  it("leaves the person's name when starting from scratch after renaming", () => {
    const plan = template("plan-my-day");
    const filled = { ...applyBotTemplate(BLANK, plan), name: "My helper" };
    expect(clearBotTemplate(filled, plan)).toEqual({
      name: "My helper",
      title: "",
      instructions: "",
    });
  });
});
