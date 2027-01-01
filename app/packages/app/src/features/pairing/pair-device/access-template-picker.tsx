// The template selector beside Edit access: pick Full access, Viewer or a saved set.
import ChevronDown from "lucide-react-native/icons/chevron-down";
import Trash2 from "lucide-react-native/icons/trash";
import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { ToolbarButton } from "@/components/ui/pane-content-toolbar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FormTextInput } from "@/components/ui/form-field";
import {
  BUILT_IN_TEMPLATES,
  FULL_ACCESS_TEMPLATE_ID,
  matchingTemplateId,
  useAccessTemplates,
  type AccessTemplate,
} from "@/stores/access-templates-store";

export function AccessTemplatePicker({
  current,
  disabled,
  onApply,
  onSaveCurrent,
}: {
  /** What the device holds, or the draft while editing. */
  current: readonly string[];
  disabled: boolean;
  onApply: (template: AccessTemplate) => void;
  /** Saves `current` under a name. */
  onSaveCurrent: (name: string) => void;
}) {
  const { t } = useTranslation();
  const saved = useAccessTemplates((state) => state.templates);
  const remove = useAccessTemplates((state) => state.remove);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const all = useMemo(() => [...BUILT_IN_TEMPLATES, ...saved], [saved]);
  const activeId = matchingTemplateId(all, current);
  const active = all.find((item) => item.id === activeId);
  const triggerLabel = active ? templateName(active, t) : t("deviceList.template.custom");

  const submit = useCallback(() => {
    const trimmed = name.trim();
    if (!trimmed) return;
    onSaveCurrent(trimmed);
    setName("");
    setNaming(false);
  }, [name, onSaveCurrent]);
  const startNaming = useCallback(() => setNaming(true), []);
  const stopNaming = useCallback(() => {
    setName("");
    setNaming(false);
  }, []);

  if (naming) {
    return (
      <View style={styles.naming}>
        <FormTextInput
          accessibilityLabel={t("deviceList.template.namePlaceholder")}
          placeholder={t("deviceList.template.namePlaceholder")}
          maxLength={40}
          initialValue=""
          onChangeText={setName}
          style={styles.input}
        />
        <Button size="sm" disabled={!name.trim()} onPress={submit}>
          {t("deviceList.template.saveName")}
        </Button>
        <Button size="sm" variant="ghost" onPress={stopNaming}>
          {t("deviceList.sheet.cancel")}
        </Button>
      </View>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={disabled}
        accessibilityLabel={`${t("deviceList.template.label")}: ${triggerLabel}`}
        style={styles.trigger}
      >
        <Text style={styles.triggerLabel}>{triggerLabel}</Text>
        <ChevronDown size={14} color={styles.triggerLabel.color} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" minWidth={240}>
        <DropdownMenuLabel>{t("deviceList.template.builtIn")}</DropdownMenuLabel>
        {BUILT_IN_TEMPLATES.map((item) => (
          <TemplateRow
            key={item.id}
            template={item}
            selected={item.id === activeId}
            onApply={onApply}
          />
        ))}
        {saved.length ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>{t("deviceList.template.yours")}</DropdownMenuLabel>
            {saved.map((item) => (
              <View key={item.id} style={styles.savedRow}>
                <View style={styles.savedMain}>
                  <TemplateRow template={item} selected={item.id === activeId} onApply={onApply} />
                </View>
                <DeleteTemplate template={item} onDelete={remove} />
              </View>
            ))}
          </>
        ) : null}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={startNaming}>{t("deviceList.template.save")}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function templateName(template: AccessTemplate, t: (key: string) => string): string {
  if (!template.builtIn) return template.name;
  return t(
    template.id === FULL_ACCESS_TEMPLATE_ID
      ? "deviceList.fullAccess"
      : "deviceList.template.collaborator",
  );
}

function TemplateRow({
  template,
  selected,
  onApply,
}: {
  template: AccessTemplate;
  selected: boolean;
  onApply: (template: AccessTemplate) => void;
}) {
  const { t } = useTranslation();
  const select = useCallback(() => onApply(template), [onApply, template]);
  const description = template.builtIn
    ? t(
        template.id === FULL_ACCESS_TEMPLATE_ID
          ? "deviceList.template.fullHint"
          : "deviceList.template.collaboratorHint",
      )
    : t("deviceList.template.count", { count: template.permissions.length });
  return (
    <DropdownMenuItem
      selected={selected}
      showSelectedCheck
      description={description}
      onSelect={select}
    >
      {templateName(template, t)}
    </DropdownMenuItem>
  );
}

function DeleteTemplate({
  template,
  onDelete,
}: {
  template: AccessTemplate;
  onDelete: (id: string) => void;
}) {
  const { t } = useTranslation();
  const press = useCallback(() => onDelete(template.id), [onDelete, template.id]);
  return (
    <ToolbarButton
      compact
      label={t("deviceList.template.delete", { name: template.name })}
      onPress={press}
    >
      <Trash2 size={14} color={styles.deleteIcon.color} />
    </ToolbarButton>
  );
}

const styles = StyleSheet.create((theme) => ({
  trigger: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    minHeight: 32,
    paddingHorizontal: theme.spacing[3],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
  },
  triggerLabel: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  naming: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  input: {
    color: theme.colors.foreground,
    minWidth: 160,
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[1],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
  },
  savedRow: { flexDirection: "row", alignItems: "center" },
  savedMain: { flex: 1, minWidth: 0 },
  deleteIcon: { color: theme.colors.destructive },
}));
