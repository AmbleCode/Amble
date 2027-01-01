// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { RenderProfile } from "@/utils/render-profiler";
import { useCallback, useState, type ComponentProps } from "react";
import { ExpoRoot } from "expo-router";
import Head from "expo-router/head";
import { QueryClientProvider } from "@tanstack/react-query";
import { rootSafeAreaMetrics } from "@/entry/root-safe-area";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { queryClient } from "@/data/query-client";
import { I18nProvider } from "@/i18n/provider";
import { installRouteLeavePopStateGuard } from "@/navigation/route-leave-guard";
import { RootErrorBoundary } from "@/components/root-error-boundary";
import { ChatMediaViewerHost } from "@/features/file-previews/chat-media-viewer";
import { takeStudioBoot, type StudioBootWindow } from "@/features/app-development/vscode-studio";
import {
  createStudioComposition,
  StudioCompositionContext,
} from "@/features/app-development/vscode-studio/composition/index";
import { StudioPresentationBoundary } from "@/features/app-development/vscode-studio/composition/root-adapter/index";

import { KeyboardRoot } from "@/keyboard";
import { hydrateLastWorkspaceSelection } from "@/stores/navigation-active-workspace-store";

// Startup routing waits for the remembered workspace; start reading it before the first render.
void hydrateLastWorkspaceSelection();

const studioBoot =
  typeof window === "undefined" ? null : takeStudioBoot(window as Window & StudioBootWindow);
const studio = studioBoot ? createStudioComposition(studioBoot) : null;

// Keep Expo's platform filtering, route root, and lazy import configuration.
const { ctx: context } = require("expo-router/_ctx") as {
  ctx: ComponentProps<typeof ExpoRoot>["context"];
};

export function RootApp() {
  return (
    <RenderProfile id="App">
      <StudioCompositionContext.Provider value={studio}>
        <StudioPresentationBoundary>
          <KeyboardRoot>
            <RootRouter context={context} />
          </KeyboardRoot>
        </StudioPresentationBoundary>
      </StudioCompositionContext.Provider>
    </RenderProfile>
  );
}

export function RootRouter({ context: routes }: Pick<ComponentProps<typeof ExpoRoot>, "context">) {
  // Attach the web popstate guard before ExpoRoot's effect registers its history listener.
  useState(() => {
    installRouteLeavePopStateGuard();
    return true;
  });
  const [generation, setGeneration] = useState(0);
  const reload = useCallback(() => setGeneration((value) => value + 1), []);

  return (
    <QueryClientProvider client={queryClient}>
      <I18nProvider>
        <SafeAreaProvider initialMetrics={rootSafeAreaMetrics()}>
          <RootErrorBoundary key={generation} onReload={reload}>
            <Head.Provider>
              {/* Recreate the router at a safe destination before a failed route can mount. */}
              <ExpoRoot
                context={routes}
                location={generation === 0 ? studio?.boot.initial.route : "/new"}
              />
            </Head.Provider>
          </RootErrorBoundary>
          {/* Chat media opened from a link is a global overlay; it draws nothing until opened. */}
          <ChatMediaViewerHost />
        </SafeAreaProvider>
      </I18nProvider>
    </QueryClientProvider>
  );
}
