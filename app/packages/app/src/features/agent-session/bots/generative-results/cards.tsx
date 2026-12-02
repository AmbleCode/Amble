// The display cards a Bot draws (ADR-0347). Portions Copyright (c) 2026 CopilotKit. MIT License;
// see legal/third-party-notices.txt. Modified by Amble: drawn with React Native and
// Amble's tokens, with every value also readable as text, and no links.
import { useCallback, useState } from "react";
import { ScrollView, Text, View, type LayoutChangeEvent } from "react-native";
import Svg, { Circle, Polygon, Polyline } from "react-native-svg";
import type {
  BarChartArgs,
  ChecklistArgs,
  LineChartArgs,
  MetricsArgs,
  NoticeArgs,
  PieChartArgs,
  ProgressArgs,
  QuoteArgs,
  RecordArgs,
  TableArgs,
} from "@getpaseo/protocol/song-generative-results";
import { Button } from "@/components/ui/button";
import { identityColor, type IdentityColorName } from "@/styles/identity-colors";
import { CardFrame, keyed, Provenance, styles, ToneBadge, useGenerativeText } from "./frame";
import {
  formatFigure,
  linePoints,
  lineRange,
  pieSlices,
  sortedRows,
  type TableSort,
} from "./model";

// Series colors identify; they never say whether a value is good or bad.
const SERIES: readonly IdentityColorName[] = [
  "blue",
  "emerald",
  "orange",
  "violet",
  "pink",
  "teal",
  "amber",
  "indigo",
];
const seriesColor = (index: number) => identityColor(SERIES[index % SERIES.length]!);

function Bar({ share, color }: { share: number; color: string }) {
  const width = `${Math.max(0, Math.min(1, share)) * 100}%` as const;
  return (
    <View style={styles.track}>
      <View style={[styles.fill, { width, backgroundColor: color }]} />
    </View>
  );
}

export function BarChartCard({ value }: { value: BarChartArgs }) {
  const largest = Math.max(...value.points.map((point) => Math.abs(point.value)), 0);
  return (
    <CardFrame title={value.title} caption={value.caption} testID="bot-generative-bar">
      <View style={styles.list}>
        {keyed(value.points, (entry) => entry.label).map(({ item: point, key }) => (
          <View
            key={key}
            accessible
            accessibilityLabel={`${point.label}: ${formatFigure(point.value)}`}
            style={styles.stack}
          >
            <View style={styles.spread}>
              <Text selectable style={styles.text}>
                {point.label}
              </Text>
              <Text selectable style={styles.figure}>
                {formatFigure(point.value)}
              </Text>
            </View>
            <Bar
              share={largest > 0 ? Math.abs(point.value) / largest : 0}
              color={seriesColor(point.value < 0 ? 2 : 0)}
            />
          </View>
        ))}
      </View>
      <Provenance basis={value.basis} sources={value.sources} asOf={value.asOf} />
    </CardFrame>
  );
}

export function ProgressCard({ value }: { value: ProgressArgs }) {
  const tx = useGenerativeText();
  return (
    <CardFrame title={value.title} caption={value.caption} testID="bot-generative-progress">
      <View style={styles.list}>
        {keyed(value.points, (entry) => entry.label).map(({ item: point, key }) => {
          const reading = tx("target", {
            value: formatFigure(point.value),
            target: formatFigure(point.target),
          });
          const over = point.value > point.target;
          return (
            <View
              key={key}
              accessible
              accessibilityLabel={`${point.label}: ${reading}${over ? `, ${tx("overTarget")}` : ""}`}
              style={styles.stack}
            >
              <View style={styles.spread}>
                <Text selectable style={styles.text}>
                  {point.label}
                </Text>
                <Text selectable style={styles.figure}>
                  {reading}
                </Text>
              </View>
              <Bar share={point.value / point.target} color={seriesColor(0)} />
              {over ? <Text style={styles.caution}>{tx("overTarget")}</Text> : null}
            </View>
          );
        })}
      </View>
      <Provenance basis={value.basis} sources={value.sources} asOf={value.asOf} />
    </CardFrame>
  );
}

const RADIUS = 40;
const AROUND = 2 * Math.PI * RADIUS;

