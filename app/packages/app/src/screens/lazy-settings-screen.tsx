import { useCallback, type ComponentType } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { RenderErrorBoundary } from "@/components/render-error-boundary";
import { RenderErrorFallback } from "@/components/render-error-fallback";
import { Button } from "@/components/ui/button";
import { returnFromSettings } from "@/navigation/settings-navigation";
import { useSettingsContentPresented } from "@/navigation/settings-presentation";
import { createLazyPanel } from "@/panels/lazy-panel";
import { PanelLoading } from "@/panels/panel-loading";
import SettingsScreen, { type SettingsScreenProps } from "@/screens/settings-screen";

export type LazySettingsScreenProps = Pick<SettingsScreenProps, "view" | "openAddHostIntent">;

export type LoadSettingsScreen = () => Promise<ComponentType<SettingsScreenProps>>;

function logSettingsRenderError(error: unknown, componentStack: string | null | undefined): void {
  console.error("[Settings] Render failed", error, componentStack);
}

function handleSettingsRenderErrorBack(): void {
  // Exit Settings rather than navigating to a Settings parent or drawer that reveals the same failure.
  returnFromSettings({ kind: "root" });
}

function SettingsRenderError({ error, onRetry }: { error: string; onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <RenderErrorFallback
      title={t("settings.loadFailed")}
      error={error}
      onRetry={onRetry}
      style={styles.renderError}
      testID="settings-render-error"
      retryTestID="settings-render-error-retry"
    >
      <Button
        variant="ghost"
        size="sm"
        onPress={handleSettingsRenderErrorBack}
        testID="settings-render-error-back"
      >
        {t("settings.backToWorkspace")}
      </Button>
    </RenderErrorFallback>
  );
}

/**
 * Mounts Settings navigation presentation & back-guard hooks eagerly around the screen + error
 * boundary so compact root transitions, Android Back, and retry recovery stay intact.
 *
 * The screen is the Settings shell and defers its section bodies itself, so it is not split again:
 * a second split would show a spinner in place of the sidebar on the first visit. `loadScreen`
 * stands in for a screen that loads on demand.
 */
export function createLazySettingsScreen(loadScreen?: LoadSettingsScreen) {
  const LazySettingsBody = loadScreen
    ? createLazyPanel<SettingsScreenProps>(
        loadScreen,
        <PanelLoading testID="settings-screen-loading" />,
      )
    : SettingsScreen;

  return function LazySettingsScreen(props: LazySettingsScreenProps) {
    // Register native transition listeners + Android Back guard immediately when the route
    // mounts; only the layout callback stays inside SettingsScreen / SettingsRenderError so the
    // compact web drawer waits until real content (or Retry) mounts instead of revealing a spinner.
    const onContentLayout = useSettingsContentPresented(props.view.kind === "root");
    const renderError = useCallback(
      (error: string, retry: () => void) => (
        <View style={styles.container} onLayout={onContentLayout}>
          <SettingsRenderError error={error} onRetry={retry} />
        </View>
      ),
      [onContentLayout],
    );
    return (
      <View style={styles.container}>
        <RenderErrorBoundary
          resetKeys={[JSON.stringify(props.view)]}
          onError={logSettingsRenderError}
          renderError={renderError}
        >
          <LazySettingsBody
            view={props.view}
            openAddHostIntent={props.openAddHostIntent}
            onContentLayout={onContentLayout}
          />
        </RenderErrorBoundary>
      </View>
    );
  };
}

export const LazySettingsScreen = createLazySettingsScreen();

const styles = StyleSheet.create((theme) => ({
  container: {
    flex: 1,
    backgroundColor: theme.colors.surface0,
  },
  renderError: {
    flex: 1,
    padding: theme.spacing[4],
    justifyContent: "center",
  },
}));
