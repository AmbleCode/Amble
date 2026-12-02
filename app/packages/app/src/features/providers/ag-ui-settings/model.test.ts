import { describe, expect, it } from "vitest";
import type { AgUiProviderViewWire } from "@getpaseo/protocol/ag-ui-providers";
import {
  agUiDraftError,
  classifyAgUiFailure,
  codeKey,
  draftFromView,
  draftToSave,
  emptyAgUiDraft,
  hostOfAddress,
  providerIdFor,
} from "./model";

const view: AgUiProviderViewWire = {
  id: "ag-ui-a",
  label: "A",
  host: "agents.example.com:443",
  hasCredential: true,
  disclosureConfirmed: true,
  privateNetworkConfirmed: false,
  availability: "untested",
  code: null,
};
const valid = {
  ...emptyAgUiDraft,
  name: "Agent",
  url: "https://agents.example.com/run",
  disclosure: true,
};

describe("remote agent draft", () => {
  it("starts empty with nothing preselected", () => {
    expect(emptyAgUiDraft).toEqual({
      name: "",
      url: "",
      framework: "",
      header: "",
      key: "",
      disclosure: false,
      privateNetwork: false,
    });
    expect(agUiDraftError(emptyAgUiDraft, false)).toBe("errName");
  });

  it("asks for the disclosure confirmation whenever an address is entered", () => {
    expect(agUiDraftError({ ...valid, disclosure: false }, false)).toBe("errDisclosure");
    expect(agUiDraftError(valid, false)).toBeNull();
    expect(agUiDraftError({ ...valid, url: "agents.example.com" }, false)).toBe("errUrl");
    expect(agUiDraftError({ ...valid, url: "ftp://agents.example.com" }, false)).toBe("errUrl");
    expect(agUiDraftError({ ...valid, url: "https://user:pw@agents.example.com" }, false)).toBe(
      "errUrl",
    );
  });

  it("an edit may leave the address blank and keeps the saved one", () => {
    const draft = { ...draftFromView(view), name: "Renamed" };
    expect(agUiDraftError(draft, true)).toBeNull();
    expect(agUiDraftError(draft, false)).toBe("errUrl");
    expect(draftToSave(draft, "ag-ui-a", view)).toEqual({
      action: "save",
      id: "ag-ui-a",
      label: "Renamed",
    });
  });

  it("rejects a header name or key the host would refuse, without echoing the key", () => {
    expect(agUiDraftError({ ...valid, header: "bad header" }, false)).toBe("errHeader");
    expect(agUiDraftError({ ...valid, key: "has space" }, false)).toBe("errKey");
    expect(agUiDraftError({ ...valid, key: "visible-key_123" }, false)).toBeNull();
  });

  it("sends a confirmation only when it is on, or to take one back", () => {
    const plain = draftToSave(valid, "ag-ui-a");
    expect(plain).not.toHaveProperty("confirmPrivateNetwork");
    expect(plain).toMatchObject({ url: "https://agents.example.com/run", confirmDisclosure: true });
    expect(draftToSave({ ...valid, privateNetwork: true }, "ag-ui-a")).toMatchObject({
      confirmPrivateNetwork: true,
    });
    const confirmedView = { ...view, privateNetworkConfirmed: true };
    expect(
      draftToSave({ ...valid, privateNetwork: false }, "ag-ui-a", confirmedView),
    ).toMatchObject({ confirmPrivateNetwork: false });
  });

  it("never puts the key in the save request", () => {
    const request = draftToSave({ ...valid, key: "sk-secret" }, "ag-ui-a");
    expect(JSON.stringify(request)).not.toContain("sk-secret");
  });

  it("derives a unique ASCII id from the name", () => {
    expect(providerIdFor("My LangGraph Agent!", [])).toBe("ag-ui-my-langgraph-agent");
    expect(providerIdFor("My LangGraph Agent!", ["ag-ui-my-langgraph-agent"])).toBe(
      "ag-ui-my-langgraph-agent-2",
    );
    expect(providerIdFor("代理", [])).toBe("ag-ui-agent");
    expect(providerIdFor("x".repeat(200), [])).toMatch(/^ag-ui-x{36}$/);
  });

  it("names the host a typed address points at", () => {
    expect(hostOfAddress("https://agents.example.com:8443/run")).toBe("agents.example.com:8443");
    expect(hostOfAddress("nonsense")).toBe("");
  });

  it("trusts only a bare AGUI code from the host", () => {
    expect(classifyAgUiFailure(new Error("AGUI_UNAVAILABLE"))).toEqual({ kind: "unavailable" });
    expect(classifyAgUiFailure(new Error("AGUI_CONFIG_DENIED"))).toEqual({ kind: "denied" });
    expect(classifyAgUiFailure(new Error("AGUI_ENDPOINT_BLOCKED"))).toEqual({
      kind: "error",
      code: "AGUI_ENDPOINT_BLOCKED",
    });
    expect(classifyAgUiFailure(new Error("boom https://secret.example/?k=1"))).toEqual({
      kind: "error",
      code: null,
    });
    expect(codeKey("AGUI_TIMEOUT")).toBe("code_AGUI_TIMEOUT");
    expect(codeKey("AGUI_FUTURE_CODE")).toBe("code_unknown");
    expect(codeKey(null)).toBe("code_unknown");
  });
});
