import { describe, expect, it } from "vitest";
import { openScheduleForm } from "./schedule-form-model";
import { SCHEDULE_TEMPLATES, buildScheduleTemplateDraft } from "./schedule-templates";
import { validateCron } from "@/utils/schedule-format";

describe("schedule template drafts", () => {
  it.each(SCHEDULE_TEMPLATES)(
    "opens $name for review without selecting a project or model",
    (template) => {
      const draft = buildScheduleTemplateDraft(template, "America/Chicago");
      const form = openScheduleForm({
        mode: "create",
        hosts: [{ serverId: "host", label: "Computer" }],
        defaults: { projectTargets: [], timezone: "UTC", initialDraft: draft },
      });
      expect(validateCron(template.expression)).toBeNull();
      expect(form.getState()).toMatchObject({
        name: template.name,
        prompt: template.prompt,
        cadence: { type: "cron", expression: template.expression, timezone: "America/Chicago" },
        submitCadence: draft.cadence,
        workingDir: "",
        selectedProvider: null,
        selectedModel: "",
        canSubmit: false,
      });
      form.setName("My task");
      form.setPrompt("My edited instructions");
      const cadence = {
        type: "cron" as const,
        expression: "15 8 * * 1-5",
        timezone: "Europe/London",
      };
      form.setCadence(cadence);
      form.applyHosts([{ serverId: "host", label: "Renamed computer" }]);
      form.applyProjectTargets([]);
      form.applyPreferences({});
      expect(form.getState()).toMatchObject({
        name: "My task",
        prompt: "My edited instructions",
        cadence,
        submitCadence: cadence,
      });
      form.close();
      const blank = openScheduleForm({
        mode: "create",
        hosts: [],
        defaults: { projectTargets: [] },
      });
      expect(blank.getState()).toMatchObject({ name: "", prompt: "", canSubmit: false });
      blank.close();
    },
  );
});
