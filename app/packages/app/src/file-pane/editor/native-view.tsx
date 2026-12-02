import React, { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { View } from "react-native";
import {
  EditingTextInput,
  type EditingTextInputHandle,
  type EditingTextInputProps,
} from "@/components/ui/text-input";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import type { HighlightStyle } from "@getpaseo/highlight";
import { workspaceFileCursorOffset, type WorkspaceFileLocation } from "@/workspace/file-open";
import type { FileEditorModel } from "./model";

export function FileEditorView({
  model,
  filename,
  location,
  navigationRevision,
  theme,
  onCursorChange,
}: {
  model: FileEditorModel;
  filename: string;
  location: WorkspaceFileLocation;
  navigationRevision: number;
  vimEnabled: boolean;
  theme: {
    background: string;
    foreground: string;
    foregroundMuted: string;
    border: string;
    selection: string;
    monoFont: string;
    codeFontSize: number;
    syntax: Record<HighlightStyle, string>;
  };
  onCursorChange(position: { line: number; column: number }): void;
  onVimModeChange(mode: string | null): void;
}) {
  const { t } = useTranslation();
  const snapshot = useSyncExternalStore(model.subscribe, model.getSnapshot, model.getSnapshot);
  const text = snapshot.content.replace(/\r\n|\r/g, "\n");
  const inputRef = useRef<EditingTextInputHandle>(null);
  useEffect(() => {
    if (inputRef.current && inputRef.current.getText() !== text) inputRef.current.replaceText(text);
  }, [text]);
  useEffect(() => {
    if (!location.lineStart || !inputRef.current) return;
    const current = inputRef.current.getText();
    const offset = workspaceFileCursorOffset(current, {
      lineStart: location.lineStart,
      columnStart: location.columnStart,
    });
    inputRef.current.replaceText(current, { start: offset, end: offset });
  }, [location.columnStart, location.lineStart, navigationRevision]);
  const save = useCallback(() => void model.save(), [model]);
  const edit = useCallback(
    (value: string) => {
      model.edit(value.replace(/\r\n|\r|\n/g, model.getSnapshot().lineSeparator));
    },
    [model],
  );
  const select = useCallback<NonNullable<EditingTextInputProps["onSelectionChange"]>>(
    (event) => {
      const current = inputRef.current?.getText() ?? text;
      const beforeCursor = current.slice(0, event.nativeEvent.selection.end);
      const lines = beforeCursor.split("\n");
      onCursorChange({ line: lines.length, column: lines[lines.length - 1].length + 1 });
    },
    [onCursorChange, text],
  );
  const inputStyle = useMemo(
    () => [
      styles.input,
      {
        color: theme.foreground,
        backgroundColor: theme.background,
        fontFamily: theme.monoFont,
        fontSize: theme.codeFontSize,
      },
    ],
    [theme.foreground, theme.background, theme.monoFont, theme.codeFontSize],
  );
  return (
    <View style={styles.container}>
      {snapshot.status === "error" ? (
        <Button variant="outline" size="sm" onPress={save}>
          {t("common.actions.retry")}
        </Button>
      ) : null}
      <EditingTextInput
        ref={inputRef}
        testID="file-editor-input"
        accessibilityLabel={filename}
        multiline
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        textAlignVertical="top"
        initialValue={text}
        selectionColor={theme.selection}
        onChangeText={edit}
        onBlur={save}
        onSelectionChange={select}
        style={inputStyle}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, minHeight: 0 },
  input: { flex: 1, padding: 12 },
});
