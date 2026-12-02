// One row of a shared chat as a guest sees it: messages, thinking, tool calls with their commands,
// output and file contents, to-dos and notices. Which rows exist and what they hold follows
// bendavid/paseo-collab bc58ca1bdd (guest/convert.ts; MIT License, Copyright (c) 2026 Josh
// Bendavid), drawn with Amble's native components.
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { GuestItem, GuestTool } from "@getpaseo/protocol/workspace-share-guest";
import { Button } from "@/components/ui/button";
import type { SharedChatKey } from "@/i18n/resources/shared-chat";
import { settingsStyles } from "@/styles/settings";
import { sharedChatStyles as shared } from "./styles";
import { toolBlocks, type ToolBlock } from "./tool-view";

/** Longer blocks start folded, so a huge file does not stall the screen. */
const FOLDED_LINES = 100;

const TOOL_STATUS: Record<GuestTool["status"], SharedChatKey> = {
  running: "toolRunning",
  completed: "toolCompleted",
  failed: "toolFailed",
  canceled: "toolCanceled",
};

/** A row's own words, shown as plain text: links and images are never loaded. */
function Message({ who, text, muted }: { who: string; text: string; muted?: boolean }) {
  return (
    <View style={[settingsStyles.card, shared.card]}>
      <Text style={shared.label}>{who}</Text>
      <Text selectable style={muted ? shared.body : styles.message}>
        {text}
      </Text>
    </View>
  );
}

function Block({ block }: { block: ToolBlock }) {
  const { t } = useTranslation();
  const [all, setAll] = useState(false);
  const showAll = useCallback(() => setAll(true), []);
  const folded = !all && block.lines.length > FOLDED_LINES;
  const lines = folded ? block.lines.slice(0, FOLDED_LINES) : block.lines;
  return (
    <View style={styles.block}>
      <Text selectable style={shared.code}>
        {lines.join("\n")}
      </Text>
      {folded ? (
        <Button size="sm" variant="ghost" onPress={showAll}>
          {t("sharedChat.showAll", { count: block.lines.length })}
        </Button>
      ) : null}
      {block.truncated ? <Text style={shared.body}>{t("sharedChat.truncated")}</Text> : null}
    </View>
  );
}

function ToolRow({ tool }: { tool: GuestTool }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const toggle = useCallback(() => setOpen((value) => !value), []);
  const blocks = toolBlocks(tool);
  return (
    <View style={[settingsStyles.card, shared.card]} testID="shared-chat-tool">
      <Text style={shared.label} numberOfLines={1}>
        {tool.name} · {t(`sharedChat.${TOOL_STATUS[tool.status] ?? "toolRunning"}`)}
      </Text>
      {tool.summary ? (
        <Text selectable style={shared.code} numberOfLines={2}>
          {tool.summary}
        </Text>
      ) : null}
      {open ? blocks.map((block) => <Block key={block.id} block={block} />) : null}
      {blocks.length > 0 ? (
        <Button size="sm" variant="outline" onPress={toggle} testID="shared-chat-tool-toggle">
          {t(open ? "sharedChat.hideDetails" : "sharedChat.showDetails")}
        </Button>
      ) : null}
    </View>
  );
}

function Thinking({ text }: { text: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const toggle = useCallback(() => setOpen((value) => !value), []);
  return (
    <View style={[settingsStyles.card, shared.card]}>
      <Text style={shared.label}>{t("sharedChat.thinking")}</Text>
      {open ? (
        <Text selectable style={shared.body}>
          {text}
        </Text>
      ) : null}
      <Button size="sm" variant="outline" onPress={toggle}>
        {t(open ? "sharedChat.hideDetails" : "sharedChat.showDetails")}
      </Button>
    </View>
  );
}

/** `me` is the name this guest appears as. */
export function GuestRow({ item, me }: { item: GuestItem; me: string }) {
  const { t } = useTranslation();
  switch (item.type) {
    case "user_message": {
      // The computer names guests' messages; the owner's own have no sender.
      let who = item.sender ?? t("sharedChat.owner");
      if (item.sender && item.sender === me) who = t("sharedChat.you");
      return <Message who={who} text={item.text} />;
    }
    case "assistant_message":
      return <Message who={t("sharedChat.agent")} text={item.text} />;
    case "reasoning":
      return <Thinking text={item.text} />;
    case "tool":
      return <ToolRow tool={item} />;
    case "todo":
      return (
        <Message
          who={t("sharedChat.todo")}
          text={item.items.map((task) => `${task.completed ? "✓" : "○"} ${task.text}`).join("\n")}
        />
      );
    case "notice":
      return (
        <Text
          selectable
          style={item.level === "info" ? shared.body : shared.error}
          accessibilityRole={item.level === "error" ? "alert" : undefined}
        >
          {item.message}
        </Text>
      );
    default:
      // A kind from a newer computer.
      return null;
  }
}

const styles = StyleSheet.create((theme) => ({
  block: {
    gap: theme.spacing[2],
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface2,
  },
  message: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
    lineHeight: theme.fontSize.base * 1.5,
  },
}));
