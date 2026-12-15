import { extensionDemoResources } from "@/i18n/resources/extension-demo";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";
import { describe, expect, test, vi } from "vitest";
import { ExtensionsCatalog, ExtensionsSection } from "./section";
import { ExtensionActionPanel } from "./built-extension";
import { createRegistryClient } from "./public-registry";
import { fixtureRegistry, listing } from "./fixtures.test-support";
import { openExternalUrl } from "@/utils/open-external-url";
import { RegistryLink } from "./details";
import { builtExtensions } from "./built-catalog";
import { vscodiumSourceUrl } from "./vscodium";
import type { PluginListItem } from "@getpaseo/protocol/messages";

test("VSCodium source links retain the official origin and the desktop-reported release", () => {
  for (const version of ["1.135.06055", "1.140.06880"]) {
    expect(vscodiumSourceUrl(version)).toBe(`https://github.com/VSCodium/vscodium/tree/${version}`);
  }
  for (const version of [
    undefined,
    null,
    123,
    "",
    "1.140.06880\n",
    "../../master",
    "1.140.06880/../../other",
    "https://evil.invalid",
    "1.140.06880?url=evil",
    "1".repeat(65),
  ]) {
    expect(vscodiumSourceUrl(version)).toBe("https://github.com/VSCodium/vscodium");
  }
});

const layout = vi.hoisted(() => ({ width: 0 }));
vi.mock("@/utils/app-version", () => ({ resolveAppVersion: () => "0.1.6" }));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (selector: (state: unknown) => unknown) => selector({ sessions: {} }),
}));
vi.mock("./use-reduced-motion", () => ({ usePrefersReducedMotion: () => false }));
vi.mock("./teams-icon", () => ({ TeamsIcon: () => null }));
const hostPlugins = vi.hoisted(() => ({
  state: { kind: "no-host" } as import("./installed-state").HostPluginsState,
  refresh: vi.fn(),
}));
// The reinstall prompt asks the host for its offers; these suites have no host.
vi.mock("./reinstall-prompt", () => ({ ReinstallPrompt: () => null }));
vi.mock("./use-installed-extensions", () => ({ useInstalledExtensions: () => hostPlugins }));
const addon = vi.hoisted(() => ({
  value: {
    supported: false,
    state: { kind: "idle" } as import("./use-addon-install").AddonInstallState,
    install: () => undefined as void,
  },
}));
vi.mock("./use-addon-install", () => ({ useAddonInstall: () => addon.value }));
const manager = vi.hoisted(() => ({
  value: {
    supported: false,
    state: { kind: "idle" } as import("./use-addon-manage").AddonManageState,
    setEnabled: vi.fn(),
    remove: vi.fn(),
  },
}));
vi.mock("./use-addon-manage", () => ({ useAddonManage: () => manager.value }));
vi.mock("./manage-plugins", () => ({
  ManagePluginsButton: ({ name }: { name: string }) => (
    <button type="button" aria-label={`Manage in Plugins: ${name}`}>
      Manage in Plugins
    </button>
  ),
}));
vi.mock("./use-reduced-motion", () => ({ usePrefersReducedMotion: () => false }));
vi.mock("./demo-media", () => ({ resolveDemoImage: () => 1 }));
vi.mock("./use-release-downloads", () => ({
  useReleaseDownloads: () => ({
    downloads: {},
    missing: [],
    unavailable: false,
    checked: true,
    refresh: () => undefined,
  }),
}));

