/* eslint-disable react-perf/jsx-no-new-object-as-prop -- Synthetic fixtures mount the panel with fresh props per test. */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type {
  AgUiProviderViewWire,
  AgUiProvidersRequest,
  AgUiProvidersResult,
} from "@getpaseo/protocol/ag-ui-providers";
import { agUiSettingsResources } from "@/i18n/resources/ag-ui-settings";
import { AgUiProvidersPanel } from "./panel";
import { useAgUiProviders } from "./use-ag-ui-providers";

vi.mock("react-i18next", () => {
  const t = (key: string, values?: Record<string, unknown>) =>
    (typeof values?.defaultValue === "string" ? values.defaultValue : key).replace(
      /\{\{(\w+)\}\}/g,
      (_match, name: string) => String(values?.[name] ?? name),
    );
  return {
    useTranslation: () => ({ t }),
    initReactI18next: { type: "3rdParty", init: () => undefined },
  };
});

const EN = agUiSettingsResources.en;
const KEY = "sk-live-SECRET-key-9f8e7d";

const host = vi.hoisted(() => ({
  providers: [] as AgUiProviderViewWire[],
  calls: [] as AgUiProvidersRequest[],
  fail: null as string | null,
  testOutcome: "ok" as string,
}));

const view = (patch: Partial<AgUiProviderViewWire> = {}): AgUiProviderViewWire => ({
  id: "ag-ui-a",
  label: "Research agent",
  host: "agents.example.com:443",
  frameworkLabel: "LangGraph",
  hasCredential: true,
  disclosureConfirmed: true,
  privateNetworkConfirmed: false,
  availability: "untested",
  code: null,
  ...patch,
});

/** A host double that, like the real one, never returns a key or an address. */
const client = {
  async agUiProviders(request: AgUiProvidersRequest): Promise<AgUiProvidersResult> {
    host.calls.push(request);
    if (host.fail) throw new Error(host.fail);
    let tested: { id: string; outcome: string } | undefined;
    if (request.action === "save") {
      const previous = host.providers.find((p) => p.id === request.id);
      const next = view({
        ...previous,
        id: request.id,
        label: request.label,
        host: request.url ? new URL(request.url).host : (previous?.host ?? ""),
        frameworkLabel: request.frameworkLabel,
        hasCredential: previous?.hasCredential ?? false,
        disclosureConfirmed: request.confirmDisclosure === true || !!previous?.disclosureConfirmed,
        privateNetworkConfirmed:
          request.confirmPrivateNetwork ?? previous?.privateNetworkConfirmed ?? false,
        availability: "untested",
        code: null,
      });
      host.providers = [...host.providers.filter((p) => p.id !== request.id), next];
    } else if (request.action === "set_key") {
      host.providers = host.providers.map((p) =>
        p.id === request.id ? { ...p, hasCredential: true } : p,
      );
    } else if (request.action === "clear_key") {
      host.providers = host.providers.map((p) =>
        p.id === request.id ? { ...p, hasCredential: false } : p,
      );
    } else if (request.action === "remove") {
      host.providers = host.providers.filter((p) => p.id !== request.id);
    } else if (request.action === "test") {
      tested = { id: request.id, outcome: host.testOutcome };
      host.providers = host.providers.map((p) =>
        p.id === request.id
          ? {
              ...p,
              availability: host.testOutcome === "ok" ? "available" : "unavailable",
              code: host.testOutcome === "ok" ? null : host.testOutcome,
            }
          : p,
      );
    }
    return { type: "providers", providers: host.providers, ...(tested ? { tested } : {}) };
  },
};

function Harness() {
  const model = useAgUiProviders(client);
  return <AgUiProvidersPanel model={model} />;
}

