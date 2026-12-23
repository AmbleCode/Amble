import { useCallback, useMemo, useRef, useState, type ChangeEvent } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import RefreshCw from "lucide-react-native/icons/refresh-cw";
import Trash2 from "lucide-react-native/icons/trash";
import Upload from "lucide-react-native/icons/upload";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { useDropdownMenuClose } from "@/components/ui/dropdown-menu";
import { PressHighlight } from "@/components/ui/press-highlight";
import { AnimatedPet } from "./animated-pet";
import { customChoiceId, nameFromFile, SHEET_PROBLEM_MESSAGES } from "./custom-pets";
import { packSheetFile, prepareSheetFile } from "./pet-pack-image";
import { useCustomPetsStore } from "./custom-pets-store";
import type { PetEntry } from "./petdex";
import { useHostPetsStore } from "./host-pets";
import { removeImportedPet, useCustomPets } from "./use-pet";

const ACCEPT = "image/webp,image/png,image/jpeg";
const HIDDEN_INPUT = { display: "none" } as const;

const SELECTED = { selected: true };
const UNSELECTED = { selected: false };

const REBUILDABLE_WIDTH = 1536;

/**
 * Rebuilds an imported pet's sheet with the pet packer and holds the result as a preview. The
 * stored original is untouched until the person accepts the rebuilt one.
 */
function useRebuild(pet: PetEntry) {
  const record = useCustomPetsStore((state) => state.pets.find((entry) => entry.id === pet.slug));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [rebuilt, setRebuilt] = useState<{ file: File; url: string } | null>(null);
  const available = Boolean(record && Math.abs(record.width - REBUILDABLE_WIDTH) <= 6);
  const drop = useCallback((value: { url: string } | null) => {
    if (value) URL.revokeObjectURL(value.url);
  }, []);
  const start = useCallback(async () => {
    setBusy(true);
    setProblem(null);
    const stored = (await useCustomPetsStore.getState().blobs()).find(
      (entry) => entry.record.id === pet.slug,
    );
    const result = stored ? await packSheetFile(stored.blob, pet.displayName) : null;
    setBusy(false);
    if (!result || !result.ok) {
      setProblem(SHEET_PROBLEM_MESSAGES[result && !result.ok ? result.problem : "unreadable"]);
      return;
    }
    setRebuilt((previous) => {
      drop(previous);
      return { file: result.file, url: URL.createObjectURL(result.file) };
    });
  }, [drop, pet.displayName, pet.slug]);
  const accept = useCallback(async () => {
    if (!rebuilt) return;
    const result = await useCustomPetsStore.getState().replaceSheet(pet.slug, rebuilt.file);
    if (!result.ok) {
      setProblem(SHEET_PROBLEM_MESSAGES[result.problem]);
      return;
    }
    void useHostPetsStore.getState().upload(result.record, rebuilt.file);
    drop(rebuilt);
    setRebuilt(null);
  }, [drop, pet.slug, rebuilt]);
  const discard = useCallback(() => {
    drop(rebuilt);
    setRebuilt(null);
  }, [drop, rebuilt]);
  return { available, busy, problem, preview: rebuilt?.url ?? null, start, accept, discard };
}

