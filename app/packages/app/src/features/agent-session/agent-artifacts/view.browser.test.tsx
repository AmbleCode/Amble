import React, { act } from "react";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AttachmentMetadata } from "@/attachments/types";
import { projectAgentArtifacts } from "./projection";
import { collectLinkedArtifacts } from "./sources";
import { AgentArtifactsList } from "./view";

vi.mock("@/components/attachment-lightbox", () => ({
  AttachmentLightbox: ({
    source,
  }: {
    source: { metadata?: { id?: string }; uri?: string } | null;
  }) =>
    source ? <div data-testid="lightbox">{source.metadata?.id ?? source.uri ?? ""}</div> : null,
}));
vi.mock("@/components/attachment-pill", () => ({
  AttachmentThumbnail: ({ metadata }: { metadata: { id: string } }) => (
    <div data-testid={`thumb-${metadata.id}`} />
  ),
}));
vi.mock("./upload-viewer", () => ({
  AgentArtifactUploadSheet: ({
    artifact,
  }: {
    artifact: { label: string; path: string; cwd?: string };
  }) => (
    <div data-testid="upload-sheet" data-path={artifact.path} data-cwd={artifact.cwd}>
      {artifact.label}
    </div>
  ),
}));
vi.mock("./use-upload-preview", () => ({
  useUploadPreview: ({ artifact }: { artifact: { mimeType: string } }) =>
    artifact.mimeType.startsWith("image/")
      ? { status: "ready", source: { kind: "uri", uri: "blob:artifact-preview" } }
      : { status: "idle" },
}));

const SERVER_ID = "server";

const metadata: AttachmentMetadata = {
  id: "shot-1",
  mimeType: "image/png",
  storageType: "desktop-file",
  storageKey: "/tmp/app-screenshot.png",
  fileName: "app-screenshot.png",
  byteSize: 1024,
  createdAt: 1_700_000_000_000,
};

interface Mounted {
  root: Root;
  container: HTMLDivElement;
}

const mounted: Mounted[] = [];

function mount(node: React.ReactNode): HTMLDivElement {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRegistriesRoot(container);
  act(() => root.render(node));
  mounted.push({ root, container });
  return container;
}

function screenshotList(): HTMLDivElement {
  return mount(
    <AgentArtifactsList
      serverId={SERVER_ID}
      buckets={projectAgentArtifacts({
        screenshots: [{ id: "shot-1", label: "app-screenshot.png", metadata }],
      })}
    />,
  );
}

// App sources compile against the classic JSX runtime, which expects React on the global.
beforeEach(() => vi.stubGlobal("React", React));

afterEach(() => {
  for (const entry of mounted.splice(0)) {
    act(() => entry.root.unmount());
    entry.container.remove();
  }
});

