// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it } from "vitest";
import { Platform } from "react-native";
import {
  createCompactMarkdownStyles,
  createMarkdownStyles,
  inlineCodeChipBoxHeight,
} from "./markdown-styles";
import { darkTheme } from "./theme";

describe("createMarkdownStyles", () => {
  it("uses the content size for conversation prose and list markers", () => {
    const styles = createMarkdownStyles(darkTheme);
    const proseLineHeight = Math.round(darkTheme.fontSize.content * 1.4);

    expect(styles.body).toMatchObject({
      fontSize: darkTheme.fontSize.content,
      lineHeight: proseLineHeight,
    });
    expect(styles.bullet_list_icon).toMatchObject({
      fontSize: darkTheme.fontSize.content,
      lineHeight: proseLineHeight,
    });
    expect(styles.ordered_list_icon).toMatchObject({
      fontSize: darkTheme.fontSize.content,
      lineHeight: proseLineHeight,
    });
  });

  it("applies shrink-and-wrap constraints to long markdown text and links", () => {
    const styles = createMarkdownStyles(darkTheme);

    expect(styles.body).toMatchObject({
      flexShrink: 1,
      minWidth: 0,
      width: "100%",
    });

    expect(styles.paragraph).toMatchObject({
      flexShrink: 1,
      minWidth: 0,
      width: "100%",
      flexWrap: "wrap",
    });

    expect(styles.text).toMatchObject({
      flexShrink: 1,
      minWidth: 0,
      overflowWrap: "anywhere",
    });

    expect(styles.link).toMatchObject({
      flexShrink: 1,
      minWidth: 0,
      overflowWrap: "anywhere",
    });

    expect(styles.blocklink).toMatchObject({
      flexShrink: 1,
      minWidth: 0,
      overflowWrap: "anywhere",
    });
  });

  it("keeps assistant markdown text selectable on web", () => {
    const styles = createMarkdownStyles(darkTheme);

    expect(styles.body).toMatchObject({
      userSelect: "text",
    });
    expect(styles.text).toMatchObject({
      userSelect: "text",
    });
    expect(styles.heading1).toMatchObject({
      userSelect: "text",
    });
    expect(styles.link).toMatchObject({
      userSelect: "text",
    });
    expect(styles.code_inline).toMatchObject({
      userSelect: "text",
    });
    expect(styles.code_block).toMatchObject({
      userSelect: "text",
    });
    expect(styles.fence).toMatchObject({
      userSelect: "text",
    });
    expect(styles.bullet_list_icon).toMatchObject({
      userSelect: "text",
    });
    expect(styles.ordered_list_icon).toMatchObject({
      userSelect: "text",
    });
  });

  it("uses the mono font-size token directly for inline and block code", () => {
    const styles = createMarkdownStyles(darkTheme);
    const compactStyles = createCompactMarkdownStyles(darkTheme);
    const proseLineHeight = Math.round(darkTheme.fontSize.content * 1.4);

    expect(styles.code_inline).toMatchObject({
      fontFamily: darkTheme.fontFamily.mono,
      fontSize: darkTheme.fontSize.code,
    });
    expect(styles.code_block).toMatchObject({
      fontFamily: darkTheme.fontFamily.mono,
      fontSize: darkTheme.fontSize.code,
    });
    expect(styles.fence).toMatchObject({
      fontFamily: darkTheme.fontFamily.mono,
      fontSize: darkTheme.fontSize.code,
    });
    expect(compactStyles.code_inline).toMatchObject({
      fontFamily: darkTheme.fontFamily.mono,
      fontSize: darkTheme.fontSize.code,
    });
    // Code is never sized by borrowing another surface's line height. The only
    // line height it may carry is its own chip box, and only where the native
    // text path has to express the box through it (see markdown-styles.ts).
    for (const codeInline of [styles.code_inline, compactStyles.code_inline]) {
      const lineHeight = (codeInline as { lineHeight?: number }).lineHeight;
      if (lineHeight !== undefined) {
        expect(lineHeight).toBe(inlineCodeChipBoxHeight(darkTheme));
      }
      expect(lineHeight).not.toBe(proseLineHeight);
      expect(lineHeight).not.toBe(darkTheme.lineHeight.diff);
    }
  });

  it("sizes the inline-code chip box from the mono token, not the prose line", () => {
    const largeContentTheme = {
      ...darkTheme,
      fontSize: { ...darkTheme.fontSize, content: 21 },
    };
    const styles = createMarkdownStyles(largeContentTheme);

    // The chip box tracks the mono size plus its own padding. It must not grow
    // with the prose size, which is what used to leave the highlight band taller
    // than the text it sat behind.
    expect(inlineCodeChipBoxHeight(largeContentTheme)).toBe(largeContentTheme.fontSize.code + 4);
    expect(inlineCodeChipBoxHeight(largeContentTheme)).toBeLessThan(
      Math.round(largeContentTheme.fontSize.content * 1.4),
    );
    expect(styles.code_inline.paddingVertical).toBe(2);
  });

  // iOS prose renders through react-native-uitextview, which cannot express the
  // chip's padding, so the chip box has to come from lineHeight there. Without
  // it the run inherits the prose line height and the highlight paints a
  // prose-line band around the smaller mono glyphs. Assert the resolved style on
  // both platforms, not just the default test platform.
  it("gives inline code its own line height on iOS only", () => {
    const originalOS = Platform.OS;
    try {
      Platform.OS = "ios";
      const iosStyles = createMarkdownStyles(darkTheme);
      const iosCompactStyles = createCompactMarkdownStyles(darkTheme);

      expect(iosStyles.code_inline.lineHeight).toBe(inlineCodeChipBoxHeight(darkTheme));
      expect(iosCompactStyles.code_inline.lineHeight).toBe(inlineCodeChipBoxHeight(darkTheme));

      Platform.OS = "web";
      expect(createMarkdownStyles(darkTheme).code_inline).not.toHaveProperty("lineHeight");

      Platform.OS = "android";
      expect(createMarkdownStyles(darkTheme).code_inline).not.toHaveProperty("lineHeight");
    } finally {
      Platform.OS = originalOS;
    }
  });

  it("scales Markdown headings from content size with safe line heights", () => {
    const largeContentTheme = {
      ...darkTheme,
      fontSize: { ...darkTheme.fontSize, content: 21 },
    };
    const styles = createMarkdownStyles(largeContentTheme);

    expect(styles.heading1.lineHeight).toBeGreaterThan(styles.heading1.fontSize);
    expect(styles.heading2.lineHeight).toBeGreaterThan(styles.heading2.fontSize);
    expect(styles.heading3.lineHeight).toBeGreaterThan(styles.heading3.fontSize);
  });

  it("keeps blockquotes quiet with a square left edge", () => {
    const styles = createMarkdownStyles(darkTheme);

    expect(styles.blockquote).toMatchObject({
      backgroundColor: darkTheme.colors.surface1,
      color: `${darkTheme.colors.foreground}cc`,
      borderLeftColor: darkTheme.colors.surface2,
      paddingTop: darkTheme.spacing[3],
      paddingBottom: 0,
      borderTopLeftRadius: 0,
      borderBottomLeftRadius: 0,
    });
    expect(styles.paragraph.marginBottom).toBe(darkTheme.spacing[3]);
    expect(styles.text).not.toHaveProperty("color");
  });
});
