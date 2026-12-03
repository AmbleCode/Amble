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
  model,
  fileName,
  index,
  presentation,
  layoutNotes,
  find,
  wholeBook,
  toggleScope,
  onSelect,
  children,
}: {
  model: EbookModel;
  fileName: string;
  index: number;
  presentation: BookPresentation;
  layoutNotes: string[];
  find: ReturnType<typeof useReaderFind>;
  wholeBook: boolean;
  toggleScope(): void;
  onSelect(id: string): void;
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
      <View style={styles.header}>
        <Text style={styles.title} numberOfLines={2}>
          {model.title || fileName}
        </Text>
        {model.author ? <Text style={styles.muted}>{model.author}</Text> : null}
      </View>
      <ChapterPicker model={model} index={index} onSelect={onSelect} />
    </>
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
    <View style={styles.navigation}>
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
      <Text style={styles.muted}>
        {index + 1} / {model.chapters.length}
      </Text>
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  header: {
    padding: theme.spacing[4],
    gap: theme.spacing[1],
    borderBottomWidth: 1,
    borderColor: theme.colors.border,
  },
  title: { color: theme.colors.foreground, fontSize: theme.fontSize.xl },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  navigation: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: theme.spacing[3],
    gap: theme.spacing[2],
  },
  picker: { flex: 1, minWidth: 0 },
}));
