import { memo, useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { useDropdownMenuClose } from "@/components/ui/dropdown-menu";
import { PressHighlight } from "@/components/ui/press-highlight";
import { SearchField } from "@/components/ui/search-field";
import { AnimatedPet } from "./animated-pet";
import { OFFERED_PETS, petChoiceId, searchPets, type PetdexEntry } from "./petdex";
import { PetImport } from "./pet-import";
import { usePet } from "./use-pet";

const PAGE = 18;
const SELECTED = { selected: true };
const UNSELECTED = { selected: false };

const PetTile = memo(function PetTile({
  pet,
  selected,
  onChoose,
}: {
  pet: PetdexEntry;
  selected: boolean;
  onChoose(choice: string): void;
}) {
  const close = useDropdownMenuClose();
  const press = useCallback(() => {
    onChoose(petChoiceId(pet.slug));
    close();
  }, [close, onChoose, pet.slug]);
  const style = useMemo(() => [styles.tile, selected && styles.tileSelected], [selected]);
  return (
    <PressHighlight
      accessibilityRole="button"
      accessibilityLabel={
        "custom" in pet ? pet.displayName : `${pet.displayName} by ${pet.creator}`
      }
      accessibilityState={selected ? SELECTED : UNSELECTED}
      onPress={press}
      style={style}
      testID={`song-pet-${pet.slug}`}
    >
      <AnimatedPet spritesheetUrl={pet.spritesheetUrl} state="idle" size={40} still />
    </PressHighlight>
  );
});

/**
 * Animated companions from the public petdex catalog. A choice
 * is saved as `pet:<slug>`; the bot then plays the working, waiting, failed or idle animation its
 * agent is in. The catalog is read only when this list is opened.
 */
export function PetGallery({
  choice,
  onChoose,
}: {
  choice: string | undefined;
  onChoose(choice: string): void;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const matches = useMemo(() => searchPets(OFFERED_PETS, query), [query]);
  const change = useCallback((value: string) => {
    setQuery(value);
    setLimit(PAGE);
  }, []);
  const more = useCallback(() => setLimit((current) => current + PAGE), []);
  const clearAccessibilityLabel = t("Clear search");
  const chosen = usePet(choice);
  return (
    <View style={styles.root} testID="song-pet-gallery">
      <Text style={styles.heading}>{t("Animated pets")}</Text>
      <PetImport choice={choice} onChoose={onChoose} />
      <SearchField
        value={query}
        onChangeText={change}
        placeholder={t("Search pets")}
        clearAccessibilityLabel={clearAccessibilityLabel}
        size="sm"
        style={styles.search}
        testID="song-pet-search"
      />
      {chosen && !("custom" in chosen) ? (
        <Text style={styles.note} testID="song-pet-credit">
          {t("{{name}} by {{creator}}", { name: chosen.displayName, creator: chosen.creator })}
        </Text>
      ) : null}
      {matches.length === 0 ? <Text style={styles.note}>{t("No pets match.")}</Text> : null}
      <View style={styles.grid}>
        {matches.slice(0, limit).map((pet) => (
          <PetTile
            key={pet.slug}
            pet={pet}
            selected={choice === petChoiceId(pet.slug)}
            onChoose={onChoose}
          />
        ))}
      </View>
      {matches.length > limit ? (
        <PressHighlight
          accessibilityRole="button"
          onPress={more}
          style={styles.more}
          testID="song-pet-more"
        >
          <Text style={styles.note}>{t("Show more")}</Text>
        </PressHighlight>
      ) : null}
      <Text style={styles.note}>
        {t(
          "Pets are shared on petdex.dev under licences their creators chose that allow commercial use.",
        )}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { gap: theme.spacing[2], padding: theme.spacing[2] },
  heading: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  search: { maxWidth: "100%" },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, textAlign: "center" },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: theme.spacing[1] },
  tile: {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.lg,
    borderWidth: 2,
    borderColor: "transparent",
  },
  tileSelected: { borderColor: theme.colors.accent, backgroundColor: theme.colors.surface2 },
  more: {
    alignItems: "center",
    paddingVertical: theme.spacing[2],
    borderRadius: theme.borderRadius.md,
  },
}));
