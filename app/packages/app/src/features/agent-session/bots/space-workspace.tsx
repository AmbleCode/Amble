import { ChordsPanels, useChordsScope } from "./extensions/index";
import { ChordsPageExports } from "./extensions/index";
import { useCallback, useMemo, useRef, useState } from "react";
import { Text, View, type StyleProp, type ViewStyle } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { withUnistyles } from "react-native-unistyles";
import ArrowLeft from "lucide-react-native/icons/arrow-left";
import ArrowUpRight from "lucide-react-native/icons/arrow-up-right";
import FileText from "lucide-react-native/icons/file-text";
import MessageCircle from "lucide-react-native/icons/message-circle";
import MoreHorizontal from "lucide-react-native/icons/ellipsis";
import PanelLeft from "lucide-react-native/icons/panel-left";
import Plus from "lucide-react-native/icons/plus";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SelectField } from "@/components/ui/select-field";
import { SearchField } from "@/components/ui/search-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { BotsPageChatLinkMenuItem } from "./page-chat-link-menu-item";
import { addPage, editPage, removeEmptySpace, removePage } from "./actions";
import {
  canUseBotsSpace,
  pageExcerpt,
  pageTree,
  readBotsLocation,
  selectBotsLocation,
  type DotsData,
  type Page,
  type Space,
} from "./model";
import type { BotPageReview } from "@getpaseo/protocol/bot-pages";
import { DocumentEditor, supportsVisualEditor } from "./document-editor";
import type { DotsWorkspaceActions } from "./dot-home";
import { useChordsStyles } from "./styles";
import { confirmSpaceLink } from "./space-link";
import { BotsPageConflictReview, type BotsPageConflictPorts } from "./page-sync/conflict-review";

const MutedFileText = withUnistyles(FileText, (theme) => ({ color: theme.colors.foregroundMuted }));
const MutedArrowUpRight = withUnistyles(ArrowUpRight, (theme) => ({
  color: theme.colors.foregroundMuted,
}));
const MutedMoreHorizontal = withUnistyles(MoreHorizontal, (theme) => ({
  color: theme.colors.foregroundMuted,
}));

export function SpaceSettings({
  space,
  data,
  actions,
  close,
}: {
  space: Space;
  data: DotsData;
  actions: DotsWorkspaceActions;
  close(): void;
}) {
  const styles = useChordsStyles();
  const { t } = useTranslation();
  const update = useCallback(
    (patch: Partial<Space>) =>
      actions.change((current) => ({
        ...current,
        spaces: current.spaces.map((item) => (item.id === space.id ? { ...item, ...patch } : item)),
      })),
    [actions, space.id],
  );
  const hasPages = data.pages.some((page) => page.spaceId === space.id);
  const [selectedHost, setSelectedHost] = useState(space.hostBinding?.serverId ?? "");
  const [linking, setLinking] = useState(false);
  const [notice, setNotice] = useState("");
  const display = useMemo(
    () => ({
      label:
        actions.hosts?.find((host) => host.serverId === selectedHost)?.label ||
        t("Choose a computer"),
    }),
    [actions.hosts, selectedHost, t],
  );
  const hostOptions = useMemo(
    () =>
      (actions.hosts ?? [])
        .filter((host) => host.available)
        .map((host) => ({ id: host.serverId, value: host.serverId, label: host.label })),
    [actions.hosts],
  );
  const handlers = useMemo(
    () => ({
      name: (name: string) => update({ name }),
      description: (description: string) => update({ description }),
      remove: async () => {
        if (
          await actions.confirm({
            title: t("Delete Space?"),
            message: t("This removes the empty Space and clears its specialist links."),
            confirmLabel: t("Delete Space"),
            destructive: true,
          })
        ) {
          actions.change((current) => removeEmptySpace(current, space.id));
          close();
        }
      },
      link: async () => {
        if (!(await confirmSpaceLink(actions.confirm, t))) return;
        setLinking(true);
        try {
          await actions.linkSpace?.(space.id, selectedHost);
          setNotice(t("Space linked. Pages remain on this device until shared."));
        } catch {
          setNotice(
            t(
              "Could not link this Space. Check the computer connection and retry. DOTS_HOST_LINK_FAILED",
            ),
          );
        } finally {
          setLinking(false);
        }
      },
    }),
    [actions, close, selectedHost, space.id, t, update],
  );
  return (
    <View key={space.id} style={styles.section}>
      <Field label={t("Name")}>
        <FormTextInput
          accessibilityLabel={t("Space name")}
          initialValue={space.name}
          maxLength={160}
          onChangeText={handlers.name}
        />
      </Field>
      <Field label={t("Description")}>
        <FormTextInput
          accessibilityLabel={t("Space description")}
          initialValue={space.description}
          maxLength={2000}
          onChangeText={handlers.description}
        />
      </Field>
      <View style={styles.between}>
        <Button onPress={close}>{t("Done")}</Button>
        {!hasPages && !space.hostBinding && (
          <Button variant="outline" onPress={handlers.remove}>
            {t("Delete Space")}
          </Button>
        )}
      </View>
      <Text style={styles.muted}>{t("Pages and preferences are saved on this device.")}</Text>
      {space.hostBinding && (
        <Text style={styles.muted}>
          {t(
            "Name and description changes are device aliases. Computer Space metadata and shared pages remain on the linked computer.",
          )}
        </Text>
      )}
      {actions.linkSpace && (
        <View style={styles.section}>
          <Text style={styles.title}>{t("Linked computer")}</Text>
          <Text style={styles.muted}>
            {space.hostBinding
              ? t(
                  "This Space is linked to {{name}}. Share each page explicitly; device-only pages stay here.",
                  {
                    name:
                      actions.hosts?.find((host) => host.serverId === space.hostBinding?.serverId)
                        ?.label || t("a saved computer"),
                  },
                )
              : t(
                  "Link creates an empty Space on the selected computer. Existing pages stay on this device until you share them.",
                )}
          </Text>
          {!space.hostBinding && (
            <>
              <SelectField
                label={t("Computer")}
                value={selectedHost}
                selectedDisplay={display}
                placeholder={t("Choose a computer")}
                emptyText={t("No computers with Bots page support")}
                options={hostOptions}
                onChange={setSelectedHost}
              />
              <Button disabled={!selectedHost || linking} variant="outline" onPress={handlers.link}>
                {linking ? t("Linking…") : t("Link Space")}
              </Button>
            </>
          )}
          {!!notice && (
            <Text accessibilityLiveRegion="polite" style={styles.muted}>
              {notice}
            </Text>
          )}
        </View>
      )}
    </View>
  );
}

