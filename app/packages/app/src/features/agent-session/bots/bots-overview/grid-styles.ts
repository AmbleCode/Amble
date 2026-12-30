import { StyleSheet } from "react-native-unistyles";

/** The Home grid's cells: four across a phone (two while there are few), fixed where wider. */
export const gridStyles = StyleSheet.create(() => ({
  grid: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-start", rowGap: 8 },
  /** Holds the section of the tile in hand above the others. */
  raised: { zIndex: 1 },
  cell: { width: 112 },
  cellCompact: { width: "25%" },
  cellCompactFew: { width: "50%" },
}));

export function gridCell(compact: boolean, count: number) {
  const few = count <= 4;
  if (!compact) return { style: gridStyles.cell, faceSize: few ? 72 : 64 };
  return few
    ? { style: gridStyles.cellCompactFew, faceSize: 96 }
    : { style: gridStyles.cellCompact, faceSize: 64 };
}
