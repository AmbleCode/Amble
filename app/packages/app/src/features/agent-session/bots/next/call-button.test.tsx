// @vitest-environment jsdom
// The Call button opened a Bot chat into a crash when its toast hook was imported from a module
// that does not export it. No toast module is mocked here, so the real imports have to resolve.
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BotCallButton } from "./call-button";

vi.mock("react-native", () => ({
  View: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("react-native-unistyles", () => ({ StyleSheet: { create: () => ({ group: {} }) } }));
vi.mock("lucide-react-native", () => ({ Phone: () => null, PhoneOff: () => null }));
// The host's UI, so that importing the toast provider's module loads and only its exports matter.
vi.mock("@/components/toast-host", () => ({ ToastViewport: () => null, useToastHost: vi.fn() }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/components/adaptive-modal-sheet", () => ({ AdaptiveModalSheet: () => null }));
vi.mock("@/components/ui/button", () => ({
  Button: ({ testID }: { testID: string }) => <button data-testid={testID} type="button" />,
}));
vi.mock("../call-panel", () => ({ BotsCallPanel: () => null }));
vi.mock("../kit/components/icon", () => ({ buttonGlyph: () => () => null }));
vi.mock("../kit/strings", () => ({ useBotsStrings: () => ({ t: (key: string) => key }) }));
vi.mock("@/contexts/voice-context", () => ({ useVoiceOptional: () => null }));
vi.mock("@/features/voice/reply-speech", () => ({ liveCallVoiceFor: () => ({}) }));
vi.mock("@/features/safety/third-party-ai-consent", () => ({
  useThirdPartyAiAllowed: () => true,
}));
vi.mock("@/stores/session-store", () => ({ useSessionStore: () => undefined }));
vi.mock("@/utils/server-info-capabilities", () => ({
  resolveVoiceUnavailableMessage: () => null,
}));

afterEach(cleanup);

describe("the Bot Call button", () => {
  it("renders with the app's real toast hook, with or without a toast host", () => {
    render(
      <BotCallButton
        dot={{ id: "writer", name: "Writer", instructions: "", spaceId: null }}
        serverId="host"
        agentId="agent-1"
        testID="call"
      />,
    );
    expect(screen.getByTestId("call")).toBeTruthy();
  });
});