interface LibraryToolsProps {
  data: DotsData;
  compact: boolean;
  handlers: {
    search(value: string): void;
    sort(sort: DotsData["sort"]): void;
    layout(layout: DotsData["layout"]): void;
  };
}

/** Search, order and layout. On a phone search takes its own line, so nothing is squeezed. */
function LibraryTools({ data, compact, handlers }: LibraryToolsProps) {
  const styles = useChordsStyles();
  const { t } = useTranslation();
  const sortDisplay = useMemo(
    () => ({ label: data.sort === "name" ? t("Name A–Z") : t("Recently edited") }),
    [data.sort, t],
  );
  const sortOptions = useMemo(
    () => [
      { id: "recent", value: "recent" as const, label: t("Recently edited") },
      { id: "name", value: "name" as const, label: t("Name A–Z") },
    ],
    [t],
  );
  const layoutOptions = useMemo(
    () => [
      { value: "grid" as const, label: t("Grid") },
      { value: "list" as const, label: t("List") },
    ],
    [t],
  );
  return (
    <View style={[styles.libraryTools, compact && styles.libraryToolsCompact]}>
      <View style={compact ? styles.fullWidth : styles.search}>
        <SearchField
          value={data.query}
          onChangeText={handlers.search}
          placeholder={t("Search pages")}
          clearAccessibilityLabel={t("Clear search")}
          fullWidth={compact}
          size={compact ? "md" : "sm"}
        />
      </View>
      <View style={[styles.librarySort, compact && styles.fullWidth]}>
        <View style={compact ? styles.flexOne : undefined}>
          <SelectField
            field={false}
            label={t("Sort pages")}
            value={data.sort}
            selectedDisplay={sortDisplay}
            placeholder={t("Sort pages")}
            emptyText=""
            options={sortOptions}
            onChange={handlers.sort}
            size={compact ? "md" : "sm"}
          />
        </View>
        <SegmentedControl
          size={compact ? "md" : "sm"}
          value={data.layout}
          onValueChange={handlers.layout}
          options={layoutOptions}
        />
      </View>
    </View>
  );
}

function LibraryEmpty({ searching }: { searching: boolean }) {
  const styles = useChordsStyles();
  const { t } = useTranslation();
  return (
    <View style={styles.libraryEmpty}>
      <MutedFileText size={30} />
      <Text style={styles.heroTitle}>{searching ? t("No matching pages") : t("No pages yet")}</Text>
      <Text style={[styles.muted, styles.centered]}>
        {searching
          ? t("Try a different title or phrase.")
          : t("Create your first page to start organizing this Space.")}
      </Text>
    </View>
  );
}

