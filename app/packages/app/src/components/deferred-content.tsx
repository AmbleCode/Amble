import { useCallback, useEffect, useState, type ComponentType, type ReactElement } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";

type LoadedState =
  | { kind: "loading" }
  | { kind: "ready"; Component: ComponentType }
  | { kind: "failed" };

const pending = new WeakMap<() => Promise<ComponentType>, Promise<ComponentType>>();
const arrived = new WeakMap<() => Promise<ComponentType>, ComponentType>();

function loadOnce(load: () => Promise<ComponentType>): Promise<ComponentType> {
  const cached = pending.get(load);
  if (cached) return cached;
  const next = load().then(
    (Component) => {
      arrived.set(load, Component);
      return Component;
    },
    (error: unknown) => {
      pending.delete(load);
      throw error;
    },
  );
  pending.set(load, next);
  return next;
}

/**
 * Fetches a chunk before anyone opens it, so the screen draws at once when they do.
 * A failure is left for the screen itself to report and retry.
 */
export function preloadDeferredContent(load: () => Promise<ComponentType>): Promise<void> {
  return loadOnce(load).then(
    () => undefined,
    () => undefined,
  );
}

function initialState(load: () => Promise<ComponentType>): LoadedState {
  const Component = arrived.get(load);
  return Component ? { kind: "ready", Component } : { kind: "loading" };
}

/**
 * Draws a screen or panel that arrives in its own chunk. A failed fetch names the
 * failure and offers Retry instead of leaving the surface blank. The promise is
 * shared so a second mount does not download the chunk twice.
 */
export function DeferredContent({
  load,
  testID,
}: {
  load: () => Promise<ComponentType>;
  testID?: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const [state, setState] = useState<LoadedState>(() => initialState(load));
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    void loadOnce(load).then(
      (Component) => {
        if (active) setState({ kind: "ready", Component });
        return undefined;
      },
      () => {
        if (active) setState({ kind: "failed" });
        return undefined;
      },
    );
    return () => {
      active = false;
    };
  }, [attempt, load]);

  const retry = useCallback(() => {
    setState({ kind: "loading" });
    setAttempt((value) => value + 1);
  }, []);

  if (state.kind === "ready") {
    const Component = state.Component;
    return <Component />;
  }
  if (state.kind === "failed") {
    return (
      <View style={styles.center} testID={testID ? `${testID}-error` : undefined}>
        <Text style={styles.message}>{t("common.errors.error")}</Text>
        <Button variant="secondary" onPress={retry} testID={testID ? `${testID}-retry` : undefined}>
          {t("common.actions.retry")}
        </Button>
      </View>
    );
  }
  return (
    <View style={styles.center} testID={testID ? `${testID}-loading` : undefined}>
      <Text style={styles.message}>{t("common.states.loading")}</Text>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: theme.spacing[3],
    padding: theme.spacing[6],
  },
  message: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    textAlign: "center",
  },
}));
