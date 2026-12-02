// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import type { McpServerConfig } from "@getpaseo/protocol/agent-types";

import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { FormTextInput } from "@/components/ui/form-field";
import type { Theme } from "@/styles/theme";
import {
  HostConfigurationPreflight,
  type ConfigurationSnapshot,
} from "@/features/safety/configuration-preflight";

import { parsePastedMcpConfig, validPasteItems, type PastePreviewItem } from "./paste-parser";
import { StatusGlyph } from "./tools-list";

/**
 * Paste a config from a tool's documentation. Two shapes are accepted: a full
 * `{"mcpServers": {...}}` file and a bare `{name: {...}}` map. Only valid entries are
 * added, and an entry that collides with a saved name is shown as a replacement so the
 * person decides rather than the paste silently overwriting.
 */

export function McpPasteSheet({
  existingNames,
  onClose,
  onAdd,
  visible = true,
  serverId,
}: {
  existingNames: readonly string[];
  onClose(): void;
  onAdd(servers: Record<string, McpServerConfig>): Promise<{ ok: true } | { ok: false }>;
  visible?: boolean;
  serverId?: string;
}) {
  const { t } = useTranslation();
  // The input is uncontrolled after mount; state mirrors it for the live preview.
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);

  const parsed = useMemo(
    () => (text.trim().length === 0 ? null : parsePastedMcpConfig(text, { existingNames })),
    [existingNames, text],
  );
  const items = useMemo(() => (parsed?.ok === true ? parsed.items : []), [parsed]);
  const addable = useMemo(() => validPasteItems(items), [items]);
  const parseError = parsed && !parsed.ok ? parsed.issue : null;
  const preflightDraft = useMemo<ConfigurationSnapshot>(
    () => ({
      kind: "mcp",
      source: "explicit-pasted-configuration",
      version: "editor-v1",
      files: [{ path: "mcp.json", content: text }],
      inventoryComplete: true,
    }),
    [text],
  );

  const submit = useCallback(async () => {
    if (saving || !visible || addable.length === 0) return;
    setSaving(true);
    const servers: Record<string, McpServerConfig> = {};
    for (const item of addable) {
      if (item.config) servers[item.name] = item.config;
    }
    const result = await onAdd(servers);
    setSaving(false);
    if (result.ok) onClose();
  }, [addable, onAdd, onClose, saving, visible]);

  const pressSubmit = useCallback(() => {
    void submit();
  }, [submit]);
  const title = t("settings.aiAgents.tools.paste.title");
  const header = useMemo(() => ({ title }), [title]);
  const footer = useMemo(
    () => (
      <View style={styles.footerActions}>
        <Button size="sm" variant="ghost" onPress={onClose} testID="mcp-paste-cancel">
          {t("settings.aiAgents.tools.actions.cancel")}
        </Button>
        <Button
          size="sm"
          variant="default"
          onPress={pressSubmit}
          disabled={addable.length === 0 || saving}
          testID="mcp-paste-submit"
        >
          {addable.length === 0
            ? t("settings.aiAgents.tools.paste.noneValid")
            : t("settings.aiAgents.tools.paste.addValid", { count: addable.length })}
        </Button>
      </View>
    ),
    [addable.length, onClose, pressSubmit, saving, t],
  );

  return (
    <AdaptiveModalSheet
      keepMounted
      visible={visible}
      onClose={onClose}
      testID="mcp-paste-sheet"
      desktopMaxWidth={560}
      desktopHeight="90%"
      header={header}
      footer={footer}
    >
      <View style={styles.body}>
        <Text style={styles.bodyLabel}>{t("settings.aiAgents.tools.paste.body")}</Text>
        <FormTextInput
          initialValue={text}
          onChangeText={setText}
          placeholder={t("settings.aiAgents.tools.paste.placeholder")}
          autoCapitalize="none"
          autoCorrect={false}
          multiline
          numberOfLines={8}
          style={styles.mono}
          testID="mcp-paste-input"
        />

        {parseError ? (
          <Text style={styles.parseError} testID="mcp-paste-parse-error">
            {t(`settings.aiAgents.tools.paste.issue.${parseError}`)}
          </Text>
        ) : null}
        {serverId && text.trim() && (
          <HostConfigurationPreflight
            serverId={serverId}
            selection={PREFLIGHT_SELECTION}
            draft={preflightDraft}
            active={visible && !saving}
          />
        )}

        {items.length > 0 ? (
          <View style={styles.preview} testID="mcp-paste-preview">
            <Text style={styles.previewHeading} testID="mcp-paste-detected">
              {t("settings.aiAgents.tools.paste.detected", { count: items.length })}
            </Text>
            {items.map((item) => (
              <PreviewRow key={item.name} item={item} />
            ))}
          </View>
        ) : null}
      </View>
    </AdaptiveModalSheet>
  );
}

/** Product words, not protocol internals: "stdio" means nothing to a person. */
function transportLabel(transport: McpServerConfig["type"]): string {
  if (transport === "stdio") return "settings.aiAgents.tools.paste.transport.local";
  if (transport === "sse") return "settings.aiAgents.tools.paste.transport.sse";
  return "settings.aiAgents.tools.paste.transport.http";
}

function PreviewRow({ item }: { item: PastePreviewItem }) {
  const { t } = useTranslation();
  const valid = item.config !== null;
  return (
    <View style={styles.previewRow} testID={`mcp-paste-item-${item.name}`}>
      {/* Glyph plus a word. Colour alone would leave the state unreadable to anyone who
          cannot separate the two hues, and to a screen reader either way. */}
      <View style={styles.previewStatus}>
        <StatusGlyph ok={valid} />
      </View>
      <View style={styles.previewText}>
        <Text style={styles.previewName} numberOfLines={1}>
          {item.name}
        </Text>
        {valid && item.config ? (
          <Text style={styles.previewDetail} numberOfLines={1}>
            {t(transportLabel(item.config.type))}
          </Text>
        ) : (
          <Text style={styles.previewError} numberOfLines={2}>
            {t(`settings.aiAgents.tools.paste.issue.${item.issue ?? "unknownShape"}`, {
              name: item.name,
            })}
          </Text>
        )}
        {item.conflicts && valid ? (
          <Text style={styles.previewConflict} testID={`mcp-paste-conflict-${item.name}`}>
            {t("settings.aiAgents.tools.paste.issue.conflictsExisting", { name: item.name })}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme: Theme) => ({
  body: {
    gap: theme.spacing[3],
    paddingBottom: theme.spacing[6],
  },
  bodyLabel: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  mono: {
    fontFamily: "monospace",
    // Soft-wrap a pasted line instead of scrolling it out of sight.
    width: "100%",
  },
  parseError: {
    color: theme.colors.destructive,
    fontSize: theme.fontSize.sm,
  },
  footerActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: theme.spacing[2],
  },
  preview: {
    gap: theme.spacing[2],
  },
  previewHeading: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  previewRow: {
    flexDirection: "row",
    gap: theme.spacing[2],
    alignItems: "flex-start",
  },
  previewStatus: {
    paddingTop: 2,
  },
  previewText: {
    flex: 1,
    gap: 2,
  },
  previewName: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
  },
  previewDetail: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  previewError: {
    color: theme.colors.destructive,
    fontSize: theme.fontSize.sm,
  },
  previewConflict: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
}));

const PREFLIGHT_SELECTION = { kind: "mcp" as const, id: "selected-paste-draft" };