export function SpaceLibrary({
  space,
  data,
  actions,
  settings,
}: {
  space: Space;
  data: DotsData;
  actions: DotsWorkspaceActions;
  settings(): void;
}) {
  const styles = useChordsStyles();
  const compact = useIsCompactFormFactor();
  const { t } = useTranslation();
  const pluginSelection = useMemo(
    () => ({ space: { id: space.id, name: space.name } }),
    [space.id, space.name],
  );
  const pluginScope = useChordsScope(space.hostBinding?.serverId ?? null, pluginSelection);
  const [reviews, setReviews] = useState<readonly BotPageReview[] | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [notice, setNotice] = useState("");
  const pages = useMemo(
    () => data.pages.filter((page) => page.spaceId === space.id),
    [data.pages, space.id],
  );
  const query = data.query.trim().toLocaleLowerCase();
  const filtered = pages
    .filter((page) => `${page.title} ${page.content}`.toLocaleLowerCase().includes(query))
    .sort((a, b) =>
      data.sort === "name"
        ? a.title.localeCompare(b.title)
        : b.updatedAt - a.updatedAt || a.title.localeCompare(b.title),
    );
  const handlers = useMemo(
    () => ({
      newPage: () =>
        actions.change((current) =>
          addPage(current, actions.createId(), space.id, null, Date.now()),
        ),
      search: (value: string) => actions.change((current) => ({ ...current, query: value })),
      sort: (sort: DotsData["sort"]) => actions.change((current) => ({ ...current, sort })),
      layout: (layout: DotsData["layout"]) => actions.change((current) => ({ ...current, layout })),
      refresh: async () => {
        setReviewing(true);
        try {
          await actions.refreshSpace?.(space.id);
          setNotice(t("Computer pages refreshed."));
        } catch {
          setNotice(
            t("Could not refresh pages. Your device edits are still here. DOTS_HOST_READ_FAILED"),
          );
        } finally {
          setReviewing(false);
        }
      },
      reviews: async () => {
        setReviewing(true);
        try {
          setReviews(await actions.loadReviews!(space.id));
        } catch {
          setNotice(t("Could not load page proposals. DOTS_HOST_READ_FAILED"));
        } finally {
          setReviewing(false);
        }
      },
    }),
    [actions, space.id, t],
  );
  const decide = useCallback(
    async (review: BotPageReview, decision: "approve" | "decline") => {
      setReviewing(true);
      try {
        const next = await actions.decideReview!(space.hostBinding!, review, decision);
        setReviews(
          (current) => current?.map((item) => (item.id === next.id ? next : item)) ?? null,
        );
        if (decision === "approve") await actions.refreshSpace?.(space.id);
      } catch {
        setNotice(
          t(
            "Could not record this decision. Refresh proposals before retrying. DOTS_REVIEW_FAILED",
          ),
        );
      } finally {
        setReviewing(false);
      }
    },
    [actions, space.hostBinding, space.id, t],
  );
  const decisions = useMemo(
    () =>
      new Map(
        (reviews ?? []).map((review) => [
          review.id,
          {
            approve: () => decide(review, "approve"),
            decline: () => decide(review, "decline"),
          },
        ]),
      ),
    [reviews, decide],
  );
  const pageHandlers = useMemo(
    () =>
      new Map(
        pages.map((page) => [
          page.id,
          () => actions.change((current) => ({ ...current, selectedPageId: page.id })),
        ]),
      ),
    [actions, pages],
  );
  const gridCard = compact ? styles.pageGridCardCompact : styles.pageGridCard;
  const cardStyle = [styles.pageCard, data.layout === "grid" && gridCard];
  return (
    <View style={[styles.library, compact && styles.libraryCompact]}>
      <View style={styles.libraryHeader}>
        <View style={styles.libraryHeading}>
          {!compact && <Text style={styles.navHeading}>{t("SPACE")}</Text>}
          <Text style={styles.libraryTitle}>{space.name || t("Unnamed Space")}</Text>
          {!!space.description && <Text style={styles.muted}>{space.description}</Text>}
        </View>
        <View style={styles.libraryActions}>
          <Button
            size="sm"
            variant="ghost"
            leftIcon={MoreHorizontal}
            accessibilityLabel={t("Space settings")}
            onPress={settings}
          />
          <Button variant="default" size="sm" leftIcon={Plus} onPress={handlers.newPage}>
            {t("New page")}
          </Button>
        </View>
      </View>
      <ChordsPanels scope={pluginScope} location="space" label={t("All pages")}>
        <LibraryTools data={data} compact={compact} handlers={handlers} />
        <View style={styles.between}>
          <Text style={styles.title}>{query ? t("Search results") : t("All pages")}</Text>
          <Text style={styles.muted}>
            {filtered.length === 1 ? t("1 page") : t("{{count}} pages", { count: filtered.length })}
          </Text>
        </View>
        <View style={data.layout === "grid" ? styles.libraryGrid : styles.section}>
          {filtered.map((page) => (
            <Pressable
              key={page.id}
              accessibilityRole="button"
              accessibilityLabel={t("Open page: {{title}}", {
                title: page.title || t("Untitled page"),
              })}
              onPress={pageHandlers.get(page.id)}
              style={cardStyle}
            >
              <View style={data.layout === "grid" && styles.pageCardHeading}>
                <View style={data.layout === "grid" && styles.pageIcon}>
                  <MutedFileText size={20} />
                </View>
                {data.layout === "grid" && <MutedArrowUpRight size={16} />}
              </View>
              <View style={[styles.pageCardBody, data.layout === "grid" && styles.pageGridBody]}>
                <Text style={styles.title}>{page.title || t("Untitled page")}</Text>
                <Text style={styles.muted} numberOfLines={3}>
                  {pageExcerpt(page.content) || t("An empty page, ready to write.")}
                </Text>
                <Text style={[styles.muted, data.layout === "grid" && styles.pageGridMeta]}>
                  {t("Edited {{date}}", {
                    date: new Date(page.updatedAt).toLocaleDateString(undefined, {
                      month: "short",
                      day: "numeric",
                    }),
                  })}
                  {page.parentId
                    ? ` · ${
                        pages.find((parent) => parent.id === page.parentId)?.title ||
                        t("Untitled page")
                      }`
                    : ""}
                </Text>
              </View>
              {data.layout === "list" && <MutedArrowUpRight size={16} />}
            </Pressable>
          ))}
        </View>
        {!filtered.length && <LibraryEmpty searching={!!query} />}
        {space.hostBinding && (
          <View style={styles.section}>
            <Text style={styles.title}>{t("Computer pages")}</Text>
            <Text style={styles.muted}>
              {t(
                "Refresh imports shared pages from the linked computer. Conflicting device edits are retained for review.",
              )}
            </Text>
            <View style={styles.row}>
              {actions.refreshSpace && (
                <Button size="sm" variant="outline" disabled={reviewing} onPress={handlers.refresh}>
                  {t("Refresh computer pages")}
                </Button>
              )}
              {actions.loadReviews && (
                <Button size="sm" variant="outline" disabled={reviewing} onPress={handlers.reviews}>
                  {t("Review proposed pages")}
                </Button>
              )}
            </View>
            {!!notice && (
              <Text accessibilityLiveRegion="polite" style={styles.muted}>
                {notice}
              </Text>
            )}
            {reviews?.length === 0 && <Text style={styles.muted}>{t("No page proposals.")}</Text>}
            {reviews?.map((review) => (
              <View key={review.id} style={styles.item}>
                <Text style={styles.title}>{review.draft.title}</Text>
                <Text selectable style={styles.text}>
                  {review.draft.content}
                </Text>
                <Text style={styles.muted}>{t(reviewStatusLabel(review))}</Text>
                {review.decision === "pending" && actions.decideReview && (
                  <View style={styles.row}>
                    {(["approve", "decline"] as const).map((decision) => (
                      <Button
                        key={decision}
                        size="sm"
                        variant="outline"
                        disabled={reviewing}
                        onPress={decisions.get(review.id)?.[decision]}
                      >
                        {decision === "approve" ? t("Save page") : t("botsActions.decline")}
                      </Button>
                    ))}
                  </View>
                )}
              </View>
            ))}
          </View>
        )}
      </ChordsPanels>
    </View>
  );
}

