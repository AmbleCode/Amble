import { useCallback, useMemo } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { SettingsCard, SettingsRow, SettingsSection } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SelectField } from "@/components/ui/select-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useIsCompactFormFactor } from "@/constants/layout";
import { settingsStyles } from "@/styles/settings";
import { confirmDialog } from "@/utils/confirm-dialog";
import { cloudDraftErrors, type CloudCreateDraft, type CloudDraftErrors } from "./draft";
import {
  cloudCreateDisabledReason,
  formatCloudMoney,
  type CloudComputersModel,
  type CloudComputersState,
} from "./model";

const sources = [
  { value: "empty" as const, label: "New project" },
  { value: "git" as const, label: "Import project" },
];

type DraftTextKey = "name" | "projectId" | "repositoryUrl" | "repositoryRef" | "storageGiB";

function createFormErrors(state: CloudComputersState, minStorageGiB: number): CloudDraftErrors {
  if (!state.showValidation) return {};
  return cloudDraftErrors(state.draft, state.catalog?.maxStorageGiB ?? 0, minStorageGiB);
}

function CloudDraftTextField({
  field,
  label,
  placeholder,
  model,
  state,
  errors,
  disabled,
  size,
  minStorageGiB,
}: {
  field: DraftTextKey;
  label: string;
  placeholder: string;
  model: CloudComputersModel;
  state: CloudComputersState;
  errors: CloudDraftErrors;
  disabled: boolean;
  size: "md" | "sm";
  minStorageGiB: number;
}) {
  const edit = useCallback((value: string) => model.edit(field, value), [model, field]);
  return (
    <Field
      label={label}
      error={errors[field]}
      hint={
        field === "storageGiB" && state.catalog
          ? `Choose ${minStorageGiB} to ${state.catalog.maxStorageGiB} GiB. Storage remains billable while stopped.`
          : undefined
      }
    >
      <FormTextInput
        initialValue={state.draft[field]}
        onChangeText={edit}
        editable={!disabled}
        accessibilityLabel={label}
        testID={`cloud-create-${field}`}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder={placeholder}
        size={size}
      />
    </Field>
  );
}

function CloudEnvironmentField({
  field,
  label,
  hint,
  testID,
  model,
  state,
  errors,
  disabled,
  size,
}: {
  field: "variablesText" | "secretsText" | "additionalRepositoriesText" | "setupScript";
  label: string;
  hint: string;
  testID: string;
  model: CloudComputersModel;
  state: CloudComputersState;
  errors: CloudDraftErrors;
  disabled: boolean;
  size: "md" | "sm";
}) {
  const edit = useCallback((value: string) => model.edit(field, value), [model, field]);
  return (
    <Field label={label} hint={hint} error={errors[field]}>
      <FormTextInput
        initialValue={state.draft[field]}
        onChangeText={edit}
        editable={!disabled}
        accessibilityLabel={label}
        testID={testID}
        autoCapitalize="none"
        autoCorrect={false}
        multiline
        numberOfLines={5}
        size={size}
        style={styles.environmentInput}
      />
    </Field>
  );
}

function CloudEnvironmentPicker({
  model,
  state,
  disabled,
  size,
}: {
  model: CloudComputersModel;
  state: CloudComputersState;
  disabled: boolean;
  size: "md" | "sm";
}) {
  const options = useMemo(
    () => [
      {
        id: "custom",
        value: "custom",
        label: "Custom setup",
        description: "Choose a project and variables below",
      },
      ...state.environments.map((environment) => ({
        id: environment.id,
        value: environment.id,
        label: environment.name,
        description: `${environment.region} · ${environment.repositoryUrl ?? "Empty project"}${environment.additionalRepositoryCount ? ` +${environment.additionalRepositoryCount}` : ""} · ${environment.variableCount} variables · ${environment.secretCount} secrets`,
      })),
    ],
    [state.environments],
  );
  const selected = useMemo(() => {
    if (!state.draft.environmentId) return { id: "custom", label: "Custom setup" };
    const environment = state.environments.find((item) => item.id === state.draft.environmentId);
    return { id: state.draft.environmentId, label: environment?.name ?? "Saved environment" };
  }, [state.draft.environmentId, state.environments]);
  const edit = useCallback(
    (value: string) => {
      if (value === "custom") {
        model.edit("environmentId", null);
        return;
      }
      const environment = state.environments.find((item) => item.id === value);
      if (!environment) return;
      model.edit("environmentId", environment.id);
      model.edit("region", { id: environment.region, label: environment.region });
    },
    [model, state.environments],
  );
  return (
    <SelectField
      label="Saved environment"
      size={size}
      value={state.draft.environmentId ?? "custom"}
      selectedDisplay={selected}
      options={options}
      onChange={edit}
      disabled={disabled}
      placeholder="Custom setup"
      emptyText="No environments saved"
      triggerTestID="cloud-create-environment"
    />
  );
}

