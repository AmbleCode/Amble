import { expect, test } from "vitest";
import {
  moveLauncherProjectAfter,
  moveLauncherProjectBefore,
  orderLauncherProjects,
} from "./arrangement";

test("launcher follows saved host-qualified order and leaves new projects in catalog order", () => {
  const projects = ["host-a:x", "host-b:x", "host-a:y", "host-c:z"].map((projectViewKey) => ({
    projectViewKey,
  }));
  expect(
    orderLauncherProjects(projects, ["host-b:x", "host-a:x"]).map(
      (project) => project.projectViewKey,
    ),
  ).toEqual(["host-b:x", "host-a:x", "host-a:y", "host-c:z"]);
});

test("moving out to a visible insertion keeps hidden saved identities as a remainder", () => {
  expect(
    moveLauncherProjectBefore({
      savedOrder: ["host-a:a", "offline:old", "host-b:b", "host-a:c"],
      visibleKeys: ["host-a:a", "host-b:b", "host-a:c"],
      sourceKey: "host-a:c",
      beforeKey: "host-b:b",
    }),
  ).toEqual(["host-a:a", "host-a:c", "host-b:b", "offline:old"]);
  expect(
    moveLauncherProjectBefore({
      savedOrder: ["host-a:a", "host-b:b", "offline:old"],
      visibleKeys: ["host-a:a", "host-b:b"],
      sourceKey: "host-a:a",
      beforeKey: null,
    }),
  ).toEqual(["host-b:b", "host-a:a", "offline:old"]);
});

test("group creation keeps its tile at the target project instead of jumping to the source", () => {
  expect(
    moveLauncherProjectAfter({
      savedOrder: ["host:a", "host:b", "host:c"],
      visibleKeys: ["host:a", "host:b", "host:c"],
      sourceKey: "host:a",
      afterKey: "host:c",
    }),
  ).toEqual(["host:b", "host:c", "host:a"]);
});