function reviewStatusLabel(review: BotPageReview) {
  if (review.decision === "pending") return "Awaiting review";
  if (review.decision === "approved")
    return review.deleted ? "Saved page was deleted" : "Saved to computer Space";
  return "Declined";
}

interface PageChatProps {
  page: Page;
  data: DotsData;
  actions: DotsWorkspaceActions;
  close(): void;
}
function usePageChat({ page, data, actions }: PageChatProps) {
  const { t } = useTranslation();
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const dots = useMemo(
    () => data.dots.filter((entry) => canUseBotsSpace(entry, page.spaceId)),
    [data.dots, page.spaceId],
  );
  const dot = dots.find((entry) => entry.id === data.selectedDotId) ?? dots[0];
  const task = dot ? (data.tasks[dot.id] ?? "") : "";
  const existingChat =
    dot && data.chats.toReversed().find((chat) => chat.pageId === page.id && chat.dotId === dot.id);
  const display = useMemo(() => ({ label: dot?.name || t("Unnamed specialist") }), [dot?.name, t]);
  const options = useMemo(
    () =>
      dots.map((entry) => ({
        id: entry.id,
        value: entry.id,
        label: entry.name || t("Unnamed specialist"),
      })),
    [dots, t],
  );
  const handlers = useMemo(
    () => ({
      select: (selectedDotId: string) =>
        actions.change((current) => ({ ...current, selectedDotId })),
      task: (text: string) => {
        if (dot)
          actions.change((current) => ({
            ...current,
            tasks: { ...current.tasks, [dot.id]: text },
          }));
      },
      continue: () => {
        if (dot && existingChat)
          return actions.continuePageChat
            ? actions.continuePageChat(existingChat, dot, page, task)
            : actions.openChat?.(existingChat);
      },
      prepare: () => {
        if (dot) actions.prepareChat(dot, task, page);
      },
      export: async () => {
        if (!existingChat) return;
        setBusy(true);
        try {
          await actions.exportConversation!(existingChat, page.spaceId);
          setNotice(
            t(
              "Conversation export is ready in this Space’s proposed pages. Review it before saving.",
            ),
          );
        } catch {
          setNotice(
            t(
              "Could not prepare a conversation export. Refresh proposed pages before retrying. DOTS_EXPORT_FAILED",
            ),
          );
        } finally {
          setBusy(false);
        }
      },
    }),
    [actions, dot, existingChat, page, task, t],
  );
  const grant = useCallback(
    async (mode: "read" | "write") => {
      if (!dot || !existingChat) return;
      if (
        !(await actions.confirm({
          title: t("Allow shared pages in this chat?"),
          message: t(
            mode === "write"
              ? "This grants this exact Amble conversation read and write access to this specialist’s authorized Spaces on its computer. Device-only pages remain private."
              : "This grants this exact Amble conversation read access to this specialist’s authorized Spaces on its computer. Device-only pages remain private.",
          ),
          confirmLabel: t("Allow shared pages"),
          destructive: false,
        }))
      )
        return;
      setBusy(true);
      try {
        await actions.grantChatPages!(existingChat, dot, mode);
        setNotice(t("Shared page access updated for this conversation."));
      } catch {
        setNotice(
          t("Could not grant page access. Check the linked computer and retry. DOTS_GRANT_FAILED"),
        );
      } finally {
        setBusy(false);
      }
    },
    [actions, dot, existingChat, t],
  );
  const grants = useMemo(
    () => ({ read: () => grant("read"), write: () => grant("write") }),
    [grant],
  );
  let prepareLabel = existingChat ? "New page chat" : "Prepare page chat";
  if (actions.preparing) prepareLabel = "Preparing…";
  return {
    t,
    notice,
    busy,
    dot,
    task,
    existingChat,
    display,
    options,
    handlers,
    grants,
    prepareLabel,
  };
}

