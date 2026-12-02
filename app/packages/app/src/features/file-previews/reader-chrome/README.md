# Reader chrome

Shared toolbar, fidelity disclosure, find, outline, reading preferences, copy and state
surfaces for document readers (Office, Apple, spreadsheet, EPUB, archive). A leaf feature:
it depends only on `components/ui/*`, theme tokens and `utils/copy-to-clipboard`. Readers
and their hosts import `@/features/file-previews/reader-chrome` and nothing deeper. The file pane and
Office, Apple, spreadsheet, EPUB and archive viewers compose this entry. Loading and
error views retain their host-supplied mode switch and download action.

It never reads files, calls the host, stores anything or listens on `window`. Hosts supply
authorization, bytes, Download and mode switches through `ReaderChromeProvider`; an absent
value means the action does not exist and nothing is shown for it.

## Pieces

| Piece                                              | Use                                                                                                                                                        |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ReaderHeader` / `ReaderToolbar`                   | One toolbar row: format badge, fidelity chip, size metadata, reader tools, host mode control, More menu. `ReaderHeader` adds the fidelity notice below it. |
| `ReaderChromeProvider` / `useReaderChrome`         | Host-supplied `sizeLabel`, `onDownload`, `downloadDisabled`, `extraActions`, `modeControl`.                                                                |
| `ReaderFidelityChip` / `ReaderFidelityNotice`      | Quiet "what this is" chip and its expanded `Alert`; the owner supplies the exact limitations text.                                                         |
| `ReaderStatusView`                                 | Loading / empty / unavailable / disconnected / denied / failed with Details, Copy details and (only when the host offers it) Download original.            |
| `useReaderFind` + `ReaderFindBar`                  | Bounded, cancellable find over a `FindSource`. Failed reads show a failed state with Retry, not "no matches".                                              |
| `scanSource`, `findInText`, `foldText`             | Pure find model. Folds case and diacritics but maps every match back to original offsets.                                                                  |
| `ReaderOutlineList` / `Rail` / `SheetButton`       | Headings, slides, chapters. Wide panes use the rail, compact panes the sheet.                                                                              |
| `ReaderPreferencesProvider` / `ReaderTextSizeMenu` | Session-only text size, line spacing and width layered on theme sizes (`readerFontSize(base, prefs)`).                                                     |
| `ReaderCopyButton`, `copyReaderText`               | Bounded copy through the existing clipboard owner with truthful outcome feedback.                                                                          |
| `readerKeyAction`, `useReaderKeyProps`             | Maps keys to intents; attaches to one reader root on the web only.                                                                                         |
| `readerLayoutTier`, `useReaderPaneWidth`           | Wide (rail) vs compact (sheet) from the pane's own width.                                                                                                  |

## Rules that matter

- **Preferences are session-only.** Mount `ReaderPreferencesProvider` in the retained owner,
  outside any byte or file-name identity key. Without a provider, `ReaderTextSizeMenu`
  renders nothing and values are defaults.
- **Find bounds.** At most `FIND_LIMIT` (1000) results, queries cut to 256 characters,
  blocks longer than `FIND_BLOCK_MAX` (2,097,152 characters) searched in part and reported as
  `truncated`. A `limit` option is clamped to a finite integer in `0..FIND_LIMIT`. Short
  blocks fold synchronously; longer ones fold in slices that check the signal and the
  8 ms budget every 256 characters, so one long block cannot stall input. The scan checks
  its signal between blocks too. A result is kept only for the current source and query.
- **Selection survives hide/close.** Closing find or hiding the reader drops marks but keeps
  the query and the selected ordinal. The ordinal is restored (clamped) when the same source
  and query finish scanning again, and reset when either changes.
  Returned matches are fenced during render to the current source/query and active state;
  pending source changes cannot expose an old result before effect cleanup.
- **Copy bound is characters, not bytes.** `COPY_LIMIT_CHARS` is 1,048,576 UTF-16 code
  units (the JavaScript string length). Cutting never splits a surrogate pair. The outcome
  is `copied`, `truncated`, `empty` or `failed`, and the UI says so.
  Copy buttons bind feedback to their owner's text callback identity. Replacing a source
  clears pending/finished feedback and invalidates older completions; diagnostic copy uses
  the diagnostic code as its identity.
- **Keys.** `readerKeyAction` returns intents only. Text-entry targets get Escape and
  Ctrl/Cmd+F, nothing else. Nothing here binds a text-size shortcut, so interface zoom is
  never shadowed.
- **No `useUnistyles`.** Themed colors use `StyleSheet.create((theme) => ...)` and
  `withUnistyles` mappings. The shared `Alert` composed here is the existing component.

## Strings

English text lives in `strings.ts`; components call `readerText(t, key, values)` which
passes it as the i18next `defaultValue`. Locale files are owned by root; the English key
map for integration is kept with the implementation record.

## Tests

`*.test.ts` beside each pure module: folding and offsets, find scan (limits, cancellation,
slicing, failure, truncation), find state, copy, preferences, keys, layout, outline filter,
strings and descriptors. Component and browser checks belong to the integration step.
