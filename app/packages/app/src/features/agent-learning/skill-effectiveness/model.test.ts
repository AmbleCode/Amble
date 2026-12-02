import { expect, test } from "vitest";
import { openSkillEffectiveness, type SkillEffectivenessPort } from "./model";

import { comparisonPreviewFixture as comparisonPreview } from "./test-fixtures";

test("scope changes invalidate pending evidence while retaining comparison and run drafts", async () => {
  const model = openSkillEffectiveness("scope");
  model.selectBaseline(comparisonPreview.baseline);
  model.setRunIdDraft("actual-run-id");
  let resolve!: (value: Awaited<ReturnType<SkillEffectivenessPort["execute"]>>) => void;
  model.configure({
    active: true,
    port: {
      execute: () =>
        new Promise((done) => {
          resolve = done;
        }),
    },
  });
  const pending = model.load();
  model.configure({ active: false, port: null });
  resolve({ type: "outcomes", outcomes: [] });
  await pending;
  expect(model.getState().loaded).toBe(false);
  expect(model.getState().baseline).toEqual(comparisonPreview.baseline);
  expect(model.getState().runIdDraft).toBe("actual-run-id");
});

test("comparison requires explicit source and inspected preview; source and version edits invalidate it", async () => {
  const requests: unknown[] = [];
  const model = openSkillEffectiveness("scope");
  model.configure({
    active: true,
    port: {
      execute: async (request) => {
        requests.push(request);
        return comparisonPreview;
      },
    },
  });
  model.selectBaseline(comparisonPreview.baseline);
  model.selectCandidate(comparisonPreview.candidate);
  await model.compare();
  await model.previewComparison();
  expect(requests).toEqual([]);
  model.setSources([
    {
      id: "selected-chat",
      label: "Project conversation",
      provider: "codex",
      model: "selected-model",
    },
  ]);
  model.selectEvaluationAgent("selected-chat");
  await model.compare();
  expect(requests).toEqual([]);
  await model.previewComparison();
  expect(requests).toEqual([
    {
      action: "previewComparison",
      baseline: comparisonPreview.baseline,
      candidate: comparisonPreview.candidate,
      evaluationAgentId: "selected-chat",
    },
  ]);
  await model.compare();
  expect(requests[1]).toMatchObject({
    action: "compare",
    expectedPreviewId: comparisonPreview.previewId,
    evaluationAgentId: "selected-chat",
  });
  model.setSources([
    {
      id: "selected-chat",
      label: "Project conversation",
      provider: "codex",
      model: "changed-model",
    },
  ]);
  expect(model.getState().preview).toBeNull();
  await model.compare();
  expect(requests).toHaveLength(2);
  await model.previewComparison();
  model.selectCandidate(null);
  expect(model.getState().preview).toBeNull();
  expect(model.getState().baseline).toEqual(comparisonPreview.baseline);
});
