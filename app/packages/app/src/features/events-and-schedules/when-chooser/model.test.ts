import { describe, expect, it } from "vitest";
import {
  buildScriptTriggerOptions,
  classifyResponsibilityError,
  headerTitleKeyForChoice,
  responsibilityAvailabilityKey,
  TRIGGER_CHOICES,
  VENDOR_TRIGGER_SOURCES,
  WEBHOOK_TRIGGER_SOURCES,
} from "./model";

describe("when-chooser model", () => {
  it("lists all four trigger choices in order", () => {
    expect(TRIGGER_CHOICES.map((choice) => choice.id)).toEqual([
      "timer",
      "event",
      "failed_script",
      "webhook",
    ]);
  });

  it("keeps outside event and webhook source subsets disjoint", () => {
    expect(VENDOR_TRIGGER_SOURCES).toEqual(["github", "linear", "sentry"]);
    expect(WEBHOOK_TRIGGER_SOURCES).toEqual(["webhook"]);
  });

  it("projects configured workspace scripts with valid project ids and deduplicates", () => {
    const options = buildScriptTriggerOptions([
      {
        serverId: "h1",
        serverName: "Desktop",
        projectId: "p1",
        workspaceId: "w1",
        workspaceName: "Main",
        scripts: [{ scriptName: "test" }, { scriptName: "build" }, { scriptName: "test" }],
      },
      {
        serverId: "h1",
        serverName: "Desktop",
        projectId: null,
        workspaceId: "w2",
        workspaceName: "Unbound",
        scripts: [{ scriptName: "lint" }],
      },
      {
        serverId: "h2",
        serverName: "Laptop",
        projectId: "p2",
        workspaceId: "w3",
        workspaceName: "Other",
        scripts: [{ scriptName: "dev" }],
      },
    ]);

    expect(options.map((option) => option.key)).toEqual([
      "h1:p1:w1:build",
      "h1:p1:w1:test",
      "h2:p2:w3:dev",
    ]);
    expect(
      buildScriptTriggerOptions(
        [
          {
            ...options[0]!.scope,
            serverId: "h1",
            serverName: "Desktop",
            workspaceName: "Main",
            scripts: [{ scriptName: "build" }],
          },
        ],
        "other",
      ),
    ).toEqual([]);
  });

  it("classifies only known responsibility diagnostic codes", () => {
    expect(classifyResponsibilityError(new Error("event_responsibility_denied"))).toEqual({
      kind: "denied",
      code: "event_responsibility_denied",
    });
    expect(
      classifyResponsibilityError(
        new Error("sensitive path /tmp/x event_responsibility_storage_failed"),
      ),
    ).toEqual({
      kind: "storageFailed",
      code: "event_responsibility_storage_failed",
    });
    expect(classifyResponsibilityError("unstructured host error")).toEqual({
      kind: "unavailable",
      code: "event_responsibility_unavailable",
    });
  });

  it("maps availability and header titles", () => {
    expect(responsibilityAvailabilityKey("listening")).toBe("scriptStateListening");
    expect(responsibilityAvailabilityKey("disabled")).toBe("scriptStateDisabled");
    expect(responsibilityAvailabilityKey("capacity")).toBe("scriptStateCapacity");
    expect(responsibilityAvailabilityKey("unavailable")).toBe("scriptStateUnavailable");
    expect(headerTitleKeyForChoice(null)).toBe("title");
    expect(headerTitleKeyForChoice("event")).toBe("choiceEventTitle");
    expect(headerTitleKeyForChoice("failed_script")).toBe("choiceFailedScriptTitle");
    expect(headerTitleKeyForChoice("webhook")).toBe("choiceWebhookTitle");
  });
});
