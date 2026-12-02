import { useMemo } from "react";
import Svg, { Line, Path, Polyline, Rect, Text as SvgText } from "react-native-svg";
import type { SavedChart } from "./layout-types";

const PIE_COLORS = ["#4472C4", "#ED7D31", "#A5A5A5", "#FFC000", "#5B9BD5", "#70AD47"];
interface ChartShape {
  id: string;
  fill: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  points?: string;
  path?: string;
}
function pieShapes(chart: SavedChart): ChartShape[] {
  const values = chart.series[0].values;
  const scale = Math.max(...values, 1);
  const total = values.reduce((sum, value) => sum + value / scale, 0);
  let angle = -Math.PI / 2;
  return values.map((value, i) => {
    const next = angle + (value / scale / (total || 1)) * Math.PI * 2;
    const x1 = 300 + 130 * Math.cos(angle),
      y1 = 195 + 130 * Math.sin(angle);
    const x2 = 300 + 130 * Math.cos(next),
      y2 = 195 + 130 * Math.sin(next);
    let path = `M300 195 L${x1} ${y1} A130 130 0 ${next - angle > Math.PI ? 1 : 0} 1 ${x2} ${y2} Z`;
    if (next - angle >= Math.PI * 2 - 0.000001)
      path = "M300 65 A130 130 0 1 1 300 325 A130 130 0 1 1 300 65 Z";
    angle = next;
    return { id: `pie-${i}`, fill: value > 0 ? PIE_COLORS[i % PIE_COLORS.length] : "none", path };
  });
}
function cartesianShapes(chart: SavedChart): ChartShape[] {
  const scale = Math.max(...chart.series.flatMap((series) => series.values.map(Math.abs)), 1);
  const values = chart.series.flatMap((series) => series.values.map((value) => value / scale));
  const max = Math.max(...values, 0),
    min = Math.min(...values, 0),
    span = max - min || 1;
  const y = (value: number) => 300 - ((value / scale - min) / span) * 230;
  const count = Math.max(...chart.series.map((series) => series.values.length), 1);
  const band = 500 / count;
  return chart.series.flatMap<ChartShape>((series, seriesIndex) => {
    if (chart.type === "line")
      return [
        {
          id: `line-${seriesIndex}`,
          fill: series.color,
          points: series.values.map((value, i) => `${50 + (i + 0.5) * band},${y(value)}`).join(" "),
        },
      ];
    return series.values.map((value, i) => ({
      id: `bar-${seriesIndex}-${i}`,
      fill: series.color,
      x: 50 + i * band + band * 0.1 + (seriesIndex * band * 0.8) / chart.series.length,
      y: Math.min(y(value), y(0)),
      width: (band * 0.8) / chart.series.length,
      height: Math.abs(y(value) - y(0)),
    }));
  });
}
function ChartMark({ shape }: { shape: ChartShape }) {
  if (shape.path) return <Path d={shape.path} fill={shape.fill} />;
  if (shape.points)
    return <Polyline points={shape.points} fill="none" stroke={shape.fill} strokeWidth={2} />;
  return (
    <Rect x={shape.x} y={shape.y} width={shape.width} height={shape.height} fill={shape.fill} />
  );
}
/** Values come only from the checked saved chart cache, never formulas or chart URLs. */
export function SavedChartView({ chart }: { chart: SavedChart }) {
  const shapes = useMemo(
    () => (chart.type === "pie" ? pieShapes(chart) : cartesianShapes(chart)),
    [chart],
  );
  const legends = useMemo(
    () =>
      chart.series.map((series, i) => ({
        id: `legend-${i}`,
        x: 50 + i * 120,
        color: series.color,
        name: series.name,
      })),
    [chart],
  );
  const labels = useMemo(
    () =>
      chart.series[0].labels.slice(0, 10).map((label, i) => ({
        id: `label-${i}`,
        x: 50 + ((i + 0.5) * 500) / chart.series[0].values.length,
        label,
      })),
    [chart],
  );
  return (
    <Svg width="100%" height="100%" viewBox="0 0 600 380">
      <Rect width={600} height={380} fill="#FFFFFF" />
      <SvgText x={300} y={30} textAnchor="middle" fill="#111111" fontSize={18}>
        {chart.title}
      </SvgText>
      {chart.type !== "pie" ? (
        <>
          <Line x1={50} y1={300} x2={550} y2={300} stroke="#777777" />
          <Line x1={50} y1={70} x2={50} y2={300} stroke="#777777" />
        </>
      ) : null}
      {shapes.map((shape) => (
        <ChartMark key={shape.id} shape={shape} />
      ))}
      {legends.map((legend) => (
        <SvgText key={legend.id} x={legend.x} y={365} fill={legend.color} fontSize={12}>
          {legend.name}
        </SvgText>
      ))}
      {chart.type !== "pie"
        ? labels.map((label) => (
            <SvgText
              key={label.id}
              x={label.x}
              y={320}
              textAnchor="middle"
              fill="#111111"
              fontSize={10}
            >
              {label.label}
            </SvgText>
          ))
        : null}
    </Svg>
  );
}
