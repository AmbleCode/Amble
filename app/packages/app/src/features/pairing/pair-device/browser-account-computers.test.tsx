/** @vitest-environment jsdom */
import React, { act } from "react";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { i18n } from "@/i18n/i18next";
import { BrowserAccountComputers } from "./browser-account-computers";

const fixture = vi.hoisted(() => ({
  directory: vi.fn(),
  token: vi.fn(),
  enroll: vi.fn(),
  repair: vi.fn(),
  pairings: vi.fn(),
  desktop: false,
  current: true,
  hasDirectory: true,
  saved: [] as unknown[],
}));
vi.mock("@/features/account-billing/account", async () => ({
  AccountComputerTile: (await import("../../account-billing/account/computer-picker"))
    .AccountComputerTile,
  AccountComputerPickerHeader: (await import("../../account-billing/account/computer-picker"))
    .AccountComputerPickerHeader,
  AccountSignInPanel: () => null,
  reconcileDiscoveredHosts: (await import("../../account-billing/account/discovery-model"))
    .reconcileDiscoveredHosts,
  getAccountBridge: () => (fixture.hasDirectory ? { directory: fixture.directory } : null),
  getAccountAccessToken: fixture.token,
  getAccountSessionGeneration: () => 1,
  isAccountSessionCurrent: () => fixture.current,
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHosts: () => fixture.saved,
  useHostMutations: () => ({
    enrollAccountHost: fixture.enroll,
    repairAccountConnection: fixture.repair,
  }),
}));
vi.mock("@/desktop/host", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/desktop/host")>()),
  getDesktopHost: () =>
    fixture.desktop ? { remoteOwner: { enrollAccount: async () => ({}) } } : null,
}));
vi.mock("@/features/remote-routes/remote-access/client", () => ({
  listSavedOwnerConnections: fixture.pairings,
}));