vi.mock("react-native", () => ({
  Image: () => null,
  Platform: {
    OS: "web",
    select: (choices: Record<string, unknown>) => choices.web ?? choices.default,
  },
  View: ({
    children,
    onLayout,
  }: {
    children: React.ReactNode;
    onLayout?(event: { nativeEvent: { layout: { width: number } } }): void;
  }) => {
    React.useEffect(() => {
      if (layout.width) onLayout?.({ nativeEvent: { layout: { width: layout.width } } });
    }, [onLayout]);
    return <div>{children}</div>;
  },
  Text: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
}));
vi.mock("lucide-react-native", () => ({
  ChevronDown: () => null,
  ChevronLeft: () => null,
  ChevronUp: () => null,
  Code: () => null,
  Download: () => null,
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values: Record<string, string | number> = {}) =>
      (key.startsWith("extensionDemo.")
        ? extensionDemoResources.en[key.slice(14) as keyof typeof extensionDemoResources.en]
        : key
      ).replace(/\{\{(\w+)\}\}/gu, (_match, name: string) => String(values[name])),
  }),
}));
vi.mock("@/components/settings/headings/settings-section", () => ({
  SettingsSection: ({ children, title }: { children: React.ReactNode; title: string }) => (
    <section aria-label={title}>
      <h2>{title}</h2>
      {children}
    </section>
  ),
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onPress,
    disabled,
    accessibilityLabel,
  }: {
    children: React.ReactNode;
    onPress?(): void;
    disabled?: boolean;
    accessibilityLabel?: string;
  }) => (
    <button type="button" disabled={disabled} onClick={onPress} aria-label={accessibilityLabel}>
      {children}
    </button>
  ),
}));
vi.mock("@/components/ui/text-input", () => ({
  EditingTextInput: ({
    initialValue,
    onChangeText,
    accessibilityLabel,
  }: {
    initialValue: string;
    onChangeText(value: string): void;
    accessibilityLabel: string;
  }) => {
    const input = React.useCallback(
      (event: React.FormEvent<HTMLInputElement>) => onChangeText(event.currentTarget.value),
      [onChangeText],
    );
    return (
      <input aria-label={accessibilityLabel} defaultValue={initialValue} onInput={input} readOnly />
    );
  },
}));
vi.mock("@/utils/open-external-url", () => ({
  openExternalUrl: vi.fn().mockResolvedValue(undefined),
}));

function mount() {
  const dom = new JSDOM('<div id="root"></div>');
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = dom.window.document.getElementById("root")!;
  const root = createRoot(container);
  async function click(label: string) {
    const button = [...container.querySelectorAll("button")].find(
      (node) => node.textContent === label || node.getAttribute("aria-label") === label,
    );
    expect(button).toBeDefined();
    await act(async () => button!.click());
  }
  async function search(value: string) {
    const input = container.querySelector("input")!;
    await act(async () => {
      input.value = value;
      input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
    });
  }
  async function close() {
    await act(async () => root.unmount());
    dom.window.close();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  }
  return { root, container, click, search, close };
}

test("Add-ons Discover names an empty filtered result and can clear the search", async () => {
  const view = mount();
  const client = createRegistryClient(async () => new Response(JSON.stringify(fixtureRegistry())));
  try {
    await act(async () =>
      view.root.render(<ExtensionsCatalog client={client} categories={["addon"]} />),
    );
    await view.search("no-addon-has-this-name");
    expect(view.container.textContent).toContain("uiRecovery.noMatchingAddons");
    await view.click("Clear filters");
    expect(view.container.textContent).toContain("VSCodium IDE");
    expect(view.container.textContent).not.toContain("uiRecovery.noMatchingAddons");
  } finally {
    await view.close();
  }
});

test("mounted Settings surface loads the real empty feed without inventing entries", async () => {
  const view = mount();
  const fetcher = vi.fn().mockResolvedValue(
    new Response('{"schemaVersion":1,"revision":1,"extensions":[]}', {
      headers: { "content-type": "text/plain" },
    }),
  );
  vi.stubGlobal("fetch", fetcher);
  try {
    await act(async () => view.root.render(<ExtensionsSection />));
    expect(view.container.textContent).toContain("VSCodium IDE");
    expect(view.container.textContent).not.toContain("Example Tools");
    expect(view.container.textContent).toContain("No community extensions listed yet");
    await view.click("View details: VSCodium IDE");
    expect(view.container.textContent).toContain(
      "Download and open this extension using the latest Amble desktop app",
    );
    await view.click("Back to extensions");
    await view.click("View community registry");
    expect(openExternalUrl).toHaveBeenCalledWith("https://github.com/AmbleCode/extensions");
  } finally {
    await view.close();
  }
});