function PageChat({
  page,
  data,
  actions,
  close,
  style,
}: PageChatProps & { style?: StyleProp<ViewStyle> }) {
  const styles = useChordsStyles();
  const {
    t,
    notice,
    busy,
    dot,
    task,
    existingChat,
    display,
    options,
    handlers,
    grants,
    prepareLabel,
  } = usePageChat({ page, data, actions, close });
  return (
    <View style={[styles.pageChat, style]}>
      <View style={styles.between}>
        <Text style={styles.title}>{t("Page conversation")}</Text>
        <Button variant="ghost" size="sm" onPress={close}>
          {t("Close")}
        </Button>
      </View>
      {dot ? (
        <>
          <SelectField
            label={t("Specialist")}
            value={dot.id}
            selectedDisplay={display}
            placeholder={t("Choose a specialist")}
            emptyText={t("No specialists")}
            options={options}
            onChange={handlers.select}
          />
          <Text style={styles.muted}>
            {t(
              existingChat
                ? "Continue stages the current page and question in the saved conversation for review. Existing composer text and attachments stay in place."
                : "Include a snapshot of this page with your question. You can review it before sending.",
            )}
          </Text>
          <FormTextInput
            key={dot.id}
            accessibilityLabel={t("Page question")}
            initialValue={task}
            multiline
            maxLength={16000}
            style={styles.task}
            onChangeText={handlers.task}
          />
          {existingChat && (
            <Button variant="default" disabled={actions.preparing} onPress={handlers.continue}>
              {t("Continue page chat")}
            </Button>
          )}
          {existingChat?.agentId && actions.grantChatPages && (
            <View style={styles.row}>
              {(["read", "write"] as const).map((mode) => (
                <Button
                  key={mode}
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onPress={grants[mode]}
                >
                  {mode === "read"
                    ? t("Allow reading shared pages")
                    : t("Allow editing shared pages")}
                </Button>
              ))}
            </View>
          )}
          {existingChat?.agentId &&
            data.spaces.find((space) => space.id === page.spaceId)?.hostBinding &&
            actions.exportConversation && (
              <Button variant="outline" size="sm" disabled={busy} onPress={handlers.export}>
                {t("Review chat as a page")}
              </Button>
            )}
          {!!notice && (
            <Text accessibilityLiveRegion="polite" style={styles.muted}>
              {notice}
            </Text>
          )}
          <Button
            variant={existingChat ? "outline" : "default"}
            disabled={
              actions.preparing || data.chats.length >= 512 || !task.trim() || !dot.name.trim()
            }
            onPress={handlers.prepare}
          >
            {t(prepareLabel)}
          </Button>
          {data.chats.length >= 512 && (
            <Text style={styles.muted}>
              {t(
                "The 512 saved chat links are full. Clear chat links in Bots settings to start another. Existing conversations stay in History.",
              )}
            </Text>
          )}
          {(!task.trim() || !dot.name.trim()) && (
            <Text style={styles.muted}>
              {t("Enter a question and give the specialist a name to continue.")}
            </Text>
          )}
        </>
      ) : (
        <Text style={styles.muted}>
          {t("Authorize this Space in a specialist’s settings to ask about this page.")}
        </Text>
      )}
    </View>
  );
}

