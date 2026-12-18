// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { ProjectSuggestionsController } from "@/project-suggestions";
import type { OnboardingStepId } from "../model";
import type { OrchestrationSetupController } from "../orchestration-setup";
import type { PluginsSetupController } from "@/features/plugin-inventory/complimentary-plugins";
import type { DeviceNameSetupController } from "../device-name-setup";
import { AppearanceStep } from "./appearance-step";
import { DeviceNameStep } from "./device-name-step";
import { OrchestrationStep } from "./orchestration-step";
import { PluginsStep } from "@/features/plugin-inventory/complimentary-plugins";
import { PhoneStep } from "./phone-step";
import { ProjectsStep } from "./projects-step";
import { ProvidersStep } from "./providers-step";

export function OnboardingStepContent({
  step,
  serverId,
  projectSuggestions,
  orchestration,
  plugins,
  deviceName,
  onSaveDeviceName,
  onKeepDeviceName,
}: {
  step: OnboardingStepId;
  serverId: string;
  projectSuggestions: ProjectSuggestionsController;
  orchestration: OrchestrationSetupController;
  plugins: PluginsSetupController;
  deviceName: DeviceNameSetupController;
  onSaveDeviceName: () => void;
  onKeepDeviceName?: () => void;
}) {
  switch (step) {
    case "appearance":
      return <AppearanceStep />;
    case "device":
      return (
        <DeviceNameStep
          serverId={serverId}
          setup={deviceName}
          onSubmit={onSaveDeviceName}
          onKeep={onKeepDeviceName}
        />
      );
    case "providers":
      return <ProvidersStep serverId={serverId} />;
    case "projects":
      return <ProjectsStep serverId={serverId} suggestions={projectSuggestions} />;
    case "orchestration":
      return <OrchestrationStep setup={orchestration} />;
    case "plugins":
      return <PluginsStep setup={plugins} />;
    case "phone":
      return <PhoneStep serverId={serverId} />;
  }
}