test("all built products remain visible when the community registry is unavailable", async () => {
  const view = mount();
  const client = createRegistryClient(async () => {
    throw new Error("offline");
  });
  try {
    await act(async () => view.root.render(<ExtensionsCatalog client={client} />));
    for (const entry of builtExtensions) expect(view.container.textContent).toContain(entry.name);
    expect(view.container.textContent).toContain("VSCodium IDE");
    expect(view.container.textContent).toContain("Extension registry unavailable");
    await view.search("marimo");
    expect(view.container.textContent).toContain("marimo Notebooks");
    expect(view.container.textContent).not.toContain("Amble Teams");
    await view.click("View details: marimo Notebooks");
    // The marimo product is held until installed acceptance (built-catalog.json, acdb9273), so it
    // names the hold instead of offering a release download.
    expect(view.container.textContent).toContain("Distribution on hold");
  } finally {
    client.close();
    await view.close();
  }
});

test("search, platforms, pinned details and unavailable install work together", async () => {
  const view = mount();
  const client = createRegistryClient(
    async () =>
      new Response(JSON.stringify(fixtureRegistry()), {
        headers: { "content-type": "text/plain" },
      }),
  );
  try {
    await act(async () => view.root.render(<ExtensionsCatalog client={client} />));
    await view.search("absent");
    expect(view.container.textContent).toContain("No matching community extensions");
    await view.click("Clear filters");
    await view.click("iOS");
    expect(view.container.textContent).toContain("No matching community extensions");
    await view.click("Clear filters");
    await view.search("MIT");
    await view.click("View details: Example Tools");
    expect(view.container.textContent).toContain("Tested Amble versions: 0.1.1");
    expect(view.container.textContent).toContain("Tested platforms: Windows, Linux");
    expect(view.container.textContent).toContain(
      "Compatibility with this host has not been verified",
    );
    expect(view.container.textContent).toContain(listing.permissions[0]);
    expect(
      [...view.container.querySelectorAll("button")].find(
        (button) => button.textContent === "Install unavailable",
      )?.disabled,
    ).toBe(true);
    await view.click("View source");
    expect(openExternalUrl).toHaveBeenLastCalledWith(
      `${listing.repository}/tree/${listing.commit}/packages/tools`,
    );
    await view.click("Read license");
    expect(openExternalUrl).toHaveBeenLastCalledWith(
      `${listing.repository}/blob/${listing.commit}/LICENSE`,
    );
    await view.click("Back to extensions");
    expect(view.container.querySelector("input")?.value).toBe("MIT");
  } finally {
    client.close();
    await view.close();
  }
});

test("refresh failure retains listings and retry immediately recovers", async () => {
  const view = mount();
  let clock = 0;
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(
      new Response(JSON.stringify(fixtureRegistry()), {
        headers: { "content-type": "text/plain" },
      }),
    )
    .mockRejectedValueOnce(new Error("private token"))
    .mockResolvedValueOnce(
      new Response(JSON.stringify(fixtureRegistry(2)), {
        headers: { "content-type": "text/plain" },
      }),
    );
  const client = createRegistryClient(fetcher, () => clock);
  try {
    await act(async () => view.root.render(<ExtensionsCatalog client={client} />));
    clock += 30_000;
    await view.click("Refresh");
    expect(view.container.textContent).toContain("Example Tools");
    expect(view.container.textContent).toContain("Previously loaded listings remain available");
    expect(view.container.textContent).not.toContain("private token");
    await view.click("Retry");
    expect(view.container.textContent).not.toContain("Could not refresh");
    expect(client.getSnapshot().catalog?.revision).toBe(2);
  } finally {
    client.close();
    await view.close();
  }
});

test("initial failure is distinct from empty and source-opening failures allow retry", async () => {
  const view = mount();
  const fetcher = vi
    .fn()
    .mockRejectedValueOnce(new Error("private"))
    .mockResolvedValueOnce(
      new Response(JSON.stringify(fixtureRegistry()), {
        headers: { "content-type": "text/plain" },
      }),
    );
  const client = createRegistryClient(fetcher);
  try {
    await act(async () => view.root.render(<ExtensionsCatalog client={client} />));
    expect(view.container.textContent).toContain("Extension registry unavailable");
    expect(view.container.textContent).not.toContain("No community extensions listed yet");
    expect(view.container.textContent!.split("Extension registry unavailable")).toHaveLength(2);
    await view.click("Retry");
    await view.click("View details: Example Tools");
    vi.mocked(openExternalUrl).mockRejectedValueOnce(new Error("secret://private"));
    await view.click("View source");
    expect(view.container.textContent).toContain("Could not open the link. Try again.");
    expect(view.container.textContent).not.toContain("secret://private");
    await view.click("View source");
    expect(view.container.textContent).not.toContain("Could not open the link");
  } finally {
    client.close();
    await view.close();
  }
});

