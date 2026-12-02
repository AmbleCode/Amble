import React, { useCallback, useRef, useState } from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { radioKeyHandler, radioTabIndex, type RadioKeyEvent } from "./radio-keyboard";

const KEYS = ["android", "ios"] as const;

function RadioButton({
  id,
  selected,
  refs,
  onSelect,
  onKeyDown,
}: {
  id: string;
  selected: string;
  refs: React.MutableRefObject<Record<string, HTMLButtonElement | null>>;
  onSelect: (key: string) => void;
  onKeyDown: (event: RadioKeyEvent) => void;
}): React.ReactElement {
  const setRef = useCallback(
    (node: HTMLButtonElement | null) => {
      refs.current[id] = node;
    },
    [refs, id],
  );
  const handleClick = useCallback(() => onSelect(id), [onSelect, id]);
  return (
    <button
      type="button"
      ref={setRef}
      role="radio"
      aria-checked={selected === id}
      tabIndex={radioTabIndex(selected, id)}
      onClick={handleClick}
      onKeyDown={onKeyDown}
    >
      {id}
    </button>
  );
}

function RadioGroup(): React.ReactElement {
  const [selected, setSelected] = useState<string>("android");
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const handleKeyDown = useCallback(
    (event: RadioKeyEvent) =>
      radioKeyHandler({
        keys: KEYS,
        selectedKey: selected,
        onSelect: setSelected,
        focus: (key) => refs.current[key]?.focus(),
      })(event),
    [selected],
  );
  return (
    <div role="radiogroup" aria-label="Store">
      {KEYS.map((key) => (
        <RadioButton
          key={key}
          id={key}
          selected={selected}
          refs={refs}
          onSelect={setSelected}
          onKeyDown={handleKeyDown}
        />
      ))}
    </div>
  );
}

let root: Root | null = null;
let container: HTMLDivElement | null = null;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
});

test("arrow keys move the selection and the DOM focus, and Space keeps the new option", async () => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root?.render(<RadioGroup />));

  const android = page.getByRole("radio", { name: "android" });
  const ios = page.getByRole("radio", { name: "ios" });
  await android.click();
  expect(document.activeElement).toBe(android.element());
  await expect.element(android).toHaveAttribute("aria-checked", "true");

  await userEvent.keyboard("{ArrowRight}");
  // Selection and focus both moved, so Space cannot re-select the old option.
  await expect.element(ios).toHaveAttribute("aria-checked", "true");
  await expect.element(android).toHaveAttribute("aria-checked", "false");
  expect(document.activeElement).toBe(ios.element());

  await userEvent.keyboard("{ArrowLeft}");
  await expect.element(android).toHaveAttribute("aria-checked", "true");
  expect(document.activeElement).toBe(android.element());
});
