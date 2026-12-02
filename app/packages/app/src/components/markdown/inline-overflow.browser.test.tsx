import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Text, View } from "react-native";
import { afterEach, expect, test } from "vitest";
import { page } from "vitest/browser";
import { createMarkdownStyles } from "@/styles/markdown-styles";
import { darkTheme } from "@/styles/theme";
import { MarkdownTextSpan } from "@/components/markdown-text";

let root: Root | undefined;
let container: HTMLDivElement | undefined;

afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  container?.remove();
  container = undefined;
});

test("long inline code wraps inside a phone-width message", async () => {
  await page.viewport(390, 700);
  container = document.createElement("div");
  container.style.cssText = "width:340px;max-width:100%;box-sizing:border-box;padding:8px";
  document.body.append(container);
  root = createRoot(container);
  const hash =
    "7c53f881bf26a77f84d7d242141e717c1620fd5c1e54baf05c094beba221c5e04affda7537f75a3c1cbf";
  const styles = createMarkdownStyles(darkTheme);
  await act(async () =>
    root!.render(
      <View style={styles.paragraph}>
        <MarkdownTextSpan style={styles.text}>
          Attempt 3 passed. The terminal receipt (SHA-256{" "}
        </MarkdownTextSpan>
        <MarkdownTextSpan style={styles.code_inline} copyTag="code" monoSurface>
          {hash}
        </MarkdownTextSpan>
        <Text style={styles.text}>) records the command and full log.</Text>
      </View>,
    ),
  );

  const code = [...container.querySelectorAll("*")].findLast(
    (element) => element.textContent === hash,
  );
  expect(code).toBeDefined();
  expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
  expect(code!.getBoundingClientRect().right).toBeLessThanOrEqual(
    container.getBoundingClientRect().right,
  );
  expect(code!.getBoundingClientRect().height).toBeGreaterThan(25);
});
