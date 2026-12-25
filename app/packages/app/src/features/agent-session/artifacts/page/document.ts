// The page script below is adapted from hermes-conduit-desktop (src/main/pages.ts,
// STORAGE_SCRIPT), Copyright (c) 2026 Eric, MIT License. Changed by Amble: it is
// window.amble with storage only (no send), and reports activity to the preview clock.
// See legal/licenses/hermes-conduit-desktop-cc86cae-MIT.txt.
import { withPreviewCsp } from "@/file-panels/html-preview-csp";
import { defaultLookFor } from "./default-look";

export type LivePagePlatform = "web" | "native";

/** Goes in before the page's own scripts. A value crosses as JSON text. */
const PAGE_API = `<script>(function(){var n=0,w=new Map();
addEventListener("message",function(e){if(e.source!==parent)return;var r=e.data&&e.data.ambleStorageReply;if(!r)return;var p=w.get(r.id);if(!p)return;w.delete(r.id);if(r.ok)p[0](r.value==null?null:JSON.parse(r.value));else p[1](new Error(String(r.error||"unavailable")))});
function call(op,key,value){return new Promise(function(res,rej){var id=++n;w.set(id,[res,rej]);var m={id:id,op:op};if(key!==undefined)m.key=String(key);if(value!==undefined)m.value=value;parent.postMessage({ambleStorage:m},"*")})}
window.amble=Object.freeze({storage:Object.freeze({get:function(k){return call("get",k)},set:function(k,v){var t;try{t=JSON.stringify(v)}catch(e){return Promise.reject(e)}if(t===undefined)return Promise.reject(new TypeError("not_json"));return call("set",k,t).then(function(){})},remove:function(k){return call("remove",k).then(function(){})},keys:function(){return call("keys")}})});
var last=0;function active(){var now=Date.now();if(now-last<1000)return;last=now;parent.postMessage({type:"amble.preview.activity"},"*")}
["pointerdown","keydown","input","wheel","touchstart"].forEach(function(t){addEventListener(t,active,{capture:true,passive:true})});
})()</script>`;

/** A link followed in place would replace the page, so only jumps within it work. */
const LINK_GUARD = `<script>addEventListener("click",function(e){var a=e.target&&e.target.closest?e.target.closest("a[href],area[href]"):null;if(!a)return;e.preventDefault();var h=a.getAttribute("href")||"";if(h.charAt(0)!=="#")return;var t=document.getElementById(h.slice(1));if(t)t.scrollIntoView()},true)</script>`;

const VIEWPORT = '<meta name="viewport" content="width=device-width,initial-scale=1">';

/**
 * The document handed to the sandboxed HTML frame.
 *
 * Native WebViews refuse every navigation, so the page is the frame's own document. A browser
 * frame cannot stop its own document from navigating away, which would reach the network, so
 * there the page sits one frame deeper: the outer document's `frame-src 'none'` blocks the
 * inner one from going anywhere, and it only relays storage calls and their replies.
 */
export function buildLivePageDocument(html: string, platform: LivePagePlatform): string {
  const look = defaultLookFor(html);
  if (platform === "native") return (look && VIEWPORT + look) + PAGE_API + html;
  const inner = withPreviewCsp(html, { head: VIEWPORT + look + PAGE_API + LINK_GUARD });
  const source = JSON.stringify(inner).replace(/</g, "\\u003c");
  return `<style>html,body,iframe{margin:0;width:100%;height:100%;border:0;display:block}body{overflow:hidden}</style><iframe id="live-page" title="Live page" sandbox="allow-scripts" allow="camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'; fullscreen 'none'" referrerpolicy="no-referrer"></iframe><script>(function(){var view=document.getElementById("live-page");
addEventListener("message",function(e){var d=e.data;if(!d||typeof d!=="object")return;
if(e.source===view.contentWindow){if(d.ambleStorage)window.parent.postMessage({ambleStorage:d.ambleStorage},"*");else if(d.type==="amble.preview.activity")window.parent.postMessage({type:d.type},"*")}
else if(e.source===window.parent&&d.ambleStorageReply)view.contentWindow.postMessage({ambleStorageReply:d.ambleStorageReply},"*")});
view.srcdoc=${source}})()</script>`;
}