const userId = "123e4567-e89b-42d3-a456-426614174000";
const offer = {
  serverId: "host-one",
  daemonPublicKeyB64: "A".repeat(43) + "=",
  relayEndpoint: "relay.lyrestudio.net:443",
  relayUseTls: true,
  hostname: "Office PC",
};
const status = () => ({
  phase: "available",
  userId,
  code: null,
  entries: [{ offer, expiresAt: new Date(Date.now() + 60_000).toISOString() }],
});
beforeEach(() => {
  vi.stubGlobal("React", React);
  fixture.current = true;
  fixture.hasDirectory = true;
  fixture.saved = [];
  fixture.directory.mockReset().mockResolvedValue(status());
  fixture.token.mockReset().mockResolvedValue("account-token");
  fixture.enroll.mockReset().mockResolvedValue({ serverId: "host-one" });
  fixture.repair.mockReset().mockResolvedValue({ serverId: "host-one" });
  fixture.pairings.mockReset().mockResolvedValue([]);
  fixture.desktop = false;
});
// react-native-web wires a Pressable's onPress and disabled state in a passive effect. A click sent
// straight after the render that enabled a button can still reach the previous, disabled handler
// and be dropped, so let pending effects run before pressing.
async function press(element: HTMLElement) {
  await act(async () => undefined);
  fireEvent.click(element);
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

test("discovers a computer that joins after opening and pauses when hidden", async () => {
  vi.useFakeTimers();
  fixture.directory.mockResolvedValueOnce({ ...status(), entries: [] });
  const onSaved = vi.fn();
  const view = render(<BrowserAccountComputers onContinue={vi.fn()} onSaved={onSaved} />);
  await act(async () => {});
  expect(view.queryByRole("checkbox", { name: /Office PC/ })).toBeNull();
  await act(async () => vi.advanceTimersByTimeAsync(2000));
  expect(view.getByRole("checkbox", { name: /Office PC/ })).toBeTruthy();
  expect(fixture.enroll).not.toHaveBeenCalled();
  view.rerender(<BrowserAccountComputers onContinue={vi.fn()} onSaved={onSaved} active={false} />);
  await act(async () => vi.advanceTimersByTimeAsync(6000));
  expect(fixture.directory).toHaveBeenCalledTimes(2);
});

test("background refresh cannot invalidate an in-flight pairing", async () => {
  vi.useFakeTimers();
  let finish!: (profile: { serverId: string }) => void;
  fixture.enroll.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const onSaved = vi.fn();
  const view = render(<BrowserAccountComputers onContinue={vi.fn()} onSaved={onSaved} />);
  await act(async () => {});
  await act(async () => fireEvent.click(view.getByRole("checkbox", { name: /Office PC/ })));
  await act(async () => fireEvent.click(view.getByRole("button", { name: "Pair and continue" })));
  await act(async () => vi.advanceTimersByTimeAsync(6000));
  expect(fixture.directory).toHaveBeenCalledOnce();
  await act(async () => finish({ serverId: offer.serverId }));
  expect(onSaved).toHaveBeenCalledOnce();
});

test("polling clears a recovered discovery failure but preserves pairing failure feedback", async () => {
  vi.useFakeTimers();
  fixture.directory.mockRejectedValueOnce(new Error("offline"));
  const view = render(<BrowserAccountComputers onContinue={vi.fn()} onSaved={vi.fn()} />);
  await act(async () => {});
  expect(view.getByText(/Could not check your computers/)).toBeTruthy();
  await act(async () => vi.advanceTimersByTimeAsync(2000));
  expect(view.queryByText(/Could not check your computers/)).toBeNull();
  fixture.enroll.mockRejectedValueOnce(new Error("denied"));
  await act(async () => fireEvent.click(view.getByRole("checkbox", { name: /Office PC/ })));
  await act(async () => fireEvent.click(view.getByRole("button", { name: "Pair and continue" })));
  await act(async () => vi.advanceTimersByTimeAsync(2000));
  expect(view.getByText(/Could not connect this computer/)).toBeTruthy();
});

test("lists account computers and enrolls only after selection", async () => {
  const saved = vi.fn();
  const view = render(<BrowserAccountComputers onContinue={vi.fn()} onSaved={saved} />);
  const computer = await view.findByRole("checkbox", { name: /Office PC/ });
  expect(fixture.enroll).not.toHaveBeenCalled();
  await press(computer);
  expect(fixture.enroll).not.toHaveBeenCalled();
  await press(view.getByRole("button", { name: "Pair and continue" }));
  await waitFor(() =>
    expect(fixture.enroll).toHaveBeenCalledWith({
      offer: {
        serverId: offer.serverId,
        daemonPublicKeyB64: offer.daemonPublicKeyB64,
        relayEndpoint: offer.relayEndpoint,
        relayUseTls: offer.relayUseTls,
      },
      accessToken: "account-token",
      hostname: "Office PC",
    }),
  );
  expect(saved).toHaveBeenCalledWith(expect.objectContaining({ serverId: "host-one" }));
});

test("the header refresh replaces the footer and preserves explicit pairing", async () => {
  const view = render(<BrowserAccountComputers onContinue={vi.fn()} onSaved={vi.fn()} />);
  await view.findByRole("checkbox", { name: /Office PC/ });
  expect(view.getByRole("heading", { name: "Select Computers To Pair With" })).toBeTruthy();
  expect(view.queryByText("Your computers")).toBeNull();
  expect(view.queryByText(/Computers signed in to your Amble account/)).toBeNull();
  expect(view.queryByText("Refresh computers")).toBeNull();
  const refresh = view.getByRole("button", { name: "Refresh computers" });
  expect(view.getAllByRole("button", { name: "Refresh computers" })).toHaveLength(1);
  const reads = fixture.directory.mock.calls.length;
  await press(refresh);
  await waitFor(() => expect(fixture.directory.mock.calls.length).toBeGreaterThan(reads));
  expect(fixture.enroll).not.toHaveBeenCalled();
});

test("a spinner holds the middle of the picker until the first read settles", async () => {
  let settle!: (value: unknown) => void;
  fixture.directory.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        settle = resolve;
      }),
  );
  const view = render(<BrowserAccountComputers onContinue={vi.fn()} onSaved={vi.fn()} />);
  expect(view.getByTestId("account-computers-loading")).toBeTruthy();
  expect(view.getByLabelText("Checking your computers")).toBeTruthy();
  expect(view.queryByRole("alert")).toBeNull();
  expect(view.queryByText(/No computers are currently listed/)).toBeNull();
  await act(async () => settle(status()));
  await view.findByRole("checkbox", { name: /Office PC/ });
  expect(view.queryByTestId("account-computers-loading")).toBeNull();
});