const mounted: Array<() => Promise<void>> = [];
afterEach(async () => {
  while (mounted.length) await mounted.pop()!();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
async function mount(
  width: number,
  providers: AgUiProviderViewWire[] = [],
  fail: string | null = null,
) {
  host.providers = providers;
  host.calls.length = 0;
  host.fail = fail;
  host.testOutcome = "ok";
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, 900);
  const container = document.createElement("div");
  container.style.cssText = "height:100vh;overflow:auto;padding:8px;box-sizing:border-box";
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(<Harness />));
  mounted.push(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  return container;
}
const text = (container: HTMLElement) => container.textContent ?? "";
const noOverflow = (container: HTMLElement) =>
  expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
const calls = (action: string) => host.calls.filter((call) => call.action === action);
const button = (container: HTMLElement, label: string) =>
  [...container.querySelectorAll<HTMLElement>("[role=button],button")].find(
    (node) => node.textContent?.trim() === label,
  );
async function press(container: HTMLElement, label: string) {
  const node = button(container, label);
  expect(node, `button ${label}`).toBeTruthy();
  await act(async () => node!.click());
}
async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}
async function type(container: HTMLElement, label: string, value: string) {
  const input = container.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
  expect(input, `field ${label}`).toBeTruthy();
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    setter.call(input, value);
    input!.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const toggle = (container: HTMLElement, testID: string) =>
  container.querySelector<HTMLElement>(`[data-testid="${testID}"]`);
const switchOf = (container: HTMLElement, testID: string) =>
  toggle(container, testID) ?? container.querySelector<HTMLElement>(`[aria-label][role=switch]`);

for (const width of [1440, 390]) {
  test(`lists an endpoint by host with its key state, untested until a test runs, at ${width}px`, async () => {
    const container = await mount(width, [view()]);
    await settle();
    expect(text(container)).toContain("Research agent");
    expect(text(container)).toContain("agents.example.com:443");
    expect(text(container)).toContain(EN.keySaved);
    expect(text(container)).toContain(EN.state_untested);
    expect(text(container)).not.toContain(EN.state_available);
    expect(text(container)).not.toContain("https://");
    noOverflow(container);
  });

  test(`says no Amble tools are offered to the remote agent, at ${width}px`, async () => {
    const container = await mount(width);
    await settle();
    const note = container.querySelector<HTMLElement>('[data-testid="ag-ui-no-tools-note"]')!;
    expect(note.textContent).toBe(EN.noTools);
    expect(text(container)).toContain(EN.empty);
    noOverflow(container);
  });

  test(`runs the connection test and shows availability only after it, at ${width}px`, async () => {
    const container = await mount(width, [view()]);
    await settle();
    await press(container, EN.test);
    await settle();
    expect(calls("test")).toHaveLength(1);
    expect(text(container)).toContain(EN.state_available);
    expect(text(container)).toContain(EN.testedOk);
    host.testOutcome = "AGUI_UNAUTHORIZED";
    await press(container, EN.test);
    await settle();
    expect(text(container)).toContain(EN.state_unavailable);
    expect(text(container)).toContain(EN.code_AGUI_UNAUTHORIZED);
    expect(text(container)).not.toContain("AGUI_UNAUTHORIZED");
    noOverflow(container);
  });

  test(`the add form is empty with both confirmations off and sends nothing until valid, at ${width}px`, async () => {
    const container = await mount(width);
    await settle();
    await press(container, EN.add);
    const form = container.querySelector('[data-testid="ag-ui-form"]');
    expect(form).toBeTruthy();
    for (const input of container.querySelectorAll<HTMLInputElement>("input")) {
      expect(input.value, input.getAttribute("aria-label") ?? "").toBe("");
    }
    for (const id of ["ag-ui-confirm-disclosure", "ag-ui-confirm-private"]) {
      const node = switchOf(container, id);
      expect(node, id).toBeTruthy();
      expect(node!.getAttribute("aria-checked") ?? node!.getAttribute("aria-label")).not.toBe(
        "true",
      );
    }
    await press(container, EN.save);
    await settle();
    expect(host.calls.filter((call) => call.action !== "list")).toEqual([]);
    expect(text(container)).toContain(EN.errName);
    noOverflow(container);
  });

  test(`saving needs the disclosure confirmation, then sends the endpoint and the key separately, at ${width}px`, async () => {
    const container = await mount(width);
    await settle();
    await press(container, EN.add);
    await type(container, EN.fieldName, "My agent");
    await type(container, EN.fieldUrl, "https://agents.example.com/run");
    await type(container, EN.fieldKey, KEY);
    await press(container, EN.save);
    await settle();
    expect(text(container)).toContain(EN.errDisclosure);
    expect(host.calls.filter((call) => call.action !== "list")).toEqual([]);

    await act(async () => switchOf(container, "ag-ui-confirm-disclosure")!.click());
    await press(container, EN.save);
    await settle();
    const [save] = calls("save");
    expect(save).toMatchObject({
      action: "save",
      id: "ag-ui-my-agent",
      label: "My agent",
      url: "https://agents.example.com/run",
      confirmDisclosure: true,
    });
    expect(save).not.toHaveProperty("confirmPrivateNetwork");
    expect(JSON.stringify(save)).not.toContain(KEY);
    expect(calls("set_key")).toEqual([{ action: "set_key", id: "ag-ui-my-agent", key: KEY }]);
    expect(container.querySelector('[data-testid="ag-ui-form"]')).toBeNull();
    expect(text(container)).toContain("My agent");
    expect(text(container)).toContain(EN.keySaved);
    // The key is not on the page after saving, in text or in a field.
    expect(container.innerHTML).not.toContain(KEY);
    noOverflow(container);
  });

  test(`a private-network address needs its own confirmation, sent with the save, at ${width}px`, async () => {
    const container = await mount(width);
    await settle();
    await press(container, EN.add);
    await type(container, EN.fieldName, "Home server");
    await type(container, EN.fieldUrl, "https://192.168.1.20:8443/run");
    await act(async () => switchOf(container, "ag-ui-confirm-disclosure")!.click());
    await act(async () => switchOf(container, "ag-ui-confirm-private")!.click());
    await press(container, EN.save);
    await settle();
    expect(calls("save")[0]).toMatchObject({ confirmPrivateNetwork: true });
    expect(text(container)).toContain(EN.privateConfirmed);
    expect(text(container)).toContain("192.168.1.20:8443");
    noOverflow(container);
  });

  test(`a refused address shows the plain reason, not the code, at ${width}px`, async () => {
    const container = await mount(width);
    await settle();
    await press(container, EN.add);
    await type(container, EN.fieldName, "Home server");
    await type(container, EN.fieldUrl, "https://192.168.1.20:8443/run");
    await act(async () => switchOf(container, "ag-ui-confirm-disclosure")!.click());
    host.fail = "AGUI_ENDPOINT_BLOCKED";
    await press(container, EN.save);
    await settle();
    const failure = container.querySelector<HTMLElement>('[data-testid="ag-ui-failure"]')!;
    expect(failure.textContent).toBe(EN.code_AGUI_ENDPOINT_BLOCKED);
    expect(text(container)).not.toContain("AGUI_ENDPOINT_BLOCKED");
    noOverflow(container);
  });

  test(`editing keeps the address and key unless replaced, and starts from the saved values, at ${width}px`, async () => {
    const container = await mount(width, [view()]);
    await settle();
    await press(container, EN.edit);
    expect(
      container.querySelector<HTMLInputElement>(`input[aria-label="${EN.fieldName}"]`)!.value,
    ).toBe("Research agent");
    expect(
      container.querySelector<HTMLInputElement>(`input[aria-label="${EN.fieldUrl}"]`)!.value,
    ).toBe("");
    expect(
      container.querySelector<HTMLInputElement>(`input[aria-label="${EN.fieldKey}"]`)!.value,
    ).toBe("");
    expect(text(container)).toContain("agents.example.com:443");
    await type(container, EN.fieldName, "Renamed");
    await press(container, EN.save);
    await settle();
    expect(calls("save")[0]).toEqual({
      action: "save",
      id: "ag-ui-a",
      label: "Renamed",
      frameworkLabel: "LangGraph",
    });
    expect(calls("set_key")).toEqual([]);
    expect(text(container)).toContain("Renamed");
    noOverflow(container);
  });

  test(`removes the key and the endpoint after confirmation, at ${width}px`, async () => {
    const container = await mount(width, [view()]);
    await settle();
    await press(container, EN.removeKey);
    await settle();
    expect(calls("clear_key")).toHaveLength(1);
    expect(text(container)).toContain(EN.noKey);
    await press(container, EN.remove);
    expect(calls("remove")).toHaveLength(0);
    await press(container, EN.removeYes);
    await settle();
    expect(calls("remove")).toHaveLength(1);
    expect(text(container)).toContain(EN.empty);
    noOverflow(container);
  });

  for (const [error, message] of [
    ["AGUI_CONFIG_DENIED", EN.denied],
    ["AGUI_UNAVAILABLE", EN.unavailable],
  ] as const) {
    test(`shows ${error} without a form, at ${width}px`, async () => {
      const container = await mount(width, [], error);
      await settle();
      expect(text(container)).toContain(message);
      expect(button(container, EN.add)).toBeUndefined();
      expect(container.querySelector('[data-testid="ag-ui-form"]')).toBeNull();
      noOverflow(container);
    });
  }
}
