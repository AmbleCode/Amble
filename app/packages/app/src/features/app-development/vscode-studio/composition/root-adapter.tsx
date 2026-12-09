import { useEffect, useRef, useSyncExternalStore } from "react";
import { usePathname, useRouter, type Href } from "expo-router";
import { Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet } from "react-native-unistyles";
import { useStudioPresentation } from "./presentation";
export { StudioPresentationBoundary } from "./presentation";
import { useStudioComposition } from "./index";

/** Presentation/lifecycle composition alongside the ordinary Studio navigation. */
export function StudioRootAdapter() {
  const studio = useStudioComposition();
  const router = useRouter();
  const pathname = usePathname();
  const currentPath = useRef(pathname);
  currentPath.current = pathname;
  const pendingRoute = useRef<{ target: string; from: string } | null>(null);
  const presentation = useStudioPresentation();
  useEffect(() => {
    if (!presentation) return;
    return presentation.attachNavigator(
      (route) => {
        pendingRoute.current = { target: route, from: currentPath.current };
        try {
          router.replace(route as Href);
        } catch (error) {
          pendingRoute.current = null;
          throw error;
        }
      },
      () => currentPath.current,
    );
  }, [presentation, router]);
  useEffect(() => {
    // A recovery mount still observes ExpoRoot's safe route until replace
    // settles. Any actual path change also completes a redirect or user choice;
    // an unavailable saved route must not suspend route recording indefinitely.
    const pending = pendingRoute.current;
    if (pending && pathname === pending.from && pathname !== pending.target) return;
    pendingRoute.current = null;
    presentation?.runtime.recordRoute(pathname);
  }, [presentation, pathname]);
  return studio ? <StudioConnectionControls /> : null;
}
function StudioConnectionControls() {
  const studio = useStudioComposition()!;
  const error = useSyncExternalStore(studio.subscribeError, studio.getError, studio.getError);
  return (
    <View style={styles.row}>
      <Pressable
        onPress={studio.connect}
        accessibilityRole="button"
        accessibilityLabel="Connect Studio to an Amble host"
        style={styles.action}
      >
        <Text style={styles.label}>Connect to a host</Text>
      </Pressable>
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    padding: theme.spacing[2],
    backgroundColor: theme.colors.surface0,
  },
  action: { padding: theme.spacing[2], borderRadius: theme.borderRadius.md },
  label: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.foreground, flex: 1, fontSize: theme.fontSize.sm },
}));
