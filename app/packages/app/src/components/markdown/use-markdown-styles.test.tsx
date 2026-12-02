/** @vitest-environment jsdom */
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { darkTheme, lightTheme, type Theme } from "@/styles/theme";
import { createCompactMarkdownStyles, createMarkdownStyles } from "@/styles/markdown-styles";
import { useStableMarkdownStyles } from "./use-markdown-styles";

let currentTheme: Theme = darkTheme;

describe("useStableMarkdownStyles", () => {
  beforeEach(() => {
    currentTheme = darkTheme;
  });

  it("reuses renderer styles across streaming renders with fresh theme proxies", () => {
    const { result, rerender } = renderHook(() =>
      useStableMarkdownStyles(createMarkdownStyles(new Proxy(currentTheme, {}))),
    );
    const first = result.current;
    expect(first).toEqual(createMarkdownStyles(darkTheme));
    for (let index = 0; index < 50; index += 1) rerender();
    expect(result.current).toBe(first);
  });

  it("refreshes colors, typography and compact spacing when their inputs change", () => {
    const { result, rerender } = renderHook(
      ({ compact }) =>
        useStableMarkdownStyles(
          compact ? createCompactMarkdownStyles(currentTheme) : createMarkdownStyles(currentTheme),
        ),
      {
        initialProps: { compact: false },
      },
    );
    const dark = result.current;
    currentTheme = lightTheme;
    rerender({ compact: false });
    expect(result.current).not.toBe(dark);
    expect(result.current).toEqual(createMarkdownStyles(lightTheme));

    currentTheme = {
      ...currentTheme,
      fontSize: { ...currentTheme.fontSize, content: currentTheme.fontSize.content + 4 },
    };
    rerender({ compact: true });
    expect(result.current).toEqual(createCompactMarkdownStyles(currentTheme));
    expect(result.current.body.fontSize).toBe(currentTheme.fontSize.content);
    const compact = result.current;
    rerender({ compact: true });
    expect(result.current).toBe(compact);
  });
});