test.each([
  {
    name: "a failed read",
    arrange: () => fixture.directory.mockRejectedValue(new Error("offline")),
    reason: /Could not check your computers/,
  },
  {
    name: "a browser with no account directory",
    arrange: () => {
      fixture.hasDirectory = false;
    },
    reason: /Account discovery is unavailable\. Use a relay Full Access invitation or link\./,
  },
])("$name replaces the spinner with the reason in the middle, not under the action", async (c) => {
  c.arrange();
  const view = render(<BrowserAccountComputers onContinue={vi.fn()} onSaved={vi.fn()} />);
  const message = await view.findByTestId("account-computers-message");
  expect(view.queryByTestId("account-computers-loading")).toBeNull();
  expect(message.getAttribute("role")).toBe("alert");
  expect(message.textContent).toMatch(c.reason);
  // One alert, between the header and the action; nothing is repeated below the button.
  expect(view.getAllByRole("alert")).toHaveLength(1);
  const header = view.getByTestId("account-computer-picker-header");
  const action = view.getByRole("button", { name: "Continue" });
  expect(header.compareDocumentPosition(message) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(message.compareDocumentPosition(action) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test("a manual refresh shows the spinner again, then the list, without losing the action", async () => {
  fixture.directory.mockRejectedValueOnce(new Error("offline"));
  const view = render(<BrowserAccountComputers onContinue={vi.fn()} onSaved={vi.fn()} />);
  await view.findByTestId("account-computers-message");
  let settle!: (value: unknown) => void;
  fixture.directory.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        settle = resolve;
      }),
  );
  await press(view.getByRole("button", { name: "Refresh computers" }));
  await view.findByTestId("account-computers-loading");
  expect(view.queryByTestId("account-computers-message")).toBeNull();
  await act(async () => settle(status()));
  await view.findByRole("checkbox", { name: /Office PC/ });
  expect(view.queryByTestId("account-computers-loading")).toBeNull();
  expect(view.getByRole("button", { name: "Continue" })).toBeTruthy();
});

test("a signed-out browser sees recovery without an admission call", async () => {
  fixture.directory.mockResolvedValue({
    phase: "signed-out",
    userId: null,
    code: "ACCOUNT_AUTH_REQUIRED",
    entries: [],
  });
  const view = render(<BrowserAccountComputers onContinue={vi.fn()} onSaved={vi.fn()} />);
  await view.findByText(/Sign in to see your computers/);
  expect(fixture.enroll).not.toHaveBeenCalled();
});

test("retired account sessions cannot start host admission", async () => {
  fixture.current = false;
  const view = render(<BrowserAccountComputers onContinue={vi.fn()} onSaved={vi.fn()} />);
  await waitFor(() => expect(fixture.directory).toHaveBeenCalled());
  expect(view.queryByRole("checkbox", { name: /Office PC/ })).toBeNull();
  expect(fixture.token).not.toHaveBeenCalled();
  expect(fixture.enroll).not.toHaveBeenCalled();
});

test("Continue leaves without admitting a computer when nothing is selected", async () => {
  const onContinue = vi.fn();
  const view = render(<BrowserAccountComputers onSaved={vi.fn()} onContinue={onContinue} />);
  await view.findByRole("checkbox", { name: /Office PC/ });
  await press(view.getByRole("button", { name: "Continue" }));
  expect(onContinue).toHaveBeenCalledOnce();
  expect(fixture.token).not.toHaveBeenCalled();
  expect(fixture.enroll).not.toHaveBeenCalled();
});

test("pairs every selected computer before continuing once and ignores duplicate submits", async () => {
  const second = { ...offer, serverId: "host-two", hostname: "Laptop" };
  const next = status();
  next.entries.push({ offer: second, expiresAt: next.entries[0]!.expiresAt });
  fixture.directory.mockResolvedValue(next);
  let finish!: (profile: { serverId: string }) => void;
  fixture.enroll
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    )
    .mockResolvedValueOnce({ serverId: "host-two" });
  const onSaved = vi.fn();
  const view = render(<BrowserAccountComputers onSaved={onSaved} onContinue={vi.fn()} />);
  await press(await view.findByRole("checkbox", { name: /Office PC/ }));
  await press(view.getByRole("checkbox", { name: /Laptop/ }));
  const pair = view.getByRole("button", { name: "Pair and continue" });
  await press(pair);
  fireEvent.click(pair);
  await waitFor(() => expect(fixture.enroll).toHaveBeenCalledOnce());
  expect(onSaved).not.toHaveBeenCalled();
  await act(async () => finish({ serverId: "host-one" }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
  expect(fixture.enroll).toHaveBeenCalledTimes(2);
  expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ serverId: "host-two" }));
});

