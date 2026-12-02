import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { ToolbarButton } from "@/components/ui/pane-content-toolbar";
import { useReaderPreferences } from "./context";
import { iconMuted, ReaderIcon } from "./icons";
import { DEFAULT_TEXT_STEP, LINE_SPACINGS, READING_WIDTHS, textScalePercent } from "./preferences";
import { readerText, type ReaderChromeStringKey } from "./strings";

const SPACINGS = Object.keys(LINE_SPACINGS) as (keyof typeof LINE_SPACINGS)[];
const WIDTHS = Object.keys(READING_WIDTHS) as (keyof typeof READING_WIDTHS)[];

/**
 * Reading text controls: size, line spacing and (for documents with a column) width.
 * Session-only. Renders nothing when no owner mounted a preferences provider, so a reader
 * never offers a control that would not stick.
 */
export function ReaderTextSizeMenu({
  showLineSpacing = true,
  showWidth = false,
  testID,
}: {
  showLineSpacing?: boolean;
  showWidth?: boolean;
  testID?: string;
}) {
  const { t } = useTranslation();
  const prefs = useReaderPreferences();
  if (!prefs.provided) return null;
  return (
    <DropdownMenu>
      <ToolbarButton
        kind="menu"
        label={readerText(t, "readerChrome.textSize.label")}
        testID={testID ?? "reader-text-size"}
      >
        <ReaderIcon.TextSize size={16} uniProps={iconMuted} />
      </ToolbarButton>
      <DropdownMenuContent align="end" minWidth={220}>
        <DropdownMenuLabel>
          {`${readerText(t, "readerChrome.textSize.label")} · ${readerText(
            t,
            "readerChrome.textSize.value",
            { percent: textScalePercent(prefs.preferences) },
          )}`}
        </DropdownMenuLabel>
        <DropdownMenuItem
          closeOnSelect={false}
          disabled={!prefs.canDecrease}
          onSelect={prefs.decreaseText}
          testID="reader-text-smaller"
        >
          {readerText(t, "readerChrome.textSize.smaller")}
        </DropdownMenuItem>
        <DropdownMenuItem
          closeOnSelect={false}
          disabled={!prefs.canIncrease}
          onSelect={prefs.increaseText}
          testID="reader-text-larger"
        >
          {readerText(t, "readerChrome.textSize.larger")}
        </DropdownMenuItem>
        <DropdownMenuItem
          closeOnSelect={false}
          disabled={prefs.preferences.textStep === DEFAULT_TEXT_STEP}
          onSelect={prefs.resetTextSize}
          testID="reader-text-reset"
        >
          {readerText(t, "readerChrome.textSize.reset")}
        </DropdownMenuItem>
        {showLineSpacing ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>{readerText(t, "readerChrome.lineSpacing.label")}</DropdownMenuLabel>
            {SPACINGS.map((spacing) => (
              <ChoiceItem
                key={spacing}
                value={spacing}
                selected={prefs.preferences.lineSpacing === spacing}
                label={readerText(
                  t,
                  `readerChrome.lineSpacing.${spacing}` as ReaderChromeStringKey,
                )}
                onChoose={prefs.setLineSpacing}
                testID={`reader-spacing-${spacing}`}
              />
            ))}
          </>
        ) : null}
        {showWidth ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>{readerText(t, "readerChrome.width.label")}</DropdownMenuLabel>
            {WIDTHS.map((width) => (
              <ChoiceItem
                key={width}
                value={width}
                selected={prefs.preferences.width === width}
                label={readerText(t, `readerChrome.width.${width}` as ReaderChromeStringKey)}
                onChoose={prefs.setWidth}
                testID={`reader-width-${width}`}
              />
            ))}
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ChoiceItem<T extends string>({
  value,
  selected,
  label,
  onChoose,
  testID,
}: {
  value: T;
  selected: boolean;
  label: string;
  onChoose: (value: T) => void;
  testID: string;
}) {
  const onSelect = useCallback(() => onChoose(value), [onChoose, value]);
  return (
    <DropdownMenuItem showSelectedCheck selected={selected} onSelect={onSelect} testID={testID}>
      {label}
    </DropdownMenuItem>
  );
}
