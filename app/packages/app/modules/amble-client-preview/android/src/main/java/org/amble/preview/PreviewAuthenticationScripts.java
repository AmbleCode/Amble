package org.amble.preview;

/** Fixed scripts only. Kept UI-free so queued WebView reply ordering can be exercised. */
final class PreviewAuthenticationScripts {
  static String quote(String value) {
    StringBuilder result = new StringBuilder("\"");
    for (char c : value.toCharArray()) {
      if (c == '"' || c == '\\') result.append('\\').append(c);
      else if (c < 32 || c == '\u2028' || c == '\u2029') result.append(String.format("\\u%04x", (int)c));
      else result.append(c);
    }
    return result.append('"').toString();
  }
  static String capture(String origin) {
    return "(()=>{if(location.origin!=="+quote(origin)+")return null;const key='__amblePreviewAuthDocument';if(!Object.prototype.hasOwnProperty.call(window,key)){const bytes=crypto.getRandomValues(new Uint8Array(16));Object.defineProperty(window,key,{value:Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join(''),configurable:false});}return window[key];})()";
  }
  static String install(String document, String nonce, int generation) {
    return "(()=>{if(window.__amblePreviewAuthDocument!=="+quote(document)+")return false;const old=window.__amblePreviewAuthExecution;if(old&&old.generation>"+generation+")return false;window.__amblePreviewAuthExecution={generation:"+generation+",nonce:"+quote(nonce)+"};return true;})()";
  }
  static String retire(String document, String nonce) {
    return "(()=>{if(window.__amblePreviewAuthDocument==="+quote(document)+"&&window.__amblePreviewAuthExecution?.nonce==="+quote(nonce)+")window.__amblePreviewAuthExecution.nonce=null;})()";
  }
  static String complete(String origin, String document, String nonce, int generation, long deadline, String ticket, String signal, String path, String request, String outcome, boolean navigate) {
    String effect = navigate
      ? "const u=new URL("+quote(path)+",location.origin);u.searchParams.set('request',"+quote(request)+");u.searchParams.set('outcome',"+quote(outcome)+");location.assign(u.href);"
      : "window.dispatchEvent(new CustomEvent('amble:preview-auth',{detail:"+signal+"}));";
    return "(()=>{const valid=()=>location.origin==="+quote(origin)+"&&window.__amblePreviewAuthDocument==="+quote(document)+"&&window.__amblePreviewAuthExecution?.nonce==="+quote(nonce)+"&&window.__amblePreviewAuthExecution?.generation==="+generation+"&&Date.now()<"+deadline+";if(!valid())return false;const port=window.__amblePreviewAuthDispatch;let used=false;port.onmessage=e=>{if(!used&&e.data==="+quote(ticket)+"&&valid()){used=true;"+effect+"port.postMessage("+quote(ticket)+");}};port.postMessage("+quote(ticket)+");return true;})()";
  }
}