test("shows a disabled Pairing button until a failed admission is ready to retry", async () => {
  await i18n.changeLanguage("en");
  let reject!: (error: Error) => void;
  fixture.enroll.mockImplementationOnce(
    () =>
      new Promise((_resolve, fail) => {
        reject = fail;
      }),
  );
  const onSaved = vi.fn();
  const view = render(<BrowserAccountComputers onSaved={onSaved} onContinue={vi.fn()} />);
  fireEvent.click(await view.findByRole("checkbox", { name: /Office PC/ }));
  await press(view.getByRole("button", { name: "Pair and continue" }));

  const pending = view.getByRole("button", { name: "Pairing" });
  expect(pending.getAttribute("aria-disabled")).toBe("true");
  expect(pending.getAttribute("aria-busy")).toBe("true");
  fireEvent.click(pending);
  await waitFor(() => expect(fixture.enroll).toHaveBeenCalledOnce());

  await act(async () => reject(new Error("denied")));
  expect(view.getByRole("alert").textContent).toBe(
    "Could not connect this computer. Check that Amble is running and try again.",
  );
  const retry = view.getByRole("button", { name: "Pair and continue" });
  expect(retry.getAttribute("aria-disabled")).not.toBe("true");
  expect(retry.getAttribute("aria-busy")).not.toBe("true");
  expect(onSaved).not.toHaveBeenCalled();
});

