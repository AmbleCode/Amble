/**
 * @vitest-environment jsdom
 */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PhoneAccessNotice } from "./phone-access-notice";

const host = vi.hoisted(() => ({ code: "OWNER_LAN_FIREWALL" as string | undefined }));
const invoke = vi.hoisted(() => vi.fn(async () => ({ requested: true })));

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/desktop/host", () => ({
  getDesktopHost: () => ({ remoteOwner: { lanState: async () => ({ code: host.code }) } }),
}));
vi.mock("./services", () => ({ usePairDeviceServices: () => null }));
vi.mock("@/desktop/electron/invoke", () => ({ invokeDesktopCommand: invoke }));
vi.mock("@/components/ui/button", () => ({
  Button: ({ children, onPress }: { children: string; onPress: () => void }) =>
    React.createElement("button", { type: "button", onClick: onPress }, children),
}));

afterEach(() => {
  cleanup();
  host.code = "OWNER_LAN_FIREWALL";
  invoke.mockClear();
});

const flush = () => act(async () => {});

describe("PhoneAccessNotice", () => {
  it("stays hidden while the firewall is not in the way", async () => {
    host.code = undefined;
    render(<PhoneAccessNotice />);
    await flush();
    expect(screen.queryByText("phoneAccess.explain")).toBeNull();
  });

  it("asks for permission only when pressed and hides once the host is let in", async () => {
    render(<PhoneAccessNotice />);
    await flush();
    expect(invoke).not.toHaveBeenCalled();
    invoke.mockImplementationOnce(async () => {
      host.code = undefined;
      return { requested: true };
    });
    fireEvent.click(screen.getByText("phoneAccess.allow"));
    await flush();
    expect(invoke).toHaveBeenCalledWith("desktop_allow_firewall_access");
    expect(screen.queryByText("phoneAccess.explain")).toBeNull();
  });

  it("can be put off without asking", async () => {
    render(<PhoneAccessNotice />);
    await flush();
    fireEvent.click(screen.getByText("phoneAccess.notNow"));
    expect(screen.queryByText("phoneAccess.explain")).toBeNull();
    expect(invoke).not.toHaveBeenCalled();
  });
});
