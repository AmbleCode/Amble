// A dashboard artifact drawn with the cards a Bot's own charts and tables use.
import { useMemo } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { GenerativeResult } from "@getpaseo/protocol/bot-generative-results";
import { parseDashboard } from "@getpaseo/protocol/artifact-dashboard";
import {
  BarChartCard,
  LineChartCard,
  MetricsCard,
  PieChartCard,
  ProgressCard,
  TableCard,
} from "../bots/generative-results/cards";

function Block({ block }: { block: GenerativeResult }) {
  switch (block.component) {
    case "show_metrics":
      return <MetricsCard value={block.value} />;
    case "show_bar_chart":
      return <BarChartCard value={block.value} />;
    case "show_line_chart":
      return <LineChartCard value={block.value} />;
    case "show_pie_chart":
      return <PieChartCard value={block.value} />;
    case "show_progress":
      return <ProgressCard value={block.value} />;
    case "show_table":
      return <TableCard value={block.value} />;
    default:
      return null;
  }
}

/** Null when the content is not a dashboard this app can read. */
export function useDashboard(content: string): GenerativeResult[] | null {
  return useMemo(() => parseDashboard(content), [content]);
}

export function Dashboard({ blocks }: { blocks: GenerativeResult[] }) {
  return (
    <View style={styles.blocks} testID="artifact-dashboard">
      {blocks.map((block, index) => (
        // Blocks have no ids and never reorder within a version.
        // oxlint-disable-next-line react/no-array-index-key
        <Block key={index} block={block} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  blocks: { gap: theme.spacing[4] },
}));
