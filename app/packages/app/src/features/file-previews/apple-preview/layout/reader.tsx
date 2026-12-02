import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  ReaderHeader,
  ReaderStatusView,
  ReaderFindToggle,
  useReaderKeyProps,
} from "@/features/file-previews/reader-chrome";
import {
  ViewportSurface,
  LayoutZoomControls,
  createViewportState,
  type ViewportSnapshot,
} from "@/features/file-previews/office-preview/surfaces/index";
import { AppleTextReader } from "../text-reader";
import { appleText } from "../strings";
import { ApplePreviewError } from "../errors";
import { renderAppleLayout, type AppleLayout } from "./render";

type Result = { layout: AppleLayout } | { error: ApplePreviewError["code"] };
function LayoutFeedback({ result, reading }: { result: Result | null; reading: () => void }) {
  const { t } = useTranslation();
  if (!result)
    return <ReaderStatusView kind="loading" message={appleText(t, "apple.layoutLoading")} />;
  if ("layout" in result) return null;
  return (
    <View style={styles.failed}>
      <ReaderStatusView
        kind="failed"
        code={result.error}
        message={appleText(t, "apple.layoutFailed")}
      />
      <Button variant="secondary" onPress={reading}>
        {appleText(t, "apple.showReading")}
      </Button>
    </View>
  );
}
function PageControls({
  page,
  total,
  scale,
  previous,
  next,
  zoomOut,
  zoomIn,
  fit,
}: {
  page: number;
  total: number;
  scale?: number;
  previous: () => void;
  next: () => void;
  zoomOut: () => void;
  zoomIn: () => void;
  fit: () => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <LayoutZoomControls
        scale={scale}
        disabled={scale === undefined}
        onOut={zoomOut}
        onIn={zoomIn}
        onFit={fit}
      />
      {total > 1 ? (
        <View style={styles.pager}>
          <Button variant="ghost" onPress={previous} disabled={page === 0}>
            {appleText(t, "apple.page.previousShort")}
          </Button>
          <Text style={styles.position}>
            {page + 1} / {total}
          </Text>
          <Button variant="ghost" onPress={next} disabled={page + 1 === total}>
            {appleText(t, "apple.page.nextShort")}
          </Button>
        </View>
      ) : null}
    </>
  );
}
export function AppleLayoutReader({
  bytes,
  fileName,
  paragraphs,
  format,
  enabled,
}: {
  bytes: Uint8Array;
  fileName: string;
  paragraphs: string[];
  format: string;
  enabled: boolean;
}) {
  const { t } = useTranslation(),
    id = useId();
  const [mode, setMode] = useState<"layout" | "reading">("layout");
  const [finding, setFinding] = useState(false),
    [findRequest, setFindRequest] = useState(0);
  const [result, setResult] = useState<Result | null>(null),
    [page, setPage] = useState(0);
  const positions = useRef(createViewportState()).current;
  const [zoom, setZoom] = useState<number | null>(null),
    [scale, setScale] = useState<number>();
  const [expanded, setExpanded] = useState(false);
  const showLayout = mode === "layout" && !finding;
  const layoutActive = enabled && showLayout;
  useEffect(() => {
    if (!enabled || !showLayout || result) return;
    const controller = new AbortController();
    void renderAppleLayout(bytes, fileName, controller.signal).then(
      (layout) => {
        if (!controller.signal.aborted) setResult({ layout });
        return undefined;
      },
      (error) => {
        if (!controller.signal.aborted)
          setResult({
            error: error instanceof ApplePreviewError ? error.code : "APPLE_LOAD_FAILED",
          });
        return undefined;
      },
    );
    return () => controller.abort();
  }, [bytes, fileName, enabled, showLayout, result]);
  const openFind = useCallback(() => {
    setFinding(true);
    setFindRequest((value) => value + 1);
  }, []);
  const closeFind = useCallback(() => setFinding(false), []);
  const changeMode = useCallback((value: "layout" | "reading") => {
    setMode(value);
    setFinding(false);
  }, []);
  const reading = useCallback(() => changeMode("reading"), [changeMode]);
  const toggleDisclosure = useCallback(() => setExpanded((value) => !value), []);
  const disclosure = useMemo(
    () => ({ expanded, onToggle: toggleDisclosure }),
    [expanded, toggleDisclosure],
  );
  const options = useMemo(
    () => [
      { value: "layout" as const, label: appleText(t, "apple.layout") },
      { value: "reading" as const, label: appleText(t, "apple.reading") },
    ],
    [t],
  );
  const tools = useMemo(
    () => <ReaderFindToggle open={finding} onToggle={openFind} />,
    [finding, openFind],
  );
  const layout = result && "layout" in result ? result.layout : null;
  const current = layout?.pages[page];
  const key = String(page),
    saved = positions.read(key);
  const viewport = useMemo(() => ({ ...saved, zoom }), [saved, zoom]);
  const remember = useCallback(
    (value: ViewportSnapshot, actual: number) => {
      positions.write(key, value);
      if (enabled && showLayout) setScale(actual);
    },
    [positions, key, enabled, showLayout],
  );
  const changeZoom = useCallback(
    (value: number | null) => {
      positions.write(key, { ...positions.read(key), zoom: value });
      setZoom(value);
    },
    [positions, key],
  );
  const zoomOut = useCallback(
    () => changeZoom(Math.max(0.01, (scale ?? 1) - 0.1)),
    [changeZoom, scale],
  );
  const zoomIn = useCallback(
    () => changeZoom(Math.min(2, (scale ?? 1) + 0.1)),
    [changeZoom, scale],
  );
  const fit = useCallback(() => changeZoom(null), [changeZoom]);
  const changePage = useCallback(
    (next: number) => {
      setPage(next);
      setZoom(positions.read(String(next)).zoom);
      setScale(undefined);
    },
    [positions],
  );
  const previous = useCallback(() => changePage(Math.max(0, page - 1)), [changePage, page]);
  const next = useCallback(
    () => changePage(Math.min((layout?.pages.length ?? 1) - 1, page + 1)),
    [changePage, layout, page],
  );
  const keys = useReaderKeyProps(
    useCallback(
      (action) => {
        if (action === "find" && showLayout) {
          openFind();
          return true;
        }
        return false;
      },
      [showLayout, openFind],
    ),
  );
  const details = [appleText(t, "apple.layoutDetails")];
  if (layout?.flow) details.push(appleText(t, "apple.layoutFlow"));
  if (layout?.partial) details.push(appleText(t, "apple.layoutPartial", { count: layout.partial }));
  return (
    <View style={styles.root} {...keys}>
      {enabled ? (
        <View style={styles.modes}>
          <SegmentedControl
            options={options}
            value={showLayout ? "layout" : "reading"}
            onValueChange={changeMode}
            size="sm"
          />
        </View>
      ) : null}
      <AppleTextReader
        paragraphs={paragraphs}
        enabled={enabled && !showLayout}
        format={format}
        findRequest={findRequest}
        onFindClose={closeFind}
      />
      {layoutActive ? (
        <ReaderHeader
          format={format}
          fidelityKind="content-preview"
          fidelityDetails={details}
          disclosure={disclosure}
          tools={tools}
        />
      ) : null}
      {layoutActive ? <LayoutFeedback result={result} reading={reading} /> : null}
      {layoutActive && current ? (
        <PageControls
          page={page}
          total={layout!.pages.length}
          scale={scale}
          previous={previous}
          next={next}
          zoomOut={zoomOut}
          zoomIn={zoomIn}
          fit={fit}
        />
      ) : null}
      {current ? (
        <ViewportSurface
          body={current.body}
          width={current.width}
          enabled={layoutActive}
          sourceId={`apple-${id}-${page}`}
          viewport={viewport}
          onChange={remember}
        />
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  root: { flex: 1, minHeight: 0, minWidth: 0 },
  modes: { padding: theme.spacing[2], alignItems: "flex-start" },
  pager: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: theme.spacing[2],
  },
  position: { color: theme.colors.foreground },
  failed: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: theme.spacing[3],
    padding: theme.spacing[3],
  },
}));