function pageDescendants(pages: DotsData["pages"], pageId: string) {
  const descendants = new Set([pageId]);
  let found = true;
  while (found) {
    found = false;
    for (const item of pages)
      if (item.parentId && descendants.has(item.parentId) && !descendants.has(item.id)) {
        descendants.add(item.id);
        found = true;
      }
  }
  return descendants;
}

interface PageDocumentProps {
  page: Page;
  data: DotsData;
  actions: DotsWorkspaceActions;
  compact: boolean;
  active?: boolean;
}

function usePageDocument({ page, data, actions }: PageDocumentProps) {
  const { t } = useTranslation();
  const [source, setSource] = useState(false);
  const [outline, setOutline] = useState(false);
  const [chat, setChat] = useState(false);
  const [move, setMove] = useState(false);
  const [notice, setNotice] = useState("");
  const [reviewingVersion, setReviewingVersion] = useState(false);
  const descendants = useMemo(() => pageDescendants(data.pages, page.id), [data.pages, page.id]);
  const update = useCallback(
    (patch: Partial<Pick<Page, "title" | "content" | "parentId">>) =>
      actions.change((current) => editPage(current, page.id, patch, Date.now())),
    [actions, page.id],
  );
  const handlers = useMemo(
    () => ({
      back: () => actions.change((current) => ({ ...current, selectedPageId: null })),
      outline: () => setOutline((value) => !value),
      chat: () => setChat((value) => !value),
      closeOutline: () => setOutline(false),
      closeChat: () => setChat(false),
      closeVersion: () => setReviewingVersion(false),
      save: () => actions.save?.(),
      source: () => setSource((value) => !value),
      move: () => setMove((value) => !value),
      subpage: () =>
        actions.change((current) =>
          addPage(current, actions.createId(), page.spaceId, page.id, Date.now()),
        ),
      newPage: () =>
        actions.change((current) =>
          addPage(current, actions.createId(), page.spaceId, null, Date.now()),
        ),
      export: () => actions.exportPage?.(page),
      copyLink: () => actions.copyPageLink?.(page),
      openSource: () => {
        if (page.provenance) actions.openSource?.(page.provenance);
      },
      parent: (parentId: string) => {
        update({ parentId: parentId || null });
        setMove(false);
      },
      title: (title: string) => update({ title }),
      content: (content: string) => update({ content }),
      pageLink: (href: string) => {
        const location = readBotsLocation(href);
        if (location && selectBotsLocation(data, location) !== data)
          actions.change((current) => selectBotsLocation(current, location));
        else setNotice(t("This page is not available on this device."));
      },
      share: async () => {
        if (
          !(await actions.confirm({
            title: t("Share page with linked computer?"),
            message: t(
              "This sends the current title and content to the linked computer. Its Bots page tools may use the shared page under your grants.",
            ),
            confirmLabel: t("Share page"),
            destructive: false,
          }))
        )
          return;
        try {
          await actions.sharePage?.(page);
          setNotice(t("Page shared with the linked computer."));
        } catch {
          setNotice(
            t(
              "Could not confirm sharing. Your draft and exact request are retained. Retry Share to recover that request. Share a parent page first; use Load computer version to review a revision conflict. DOTS_HOST_SHARE_FAILED",
            ),
          );
        }
      },
      load: () => setReviewingVersion(true),
      deleteHost: async () => {
        if (
          !(await actions.confirm({
            title: t("Delete computer page?"),
            message: t(
              "This deletes the shared page on the linked computer and removes its device copy. Subpages remain. Download Markdown first to keep a copy.",
            ),
            confirmLabel: t("Delete computer page"),
            destructive: true,
          }))
        )
          return;
        try {
          await actions.deleteHostPage?.(page);
        } catch {
          setNotice(
            t(
              "Could not confirm deletion. The exact request is retained; retry Delete computer page to recover it. DOTS_HOST_DELETE_FAILED",
            ),
          );
        }
      },
      remove: async () => {
        if (
          await actions.confirm({
            title: t(page.sharedBase ? "Remove device copy?" : "Delete page?"),
            message: t(
              page.sharedBase
                ? "This removes this device copy. The shared page remains on the computer and can be imported again with Refresh computer pages."
                : "This deletes this page. Its subpages remain in the Space.",
            ),
            confirmLabel: t(page.sharedBase ? "Remove device copy" : "Delete page"),
            destructive: true,
          })
        )
          actions.change((current) => removePage(current, page.id));
      },
    }),
    [actions, page, data, t, update],
  );
  const pageHandlers = useMemo(
    () =>
      new Map(
        data.pages.map((item) => [
          item.id,
          () => actions.change((current) => ({ ...current, selectedPageId: item.id })),
        ]),
      ),
    [data.pages, actions],
  );
  const parentDisplay = useMemo(
    () => ({
      label: data.pages.find((item) => item.id === page.parentId)?.title || t("Space root"),
    }),
    [data.pages, page.parentId, t],
  );
  const parentOptions = useMemo(
    () => [
      { id: "root", value: "", label: t("Space root") },
      ...data.pages
        .filter((item) => item.spaceId === page.spaceId && !descendants.has(item.id))
        .map((item) => ({ id: item.id, value: item.id, label: item.title || t("Untitled page") })),
    ],
    [data.pages, page.spaceId, descendants, t],
  );

  return {
    t,
    source,
    outline,
    chat,
    move,
    notice,
    reviewingVersion,
    setNotice,
    handlers,
    pageHandlers,
    parentDisplay,
    parentOptions,
  };
}

