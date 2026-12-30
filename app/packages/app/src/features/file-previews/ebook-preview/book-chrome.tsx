import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import {
  ReaderHeader,
  ReaderFindBar,
  type useReaderFind,
} from "@/features/file-previews/reader-chrome";
import type { EbookModel } from "./model";
import type { BookPresentation } from "./layout/presentation-toggle";
import { ebookText } from "./strings";

export function BookChrome({
  presentation,
  layoutNotes,
  find,
  wholeBook,
  toggleScope,
  children,
}: {
  presentation: BookPresentation;
  layoutNotes: string[];
  find: ReturnType<typeof useReaderFind>;
  wholeBook: boolean;
  toggleScope(): void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <>
      <ReaderHeader
        format="EPUB"
        fidelityKind={presentation === "layout" ? "content-preview" : "reflowed-text"}
        fidelityDetails={presentation === "layout" ? layoutNotes : ebookText(t, "ebook.fidelity")}
        tools={children}
      />
      <BookFind find={find} wholeBook={wholeBook} toggleScope={toggleScope} />
    </>
  );
}
/** Book name and chapter, shown in the same bar as the zoom controls. */
export function BookLocation({
  model,
  fileName,
  index,
  onSelect,
}: {
  model: EbookModel;
  fileName: string;
  index: number;
  onSelect(id: string): void;
}) {
  return (
    <View style={styles.location}>
      <Text style={styles.title} numberOfLines={1}>
        {model.title || fileName}
        {model.author ? <Text style={styles.muted}>{` · ${model.author}`}</Text> : null}
      </Text>
      <ChapterPicker model={model} index={index} onSelect={onSelect} />
    </View>
  );
}
function BookFind({
  find,
  wholeBook,
  toggleScope,
}: {
  find: ReturnType<typeof useReaderFind>;
  wholeBook: boolean;
  toggleScope(): void;
}) {
  const { t } = useTranslation();
  const state = useMemo(() => ({ selected: wholeBook }), [wholeBook]);
  if (!find.open) return null;
  return (
    <>
      <Button variant="ghost" size="sm" accessibilityState={state} onPress={toggleScope}>
        {ebookText(t, wholeBook ? "ebook.find" : "ebook.searchBook")}
      </Button>
      <ReaderFindBar
        {...find}
        onChangeQuery={find.setQuery}
        onNext={find.next}
        onPrevious={find.previous}
        onClose={find.closeFind}
        onRetry={find.retry}
      />
    </>
  );
}
function ChapterPicker({
  model,
  index,
  onSelect,
}: {
  model: EbookModel;
  index: number;
  onSelect(id: string): void;
}) {
  const { t } = useTranslation();
  const anchor = useRef<View>(null);
  const [open, setOpen] = useState(false);
  const show = useCallback(() => setOpen(true), []);
  const items = useMemo(
    () => model.chapters.map((chapter) => ({ id: chapter.id, label: chapter.label })),
    [model],
  );
  return (
    <>
      <View ref={anchor} style={styles.picker}>
        <Button
          variant="ghost"
          size="sm"
          accessibilityLabel={ebookText(t, "ebook.chapter")}
          onPress={show}
        >
          {model.chapters[index].label}
        </Button>
      </View>
      <Combobox
        options={items}
        value={model.chapters[index].id}
        onSelect={onSelect}
        title={ebookText(t, "ebook.chapter")}
        searchable
        anchorRef={anchor}
        open={open}
        onOpenChange={setOpen}
      />
    </>
  );
}
const styles = StyleSheet.create((theme) => ({
  location: {
    flexDirection: "row",
    alignItems: "center",
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 0,
    gap: theme.spacing[2],
  },
  title: { flexShrink: 1, color: theme.colors.foreground, fontSize: theme.fontSize.base },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  picker: { flexShrink: 0, maxWidth: "50%" },
}));
