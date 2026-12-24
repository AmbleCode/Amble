import { ExternalLink } from "@amble/plugin/client/ui";
import { ScrollView } from "@amble/plugin/client/react-native";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import type { Excerpt } from "../shared/actions";
import { messageContent } from "../shared/message-content";
import { citation, countLabel, readTime, sources } from "../shared/presentation";
import type { ContextModel } from "./model";
import { SourceIcon } from "./source-icon";
import { Action, Meta, type Styles } from "./ui";

export interface DetailProps {
  excerpt: Excerpt;
  s: Styles;
  model: ContextModel;
  hostLabel: string;
  onCopy(text: string, label: string): Promise<void>;
  onDelete?(excerpt: Excerpt): void;
  busy: boolean;
}
export function Detail({ excerpt, s, model, hostLabel, onCopy, onDelete, busy }: DetailProps) {
  const d = excerpt.document;
  const content = useMemo(() => messageContent(d), [d]);
  const messages = content.messages;
  const contentsLabel = useMemo(() => countLabel(d), [d]);
  const heading = useRef<View>(null);
  const toggle = useRef<View>(null);
  const detailsId = useId();
  const toggleId = useId();
  useEffect(() => heading.current?.focus(), [excerpt.id]);
  const [disclosure, setDisclosure] = useState({ id: excerpt.id, expanded: false });
  if (disclosure.id !== excerpt.id) {
    setDisclosure({ id: excerpt.id, expanded: false });
  }
  const expanded = disclosure.id === excerpt.id && disclosure.expanded;
  const toggleDetails = useCallback(() => {
    if (expanded) toggle.current?.focus();
    setDisclosure({ id: excerpt.id, expanded: !expanded });
  }, [excerpt.id, expanded]);
  const disclosureState = useMemo(() => ({ expanded }), [expanded]);
  const titleStyle = useMemo(() => [s.messageTitle, s.fill], [s]);
  const copyCitation = useCallback(() => void onCopy(citation(d), "Citation"), [d, onCopy]);
  const copyExcerpt = useCallback(() => void onCopy(d.markdown, "Excerpt"), [d, onCopy]);
  const readAgain = useCallback(() => model.readAgain(excerpt), [model, excerpt]);
  const remove = useCallback(() => onDelete?.(excerpt), [onDelete, excerpt]);
  const openError = useCallback(
    () =>
      model.notice(
        "CONTEXT_OPEN_FAILED: The original could not be opened. Copy its link and open it in your browser.",
      ),
    [model],
  );
  return (
    <View style={s.messageDetail}>
      <View
        ref={heading}
        tabIndex={-1}
        accessibilityRole="header"
        accessibilityLabel={`${d.title}, ${sources[d.provider].label}`}
        style={s.row}
      >
        <SourceIcon
          provider={d.provider}
          size={24}
          color={d.provider === "github" || d.provider === "notion" ? s.title.color : undefined}
        />
        <Text style={titleStyle}>{d.title}</Text>
      </View>
      <Text style={s.muted}>{contentsLabel}</Text>
      <ScrollView
        key={excerpt.id}
        style={s.excerptScroll}
        accessibilityLabel="Exact source excerpt"
        tabIndex={0}
      >
        {messages ? (
          messages.map((message, index) => (
            <View
              key={message.key}
              role="group"
              accessibilityLabel={`Message ${index + 1} of ${messages.length}, ${message.author}`}
              style={index === 0 ? s.messageRowFirst : s.messageRow}
            >
              <View style={s.row}>
                <Text selectable style={s.messageAuthor}>
                  {message.author}
                </Text>
                {message.timestamp !== null ? (
                  <Text selectable style={s.muted}>
                    {message.timestamp}
                  </Text>
                ) : null}
              </View>
              <Text selectable style={s.excerpt}>
                {message.body}
              </Text>
            </View>
          ))
        ) : (
          <Text selectable style={s.excerpt}>
            {d.markdown}
          </Text>
        )}
      </ScrollView>
      {d.truncated ? <Text style={s.warning}>Partial excerpt</Text> : null}
      <Pressable
        ref={toggle}
        id={toggleId}
        accessibilityRole="button"
        accessibilityLabel="Source details and actions"
        accessibilityState={disclosureState}
        aria-expanded={expanded}
        aria-controls={detailsId}
        onPress={toggleDetails}
        style={s.disclosureButton}
      >
        <Text style={s.muted}>Source details and actions {expanded ? "−" : "+"}</Text>
      </Pressable>
      {expanded ? (
        <View id={detailsId} role="region" aria-labelledby={toggleId} style={s.sourceDetails}>
          <View style={s.stack}>
            <Meta s={s} label="Original link" value={d.url} />
            <Meta s={s} label="Read" value={readTime(d.readAt)} />
            <Meta s={s} label="Contents" value={contentsLabel} />
            <Meta s={s} label="Read on" value={hostLabel} />
            <Meta s={s} label="Citation" value={citation(d)} />
          </View>
          {content.context ? <Meta s={s} label="Source context" value={content.context} /> : null}
          {content.footer ? <Meta s={s} label="Source notes" value={content.footer} /> : null}
          <Text style={s.muted}>Authors and source times are shown as returned.</Text>
          <Text style={d.truncated ? s.warning : s.muted}>
            {d.truncated
              ? "Partial excerpt · More content may exist in the source."
              : "Within read limits · This excerpt is not a complete history of the source."}
          </Text>
          <View style={s.actionBar}>
            <Action s={s} onPress={copyCitation}>
              Copy citation
            </Action>
            <Action s={s} onPress={copyExcerpt}>
              Copy excerpt
            </Action>
            <ExternalLink
              href={d.url}
              accessibilityLabel={`Open original: ${d.title}`}
              onError={openError}
            >
              <View style={s.button}>
                <Text style={s.link}>Open original</Text>
              </View>
            </ExternalLink>
          </View>
          {onDelete ? (
            <View style={s.row}>
              <Action s={s} disabled={busy} onPress={readAgain}>
                Read again
              </Action>
              <Action s={s} disabled={busy} onPress={remove}>
                Delete saved excerpt
              </Action>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
