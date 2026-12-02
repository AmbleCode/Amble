# Model picker pages

The picker frames are a two-pane popover (`components/model-browser-panes.tsx`), a phone
accordion (`components/mobile-model-page.tsx`) and the Agent settings drawer
(`composer/agent-controls/agent-settings-drawer.tsx`). This feature plugs what Amble adds into them.

## Entries and pages

The base picker lists one rail entry or accordion section per provider and unfolds its models. Amble groups
saved keys, accounts and provider families (`groupBrowserProviders`), and a group holds more than a
model list: connections, families, automatic switching and its key order. Those entries, and Amble
Routing, open a **page** instead. A page is the previous browser (`ModelBrowser`) showing one
entry, so grouping, switching and routing behave as they did.

| Where   | A page appears                                                   | Back                                                             |
| ------- | ---------------------------------------------------------------- | ---------------------------------------------------------------- |
| Desktop | In the right pane, beside the rail                               | Header arrow below the first page; Left or Backspace to the rail |
| Phone   | In place of the accordion, with the page's own header and search | One page up, then to the accordion                               |
| Drawer  | In place of the Model page                                       | One page up, then the accordion or Home                          |

`entries.ts` decides which entry holds a selection or a page; `use-model-picker-pages.ts` drives the
browser behind the pages; `views.tsx` draws the seams.

## Search

One field searches every provider, automatic entries included. On a group's first page the desktop
picker also lists the group's matching connections above the results. Below the first page the field
searches only that page.

## Selection

Every pick goes through `useConnectionModelSelect`, so a pick from search behaves like a pick on a
page: an automatic entry turns switching on and resolves to a real connection, and an explicit
connection turns it off first.

The Remote models multi-select and the narrow composer pane in a wide window use `ModelBrowser`
directly, as the narrow pane does.
