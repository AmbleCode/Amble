/** Keep publication selectors inside the wrapper, away from Root's fixed viewport bridge. */
export function publicationSelector(selector: string): string {
  const selectors: string[] = [];
  let current = "";
  let brackets = 0;
  let parentheses = 0;
  let quote = "";
  for (let index = 0; index < selector.length; index += 1) {
    const character = selector[index];
    if (character === "\\") {
      current += selector.slice(index, index + 2);
      index += 1;
      continue;
    }
    if (quote) {
      current += character;
      if (character === quote) quote = "";
      continue;
    }
    if (character === '"' || character === "'") {
      quote = character;
      current += character;
      continue;
    }
    if (character === "[") brackets += 1;
    if (character === "]") brackets -= 1;
    if (character === "(") parentheses += 1;
    if (character === ")") parentheses -= 1;
    if (character === "," && !brackets && !parentheses) {
      selectors.push(current);
      current = "";
      continue;
    }
    if (!brackets) {
      const rest = selector.slice(index);
      const root = /^:root\b/i.exec(rest);
      if (root) {
        current += ":is([data-epub-html])";
        index += root[0].length - 1;
        continue;
      }
      const type = /^(html|body)\b/i.exec(rest);
      const previous = index ? selector[index - 1] : "";
      if (type && !/[\w.#:\\-]/.test(previous)) {
        current += `div:where([data-epub-${type[0].toLowerCase()}])`;
        index += type[0].length - 1;
        continue;
      }
    }
    current += character;
  }
  selectors.push(current);
  return selectors.map((part) => `:where([data-epub-scope]) ${part.trim()}`).join(",");
}