export function PieChartCard({ value }: { value: PieChartArgs }) {
  const tx = useGenerativeText();
  const slices = pieSlices(value.points);
  const parts = keyed(value.points, (entry) => entry.label).map((entry, index) =>
    Object.assign(entry, slices[index], { color: seriesColor(index) }),
  );
  const total = value.points.reduce((sum, point) => sum + point.value, 0);
  return (
    <CardFrame title={value.title} caption={value.caption} testID="bot-generative-pie">
      <View style={styles.row}>
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          aria-hidden
        >
          <Svg width={120} height={120} viewBox="0 0 100 100">
            {parts.map((part) =>
              part.share > 0 ? (
                <Circle
                  key={part.key}
                  cx={50}
                  cy={50}
                  r={RADIUS}
                  fill="none"
                  stroke={part.color}
                  strokeWidth={16}
                  strokeDasharray={`${part.share * AROUND} ${AROUND}`}
                  strokeDashoffset={-part.start * AROUND}
                  // The first slice starts at twelve o'clock.
                  transform="rotate(-90 50 50)"
                />
              ) : null,
            )}
          </Svg>
        </View>
        <View style={styles.stack}>
          {parts.map((part) => (
            <View key={part.key} style={styles.row}>
              <View style={[styles.swatch, { backgroundColor: part.color }]} />
              <Text selectable style={styles.text}>
                {`${part.item.label}: ${formatFigure(part.item.value)} (${Math.round(part.share * 100)}%)`}
              </Text>
            </View>
          ))}
          <Text selectable style={styles.hint}>
            {tx("total", { value: formatFigure(total) })}
          </Text>
        </View>
      </View>
      <Provenance basis={value.basis} sources={value.sources} asOf={value.asOf} />
    </CardFrame>
  );
}

const PLOT_HEIGHT = 140;
const INSET = 4;

export function LineChartCard({ value }: { value: LineChartArgs }) {
  const [width, setWidth] = useState(0);
  const measure = useCallback(
    (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width),
    [],
  );
  const filled = value.filled === true;
  const range = lineRange(value.series, filled);
  const plot = Math.max(width - INSET * 2, 0);
  const high = PLOT_HEIGHT - INSET * 2;
  const baseline = high - ((0 - range.low) / (range.high - range.low)) * high;
  const lines = keyed(value.series, (entry) => entry.name).map((entry, index) =>
    Object.assign(entry, { color: seriesColor(index) }),
  );
  return (
    <CardFrame title={value.title} caption={value.caption} testID="bot-generative-line">
      <Text style={styles.source}>{formatFigure(range.high)}</Text>
      <View
        onLayout={measure}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        aria-hidden
      >
        <Svg width="100%" height={PLOT_HEIGHT}>
          {plot > 0
            ? lines.map(({ item: series, key, color }) => {
                const points = linePoints(series.values, range, plot, high).map(
                  ([x, y]) => `${x + INSET},${y + INSET}`,
                );
                const floor = Math.min(Math.max(baseline, 0), high) + INSET;
                return [
                  filled ? (
                    <Polygon
                      key={`area-${key}`}
                      points={`${INSET},${floor} ${points.join(" ")} ${plot + INSET},${floor}`}
                      fill={color}
                      fillOpacity={0.16}
                    />
                  ) : null,
                  <Polyline
                    key={`line-${key}`}
                    points={points.join(" ")}
                    fill="none"
                    stroke={color}
                    strokeWidth={2}
                  />,
                ];
              })
            : null}
        </Svg>
      </View>
      <Text style={styles.source}>{formatFigure(range.low)}</Text>
      <View style={styles.spread}>
        <Text style={styles.source}>{value.labels[0]}</Text>
        <Text style={styles.source}>{value.labels[value.labels.length - 1]}</Text>
      </View>
      <View style={styles.stack}>
        {lines.map(({ item: series, key, color }) => (
          <View key={key} style={styles.row}>
            <View style={[styles.swatch, { backgroundColor: color }]} />
            <Text selectable style={styles.text}>
              {`${series.name}: ${series.values.map((entry, at) => `${value.labels[at]} ${formatFigure(entry)}`).join(", ")}`}
            </Text>
          </View>
        ))}
      </View>
      <Provenance basis={value.basis} sources={value.sources} asOf={value.asOf} />
    </CardFrame>
  );
}

function ColumnHeading({
  label,
  column,
  sort,
  onSort,
}: {
  label: string;
  column: number;
  sort: TableSort | null;
  onSort(column: number): void;
}) {
  const tx = useGenerativeText();
  const press = useCallback(() => onSort(column), [column, onSort]);
  let mark = "";
  if (sort?.column === column) mark = sort.descending ? " ↓" : " ↑";
  const name = tx("sortBy", { column: label, interpolation: { escapeValue: false } });
  return (
    <View style={styles.cell}>
      <Button
        size="sm"
        variant="ghost"
        accessibilityLabel={`${name}${mark}`}
        onPress={press}
        testID={`bot-generative-sort-${column}`}
      >
        {`${label}${mark}`}
      </Button>
    </View>
  );
}

