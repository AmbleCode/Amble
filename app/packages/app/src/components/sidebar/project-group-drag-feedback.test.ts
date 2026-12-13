import { describe, expect, it } from "vitest";
import { projectDropFeedback, type ProjectDragItem } from "./project-group-drag-feedback";

const alpha: ProjectDragItem = { id: "project:a", label: "Alpha" };
const beta: ProjectDragItem = { id: "project:b", label: "Beta" };
const member: ProjectDragItem = { ...beta, groupId: "reviews", groupLabel: "Reviews" };
const group: ProjectDragItem = { id: "group:reviews", label: "Reviews" };

describe("sidebar drop feedback", () => {
  it("shows both peers when creating a group and distinguishes holding from releasing", () => {
    expect(projectDropFeedback(alpha, beta, "center", false)).toMatchObject({
      action: "create",
      sourceLabel: "Alpha",
      targetLabel: "Beta",
      ready: false,
    });
    expect(projectDropFeedback(alpha, beta, "center", true)).toMatchObject({
      action: "create",
      ready: true,
    });
  });

  it("names the existing group when targeting either its header or a member", () => {
    for (const target of [group, member]) {
      expect(projectDropFeedback(alpha, target, "center", true)).toMatchObject({
        action: "join",
        groupLabel: "Reviews",
      });
    }
  });

  it("distinguishes above and below from grouping", () => {
    for (const placement of ["before", "after"] as const) {
      expect(projectDropFeedback(alpha, beta, placement, true)).toMatchObject({
        action: placement,
        targetLabel: "Beta",
        ready: true,
      });
    }
  });

  it("explains that insertion at a member edge belongs to that group", () => {
    expect(projectDropFeedback(alpha, member, "before", true)).toMatchObject({
      action: "insert",
      groupLabel: "Reviews",
      targetLabel: "Beta",
      placement: "before",
    });
    expect(
      projectDropFeedback({ ...alpha, groupId: "reviews" }, member, "after", true),
    ).toMatchObject({
      action: "insert",
      groupLabel: "Reviews",
      placement: "after",
    });
  });

  it("explains moving a member out at a top-level edge, including its own header", () => {
    expect(projectDropFeedback(member, alpha, "after", true)).toMatchObject({ action: "leave" });
    expect(projectDropFeedback(member, group, "before", true)).toMatchObject({ action: "leave" });
  });

  it("does not offer grouping for drops that the existing model rejects", () => {
    expect(projectDropFeedback(alpha, alpha, "center", true)).toBeNull();
    expect(projectDropFeedback(member, group, "center", true)).toBeNull();
    expect(
      projectDropFeedback({ ...alpha, groupId: "reviews" }, member, "center", true),
    ).toBeNull();
    expect(projectDropFeedback(group, alpha, "center", true)).toBeNull();
    expect(projectDropFeedback(group, member, "before", true)).toBeNull();
  });

  it("names the whole target group when repositioning a group beside one of its members", () => {
    expect(
      projectDropFeedback({ id: "group:other", label: "Other" }, member, "after", true),
    ).toMatchObject({
      action: "after",
      targetLabel: "Reviews",
    });
  });

  it("places the line inside a group only for projects landing among its members", () => {
    expect(projectDropFeedback(alpha, member, "before", true)?.indicator).toEqual({
      kind: "line",
      anchorId: "project:b",
      edge: "top",
      inside: true,
    });
    expect(projectDropFeedback(alpha, beta, "after", true)?.indicator).toEqual({
      kind: "line",
      anchorId: "project:b",
      edge: "bottom",
      inside: false,
    });
    expect(
      projectDropFeedback({ id: "group:other", label: "Other" }, member, "after", true)?.indicator,
    ).toEqual({ kind: "line", anchorId: "group:reviews", edge: "bottom", inside: false });
  });

  it("highlights the whole group when joining from a member, and the row when creating one", () => {
    expect(projectDropFeedback(alpha, member, "center", true)?.indicator).toEqual({
      kind: "into",
      anchorId: "group:reviews",
    });
    expect(projectDropFeedback(alpha, beta, "center", true)?.indicator).toEqual({
      kind: "into",
      anchorId: "project:b",
    });
  });
});