export function PageDocument({ page, data, actions, compact, active = true }: PageDocumentProps) {
  const styles = useChordsStyles();
  const {
    t,
    source,
    outline,
    chat,
    move,
    notice,
    reviewingVersion,
    setNotice,
    handlers,
    pageHandlers,
    parentDisplay,
    parentOptions,
  } = usePageDocument({ page, data, actions, compact });
  const space = data.spaces.find((entry) => entry.id === page.spaceId);
  const pluginSelection = useMemo(
    () => ({
      space: { id: page.spaceId, name: space?.name ?? "" },
      page: { id: page.id, title: page.title },
    }),
    [page.spaceId, page.id, page.title, space?.name],
  );
  const pluginScope = useChordsScope(space?.hostBinding?.serverId ?? null, pluginSelection, active);
  const latest = useRef({ page, data, actions, active });
  latest.current = { page, data, actions, active };
  const conflictPorts = useMemo<BotsPageConflictPorts>(
    () => ({
      current: (candidate) => {
        const current = latest.current;
        const binding = current.data.spaces.find(
          (candidateSpace) => candidateSpace.id === candidate.spaceId,
        )?.hostBinding;
        const hostSource = candidate.sharedBase ?? candidate.pendingShare;
        return (
          current.active &&
          current.data.selectedPageId === candidate.id &&
          current.page.id === candidate.id &&
          current.page.revision === candidate.revision &&
          !!hostSource &&
          binding?.serverId === hostSource.serverId &&
          (binding.spaceId ?? candidate.spaceId) === hostSource.spaceId &&
          (current.actions.canReplacePage?.(candidate) ?? true)
        );
      },
      readPage: async (candidate) => {
        if (!latest.current.actions.readLatestPage) throw new Error("DOTS_HOST_READ_FAILED");
        return latest.current.actions.readLatestPage(candidate);
      },
      loadReviewed: async (candidate, revision) => {
        if (!latest.current.actions.loadLatestPage) throw new Error("DOTS_HOST_READ_FAILED");
        await latest.current.actions.loadLatestPage(candidate, revision);
      },
      exportDraft: (candidate) => latest.current.actions.exportPage?.(candidate),
    }),
    [],
  );
  return (
    <View style={styles.document}>
      <BotsPageConflictReview
        visible={active && reviewingVersion}
        page={page}
        ports={conflictPorts}
        confirm={actions.confirm}
        onClose={handlers.closeVersion}
      />
      <View style={styles.documentTopbar}>
        <Button variant="ghost" size="sm" leftIcon={ArrowLeft} onPress={handlers.back}>
          {t("All pages")}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          leftIcon={PanelLeft}
          accessibilityLabel={t("Toggle page outline")}
          onPress={handlers.outline}
        />
        <Button variant="ghost" size="sm" leftIcon={MessageCircle} onPress={handlers.chat}>
          {t("Chat about this page")}
        </Button>
        <PageDocumentMenu
          page={page}
          data={data}
          actions={actions}
          source={source}
          active={active}
          handlers={handlers}
        />
      </View>
      {!!notice && (
        <Text accessibilityRole="alert" style={styles.error}>
          {notice}
        </Text>
      )}
      <ChordsPanels scope={pluginScope} location="page" label={t("Document")}>
        <View style={compact ? styles.stacked : styles.columns}>
          {outline && (
            <View style={[styles.outline, compact && styles.pageAsideCompact]}>
              <View style={styles.between}>
                <Text style={styles.title}>{t("Pages")}</Text>
                <Button
                  size="sm"
                  variant="ghost"
                  onPress={handlers.closeOutline}
                  accessibilityLabel={t("Close page outline")}
                >
                  {t("Close")}
                </Button>
              </View>
              <Button size="sm" variant="ghost" leftIcon={Plus} onPress={handlers.newPage}>
                {t("New page")}
              </Button>
              {pageTree(data.pages, page.spaceId, "").map(({ page: item, depth }) => (
                <Button
                  key={item.id}
                  variant={item.id === page.id ? "secondary" : "ghost"}
                  size="sm"
                  aria-current={item.id === page.id ? "page" : undefined}
                  onPress={pageHandlers.get(item.id)}
                >{`${"› ".repeat(Math.min(depth, 4))}${item.title || t("Untitled page")}`}</Button>
              ))}
            </View>
          )}
          <View style={[styles.documentArticle, !compact && styles.documentArticleBeside]}>
            {move && (
              <SelectField
                label={t("Move under")}
                value={page.parentId ?? ""}
                selectedDisplay={parentDisplay}
                placeholder={t("Choose parent page")}
                emptyText={t("No pages")}
                options={parentOptions}
                onChange={handlers.parent}
              />
            )}
            <FormTextInput
              appearance="flush"
              accessibilityLabel={t("Page title")}
              initialValue={page.title}
              maxLength={160}
              style={styles.documentTitle}
              placeholder={t("Untitled page")}
              onChangeText={handlers.title}
            />
            <DocumentEditor
              page={page}
              source={source}
              onChange={handlers.content}
              onNotice={setNotice}
              onSave={handlers.save}
              onPageLink={handlers.pageLink}
              extensionScope={pluginScope}
            />
          </View>
          {chat && (
            <PageChat
              page={page}
              data={data}
              actions={actions}
              close={handlers.closeChat}
              style={compact && styles.pageAsideCompact}
            />
          )}
        </View>
      </ChordsPanels>
    </View>
  );
}