test("withdrawal removes an open detail instead of retaining its source action", async () => {
  const view = mount();
  let clock = 0;
  const withdrawn = fixtureRegistry(2);
  withdrawn.extensions[0].status = "withdrawn";
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(
      new Response(JSON.stringify(fixtureRegistry()), {
        headers: { "content-type": "text/plain" },
      }),
    )
    .mockResolvedValueOnce(
      new Response(JSON.stringify(withdrawn), { headers: { "content-type": "text/plain" } }),
    );
  const client = createRegistryClient(fetcher, () => clock);
  try {
    await act(async () => view.root.render(<ExtensionsCatalog client={client} />));
    await view.click("View details: Example Tools");
    clock += 30_000;
    await view.click("Refresh");
    expect(view.container.textContent).toContain("VSCodium IDE");
    expect(view.container.textContent).not.toContain("View source");
  } finally {
    client.close();
    await view.close();
  }
});

test("a changed document URL retires pending and completed link status", async () => {
  const view = mount();
  let finishOld!: () => void;
  vi.mocked(openExternalUrl).mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        finishOld = resolve;
      }),
  );
  try {
    await act(async () =>
      view.root.render(
        <RegistryLink
          label="Read license"
          url="https://github.com/example/tools/blob/old/LICENSE"
        />,
      ),
    );
    await view.click("Read license");
    expect(view.container.querySelector("button")?.disabled).toBe(true);
    await act(async () =>
      view.root.render(
        <RegistryLink
          label="Read license"
          url="https://github.com/example/tools/blob/new/LICENSE"
        />,
      ),
    );
    expect(view.container.querySelector("button")?.disabled).toBe(false);
    await act(async () => finishOld());
    expect(view.container.textContent).not.toContain("Opened in browser");
    await view.click("Read license");
    expect(openExternalUrl).toHaveBeenLastCalledWith(
      "https://github.com/example/tools/blob/new/LICENSE",
    );
    expect(view.container.textContent).toContain("Opened in browser");
    await act(async () =>
      view.root.render(
        <RegistryLink
          label="Read license"
          url="https://github.com/example/tools/blob/next/LICENSE"
        />,
      ),
    );
    expect(view.container.textContent).not.toContain("Opened in browser");
  } finally {
    await view.close();
  }
});

function installedPlugin(id: string, patch: Partial<PluginListItem> = {}): PluginListItem {
  return { id, path: `/plugins/${id}`, enabled: true, status: "running", ...patch };
}

test("each row and detail names the selected computer's install state and one next action", async () => {
  const view = mount();
  const client = createRegistryClient(async () => {
    throw new Error("offline");
  });
  hostPlugins.state = {
    kind: "ready",
    plugins: new Map([
      ["amble-teams", installedPlugin("amble-teams")],
      [
        "terminal-appearance",
        installedPlugin("terminal-appearance", { enabled: false, status: "disabled" }),
      ],
      ["research-marimo", installedPlugin("research-marimo", { status: "failed" })],
    ]),
  };
  try {
    await act(async () => view.root.render(<ExtensionsCatalog client={client} serverId="h1" />));
    const text = () => view.container.textContent ?? "";
    expect(text()).toContain("Installed · Enabled");
    expect(text()).toContain("Installed · Disabled");
    expect(text()).toContain("Installed · Failed to start");
    expect(text()).toContain("Not installed");
    await view.click("View details: Amble Teams");
    expect(text()).toContain("Installed and enabled on this computer");
    expect(text()).toContain("Manage in Plugins");
    expect(text()).toContain("Reload and logs are in Settings > Plugins");
    await view.click("Back to extensions");
    await view.click("View details: GitHub panel");
    expect(text()).toContain("Not installed");
    expect(text()).not.toContain("Manage in Plugins");
    expect(text()).toContain("Download not published");
    expect(openExternalUrl).not.toHaveBeenCalled();
  } finally {
    hostPlugins.state = { kind: "no-host" };
    client.close();
    await view.close();
  }
});

