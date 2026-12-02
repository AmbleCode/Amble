// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { Bot } from "lucide-react-native";
import { SvgXml } from "react-native-svg";
import { describe, expect, it } from "vitest";
import { AmbleLogo } from "@/features/navigation/branding/logo";
import { ClaudeIcon } from "@/components/icons/claude-icon";
import { CodexIcon } from "@/components/icons/codex-icon";
import { CopilotIcon } from "@/components/icons/copilot-icon";
import { OmpIcon } from "@/components/icons/omp-icon";
import { OpenCodeIcon } from "@/components/icons/opencode-icon";
import { PiIcon } from "@/components/icons/pi-icon";
import { VercelMarkIcon } from "@/components/icons/web-provider-icons";
import { replaceProviderSnapshotIcons } from "@/data/provider-icons";
import { getProviderIcon, type ProviderIconComponent } from "./provider-icons";

function renderIcon(Component: ProviderIconComponent) {
  if (typeof Component !== "function") throw new Error("Expected a function component");
  return (Component as (props: { size: number; color: string }) => unknown)({
    size: 18,
    color: "#123456",
  });
}

describe("getProviderIcon", () => {
  it.each(["devin", "hermes", "kiro", "antigravity"])(
    "#7087: %s has a provider mark before a host snapshot arrives",
    (provider) => {
      const Icon = getProviderIcon(provider);
      expect(Icon).not.toBe(Bot);
      expect(typeof Icon).toBe("function");
    },
  );
  it("keeps distinct built-in marks for the agent account rows", () => {
    expect(getProviderIcon("claude")).toBe(ClaudeIcon);
    expect(getProviderIcon("codex")).toBe(CodexIcon);
    expect(getProviderIcon("copilot")).toBe(CopilotIcon);
    expect(getProviderIcon("opencode")).toBe(OpenCodeIcon);
    expect(getProviderIcon("pi")).toBe(PiIcon);
    expect(getProviderIcon("omp")).toBe(OmpIcon);
  });

  it("renders registered snapshot SVG metadata with the requested size and color", () => {
    const svg = '<svg viewBox="0 0 24 24"><path d="M4 4h16v16H4z" /></svg>';
    replaceProviderSnapshotIcons("server-1", [{ provider: "rendered-provider", iconSvg: svg }]);

    const rendered = renderIcon(getProviderIcon("rendered-provider", "server-1"));

    expect(rendered).toMatchObject({
      type: SvgXml,
      props: { xml: svg, width: 18, height: 18, color: "#123456" },
    });
  });

  it("uses the normal Bot fallback without snapshot SVG metadata", () => {
    replaceProviderSnapshotIcons("server-1", [{ provider: "plain-provider" }]);

    expect(getProviderIcon("plain-provider", "server-1")).toBe(Bot);
  });

  it("uses the Vercel mark for the Vercel AI Gateway key source", () => {
    expect(getProviderIcon("vercel-ai-gateway")).toBe(VercelMarkIcon);
  });

  it("uses the Amble brand mark for the managed amble-ai provider", () => {
    // The managed provider is first-party, so it shows the Amble symbol rather
    // than the generic agent glyph.
    expect(getProviderIcon("amble-ai", "server-1")).toBe(AmbleLogo);
  });
});
