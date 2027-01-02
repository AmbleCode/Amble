// Follows the Mermaid fence beside it. The behaviour (an svg fence drawn as a picture, with its
// code one press away) is from Hermes Conduit (MIT); see picture-source.ts.
import { useCallback, useMemo, useReducer } from "react";
import { Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { markdownCopyDataSet } from "@/assistant-selection-copy/markup";
import { HighlightedCodeBlock } from "@/components/highlighted-code-block";
import type { Theme } from "@/styles/theme";
import { SvgPictureView } from "./picture";
import { svgPicture } from "./picture-source";
import { createSvgCodeFenceRenderer } from "./renderer";
import { rememberSvgView, svgView } from "./view-memory";

const ThemedCodeBlock = withUnistyles(HighlightedCodeBlock);
const codeStyle = (theme: Theme) => ({
  inheritedStyles: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.code,
  },
  textStyle: { backgroundColor: theme.colors.surface2, padding: 12, borderRadius: 8 },
});

function SvgFenceBody({ code, color }: { code: string; color?: string }) {
  const { t } = useTranslation();
  const picture = useMemo(() => svgPicture(code, color), [code, color]);
  const [, redraw] = useReducer((count: number) => count + 1, 0);
  const view = svgView(code);
  const showSource = view === "source";
  const toggle = useCallback(() => {
    rememberSvgView(code, svgView(code) ? undefined : "source");
    redraw();
  }, [code]);
  const fail = useCallback(() => {
    rememberSvgView(code, "broken");
    redraw();
  }, [code]);
  const codeBlock = <ThemedCodeBlock code={code} language="svg" uniProps={codeStyle} />;
  if (!picture || view === "broken") return codeBlock;
  const label = t(showSource ? "message.diagram.viewDiagram" : "message.diagram.viewSource");
  return (
    <View testID="svg-fence">
      {showSource ? (
        codeBlock
      ) : (
        <SvgPictureView
          picture={picture}
          source={code}
          label={picture.title || t("message.diagram.diagram")}
          onError={fail}
        />
      )}
      <View style={styles.row} dataSet={markdownCopyDataSet.ignore}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          hitSlop={8}
          onPress={toggle}
          style={styles.toggle}
          testID="svg-fence-toggle"
        >
          <Text style={styles.toggleText}>{label}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const ThemedBody = withUnistyles(SvgFenceBody);
const textColor = (theme: Theme) => ({ color: theme.colors.foreground });

export function SvgFence({ code }: { code: string }) {
  return <ThemedBody code={code} uniProps={textColor} />;
}

export const svgCodeFenceRenderer = createSvgCodeFenceRenderer((code) => <SvgFence code={code} />);

const styles = StyleSheet.create((theme) => ({
  row: { flexDirection: "row" },
  toggle: { paddingTop: theme.spacing[1] },
  toggleText: { fontSize: theme.fontSize.sm, color: theme.colors.foregroundMuted },
}));
