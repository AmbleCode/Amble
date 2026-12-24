import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
const directory = dirname(fileURLToPath(import.meta.url));
const temporary = mkdtempSync(join(tmpdir(), "amble-auth-policy-"));
const id = "a".repeat(32),
  doc = "d".repeat(32),
  nonce = "n".repeat(32),
  old = "o".repeat(32),
  ticket = "t".repeat(32);
try {
  const source = `package org.amble.preview;
  public class AuthTest {
    static void check(boolean value){if(!value)throw new AssertionError("Expected policy result");}
    public static void main(String[] args){
      String origin="https://127.0.0.1:1234", marker=origin+"/__amble/preview-auth/start?provider=google&request=${id}";
      check(PreviewAuthentication.intent(marker,origin)!=null);
      for(String raw:new String[]{marker+"&provider=other",marker+"#extra",marker.replace("127.0.0.1","other.example"),marker.replace("/start","/%73tart")})check(PreviewAuthentication.intent(raw,origin)==null);
      check(PreviewAuthentication.publicLaunch("https://auth.example.com/start"));
      for(String raw:new String[]{"http://auth.example.com/start","https://127.0.0.1/start","https://auth.local/start","https://user:secret@auth.example.com/start","https://auth.example.com/start#secret"})check(!PreviewAuthentication.publicLaunch(raw));
      check(PreviewAuthentication.completionPath("/auth/complete"));
      for(String raw:new String[]{"//outside","/%2foutside","/a/../complete","/a/%2e%2e/complete","/auth?secret=1","/bad\\\\path"})check(!PreviewAuthentication.completionPath(raw));
      PreviewAuthentication p=new PreviewAuthentication();String permit=p.issue(1,100);
      check(!p.consume(permit,false,true,false,1,1));check(!p.consume(permit,true,false,false,1,1));check(!p.consume(permit,true,true,true,1,1));check(!p.consume(permit,true,true,false,2,1));check(!p.consume(permit,true,true,false,1,100));
      check(p.consume(permit,true,true,false,1,1));check(!p.consume(permit,true,true,false,1,1));permit=p.issue(2,100);p.retire();check(!p.consume(permit,true,true,false,2,1));
      System.out.println(PreviewAuthenticationScripts.quote(PreviewAuthenticationScripts.install("${doc}","${nonce}",2)));
      System.out.println(PreviewAuthenticationScripts.quote(PreviewAuthenticationScripts.install("${doc}","${old}",1)));
      System.out.println(PreviewAuthenticationScripts.quote(PreviewAuthenticationScripts.retire("${doc}","${nonce}")));
      for(boolean navigate:new boolean[]{false,true})for(String outcome:new String[]{"returned","cancelled"})System.out.println(PreviewAuthenticationScripts.quote(PreviewAuthenticationScripts.complete(origin,"${doc}","${nonce}",2,100,"${ticket}","{\\"version\\":1}","/complete","${id}",outcome,navigate)));
    }
  }`;
  writeFileSync(join(temporary, "AuthTest.java"), source);
  const java = resolve(directory, "../android/src/main/java/org/amble/preview");
  execFileSync(
    "javac",
    [
      "-d",
      temporary,
      join(java, "PreviewAuthentication.java"),
      join(java, "PreviewAuthenticationScripts.java"),
      join(temporary, "AuthTest.java"),
    ],
    { stdio: "inherit" },
  );
  const [install, lateInstall, retire, ...scripts] = execFileSync(
    "java",
    ["-cp", temporary, "org.amble.preview.AuthTest"],
    { encoding: "utf8" },
  )
    .trim()
    .split(/\r?\n/)
    .map(JSON.parse);
  function context() {
    let now = 1;
    const events = [],
      navigations = [],
      posts = [];
    const window = {
      __amblePreviewAuthDocument: doc,
      __amblePreviewAuthDispatch: { onmessage: null, postMessage: (v) => posts.push(v) },
      dispatchEvent: (e) => events.push(e),
    };
    const state = vm.createContext({
      window,
      location: { origin: "https://127.0.0.1:1234", assign: (u) => navigations.push(u) },
      Date: { now: () => now },
      CustomEvent,
      URL,
    });
    return { state, window, events, navigations, posts, time: (v) => (now = v) };
  }
  for (const script of scripts) {
    for (const change of ["old-reply", "expired", "retired", "replaced"]) {
      const f = context();
      vm.runInContext(install, f.state);
      vm.runInContext(script, f.state);
      assert.deepEqual(f.posts, [ticket]);
      if (change === "expired") f.time(100);
      if (change === "retired") vm.runInContext(retire, f.state);
      if (change === "replaced") f.window.__amblePreviewAuthDocument = "e".repeat(32);
      f.window.__amblePreviewAuthDispatch.onmessage({
        data: change === "old-reply" ? old : ticket,
      });
      assert.equal(f.events.length + f.navigations.length, 0, change);
      assert.deepEqual(f.posts, [ticket], "no effect acknowledgement before an actual effect");
    }
    const f = context();
    vm.runInContext(install, f.state);
    vm.runInContext(lateInstall, f.state);
    vm.runInContext(script, f.state);
    f.window.__amblePreviewAuthDispatch.onmessage({ data: ticket });
    f.window.__amblePreviewAuthDispatch.onmessage({ data: ticket });
    assert.equal(f.events.length + f.navigations.length, 1, "fresh dispatch exactly once");
    assert.deepEqual(
      f.posts,
      [ticket, ticket],
      "only actual effect acknowledges same exact opaque permit",
    );
  }
  const ios = readFileSync(resolve(directory, "../ios/PreviewAuthenticationUi.swift"), "utf8");
  const body = /let script = "(const valid=.*?)"\n/.exec(ios)?.[1];
  assert.ok(body, "actual iOS fixed body");
  for (const change of ["old-reply", "expired", "retired", "fresh"]) {
    let release;
    const events = [];
    let now = 1;
    const state = vm.createContext({
      origin: "https://127.0.0.1:1234",
      document: doc,
      execution: nonce,
      generation: 2,
      deadline: 100,
      ticket,
      location: { origin: "https://127.0.0.1:1234" },
      Date: { now: () => now },
      window: {
        __amblePreviewAuthDocument: doc,
        __amblePreviewAuthExecution: { nonce, generation: 2 },
        webkit: {
          messageHandlers: {
            amblePreviewAuthPermit: { postMessage: () => new Promise((r) => (release = r)) },
          },
        },
        dispatchEvent: (e) => events.push(e),
      },
      CustomEvent,
    });
    const pending = vm.runInContext(
      `(async()=>{${body.replace("\\(effect)", "window.dispatchEvent(new CustomEvent('amble:preview-auth')); ")}})()`,
      state,
    );
    if (change === "expired") now = 100;
    if (change === "retired") state.window.__amblePreviewAuthExecution.nonce = null;
    release(change === "old-reply" ? old : ticket);
    await pending;
    assert.equal(events.length, change === "fresh" ? 1 : 0, `iOS script ${change}`);
  }
  assert.match(ios, /message\.frameInfo\.isMainFrame/);
  assert.match(ios, /message\.webView === browser/);
  assert.match(ios, /contentWorld: world/);
  assert.match(
    ios,
    /id == attempt \|\| \(outcome == "cancelled" && id == cancelledAttempt\)/,
    "retired cancellation receipt cannot return/authenticate",
  );
  assert.match(ios, /guard !retired, let id/, "late ready cannot revive retired native scope");
  assert.match(
    ios,
    /self\.executionRevision == executionId, self\.execution == execution/,
    "actual acknowledgement stays on the exact fixed execution",
  );
  console.log(
    "PASS Android compiled marker/launch/path/one-use policy; actual Android fixed scripts (event+navigation) and iOS fixed async script deny stale/expired/retired replies; fresh attempts work. iOS compilation/installed frameworks not exercised.",
  );
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