export function CloudCreateForm({
  model,
  state,
}: {
  model: CloudComputersModel;
  state: CloudComputersState;
}) {
  const size: "md" | "sm" = useIsCompactFormFactor() ? "md" : "sm";
  const minStorageGiB = state.catalog?.minStorageGiB ?? 1;
  const errors = createFormErrors(state, minStorageGiB);
  const disabled = !!state.busy || !!state.unknown;
  const reason = cloudCreateDisabledReason(state);
  const reviewCreate = useCallback(async () => {
    await model.withReview(async () => {
      const review = model.reviewCreate();
      if (!review) return;
      if (
        await confirmDialog({
          title: "Create cloud computer?",
          message: review.summary,
          confirmLabel: "Create cloud computer",
          cancelLabel: "Keep editing",
        })
      )
        await model.create(review);
    });
  }, [model]);
  const handleReview = useCallback(() => {
    void reviewCreate();
  }, [reviewCreate]);
  const close = useCallback(() => model.setCreateOpen(false), [model]);
  const editSource = useCallback(
    (value: CloudCreateDraft["source"]) => model.edit("source", value),
    [model],
  );
  const editRegion = useCallback(
    (id: string, display: { label: string }) => model.edit("region", { id, label: display.label }),
    [model],
  );
  const editSize = useCallback(
    (id: string, display: { label: string }) => model.edit("size", { id, label: display.label }),
    [model],
  );
  const sourceOptions = useMemo(
    () => sources.map((option) => Object.assign({}, option, { disabled })),
    [disabled],
  );
  const regionOptions = useMemo(
    () => (state.catalog?.regions ?? []).map((item) => Object.assign({}, item, { value: item.id })),
    [state.catalog?.regions],
  );
  const textProps = { model, state, errors, disabled, size, minStorageGiB };
  return (
    <SettingsSection title="New cloud computer">
      <SettingsCard>
        <SettingsRow
          label="Environment"
          hint="Reuse a saved environment's repository, region, variables and sealed secrets. Custom project fields below are ignored while an environment is selected."
          layout="stacked"
        >
          <View style={styles.form}>
            <CloudEnvironmentPicker model={model} state={state} disabled={disabled} size={size} />
          </View>
        </SettingsRow>
        <SettingsRow label="Project" layout="stacked">
          <View style={styles.form}>
            <SegmentedControl
              options={sourceOptions}
              value={state.draft.source}
              onValueChange={editSource}
              size={size}
            />
            <CloudDraftTextField
              {...textProps}
              field="name"
              label="Computer name"
              placeholder="My cloud computer"
            />
            <CloudDraftTextField
              {...textProps}
              field="projectId"
              label="Project identifier"
              placeholder="my-project"
            />
            <View style={state.draft.source === "git" ? undefined : styles.hidden}>
              <View style={styles.form}>
                <CloudDraftTextField
                  {...textProps}
                  field="repositoryUrl"
                  label="Project HTTPS URL"
                  placeholder="https://github.com/owner/project.git"
                />
                <CloudDraftTextField
                  {...textProps}
                  field="repositoryRef"
                  label="Branch, tag or commit"
                  placeholder="Default branch"
                />
                <CloudEnvironmentField
                  field="additionalRepositoriesText"
                  label="More repositories"
                  hint="Optional. One HTTPS URL per line with an optional branch, tag or commit; up to 19. Each is cloned beside the main project."
                  testID="cloud-create-additional-repositories"
                  model={model}
                  state={state}
                  errors={errors}
                  disabled={disabled}
                  size={size}
                />
              </View>
            </View>
          </View>
        </SettingsRow>
        <SettingsRow label="Environment" layout="stacked">
          <View style={styles.form}>
            <CloudEnvironmentField
              field="setupScript"
              label="Setup script"
              hint="Optional shell commands run once on this computer after the project is cloned, for example npm ci. Put keys in Secrets, not here."
              testID="cloud-create-setup-script"
              model={model}
              state={state}
              errors={errors}
              disabled={disabled}
              size={size}
            />
            <CloudEnvironmentField
              field="variablesText"
              label="Environment variables"
              hint="One NAME=value per line. Agents and terminal processes on this computer can read them."
              testID="cloud-create-variables"
              model={model}
              state={state}
              errors={errors}
              disabled={disabled}
              size={size}
            />
            <CloudEnvironmentField
              field="secretsText"
              label="Secrets"
              hint="One NAME=value per line. Values are encrypted by the control service, never returned in account replies, and delivered to this computer at startup. Once delivered, agents and terminal processes on the computer can read them, so add only keys you want them to use."
              testID="cloud-create-secrets"
              model={model}
              state={state}
              errors={errors}
              disabled={disabled}
              size={size}
            />
          </View>
        </SettingsRow>
        <SettingsRow label="Computer" layout="stacked">
          <View style={styles.form}>
            <SelectField
              label="Region"
              size={size}
              value={state.draft.region?.id ?? null}
              selectedDisplay={state.draft.region}
              options={regionOptions}
              onChange={editRegion}
              disabled={disabled}
              error={errors.region}
              placeholder="Choose a region"
              emptyText="No regions available"
              triggerTestID="cloud-create-region"
            />
            <SelectField
              label="Size"
              size={size}
              value={state.draft.size?.id ?? null}
              selectedDisplay={state.draft.size}
              options={(state.catalog?.sizes ?? []).map((item) => ({
                id: item.id,
                value: item.id,
                label: item.label,
                description: `${item.cpus} CPU \u00b7 ${item.memoryMiB / 1024} GiB RAM \u00b7 ${item.computeHourlyCents === null ? "Price unavailable" : `${formatCloudMoney(item.computeHourlyCents)}/hour`}`,
              }))}
              onChange={editSize}
              disabled={disabled}
              error={errors.size}
              placeholder="Choose a size"
              emptyText="No sizes available"
              triggerTestID="cloud-create-size"
            />
            <CloudDraftTextField
              {...textProps}
              field="storageGiB"
              label="Persistent storage (GiB)"
              placeholder="20"
            />
          </View>
        </SettingsRow>
        <SettingsRow
          label="Review charges"
          hint={reason ?? "Persistent storage remains billable while the computer is stopped"}
          layout="stacked"
        >
          <View style={styles.actions}>
            <Button
              size={size}
              variant="default"
              disabled={disabled || !!reason}
              onPress={handleReview}
            >
              Review and create
            </Button>
            <Button size={size} variant="ghost" onPress={close}>
              Close form
            </Button>
          </View>
          {state.showValidation && Object.keys(errors).length ? (
            <Text accessibilityRole="alert" style={settingsStyles.rowError}>
              Complete the highlighted fields (CLOUD_REQUEST_INVALID)
            </Text>
          ) : null}
        </SettingsRow>
      </SettingsCard>
    </SettingsSection>
  );
}

const styles = StyleSheet.create((theme) => ({
  form: { gap: theme.spacing[3], width: "100%" },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  environmentInput: { minHeight: 112, textAlignVertical: "top" },
  hidden: { display: "none" },
}));
