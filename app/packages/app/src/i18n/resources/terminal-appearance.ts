// Ported from the pre-Paseo Amble resources: `settings.appearance.terminal` strings for the
// terminal appearance settings extension. Amble shipped English only for this group; every
// other locale falls back to these strings (the shared locale-parity test needs the keys).

export const terminalAppearanceResources = {
  settings: {
    appearance: {
      terminal: {
        title: "Terminal",
        scope: "Appearance on this device.",
        followCodeFont: "Follow code font",
        followCodeSize: "Follow code size",
        inherit:
          "Leave a field empty to follow the theme or code font. Font size: {{minFontSize}}–{{maxFontSize}}. Colors: #RGB or #RRGGBB.",
        colors: "Terminal colors",
        save: "Save terminal appearance",
        reset: "Reset terminal appearance",
        importTitle: "Import Ghostty appearance",
        chooseFile: "Choose config file",
        pasteOnDevice: "Paste config text below to import on this device.",
        configText: "Ghostty config text",
        review: "Review import",
        changes: "Changes to apply",
        noChanges: "No supported appearance settings found.",
        unsupported: "Line {{line}}: {{key}} is unsupported and will be skipped.",
        applyImport: "Apply reviewed appearance",
        preview: "Terminal appearance preview",
        invalidField:
          "Use a font family name, a size from {{minFontSize}} to {{maxFontSize}}, or a hex color.",
        errors: {
          invalidValue: "Line {{line}}: invalid appearance value. Fix it before applying.",
          invalidLine: "Line {{line}}: expected key = value.",
          tooLarge: "Config text must be 64 KiB or smaller.",
        },
        status: {
          saved: "Terminal appearance saved.",
          saveFailed: "Terminal appearance could not be saved. Your edits are retained; try again.",
          reviewChanged: "Config text changed. Review it again before applying.",
          invalidFields: "Fix the marked appearance fields before saving.",
          fileFailed: "The selected file could not be read. Choose it again or paste the text.",
          tooLarge: "Config text must be 64 KiB or smaller.",
        },
        fields: {
          fontFamily: "Terminal font",
          fontSize: "Terminal font size",
          background: "Background",
          foreground: "Text",
          cursor: "Cursor",
          cursorAccent: "Cursor text",
          selectionBackground: "Selection background",
          selectionForeground: "Selection text",
          black: "ANSI 0 - Black",
          red: "ANSI 1 - Red",
          green: "ANSI 2 - Green",
          yellow: "ANSI 3 - Yellow",
          blue: "ANSI 4 - Blue",
          magenta: "ANSI 5 - Magenta",
          cyan: "ANSI 6 - Cyan",
          white: "ANSI 7 - White",
          brightBlack: "ANSI 8 - Bright black",
          brightRed: "ANSI 9 - Bright red",
          brightGreen: "ANSI 10 - Bright green",
          brightYellow: "ANSI 11 - Bright yellow",
          brightBlue: "ANSI 12 - Bright blue",
          brightMagenta: "ANSI 13 - Bright magenta",
          brightCyan: "ANSI 14 - Bright cyan",
          brightWhite: "ANSI 15 - Bright white",
        },
      },
    },
  },
} as const;
