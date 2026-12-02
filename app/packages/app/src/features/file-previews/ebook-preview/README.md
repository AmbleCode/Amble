# EPUB reader

Public EbookPreview({bytes,fileName,enabled}) composes authorized EPUB bytes. Layout is the default; Reading remains available for safe reflowed text, text preferences and find. The model keeps the existing ZIP/container/OPF manifest/spine order, metadata, resource-path and encrypted-resource policy. IDPF and Adobe font obfuscation remain supported; unsupported DRM stays denied. No host extraction, remote conversion, external resource fetch, provider call or document editing is added.

## Layout and authority

Chapters preserve admitted XHTML, tables/lists/ruby/MathML, inline styles, local CSS/imports, embedded font data, raster images, the shared static SVG subset, and allow-listed local audio/video data. Fixed XHTML pages use admitted viewport geometry; reflowable chapters use the measured content width, including a visible contents rail, rather than a paper-width constant. Publication selectors are confined to wrappers representing html/body so they cannot target Root's viewport bridge. Scripts/forms/objects, remote URLs, external navigation and unsafe CSS remain removed or denied. Admitted media has controls, requires the platform's playback support, and starts without autoplay.

Root owns the public office-preview/rendering/index policies and office-preview/surfaces/index isolated surface. The only frame script is Root's fixed hash-allowed viewport bridge; this feature supplies sanitized body, numeric width, enabled, sourceId, saved viewport and onChange. It adds no script, same-origin grant, native producer or alternate browser policy.

## Retention and cancellation

The retained byte/filename owner keeps chapter, per-chapter Reading offsets, find query, chosen mode, contents-rail choice and per-chapter layout scroll/media/zoom. Find temporarily presents Reading; closing Find returns to the chosen view. Equivalent buffers and authorized hide/show retain this state. New bytes/name reset the source owner synchronously; old viewport callbacks cannot modify the replacement. Actual authority/source disposal clears document/asset caches and pending work. Hidden Layout surfaces receive enabled=false and use Root's bounded release lifecycle; Reading document DOM is removed.

Opening, stylesheet reads/imports, asset preparation, parser-import boundaries and publication-cache commits check activity/signal. Obsolete tasks cannot deliver content, admit/cache late bytes or delete a newer chapter job. An already-running synchronous parser/codec is bounded but is not claimed to be interruptible. Failed jobs are not retained as successful cache entries; Retry performs preparation again. The hook creates a fresh effect controller for StrictMode replay.

## Bounds and reporting

Existing XML/text/chapter/path/font/image/frame/viewport denials remain. Layout is bounded to a 1 MiB chapter, 40,000 markup nodes, depth 128 and 512 KiB visible text; stylesheet inputs/import depth and rule/declaration limits remain in layout/limits.ts. Assets retain per-member/per-kind/aggregate/pixel budgets. New admission checks stop reads when the chapter budget is exhausted, reject declared raster MIME/signature conflicts, bound nested raster work and count repeated image/media uses independently of distinct resources. Output growth is checked before markup append/join, including base64 repetition and rollback of an unusable media subtree. Layout/asset caches are owner-local and bounded; encoded cache replacement is charged once.

Fidelity distinguishes removed active content, unsupported visual content and asset denials. It does not claim authoring-app parity, font/codec availability or successful playback based on a returned data URL. Advanced SVG effects/embedded objects/animation and unsupported CSS remain outside the admitted subset. Pre-paginated SVG spine chapters retain admitted normalized viewport geometry; missing or out-of-bound geometry is disclosed and uses flow presentation. Standalone and inline SVG viewports/nested rasters share the chapter graphic budget, and serialized SVG output has an incremental bound before joins. Scoped html/body selectors preserve common authored styling, but unusual namespace/escaped root selectors and rem/viewport-relative behavior can differ from a standalone authoring environment. Physical-device acceptance is separate from browser evidence.

## Evidence and integration

The original 99 unit assertions/denials remain; the final suite has 112 passing tests including cancellation, source/cache ownership, MIME conflicts, per-use limits, output expansion and scoped CSS regressions. Exact checks, input hashes, durations and historical attempts are in outputs/file-layout-epub-finish-20261008 and byte-appended to the release ledger. layout/retention.browser.test.tsx tests the real producer/adapter against a mock of the public surface contract; it does not qualify Root's bridge or native renderer. Root executes that fixture, aggregate types/architecture and actual themed/capture/native acceptance. No public component prop change is required; openEbook/readEbookChapter and layout preparation accept optional cancellation activity.

Root integration adds fixed SVG geometry and aggregate/output regressions, recorded
in `output/file-layout-20261008`. `actual-frame.browser.test.tsx` separately uses
the real opaque surface and fixed bridge: authored bundled font, color, local
picture and muted local WAV decoding/playback, plus retained playback position.
The contract mock has visible placeholder geometry but makes no visual-rendering
claim. Neither fixture qualifies every codec/font or an installed physical device.
