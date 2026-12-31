import { beforeEach, describe, expect, it } from "vitest";
import { usePanelStore } from "@/stores/panel-store";
import { redirectSystemPath } from "./+native-intent";

describe("a link opened in the running app", () => {
  beforeEach(() => {
    usePanelStore.getState().showMobileAgentList();
  });

  it("closes the phone sidebar so the linked page is visible", () => {
    expect(redirectSystemPath({ path: "amble://activity", initial: false })).toBe(
      "amble://activity",
    );
    expect(usePanelStore.getState().mobilePanel.target).toBe("agent");
  });

  it("leaves the sidebar alone while the app is starting", () => {
    redirectSystemPath({ path: "amble://activity", initial: true });
    expect(usePanelStore.getState().mobilePanel.target).toBe("agent-list");
  });
});