/** An imported pet as its own idle animation, with no name; the name is its accessible label. */
function MyPetTile({
  pet,
  selected,
  onChoose,
}: {
  pet: PetEntry;
  selected: boolean;
  onChoose(choice: string): void;
}) {
  const { t } = useTranslation();
  const close = useDropdownMenuClose();
  const use = useCallback(() => {
    onChoose(customChoiceId(pet.slug));
    close();
  }, [close, onChoose, pet.slug]);
  const remove = useCallback(() => {
    void removeImportedPet(pet.slug);
  }, [pet.slug]);
  const rebuild = useRebuild(pet);
  const tileStyle = useMemo(() => [styles.tile, selected && styles.tileSelected], [selected]);
  return (
    <View style={styles.cell}>
      <PressHighlight
        accessibilityRole="button"
        accessibilityLabel={pet.displayName}
        accessibilityState={selected ? SELECTED : UNSELECTED}
        onPress={use}
        style={tileStyle}
        testID={`bot-pet-mine-${pet.slug}`}
      >
        <AnimatedPet spritesheetUrl={pet.spritesheetUrl} state="idle" size={44} />
      </PressHighlight>
      <View style={styles.actions}>
        {rebuild.available ? (
          <Button
            variant="ghost"
            size="sm"
            leftIcon={RefreshCw}
            disabled={rebuild.busy}
            accessibilityLabel={t("Rebuild {{name}}", { name: pet.displayName })}
            onPress={rebuild.start}
            testID={`bot-pet-rebuild-${pet.slug}`}
          />
        ) : null}
        <Button
          variant="ghost"
          size="sm"
          leftIcon={Trash2}
          accessibilityLabel={t("Remove {{name}}", { name: pet.displayName })}
          onPress={remove}
          testID={`bot-pet-remove-${pet.slug}`}
        />
      </View>
      {rebuild.preview ? (
        <View style={styles.preview} testID={`bot-pet-rebuilt-${pet.slug}`}>
          <AnimatedPet spritesheetUrl={rebuild.preview} state="idle" size={44} />
          <Button size="sm" onPress={rebuild.accept}>
            {t("Use rebuilt")}
          </Button>
          <Button variant="ghost" size="sm" onPress={rebuild.discard}>
            {t("Keep original")}
          </Button>
        </View>
      ) : null}
      {rebuild.problem ? (
        <Text style={styles.problem} accessibilityRole="alert">
          {t(rebuild.problem)}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * Lets a person bring their own pet: a WebP or PNG sprite sheet from their computer (8 columns by
 * 9 rows of 192 × 208, the petdex layout). It is stored on this device only, so nothing is
 * uploaded and it is the person's own responsibility to have the right to use the art.
 */
export function PetImport({
  choice,
  onChoose,
}: {
  choice?: string;
  onChoose(choice: string): void;
}) {
  const { t } = useTranslation();
  const close = useDropdownMenuClose();
  const input = useRef<HTMLInputElement | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const mine = useCustomPets();
  const choose = useCallback(() => input.current?.click(), []);
  const picked = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = "";
      if (!file) return;
      setBusy(true);
      setProblem(null);
      const name = nameFromFile(file.name) || "My pet";
      // A sheet an agent drew (any layout) is packed into the petdex atlas first.
      const prepared = await prepareSheetFile(file, name);
      if (!prepared.ok) {
        setBusy(false);
        setProblem(SHEET_PROBLEM_MESSAGES[prepared.problem]);
        return;
      }
      const result = await useCustomPetsStore.getState().importSheet({ file: prepared.file, name });
      setBusy(false);
      if (!result.ok) {
        setProblem(SHEET_PROBLEM_MESSAGES[result.problem]);
        return;
      }
      // Copy it to the person's computers so their other devices can show it. Failure leaves it local.
      const stored = useCustomPetsStore.getState().pets.find((pet) => pet.id === result.id);
      if (stored) void useHostPetsStore.getState().upload(stored, prepared.file);
      onChoose(customChoiceId(result.id));
      close();
    },
    [close, onChoose],
  );
  return (
    <View style={styles.root} testID="bot-pet-import">
      <Button
        variant="outline"
        size="sm"
        leftIcon={Upload}
        disabled={busy}
        onPress={choose}
        testID="bot-pet-import-button"
      >
        {t("Import your own pet…")}
      </Button>
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        style={HIDDEN_INPUT}
        onChange={picked}
        data-testid="bot-pet-import-input"
        aria-label={t("Import your own pet")}
      />
      {problem ? (
        <Text style={styles.problem} accessibilityRole="alert" testID="bot-pet-import-problem">
          {t(problem)}
        </Text>
      ) : null}
      <Text style={styles.note}>
        {t("Kept on this device and your connected computers. Use art you have the right to use.")}
      </Text>
      {mine.length > 0 ? (
        <View style={styles.list} testID="bot-pet-mine">
          <Text style={styles.heading}>{t("Your pets")}</Text>
          <View style={styles.grid}>
            {mine.map((pet) => (
              <MyPetTile
                key={pet.slug}
                pet={pet}
                selected={choice === customChoiceId(pet.slug)}
                onChoose={onChoose}
              />
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { gap: theme.spacing[2], paddingHorizontal: theme.spacing[2] },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, textAlign: "center" },
  problem: { color: theme.colors.destructive, fontSize: theme.fontSize.sm, textAlign: "center" },
  heading: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  list: { gap: theme.spacing[1] },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  cell: { alignItems: "center", gap: theme.spacing[1] },
  actions: { flexDirection: "row" },
  preview: { alignItems: "center", gap: theme.spacing[1] },
  tile: {
    width: 56,
    height: 56,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.lg,
    borderWidth: 2,
    borderColor: "transparent",
  },
  tileSelected: { borderColor: theme.colors.accent, backgroundColor: theme.colors.surface2 },
}));
