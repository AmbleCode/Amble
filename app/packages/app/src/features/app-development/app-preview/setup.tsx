import { useCallback, useState, type Dispatch, type SetStateAction } from "react";
import { useMutation } from "@tanstack/react-query";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { useIsCompactFormFactor } from "@/constants/layout";
import { configToDraft, type ProjectScriptDraft } from "@/utils/project-config-form";
import { inspectPreviewPlan } from "./setup-plan";

interface PreviewSetupProps {
  client: Pick<DaemonClient, "readProjectPreviewPlan">;
  repoRoot: string;
  disabled: boolean;
  onApply(scripts: ProjectScriptDraft[]): void;
}

/** Project settings' preview setup: offered while the project has no scripts, and only fills them. */
export function ProjectPreviewSetup<Draft extends { scripts: ProjectScriptDraft[] }>({
  draft,
  setDraft,
  ...props
}: Omit<PreviewSetupProps, "onApply"> & {
  draft: Draft;
  setDraft: Dispatch<SetStateAction<Draft>>;
}) {
  const apply = useCallback(
    (scripts: ProjectScriptDraft[]) =>
      setDraft((current) => (current.scripts.length === 0 ? { ...current, scripts } : current)),
    [setDraft],
  );
  return draft.scripts.length === 0 ? <PreviewSetup {...props} onApply={apply} /> : null;
}

/** Proposals are drafts only; the owning settings form performs its revision-checked save. */
export function PreviewSetup({ client, repoRoot, disabled, onApply }: PreviewSetupProps) {
  const [port, setPort] = useState("5173");
  const compact = useIsCompactFormFactor();
  const size = compact ? "md" : "sm";
  const proposal = useMutation({
    mutationFn: () => inspectPreviewPlan(client, repoRoot, Number(port)),
  });
  const plan = proposal.data;
  const changePort = useCallback(
    (value: string) => {
      setPort(value);
      proposal.reset();
    },
    [proposal],
  );
  const detect = useCallback(() => proposal.mutate(), [proposal]);
  const apply = useCallback(() => {
    if (plan?.status === "ready") onApply(configToDraft({ scripts: plan.scripts }).scripts);
  }, [plan, onApply]);
  return (
    <SettingsSection
      title="App start scripts"
      info="Detect the project's frontend and backend workflow. Review the commands and ports, add them to the draft, then save."
      testID="preview-setup"
    >
      <Field label="Preview port">
        <FormTextInput
          initialValue="5173"
          accessibilityLabel="Preview port"
          testID="preview-port"
          size={size}
          editable={!proposal.isPending && !disabled}
          keyboardType="number-pad"
          onChangeText={changePort}
        />
      </Field>
      <Button
        variant="outline"
        size={size}
        testID="preview-detect"
        disabled={disabled || proposal.isPending}
        loading={proposal.isPending}
        onPress={detect}
      >
        {proposal.isPending ? "Inspecting..." : "Detect preview"}
      </Button>
      {proposal.error ? (
        <Alert
          variant="error"
          title="Unable to plan preview"
          description={proposal.error.message}
          testID="preview-error"
        />
      ) : null}
      {plan?.status === "manual" ? (
        <Alert
          variant="warning"
          title="Review launch configuration"
          description={plan.reason}
          testID="preview-manual"
        />
      ) : null}
      {plan?.status === "ready" ? (
        <Alert
          variant="info"
          title="App start script proposal"
          description={Object.entries(plan.scripts)
            .map(([name, script]) => `${name}: ${script.command}`)
            .join("\n")}
          testID="preview-proposal"
        >
          <Button
            variant="outline"
            size={size}
            testID="preview-apply"
            disabled={disabled || proposal.isPending}
            onPress={apply}
          >
            Add to draft
          </Button>
        </Alert>
      ) : null}
    </SettingsSection>
  );
}
