// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { ReactNode } from "react";
import { Text } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { captureClientError } from "@/features/diagnostics/client-errors";
import { recordDeviceError } from "@/features/diagnostics/error-history/record";
import { RenderErrorBoundary } from "@/components/render-error-boundary";

interface SurfaceErrorBoundaryProps {
  children: ReactNode;
  installation: object;
  resetKey?: unknown;
  Surface: unknown;
  renderError?(error: string): ReactNode;
}

export function SurfaceErrorBoundary({
  children,
  installation,
  resetKey,
  Surface,
  renderError,
}: SurfaceErrorBoundaryProps) {
  return (
    <RenderErrorBoundary
      resetKeys={[installation, resetKey, Surface]}
      onError={warnSurfaceRenderFailed}
      renderError={renderError ?? renderPluginFailed}
    >
      {children}
    </RenderErrorBoundary>
  );
}

function renderPluginFailed(error: string) {
  return <Text style={styles.errorText}>Plugin failed: {error}</Text>;
}

function warnSurfaceRenderFailed(error: unknown, componentStack: string | null | undefined): void {
  console.warn("[Plugins] Surface render failed", error, componentStack);
  captureClientError({
    source: "plugin",
    error: error instanceof Error ? error : new Error(String(error)),
    stack: componentStack ?? null,
    code: "CLIENT_PLUGIN_SURFACE_FAILED",
  });
  recordDeviceError({ code: "CLIENT_PLUGIN_SURFACE_FAILED" });
}

const styles = StyleSheet.create((theme) => ({
  errorText: {
    color: theme.colors.statusDanger,
    padding: theme.spacing[4],
  },
}));
