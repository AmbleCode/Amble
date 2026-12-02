import { useCallback, useMemo, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SelectField } from "@/components/ui/select-field";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { DesignContextSelection } from "@/features/knowledge-and-memory/design-context";
import type { RuntimeEvidence } from "@/features/navigation/migration-compatibility";
import {
  automationRecipes,
  isEngineeringPack,
  isResearchRecipe,
  type AutomationRecipesModel,
  type EngineeringCheckReference,
} from "./model";
import type { ResearchPort } from "./research";
import { ResearchFirstEditor } from "./research-panel";
import { NativeHookDiagnostics } from "./hooks";

export function AutomationRecipesPanel({
  model,
  active,
  applying,
  onUse,
  evidence,
  onOpenAgentSoftware,
  onOpenTools,
  onOpenSkills,
  onOpenPlugins,
  researchPort = null,
}: {
  model: AutomationRecipesModel;
  active: boolean;
  applying: boolean;
  onUse(selection: DesignContextSelection): Promise<void>;
  evidence: RuntimeEvidence | null;
  onOpenAgentSoftware(): void;
  onOpenTools(): void;
  onOpenSkills(): void;
  onOpenPlugins(): void;
  researchPort?: ResearchPort | null;
}) {
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const { t } = useTranslation();
  const copy = useCallback(
    (key: string, value: string) => t(`automationRecipes.${key}`, { defaultValue: value }),
    [t],
  );
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const options = useMemo(
    () =>
      automationRecipes.map((recipe) => ({
        id: recipe.id,
        value: recipe.id,
        label: t(`automationRecipes.recipes.${recipe.id}.title`, { defaultValue: recipe.title }),
        description: t(`automationRecipes.recipes.${recipe.id}.owner`, {
          defaultValue: recipe.owner,
        }),
      })),
    [t],
  );
  const text = state.drafts[state.selected];
  const use = useCallback(() => {
    if (active && !applying && text.trim()) void onUse({ text: model.request(), files: [] });
  }, [active, applying, text, onUse, model]);
  return (
    <View style={styles.container} testID="automation-recipes">
      <Text style={styles.body}>
        {copy(
          "intro",
          "Start with an editable request using the existing skills, agent profiles, workspace scripts and trusted plugin tools. Checks and execution retain their normal permissions.",
        )}
      </Text>
      <SelectField
        label={copy("recipe", "Recipe")}
        value={state.selected}
        selectedDisplay={options.find((item) => item.id === state.selected) ?? null}
        options={options}
        onChange={model.select}
        placeholder={copy("choose", "Choose a recipe")}
        emptyText={copy("empty", "No recipes")}
        disabled={!active || applying}
        size={size}
        compactMode="popover"
        triggerTestID="automation-recipe-selector"
      />
      <Field label={copy("request", "Recipe request")}>
        <FormTextInput
          key={`recipe-${state.selected}-${state.version}`}
          initialValue={text}
          onChangeText={model.edit}
          editable={active && !applying}
          multiline
          size={size}
          accessibilityLabel={copy("request", "Recipe request")}
        />
      </Field>
      <Text style={styles.body}>
        {copy(
          "unsent",
          "Add this to the unsent request, then review and send through the composer. A recipe is not evidence that a check ran.",
        )}
      </Text>
      {isResearchRecipe(state.selected) && (
        <ResearchFirstEditor
          model={model}
          port={researchPort}
          active={active}
          applying={applying}
          copy={copy}
        />
      )}
      {isEngineeringPack(state.selected) && (
        <View style={styles.container}>
          <Text style={styles.body}>{copy("declaredChecks", "Declared project checks")}</Text>
          {!state.checks.length && (
            <Text style={styles.body}>
              {copy(
                "checksUnavailable",
                "No declared checks supplied. Choose an existing project review preset or workspace script; unsupported checks remain explicit.",
              )}
            </Text>
          )}
          <View style={styles.actions}>
            {state.checks.map((check) => (
              <DeclaredCheck
                key={check.id}
                check={check}
                model={model}
                size={size}
                disabled={!active || applying}
                selected={(state.selectedChecks[state.selected] ?? []).includes(check.id)}
              />
            ))}
          </View>
        </View>
      )}
      <View style={styles.actions}>
        <Button size={size} disabled={!active || applying || !text.trim()} onPress={use}>
          {copy("use", "Add recipe to request")}
        </Button>
        <Button size={size} variant="ghost" disabled={!active || applying} onPress={model.reset}>
          {copy("reset", "Reset this recipe")}
        </Button>
      </View>
      <View style={styles.actions}>
        <Button
          size={size}
          variant="outline"
          disabled={!active || applying}
          onPress={onOpenAgentSoftware}
        >
          {copy("agents", "Agent profiles")}
        </Button>
        <Button size={size} variant="outline" disabled={!active || applying} onPress={onOpenSkills}>
          {copy("skills", "Skills")}
        </Button>
        <Button size={size} variant="outline" disabled={!active || applying} onPress={onOpenTools}>
          {copy("tools", "Tools")}
        </Button>
        <Button
          size={size}
          variant="outline"
          disabled={!active || applying}
          onPress={onOpenPlugins}
        >
          {copy("plugins", "Trusted plugins")}
        </Button>
      </View>
      <NativeHookDiagnostics evidence={evidence} />
    </View>
  );
}
function DeclaredCheck({
  check,
  model,
  size,
  disabled,
  selected,
}: {
  check: EngineeringCheckReference;
  model: AutomationRecipesModel;
  size: "sm" | "md";
  disabled: boolean;
  selected: boolean;
}) {
  const select = useCallback(() => model.selectCheck(check.id), [model, check.id]);
  return (
    <Button
      size={size}
      variant={selected ? "outline" : "ghost"}
      disabled={disabled}
      onPress={select}
      accessibilityLabel={`Select check ${check.label}`}
    >
      {selected ? "Selected: " : ""}
      {check.label} · {check.availability}
    </Button>
  );
}
const styles = StyleSheet.create((theme) => ({
  container: { gap: theme.spacing[4] },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  body: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: theme.fontSize.sm * 1.5,
  },
}));
