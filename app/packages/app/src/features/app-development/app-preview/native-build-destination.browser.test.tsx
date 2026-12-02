import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { RetainedPanel, useRetainedPanelActive } from "@/components/retained-panel";
import { NativeBuildDestination } from "./native-build-destination";

const fixture = vi.hoisted(() => ({
  supported: true,
  offer: { sourceIsMac: false, otherMacs: 0 },
}));
vi.mock("./native-connected-build-tools", () => ({ NativeConnectedBuildTools: () => null }));
vi.mock("@/runtime/host-features", () => ({ useHostFeature: () => fixture.supported }));
vi.mock("@/features/store-publishing/store-publish", () => ({
  StorePublishSheet: (props: { sourceLock?: string; serverId: string; visible: boolean }) => (
    <div
      data-testid="connected-publish"
      data-source-lock={props.sourceLock}
      data-server={props.serverId}
      data-visible={String(props.visible)}
    />
  ),
}));
vi.mock("@/features/native-builds/connected-build", () => ({
  useConnectedMacOffer: () => fixture.offer,
  ConnectedBuildPanel: (props: {
    serverId: string;
    active: boolean;
    renderPublish(input: unknown): React.ReactNode;
  }) => (
    <div
      data-testid="connected-owner"
      data-source={props.serverId}
      data-active={String(props.active)}
    >
      <input aria-label="Mac workspace draft" defaultValue="Mac work" />
      {props.renderPublish({
        serverId: "mac",
        workspaceId: "mac-workspace",
        projectId: "mac-project",
        cwd: "/mac/project",
        receipt: { digest: "source-digest" },
        visible: true,
        onClose: () => {},
      })}
    </div>
  ),
}));

function LocalDraft() {
  const active = useRetainedPanelActive();
  return (
    <div data-testid="local-owner" data-active={String(active)}>
      <input aria-label="Local native draft" defaultValue="saved work" />
    </div>
  );
}

const renderNoPreview = () => null;

test.each([320, 1280])(
  "connected native composition retains both drafts and pins Publish at %ipx",
  async (width) => {
    fixture.supported = true;
    await page.viewport(width, 900);
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    const render = (active: boolean) =>
      root.render(
        <RetainedPanel active={active}>
          <NativeBuildDestination
            serverId="windows"
            workspaceId="source-workspace"
            projectId="source-project"
            renderPreview={renderNoPreview}
          >
            <LocalDraft />
          </NativeBuildDestination>
        </RetainedPanel>,
      );
    try {
      await act(async () => render(true));
      await page.getByRole("button", { name: "Build on a connected Mac" }).click();
      expect(
        container.querySelector('[data-testid="local-owner"]')?.getAttribute("data-active"),
      ).toBe("false");
      expect(
        container.querySelector('[data-testid="connected-owner"]')?.getAttribute("data-source"),
      ).toBe("windows");
      expect(
        container
          .querySelector('[data-testid="connected-publish"]')
          ?.getAttribute("data-source-lock"),
      ).toBe("current-tree");
      expect(
        container.querySelector('[data-testid="connected-publish"]')?.getAttribute("data-server"),
      ).toBe("mac");
      await page.getByRole("button", { name: "Use this computer for native preview" }).click();
      expect(
        container.querySelector<HTMLInputElement>('[aria-label="Local native draft"]')?.value,
      ).toBe("saved work");
      expect(
        container.querySelector<HTMLInputElement>('[aria-label="Mac workspace draft"]')?.value,
      ).toBe("Mac work");
      await page.getByRole("button", { name: "Build on a connected Mac" }).click();
      await act(async () => render(false));
      expect(
        container.querySelector('[data-testid="connected-owner"]')?.getAttribute("data-active"),
      ).toBe("false");
      expect(
        container.querySelector('[data-testid="connected-publish"]')?.getAttribute("data-visible"),
      ).toBe("false");
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  },
);

test.each([
  { offer: { sourceIsMac: true, otherMacs: 0 }, shown: false },
  { offer: { sourceIsMac: true, otherMacs: 1 }, shown: true },
  { offer: { sourceIsMac: false, otherMacs: 0 }, shown: true },
])("Mac-hosted projects only offer a remote Mac when one exists: %j", async ({ offer, shown }) => {
  fixture.supported = true;
  fixture.offer = offer;
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        <NativeBuildDestination
          serverId="mac-host"
          workspaceId="workspace"
          projectId="project"
          renderPreview={renderNoPreview}
        >
          <LocalDraft />
        </NativeBuildDestination>,
      ),
    );
    expect(Boolean(container.querySelector('[aria-label="Build on a connected Mac"]'))).toBe(shown);
    expect(
      container.querySelector('[data-testid="local-owner"]')?.getAttribute("data-active"),
    ).toBe("true");
  } finally {
    fixture.offer = { sourceIsMac: false, otherMacs: 0 };
    await act(async () => root.unmount());
    container.remove();
  }
});

test("older hosts retain their local native surface", async () => {
  fixture.supported = false;
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        <NativeBuildDestination
          serverId="old"
          workspaceId="workspace"
          projectId="project"
          renderPreview={renderNoPreview}
        >
          <LocalDraft />
        </NativeBuildDestination>,
      ),
    );
    expect(container.querySelector('[aria-label="Build on a connected Mac"]')).toBeNull();
    expect(
      container.querySelector('[data-testid="local-owner"]')?.getAttribute("data-active"),
    ).toBe("true");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