test("an unreadable computer makes no install claim and the catalogue stays usable", async () => {
  const view = mount();
  const client = createRegistryClient(async () => {
    throw new Error("offline");
  });
  hostPlugins.state = { kind: "offline" };
  try {
    await act(async () => view.root.render(<ExtensionsCatalog client={client} serverId="h1" />));
    const text = view.container.textContent ?? "";
    expect(text).toContain("This computer is offline, so installed extensions cannot be shown.");
    expect(text).not.toContain("Not installed");
    expect(text).not.toContain("Installed ·");
    expect(text).toContain("Amble Teams");
  } finally {
    hostPlugins.state = { kind: "no-host" };
    client.close();
    await view.close();
  }
});

test("the video editor lists only the agent operations its package declares", async () => {
  const view = mount();
  const client = createRegistryClient(async () => {
    throw new Error("offline");
  });
  try {
    await act(async () => view.root.render(<ExtensionsCatalog client={client} />));
    await view.click("View details: Video editor");
    const text = view.container.textContent ?? "";
    expect(text).toContain("What agents can do");
    for (const operation of builtExtensions.find((entry) => entry.id === "video-editor")!
      .agentOperations!)
      expect(text).toContain(operation.title);
    // Not bundled: it installs from its public repository when someone asks for it.
    expect(text).toContain("installs it from its public repository at a reviewed commit");
    // The catalogue ships a validated recording of the real extension, labelled as such.
    expect(text).toContain("Demo");
    expect(text).toContain("Recorded from Video editor");
    await view.click("Back to extensions");
    await view.click("View details: Amble Teams");
    expect(view.container.textContent).not.toContain("What agents can do");
  } finally {
    client.close();
    await view.close();
  }
});

test("a validated demo leads the detail and an invalid one falls back cleanly", async () => {
  const view = mount();
  const client = createRegistryClient(async () => {
    throw new Error("offline");
  });
  const entry = builtExtensions.find((candidate) => candidate.id === "video-editor") as {
    demo?: unknown;
  };
  entry.demo = {
    recordedVersion: "0.1.0",
    steps: [
      { image: "video-editor/import.png", caption: "Import footage.", alt: "Media bin" },
      { image: "video-editor/edit.png", caption: "Ask an agent to trim.", alt: "Timeline" },
    ],
  };
  try {
    await act(async () => view.root.render(<ExtensionsCatalog client={client} />));
    await view.click("View details: Video editor");
    const text = () => view.container.textContent ?? "";
    expect(text()).toContain("Demo");
    expect(text()).toContain("Recorded from Video editor 0.1.0. Viewing it installs nothing.");
    expect(text()).toContain("Step 1 of 2");
    await view.click("Next step");
    expect(text()).toContain("Ask an agent to trim.");
    await view.click("Back to extensions");
    entry.demo = { recordedVersion: "0.1.0", steps: [{ image: "https://evil.invalid/x.png" }] };
    await view.click("View details: Video editor");
    expect(text()).not.toContain("Recorded from");
    expect(text()).toContain("What agents can do");
  } finally {
    delete entry.demo;
    client.close();
    await view.close();
  }
});

test("wide containers keep the list beside the detail and offer no Back", async () => {
  const view = mount();
  const client = createRegistryClient(async () => {
    throw new Error("offline");
  });
  layout.width = 1100;
  try {
    await act(async () => view.root.render(<ExtensionsCatalog client={client} />));
    const text = () => view.container.textContent ?? "";
    expect(text()).toContain("Choose an extension to see how it works");
    await view.click("View details: Amble Teams");
    expect(view.container.querySelector('input[aria-label="Search extensions"]')).not.toBeNull();
    expect(text()).toContain("Requirements");
    expect(text()).not.toContain("Choose an extension to see how it works");
    expect(text()).not.toContain("Back to extensions");
    await view.click("View details: marimo Notebooks");
    expect(text()).toContain("reactive Python");
  } finally {
    layout.width = 0;
    client.close();
    await view.close();
  }
});

