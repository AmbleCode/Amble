// The idea of a default look for a page nobody styled is adapted from OpenBot
// (shared/artifacts/default-design.ts), Copyright (c) CopilotKit, MIT License.
// Changed by Amble: a plain stylesheet for published HTML pages, in Amble's light colours.
// See legal/licenses/openbot-e888463-MIT.txt.

/**
 * `:where()` gives every rule no specificity, so anything a page's own script adds wins.
 * Light only: the frame behind a page is white.
 */
const DEFAULT_LOOK = `<style data-amble-default-look>
:where(html){color-scheme:light;background:#fff;color:#1a1a1e;font:16px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
:where(body){max-width:46rem;margin:0 auto;padding:1.5rem 1.25rem;overflow-wrap:break-word}
:where(h1,h2,h3,h4){line-height:1.25;margin:1.4em 0 .5em}
:where(h1){margin-top:0;font-size:1.75rem}
:where(h2){font-size:1.35rem}
:where(a){color:#326b9e}
:where(img,svg,video,canvas){max-width:100%;height:auto}
:where(table){border-collapse:collapse;width:100%}
:where(th,td){border-bottom:1px solid #e4e4e7;padding:.45rem .6rem;text-align:left}
:where(th){color:#62625e;font-weight:600}
:where(pre,code){font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:.9em;background:#f4f4f5;border-radius:6px}
:where(code){padding:.1em .3em}
:where(pre){padding:.8rem 1rem;overflow:auto}
:where(pre code){padding:0;font-size:1em}
:where(blockquote){margin:1em 0;padding-left:1rem;border-left:3px solid #326b9e;color:#62625e}
:where(hr){border:0;border-top:1px solid #e4e4e7}
:where(button,input,select,textarea){font:inherit;padding:.4rem .7rem;border:1px solid #d4d4d8;border-radius:8px;background:#fff;color:inherit}
:where(button,input[type=submit],input[type=button]){background:#326b9e;border-color:#326b9e;color:#fff;cursor:pointer}
:where(input[type=checkbox],input[type=radio],input[type=range]){padding:0;accent-color:#326b9e}
</style>`;

/** Any styling of its own: a sheet, an inline style or the old colour attributes. */
const OWN_STYLE =
  /<style[\s>/]|<link\b[^>]*stylesheet|<font[\s>]|<[a-z][^>]*\s(?:style|bgcolor)\s*=/i;

/** The stylesheet to put ahead of a page, or nothing when the page has a look of its own. */
export function defaultLookFor(html: string): string {
  return OWN_STYLE.test(html) ? "" : DEFAULT_LOOK;
}