function PageDocumentMenu({
  page,
  data,
  actions,
  source,
  active,
  handlers,
}: {
  page: Page;
  data: DotsData;
  actions: DotsWorkspaceActions;
  source: boolean;
  active: boolean;
  handlers: ReturnType<typeof usePageDocument>["handlers"];
}) {
  const styles = useChordsStyles();
  const { t } = useTranslation();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        accessibilityRole="button"
        accessibilityLabel={t("More page actions")}
        style={styles.menuControl}
      >
        <MutedMoreHorizontal size={18} />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="bottom" align="end" width={240}>
        <DropdownMenuItem onSelect={handlers.save}>{t("Save now")}</DropdownMenuItem>
        {supportsVisualEditor && (
          <DropdownMenuItem onSelect={handlers.source}>
            {source ? t("Visual editor") : t("Markdown source")}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={handlers.move}>{t("Move page")}</DropdownMenuItem>
        <DropdownMenuItem onSelect={handlers.subpage}>{t("New subpage")}</DropdownMenuItem>
        <DropdownMenuItem onSelect={handlers.export}>{t("Download Markdown")}</DropdownMenuItem>
        <ChordsPageExports page={page} data={data} active={active} />
        {actions.copyPageLink && (
          <DropdownMenuItem onSelect={handlers.copyLink}>{t("Copy page link")}</DropdownMenuItem>
        )}
        <BotsPageChatLinkMenuItem page={page} onOpen={actions.openSource} />
        {data.spaces.find((space) => space.id === page.spaceId)?.hostBinding &&
          actions.sharePage && (
            <DropdownMenuItem onSelect={handlers.share}>
              {t("Share page with computer")}
            </DropdownMenuItem>
          )}
        {(page.sharedBase || page.pendingShare) && actions.loadLatestPage && (
          <DropdownMenuItem onSelect={handlers.load}>{t("Load computer version")}</DropdownMenuItem>
        )}
        {page.sharedBase && actions.deleteHostPage && (
          <DropdownMenuItem onSelect={handlers.deleteHost}>
            {t("Delete computer page")}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={handlers.remove}>
          {t(page.sharedBase ? "Remove device copy" : "Delete page")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