describe("agent artifacts layout", () => {
  it("lists generated images, PDF and Word documents and opens their host file target", () => {
    const container = mount(
      <AgentArtifactsList
        serverId={SERVER_ID}
        buckets={projectAgentArtifacts(
          collectLinkedArtifacts(
            [
              {
                kind: "assistant_message",
                id: "reply",
                timestamp: new Date(0),
                text: "![chart](output/chart.png)\n[PDF](output/report.pdf)\n[Word](output/report.docx)\n[Code](src/app.tsx)\n[Config](package.json)\n[Readme](README.md)\n[Page](index.html)",
              },
            ],
            "/repo",
          ),
        )}
      />,
    );
    expect(container.textContent).toContain("Created by agent");
    // A link to a working file is not a claim the agent made it, so only the document
    // formats come from the reply.
    for (const name of ["app.tsx", "package.json", "index.html"]) {
      expect(container.textContent).not.toContain(name);
    }
    // Markdown is a deliverable, so linking it lists it.
    expect(container.textContent).toContain("README.md");
    const chart = container.querySelector('[aria-label="Open Created by agent chart.png"]');
    expect(chart?.querySelector("img")?.getAttribute("src")).toBe("blob:artifact-preview");
    for (const name of ["report.pdf", "report.docx"]) {
      const tile = container.querySelector(`[aria-label="Open Created by agent ${name}"]`);
      if (!(tile instanceof HTMLElement)) throw new Error(`Missing artifact ${name}`);
      expect(tile.querySelector('[data-testid^="agent-artifact-placeholder-"]')).not.toBeNull();
    }
    for (const name of ["chart.png", "report.pdf", "report.docx"]) {
      const row = container.querySelector(`[aria-label="Open Created by agent ${name}"]`);
      if (!(row instanceof HTMLElement)) throw new Error(`Missing artifact ${name}`);
      act(() => row.click());
      const sheet = container.querySelector('[data-testid="upload-sheet"]');
      expect(sheet?.textContent).toBe(name);
      expect(sheet?.getAttribute("data-cwd")).toBe("/repo");
      expect(sheet?.getAttribute("data-path")).toBe(`output/${name}`);
    }
  });

  it("separates a written tracker document from the source files it was written beside", () => {
    const container = mount(
      <AgentArtifactsList
        serverId={SERVER_ID}
        buckets={projectAgentArtifacts(
          collectLinkedArtifacts(
            [
              {
                kind: "tool_call",
                id: "write-doc",
                timestamp: new Date(0),
                payload: {
                  source: "agent",
                  data: {
                    provider: "opencode",
                    callId: "call-1",
                    name: "write",
                    status: "completed",
                    error: null,
                    detail: { type: "write", filePath: "docs/tracker.md" },
                  },
                },
              },
              {
                kind: "tool_call",
                id: "write-code",
                timestamp: new Date(0),
                payload: {
                  source: "agent",
                  data: {
                    provider: "opencode",
                    callId: "call-2",
                    name: "write",
                    status: "completed",
                    error: null,
                    detail: { type: "write", filePath: "src/tracker.ts" },
                  },
                },
              },
            ],
            "/repo",
          ),
        )}
      />,
    );

    expect(container.querySelector('[data-testid="agent-artifacts-generated"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="agent-artifacts-working"]')).not.toBeNull();
    const deliverable = container.querySelector('[aria-label="Open Created by agent tracker.md"]');
    expect(deliverable).not.toBeNull();
    expect(container.querySelector('[aria-label="Open Working files tracker.ts"]')).not.toBeNull();
    // The working file is still openable through the same workspace file target.
    const working = container.querySelector('[aria-label="Open Working files tracker.ts"]');
    if (!(working instanceof HTMLElement)) throw new Error("Missing working artifact");
    act(() => working.click());
    const sheet = container.querySelector('[data-testid="upload-sheet"]');
    expect(sheet?.textContent).toBe("tracker.ts");
    expect(sheet?.getAttribute("data-cwd")).toBe("/repo");
  });

  it("renders a screenshot preview with its name and no repeated title", () => {
    const container = screenshotList();

    expect(container.textContent).not.toContain("Agent artifacts");
    expect(container.querySelector('[data-testid="thumb-shot-1"]')).not.toBeNull();
    expect(container.textContent).toContain("app-screenshot.png");
  });

  it("renders a replayed inline screenshot from its data URI", () => {
    const container = mount(
      <AgentArtifactsList
        serverId={SERVER_ID}
        buckets={projectAgentArtifacts({
          screenshots: [
            {
              id: "inline-1",
              label: "Screenshot",
              dataUri: "data:image/png;base64,iVBORw0KGgo=",
            },
          ],
        })}
      />,
    );

    const tile = container.querySelector('[aria-label="Open Screenshots Screenshot"]');
    expect(tile?.querySelector("img")?.getAttribute("src")).toBe(
      "data:image/png;base64,iVBORw0KGgo=",
    );
  });

  it("opens the lightbox from the screenshot preview tile", () => {
    const container = screenshotList();
    const tile = container.querySelector('[aria-label="Open Screenshots app-screenshot.png"]');
    if (!(tile instanceof HTMLElement)) {
      throw new Error("screenshot tile did not render");
    }

    act(() => tile.click());

    expect(container.querySelector('[data-testid="lightbox"]')?.textContent).toBe("shot-1");
  });
});