const entry = builtExtensions.find((item) => item.id === "craft-anything")!;
const base = "https://github.com/AmbleCode/amble-releases/releases/download/craft-anything-v0.1.0/";
const published = {
  url: `${base}craft-anything-0.1.0.zip`,
  sha256: "a".repeat(64),
  checksums: `${base}SHA256SUMS-craft-anything.txt`,
};
const notInstalled = { kind: "not-installed" } as const;

describe("one-click add-on install", () => {
  async function renderPanel(
    state: import("./use-addon-install").AddonInstallState,
    options: { supported: boolean; installed?: import("./installed-state").InstalledStatus },
  ) {
    const view = mount();
    const install = vi.fn();
    const installed = options.installed ?? notInstalled;
    addon.value = { supported: options.supported, state, install };
    await act(async () =>
      view.root.render(
        <ExtensionActionPanel
          entry={entry}
          download={published}
          installed={installed}
          serverId="host-1"
        />,
      ),
    );
    return { view, install };
  }

  test("an official plugin installs from the Plugins list, with no release archive", async () => {
    const view = mount();
    const install = vi.fn();
    addon.value = { supported: true, state: { kind: "idle" }, install };
    const official = builtExtensions.find((item) => item.id === "video-editor")!;
    await act(async () =>
      view.root.render(
        <ExtensionActionPanel
          entry={official}
          download={published}
          installed={notInstalled}
          serverId="host-1"
        />,
      ),
    );
    try {
      expect(view.container.textContent).toContain("public repository at a reviewed commit");
      expect(view.container.textContent).not.toContain("Download");
      expect(view.container.textContent).not.toContain("checksum");
      await view.click("Install and turn on");
      expect(install).toHaveBeenCalledTimes(1);
    } finally {
      await view.close();
    }
  });

  test("installs and turns on in one step, keeping the manual download", async () => {
    const { view, install } = await renderPanel({ kind: "idle" }, { supported: true });
    try {
      expect(view.container.textContent).toContain("Ready to install");
      expect(view.container.textContent).toContain("Amble downloads it from the official release");
      expect(view.container.textContent).toContain("Download ZIP only");
      expect(view.container.textContent).toContain("Verify checksum");
      expect(view.container.textContent).not.toContain("Download extension");
      await view.click("Install and turn on");
      expect(install).toHaveBeenCalledTimes(1);
    } finally {
      await view.close();
    }
  });

  test("keeps the manual download when the host cannot install or the state is unknown", async () => {
    for (const options of [
      { supported: false },
      { supported: true, installed: { kind: "unknown" } as const },
    ]) {
      const { view } = await renderPanel({ kind: "idle" }, options);
      try {
        expect(view.container.textContent).toContain("Available to download");
        expect(view.container.textContent).toContain("Download extension");
        expect(view.container.textContent).not.toContain("Install and turn on");
      } finally {
        await view.close();
      }
    }
  });

  test("shows progress without allowing a second install", async () => {
    const { view } = await renderPanel({ kind: "installing" }, { supported: true });
    try {
      expect(view.container.textContent).toContain("Installing…");
      const button = [...view.container.querySelectorAll("button")].find(
        (node) => node.getAttribute("aria-label") === "Install and turn on Amble Craft Anything",
      );
      expect(button?.disabled).toBe(true);
    } finally {
      await view.close();
    }
  });

  test("an installed add-on offers Deactivate then Remove, with no install or download", async () => {
    // A host always reports where a plugin is installed.
    const plugin = installedPlugin("video-editor");
    manager.value = { ...manager.value, supported: true, setEnabled: vi.fn(), remove: vi.fn() };
    const { view } = await renderPanel(
      { kind: "idle" },
      { supported: true, installed: { kind: "enabled", plugin } },
    );
    try {
      const labels = [...view.container.querySelectorAll("button")].map((b) => b.textContent);
      expect(labels).toEqual(["Deactivate", "Remove"]);
      await view.click("Deactivate");
      expect(manager.value.setEnabled).toHaveBeenCalledWith(false);
      await view.click("Remove");
      expect(manager.value.remove).toHaveBeenCalledTimes(1);
    } finally {
      manager.value = { ...manager.value, supported: false };
      await view.close();
    }
  });

  test("a turned-off add-on offers Activate", async () => {
    const plugin = installedPlugin("video-editor", { enabled: false, status: "disabled" });
    manager.value = { ...manager.value, supported: true, setEnabled: vi.fn(), remove: vi.fn() };
    const { view } = await renderPanel(
      { kind: "idle" },
      { supported: true, installed: { kind: "disabled", plugin } },
    );
    try {
      await view.click("Activate");
      expect(manager.value.setEnabled).toHaveBeenCalledWith(true);
    } finally {
      manager.value = { ...manager.value, supported: false };
      await view.close();
    }
  });

  test("reports the host's reason and offers another try", async () => {
    const message =
      "The downloaded add-on did not match its published checksum, so nothing was installed.";
    const { view, install } = await renderPanel({ kind: "failed", message }, { supported: true });
    try {
      expect(view.container.textContent).toContain(message);
      await view.click("Try again");
      expect(install).toHaveBeenCalledTimes(1);
    } finally {
      await view.close();
    }
  });
});