test("partial failure retains selection and retries only the computer still needing pairing", async () => {
  const next = status();
  next.entries.push({
    offer: { ...offer, serverId: "host-two", hostname: "Laptop" },
    expiresAt: next.entries[0]!.expiresAt,
  });
  fixture.directory.mockResolvedValue(next);
  fixture.enroll
    .mockResolvedValueOnce({ serverId: "host-one" })
    .mockRejectedValueOnce(new Error("denied"))
    .mockResolvedValueOnce({ serverId: "host-two" });
  const onSaved = vi.fn();
  const view = render(<BrowserAccountComputers onSaved={onSaved} onContinue={vi.fn()} />);
  await press(await view.findByRole("checkbox", { name: /Office PC/ }));
  await press(view.getByRole("checkbox", { name: /Laptop/ }));
  await press(view.getByRole("button", { name: "Pair and continue" }));
  await view.findByRole("alert");
  expect(onSaved).not.toHaveBeenCalled();
  expect(view.getByRole("checkbox", { name: /Laptop/ }).getAttribute("aria-checked")).toBe("true");
  await press(view.getByRole("button", { name: "Pair and continue" }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
  expect(fixture.enroll.mock.calls.map(([input]) => input.offer.serverId)).toEqual([
    "host-one",
    "host-two",
    "host-two",
  ]);
});

test.each(["hidden", "signed-out"])(
  "%s during pairing retires completion and the remaining admissions",
  async (retirement) => {
    const next = status();
    next.entries.push({
      offer: { ...offer, serverId: "host-two", hostname: "Laptop" },
      expiresAt: next.entries[0]!.expiresAt,
    });
    fixture.directory.mockResolvedValue(next);
    let finish!: (profile: { serverId: string }) => void;
    fixture.enroll.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const onSaved = vi.fn();
    const view = render(<BrowserAccountComputers onSaved={onSaved} onContinue={vi.fn()} />);
    await press(await view.findByRole("checkbox", { name: /Office PC/ }));
    await press(view.getByRole("checkbox", { name: /Laptop/ }));
    await press(view.getByRole("button", { name: "Pair and continue" }));
    await waitFor(() => expect(fixture.enroll).toHaveBeenCalledOnce());
    if (retirement === "signed-out") fixture.current = false;
    else
      view.rerender(
        <BrowserAccountComputers onSaved={onSaved} onContinue={vi.fn()} active={false} />,
      );
    await act(async () => finish({ serverId: "host-one" }));
    expect(fixture.enroll).toHaveBeenCalledOnce();
    expect(onSaved).not.toHaveBeenCalled();
  },
);

test("a missing token denies admission and keeps the selection available for retry", async () => {
  fixture.token.mockResolvedValue(null);
  const onSaved = vi.fn();
  const view = render(<BrowserAccountComputers onSaved={onSaved} onContinue={vi.fn()} />);
  await press(await view.findByRole("checkbox", { name: /Office PC/ }));
  await press(view.getByRole("button", { name: "Pair and continue" }));
  await view.findByRole("alert");
  expect(fixture.enroll).not.toHaveBeenCalled();
  expect(onSaved).not.toHaveBeenCalled();
  expect(view.getByRole("button", { name: "Pair and continue" })).toBeTruthy();
});

test("shows a saved computer's own name and icon, never its server id", async () => {
  const dataUrl =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  fixture.directory.mockResolvedValue({
    ...status(),
    entries: [
      { offer: { ...offer, hostname: undefined }, expiresAt: status().entries[0]!.expiresAt },
    ],
  });
  fixture.saved = [
    {
      serverId: offer.serverId,
      label: "MacBook Air",
      connections: [],
      appearance: { color: "none", icon: dataUrl, badgeDisplay: null },
    },
  ];
  const view = render(<BrowserAccountComputers onContinue={vi.fn()} onSaved={vi.fn()} />);
  await act(async () => {});
  expect(view.getByRole("checkbox", { name: /MacBook Air/ })).toBeTruthy();
  expect(view.queryByText(offer.serverId)).toBeNull();
  expect(view.getByTestId("host-uploaded-icon")).toBeTruthy();
});

const savedProfile = () => ({
  serverId: offer.serverId,
  label: "Office PC",
  connections: [
    { id: "ssh", type: "remoteSsh", host: "office" },
    { id: "relay", type: "relay", daemonPublicKeyB64: offer.daemonPublicKeyB64 },
  ],
});

test("pairs a saved computer that has no pairing on this device, keeping its profile", async () => {
  fixture.saved = [savedProfile()];
  const view = render(<BrowserAccountComputers onContinue={vi.fn()} onSaved={vi.fn()} />);
  const computer = await view.findByRole("checkbox", { name: /Office PC/ });
  expect(view.getByText("Saved here, but not paired")).toBeTruthy();
  await act(async () => fireEvent.click(computer));
  await act(async () => fireEvent.click(view.getByRole("button", { name: "Pair and continue" })));
  expect(fixture.repair).toHaveBeenCalledOnce();
  expect(fixture.enroll).not.toHaveBeenCalled();
});

test("a saved computer this device is already paired with stays unselectable", async () => {
  fixture.saved = [savedProfile()];
  fixture.pairings.mockResolvedValue([{ serverId: offer.serverId }]);
  const view = render(<BrowserAccountComputers onContinue={vi.fn()} onSaved={vi.fn()} />);
  await view.findByText("Already saved on this device");
  expect(view.queryByText("Saved here, but not paired")).toBeNull();
  expect(view.getByRole("button", { name: "Continue" })).toBeTruthy();
});

test("pairs a computer saved only as reached over Remote SSH, on desktop", async () => {
  // The desktop main process holds the account token, so the screen reads none.
  fixture.desktop = true;
  fixture.token.mockResolvedValue(null);
  fixture.saved = [
    {
      serverId: offer.serverId,
      label: "Office PC",
      accountPaired: false,
      connections: [{ id: "ssh:office", type: "remoteSsh", host: "office" }],
    },
  ];
  const view = render(<BrowserAccountComputers onContinue={vi.fn()} onSaved={vi.fn()} />);
  const computer = await view.findByRole("checkbox", { name: /Office PC/ });
  await act(async () => fireEvent.click(computer));
  await act(async () => fireEvent.click(view.getByRole("button", { name: "Pair and continue" })));
  expect(fixture.repair).toHaveBeenCalledWith(expect.objectContaining({ accessToken: "" }));
  expect(view.queryByText(/Could not connect this computer/)).toBeNull();
});

test("a saved computer that fails to pair is not called unconnected", async () => {
  fixture.saved = [savedProfile()];
  fixture.repair.mockRejectedValue(new Error("PAIRING_REQUEST_FAILED"));
  const view = render(<BrowserAccountComputers onContinue={vi.fn()} onSaved={vi.fn()} />);
  await press(await view.findByRole("checkbox", { name: /Office PC/ }));
  await press(view.getByRole("button", { name: "Pair and continue" }));
  expect((await view.findByRole("alert")).textContent).toBe(
    "Could not pair this computer. Check that Amble is running and try again.",
  );
});
