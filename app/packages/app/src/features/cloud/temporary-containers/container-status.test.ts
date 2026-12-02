import { describe, expect, test } from "vitest";
import type { TemporaryContainerStatus } from "@getpaseo/protocol/temporary-containers";
import {
  describeContainerState,
  isTemporaryContainer,
  matchesContainerQuery,
  parseContainerHealth,
} from "./container-status";

function container(overrides: Partial<TemporaryContainerStatus> = {}): TemporaryContainerStatus {
  return {
    id: "abc123",
    name: "web",
    image: "nginx:latest",
    state: "running",
    status: "Up 5 minutes",
    createdAt: "2026-09-22T09:00:00.000Z",
    expiresAt: null,
    ...overrides,
  };
}

describe("parseContainerHealth", () => {
  test("reads health only from the runtime's own status text", () => {
    expect(parseContainerHealth("Up 5 minutes (healthy)")).toBe("healthy");
    expect(parseContainerHealth("Up 5 minutes (unhealthy)")).toBe("unhealthy");
    expect(parseContainerHealth("Up 2 seconds (health: starting)")).toBe("starting");
  });

  test("returns null when the runtime reports no health", () => {
    expect(parseContainerHealth("Up 5 minutes")).toBeNull();
    expect(parseContainerHealth("Exited (0) 2 minutes ago")).toBeNull();
    expect(parseContainerHealth("")).toBeNull();
  });
});

describe("describeContainerState", () => {
  test("maps running to its translated badge", () => {
    expect(describeContainerState("running")).toEqual({ running: true, label: null });
  });

  test("reports other states in the runtime's own word", () => {
    expect(describeContainerState("exited")).toEqual({ running: false, label: "Exited" });
    expect(describeContainerState("paused")).toEqual({ running: false, label: "Paused" });
  });

  test("has no badge when the runtime reported nothing", () => {
    expect(describeContainerState("")).toEqual({ running: false, label: null });
  });
});

describe("isTemporaryContainer", () => {
  test("uses the expiry label as the Amble ownership marker", () => {
    expect(isTemporaryContainer(container({ expiresAt: "2026-09-22T10:00:00.000Z" }))).toBe(true);
    expect(isTemporaryContainer(container({ expiresAt: null }))).toBe(false);
  });
});

describe("matchesContainerQuery", () => {
  test("matches name, image and ports case-insensitively", () => {
    const subject = container({
      name: "Amble-Tmp-Abc",
      image: "Alpine:3.20",
      ports: "8080->80/tcp",
    });
    expect(matchesContainerQuery(subject, "tmp")).toBe(true);
    expect(matchesContainerQuery(subject, "alpine")).toBe(true);
    expect(matchesContainerQuery(subject, "8080")).toBe(true);
    expect(matchesContainerQuery(subject, "postgres")).toBe(false);
    expect(matchesContainerQuery(subject, "   ")).toBe(true);
  });
});
