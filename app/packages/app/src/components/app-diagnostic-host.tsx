// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { AppDiagnosticSheet } from "@/components/app-diagnostic-sheet";
import { isElectronRuntime } from "@/desktop/host";
import { useAppDiagnosticStore } from "@/diagnostics/store";
import { resolveAppVersion } from "@/utils/app-version";
import { isDevelopmentBuild, isProfileBuild } from "@/constants/build-profile";
import {
  isTestTelemetryBuild,
  TestTelemetryDiagnostics,
} from "@/features/verification/test-telemetry";

export function AppDiagnosticHost() {
  const visible = useAppDiagnosticStore((state) => state.visible);
  const close = useAppDiagnosticStore((state) => state.close);
  const props = {
    visible,
    onClose: close,
    appVersion: resolveAppVersion(),
    isDesktopApp: isElectronRuntime(),
  };

  if (
    isTestTelemetryBuild({
      development: isDevelopmentBuild,
      profile: isProfileBuild,
      appVersion: props.appVersion,
    })
  ) {
    return (
      <TestTelemetryDiagnostics diagnosticsVisible={visible}>
        {(bindings) => <AppDiagnosticSheet {...props} {...bindings} />}
      </TestTelemetryDiagnostics>
    );
  }

  return <AppDiagnosticSheet {...props} />;
}