export function TableCard({ value }: { value: TableArgs }) {
  const [sort, setSort] = useState<TableSort | null>(null);
  const onSort = useCallback(
    (column: number) =>
      setSort((current) => ({
        column,
        descending: current?.column === column ? !current.descending : false,
      })),
    [],
  );
  const rows = sortedRows(
    keyed(value.rows, (row) => row.cells.join("|")).map(({ item, key }) => ({
      cells: item.cells,
      key,
    })),
    sort,
  );
  return (
    <CardFrame title={value.title} caption={value.caption} testID="bot-generative-table">
      <ScrollView horizontal>
        <View>
          <View style={styles.tableRow}>
            {value.columns.map((label, column) => (
              <ColumnHeading
                key={label}
                label={label}
                column={column}
                sort={sort}
                onSort={onSort}
              />
            ))}
          </View>
          {rows.map((row) => (
            <View key={row.key} style={styles.tableRow}>
              {value.columns.map((label, column) => {
                const cell = row.cells[column]!;
                return (
                  <View key={label} style={styles.cell}>
                    <Text selectable style={styles.text}>
                      {typeof cell === "number" ? formatFigure(cell) : cell}
                    </Text>
                  </View>
                );
              })}
            </View>
          ))}
        </View>
      </ScrollView>
      <Provenance basis={value.basis} sources={value.sources} asOf={value.asOf} />
    </CardFrame>
  );
}

export function RecordCard({ value }: { value: RecordArgs }) {
  return (
    <CardFrame
      title={value.title}
      caption={value.subtitle}
      badge={value.status}
      tone={value.statusTone}
      testID="bot-generative-record"
    >
      <View style={styles.list}>
        {keyed(value.fields, (entry) => entry.label).map(({ item: field, key }) => (
          <View key={key} style={styles.stack}>
            <Text style={styles.heading}>{field.label}</Text>
            <Text selectable style={styles.text}>
              {field.value}
            </Text>
          </View>
        ))}
      </View>
    </CardFrame>
  );
}

export function MetricsCard({ value }: { value: MetricsArgs }) {
  return (
    <CardFrame title={value.title} caption={value.caption} testID="bot-generative-metrics">
      <View style={styles.row}>
        {keyed(value.metrics, (entry) => entry.label).map(({ item: metric, key }) => (
          <View key={key} style={styles.tile}>
            <Text style={styles.heading}>{metric.label}</Text>
            <Text selectable style={styles.big}>
              {metric.value}
            </Text>
            {metric.change ? <ToneBadge text={metric.change} tone={metric.changeTone} /> : null}
          </View>
        ))}
      </View>
      <Provenance basis={value.basis} sources={value.sources} asOf={value.asOf} />
    </CardFrame>
  );
}

export function ChecklistCard({ value }: { value: ChecklistArgs }) {
  const tx = useGenerativeText();
  const done = value.items.filter((item) => item.done).length;
  return (
    <CardFrame
      title={value.title}
      caption={value.caption}
      badge={tx("doneCount", { done, total: value.items.length })}
      testID="bot-generative-checklist"
    >
      <View style={styles.list}>
        {keyed(value.items, (entry) => entry.text).map(({ item, key }) => (
          <View
            key={key}
            accessible
            accessibilityLabel={`${item.done ? tx("done") : tx("notDone")}: ${item.text}${item.note ? `, ${item.note}` : ""}`}
            style={styles.stack}
          >
            <Text selectable style={styles.text}>{`${item.done ? "✓" : "○"}  ${item.text}`}</Text>
            {item.note ? <Text style={styles.hint}>{item.note}</Text> : null}
          </View>
        ))}
      </View>
    </CardFrame>
  );
}

export function NoticeCard({ value }: { value: NoticeArgs }) {
  const tx = useGenerativeText();
  const badge = {
    neutral: undefined,
    positive: tx("toneGood"),
    caution: tx("toneCaution"),
    negative: tx("toneProblem"),
  }[value.tone ?? "neutral"];
  return (
    <CardFrame title={value.title} badge={badge} tone={value.tone} testID="bot-generative-notice">
      <Text selectable style={styles.text}>
        {value.body}
      </Text>
      {keyed(value.points ?? [], (point) => point).map(({ item: point, key }) => (
        <Text key={key} selectable style={styles.text}>{`•  ${point}`}</Text>
      ))}
    </CardFrame>
  );
}

export function QuoteCard({ value }: { value: QuoteArgs }) {
  return (
    <CardFrame testID="bot-generative-quote">
      <View style={styles.quote}>
        <Text selectable style={styles.title}>
          {value.quote}
        </Text>
        <Text selectable style={styles.hint}>{`— ${value.attribution}`}</Text>
        {value.context ? <Text style={styles.source}>{value.context}</Text> : null}
      </View>
    </CardFrame>
  );
}