test("Curated lists catalogue entries and installed add-ons once, each with its controls", async () => {
  const view = mount();
  const client = createRegistryClient(async () => {
    throw new Error("offline");
  });
  const bundled = installedPlugin("bundled-notes", {
    name: "Bundled Notes",
    description: "Notes that ship with the app",
    category: "addon",
    kinds: ["interface"],
    error: "worker exited",
  });
  const editor = installedPlugin("video-editor", { category: "addon", kinds: ["tool"] });
  hostPlugins.state = {
    kind: "ready",
    plugins: new Map([
      [bundled.id, bundled],
      [editor.id, editor],
    ]),
  };
  const managed = {
    plugins: [bundled, editor],
    kindLabel: (plugin: PluginListItem) => (plugin.kinds?.[0] === "tool" ? "Tool" : "Interface"),
    errorFor: (plugin: PluginListItem) => plugin.error,
    renderControls: (plugin: PluginListItem) => (
      <button type="button" aria-label={`Enable ${plugin.id}`}>
        toggle
      </button>
    ),
  };
  try {
    await act(async () =>
      view.root.render(
        <ExtensionsCatalog
          client={client}
          serverId="h1"
          categories={["addon"]}
          managed={managed}
        />,
      ),
    );
    const text = () => view.container.textContent ?? "";
    const count = (needle: string) => text().split(needle).length - 1;
    // Synthesized row: name, description, state, error and controls; catalogue row keeps its own.
    expect(count("Bundled Notes")).toBe(1);
    expect(text()).toContain("Notes that ship with the app");
    expect(text()).toContain("worker exited");
    expect(count("View details: Bundled Notes")).toBe(0);
    expect(
      view.container.querySelector('[aria-label="View details: Bundled Notes"]'),
    ).not.toBeNull();
    expect(view.container.querySelector('[aria-label="Enable bundled-notes"]')).not.toBeNull();
    expect(view.container.querySelectorAll('[aria-label="Enable video-editor"]').length).toBe(1);
    expect(
      view.container.querySelectorAll('[aria-label="View details: Video editor"]').length,
    ).toBe(1);
    expect(text()).toContain("Installed · Enabled");
    // A catalogue add-on that is not installed keeps View details and has no controls.
    expect(
      view.container.querySelector('[aria-label="View details: Amble Design"]'),
    ).not.toBeNull();
    expect(view.container.querySelector('[aria-label="Enable amble-design"]')).toBeNull();
    // Search reaches the synthesized row by name.
    await view.search("bundled notes");
    expect(text()).toContain("Bundled Notes");
    expect(text()).not.toContain("Amble Design");
    await view.click("View details: Bundled Notes");
    expect(text()).toContain("Installed add-on");
  } finally {
    hostPlugins.state = { kind: "no-host" };
    client.close();
    await view.close();
  }
});
