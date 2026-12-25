import type { PluginTheme } from "@amble/plugin";
import { TextInput } from "@amble/plugin/client/react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View, Pressable } from "react-native";
import type { Excerpt, Provider } from "../shared/actions";
import { countLabel, filterExcerpts, readTime, sources } from "../shared/presentation";
import type { ContextModel, ContextState } from "./model";
import { Detail, type DetailProps } from "./detail";
import { SourceIcon } from "./source-icon";
import { Action, type Styles } from "./ui";
interface SavedProps {
  state: ContextState;
  model: ContextModel;
  s: Styles;
  theme: PluginTheme;
  hostLabel: string;
  compact: boolean;
  width: number;
  onCopy: DetailProps["onCopy"];
  onDelete(excerpt: Excerpt): void;
}
export function SavedView({
  state,
  model,
  s,
  theme,
  hostLabel,
  compact,
  width,
  onCopy,
  onDelete,
}: SavedProps) {
  const selected = state.shelf?.items.find((item) => item.id === state.selectedId);
  const busy = Boolean(state.busy);
  const wide = !compact && width >= 1000;
  const [returnId, setReturnId] = useState<string | null>(null);
  const back = useCallback(() => {
    setReturnId(selected?.id ?? null);
    model.select(null);
  }, [model, selected?.id]);
  const detail = selected ? (
    <Detail
      excerpt={selected}
      s={s}
      model={model}
      hostLabel={hostLabel}
      busy={busy}
      onCopy={onCopy}
      onDelete={onDelete}
    />
  ) : null;
  if (!wide && detail)
    return (
      <View style={s.stack}>
        <Action s={s} onPress={back}>
          Back to saved context
        </Action>
        {detail}
      </View>
    );
  return (
    <View style={s.stack}>
      <View style={wide ? s.split : s.stack}>
        <View accessibilityLabel="Filter by source" style={wide ? s.sourceRail : s.sourceWrap}>
          <SourceFilter provider="all" state={state} model={model} s={s} theme={theme} />
          {Object.keys(sources).map((id) => (
            <SourceFilter
              key={id}
              provider={id as Provider}
              state={state}
              model={model}
              s={s}
              theme={theme}
            />
          ))}
        </View>
        <View style={wide ? s.list : undefined}>
          <SavedList
            state={state}
            model={model}
            s={s}
            theme={theme}
            restoreFocusId={!wide ? returnId : null}
          />
        </View>
        {detail ? <View style={wide ? s.detail : undefined}>{detail}</View> : null}
      </View>
    </View>
  );
}
function SourceFilter({
  provider,
  state,
  model,
  s,
  theme,
}: {
  provider: Provider | "all";
  state: ContextState;
  model: ContextModel;
  s: Styles;
  theme: PluginTheme;
}) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const selected = state.provider === provider;
  const label = provider === "all" ? "All sources" : sources[provider].label;
  let caption = label;
  if (provider === "all") caption = "All";
  if (provider === "microsoft-teams") caption = "Teams";
  const onPress = useCallback(() => model.provider(provider), [model, provider]);
  const hoverIn = useCallback(() => setHovered(true), []);
  const hoverOut = useCallback(() => setHovered(false), []);
  const focus = useCallback(() => setFocused(true), []);
  const blur = useCallback(() => setFocused(false), []);
  const accessibilityState = useMemo(() => ({ selected }), [selected]);
  const style = useMemo(() => [s.sourceButton, selected && s.sourceSelected], [s, selected]);
  const captionStyle = useMemo(
    () => [s.sourceLabel, { opacity: hovered || focused || selected ? 1 : 0 }],
    [s, hovered, focused, selected],
  );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={accessibilityState}
      onPress={onPress}
      onHoverIn={hoverIn}
      onHoverOut={hoverOut}
      onFocus={focus}
      onBlur={blur}
      style={style}
    >
      <SourceIcon
        provider={provider}
        size={24}
        color={
          provider === "all" || provider === "github" || provider === "notion"
            ? theme.colors.foreground
            : undefined
        }
      />
      <Text accessible={false} style={captionStyle} numberOfLines={1}>
        {caption}
      </Text>
    </Pressable>
  );
}
function ExcerptRow({
  excerpt,
  selected,
  model,
  s,
  theme,
  restoreFocus,
}: {
  excerpt: Excerpt;
  selected: boolean;
  model: ContextModel;
  s: Styles;
  theme: PluginTheme;
  restoreFocus: boolean;
}) {
  const row = useRef<View>(null);
  useEffect(() => {
    if (restoreFocus) row.current?.focus();
  }, [restoreFocus]);
  const d = excerpt.document;
  const contentsLabel = useMemo(() => countLabel(d), [d]);
  const onPress = useCallback(() => model.select(excerpt.id), [model, excerpt.id]);
  const accessibilityState = useMemo(() => ({ selected }), [selected]);
  const rowStyle = useMemo(() => [s.listRow, selected && s.rowSelected], [s, selected]);
  const badgeStyle = useMemo(() => [s.warning, s.badge], [s]);
  return (
    <Pressable
      ref={row}
      accessibilityRole="button"
      accessibilityLabel={`${d.title}, ${sources[d.provider].label}, ${contentsLabel}, read ${readTime(d.readAt)}${d.truncated ? ", partial excerpt" : ""}`}
      accessibilityState={accessibilityState}
      onPress={onPress}
      style={rowStyle}
    >
      <View style={s.row}>
        <SourceIcon
          provider={d.provider}
          size={24}
          color={
            d.provider === "github" || d.provider === "notion" ? theme.colors.foreground : undefined
          }
        />
        <View style={s.fill}>
          <Text style={s.text} numberOfLines={2}>
            {d.title}
          </Text>
          <Text style={s.muted}>
            {contentsLabel} · Read {readTime(d.readAt)}
          </Text>
        </View>
        {d.truncated ? <Text style={badgeStyle}>Partial</Text> : null}
      </View>
    </Pressable>
  );
}
function SavedList({
  state,
  model,
  s,
  theme,
  restoreFocusId,
}: {
  state: ContextState;
  model: ContextModel;
  s: Styles;
  theme: PluginTheme;
  restoreFocusId: string | null;
}) {
  const items = filterExcerpts(state.shelf?.items ?? [], state.search, state.provider);
  const showRead = useCallback(() => model.tab("read"), [model]);
  const clearFilters = useCallback(() => {
    model.search("");
    model.provider("all");
  }, [model]);
  return (
    <View style={s.stack}>
      <View style={s.searchBox}>
        <TextInput
          accessibilityLabel="Search saved context"
          placeholder="Search saved context"
          placeholderTextColor={theme.colors.foregroundMuted}
          value={state.search}
          onChangeText={model.search}
          style={s.input}
          maxLength={1000}
        />
      </View>
      {items.map((item) => (
        <ExcerptRow
          key={item.id}
          excerpt={item}
          selected={item.id === state.selectedId}
          model={model}
          s={s}
          theme={theme}
          restoreFocus={item.id === restoreFocusId}
        />
      ))}
      {!items.length && !state.loading && state.shelf ? (
        <View style={s.card}>
          <Text style={s.text}>
            {state.shelf?.items.length
              ? "No excerpts match these filters."
              : "No saved context in this workspace."}
          </Text>
          <Text style={s.muted}>
            Read a link to review exactly what Amble retrieves, then keep it here.
          </Text>
          {state.shelf.items.length ? (
            <Action s={s} onPress={clearFilters}>
              Clear filters
            </Action>
          ) : null}
          <Action s={s} onPress={showRead}>
            Read a link
          </Action>
        </View>
      ) : null}
    </View>
  );
}
