import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, afterAll, expect, test } from "vitest";

let directory: string;
const tool = (name: string) =>
  process.env.JAVA_HOME
    ? join(process.env.JAVA_HOME, "bin", name + (process.platform === "win32" ? ".exe" : ""))
    : name;

beforeAll(() => {
  directory = mkdtempSync(join(tmpdir(), "amble-media-policy-"));
  const harness = join(directory, "PreviewMediaPolicyTest.java");
  writeFileSync(
    harness,
    `package org.amble.preview;
public class PreviewMediaPolicyTest {
  static void check(boolean value) { if (!value) throw new AssertionError("Native permission policy failed"); }
  public static void main(String[] args) {
    String camera=PreviewMediaPolicy.CAMERA, mic=PreviewMediaPolicy.MICROPHONE;
    PreviewMediaPolicy p=new PreviewMediaPolicy("https://127.0.0.1:4444");
    switch(args[0]) {
      case "origin":
        for(String origin:new String[]{"https://127.0.0.1:5555","http://127.0.0.1:4444","https://evil.test:4444","https://user@127.0.0.1:4444","https://127.0.0.1:4444/path"}) check(p.begin(origin,new String[]{camera},true)<0);
        check(p.begin("https://127.0.0.1:4444/",new String[]{camera},true)>0);break;
      case "resources":
        check(p.begin("https://127.0.0.1:4444",new String[]{"android.webkit.resource.PROTECTED_MEDIA_ID"},true)<0);
        check(p.begin("https://127.0.0.1:4444",new String[]{camera,camera},true)<0);
        int resource=p.begin("https://127.0.0.1:4444",new String[]{camera},true);
        check(!p.grant(resource,new String[]{mic},true));
        check(p.grant(resource,new String[]{camera},true));
        check(p.hasGrantedMedia());break;
      case "lifecycle":
        check(p.begin("https://127.0.0.1:4444",new String[]{camera},false)<0);
        int stale=p.begin("https://127.0.0.1:4444",new String[]{camera},true);
        check(p.begin("https://127.0.0.1:4444",new String[]{mic},true)<0);
        p.cancel();check(!p.grant(stale,new String[]{camera},true));
        int current=p.begin("https://127.0.0.1:4444",new String[]{mic},true);
        check(!p.grant(stale,new String[]{mic},true));
        check(!p.grant(current,new String[]{mic},false));
        check(p.grant(current,new String[]{mic},true));
        p.cancel();check(p.hasGrantedMedia());break;
      case "hold":
        for(int bits=0;bits<32;bits++){
          boolean allowed=(bits&1)!=0,access=(bits&2)!=0,onScreen=(bits&4)!=0,lost=(bits&8)!=0,departing=(bits&16)!=0;
          check(PreviewContactHold.eligible(allowed,access,onScreen,lost,departing)==(allowed&&access&&onScreen&&!lost&&!departing));
        }
        PreviewContactHold hold=new PreviewContactHold();
        check(!hold.held()&&!hold.restore(1,0));
        hold.begin(4,1000);
        check(hold.held()&&hold.remaining(11000)==50000);
        check(!hold.restore(3,20000)&&hold.held());
        check(!hold.restore(4,61000)&&hold.held()&&hold.remaining(70000)==0);
        check(hold.restore(4,60999)&&!hold.held()&&!hold.restore(4,60999));
        hold.begin(5,0);hold.end();check(!hold.held()&&!hold.restore(5,1));break;
      case "departure":
        PreviewDeparture away=new PreviewDeparture();
        check(!away.pending()&&!away.active(0)&&!away.expired(0));
        check(away.begin(1000)&&!away.begin(1000));
        check(away.active(180999)&&!away.expired(180999));
        check(!away.active(181000)&&away.expired(181000)&&away.pending());
        away.end();check(!away.pending()&&!away.expired(500000)&&away.begin(0));break;
      case "files":
        String[] none={""},images={"image/*"},videos={"video/mp4"},both={"image/*,video/*"},documents={".pdf"};
        check(PreviewFilePolicy.usableCapture(true,1)&&!PreviewFilePolicy.usableCapture(true,0)&&!PreviewFilePolicy.usableCapture(false,1));
        check(PreviewFilePolicy.capture(false,images,true)==PreviewFilePolicy.NONE);
        check(PreviewFilePolicy.capture(true,images,false)==PreviewFilePolicy.NONE);
        check(PreviewFilePolicy.capture(true,none,true)==PreviewFilePolicy.PHOTO);
        check(PreviewFilePolicy.capture(true,images,true)==PreviewFilePolicy.PHOTO);
        check(PreviewFilePolicy.capture(true,videos,true)==PreviewFilePolicy.VIDEO);
        check(PreviewFilePolicy.capture(true,both,true)==PreviewFilePolicy.EITHER);
        check(PreviewFilePolicy.capture(true,documents,true)==PreviewFilePolicy.NONE);
        java.util.function.Function<String,String> types=extension->"pdf".equals(extension)?"application/pdf":null;
        check(java.util.Arrays.equals(PreviewFilePolicy.mimeTypes(none,types),new String[]{"*/*"}));
        check(java.util.Arrays.equals(PreviewFilePolicy.mimeTypes(documents,types),new String[]{"application/pdf"}));
        check(java.util.Arrays.equals(PreviewFilePolicy.mimeTypes(new String[]{".unknown","image/png"},types),new String[]{"*/*"}));
        check(PreviewFilePolicy.mediaOnly(PreviewFilePolicy.mimeTypes(both,types)));
        check(!PreviewFilePolicy.mediaOnly(new String[]{"image/png","application/pdf"}));
        check(PreviewFilePolicy.photoType(new String[]{"image/png","image/jpeg"}).equals("image/*"));
        check(PreviewFilePolicy.photoType(new String[]{"image/*","video/*"})==null);
        String app="net.example.app";
        check(PreviewFilePolicy.trustedResult("content","com.android.providers.media.documents",app));
        check(PreviewFilePolicy.trustedResult("content","net.example.application",app));
        for(String authority:new String[]{app,app+".fileprovider","10@"+app+".fileprovider","",null})
          check(!PreviewFilePolicy.trustedResult("content",authority,app));
        check(!PreviewFilePolicy.trustedResult("file","com.android.providers.media.documents",app));
        check(!PreviewFilePolicy.trustedResult(null,"media",app));break;
      case "location":
        PreviewLocationPolicy place=new PreviewLocationPolicy("https://127.0.0.1:4444");
        check(place.begin("https://127.0.0.1:5555/",true,true)<0);
        check(place.begin("https://127.0.0.1:4444/",false,true)<0);
        int asked=place.begin("https://127.0.0.1:4444/",true,true);
        check(asked>0&&place.begin("https://127.0.0.1:4444/",true,true)<0);
        place.cancel();check(!place.grant(asked,true,true)&&!place.granted());
        int next=place.begin("https://127.0.0.1:4444/",true,true);
        check(!place.grant(next,false,true)&&!place.grant(next,true,false)&&!place.granted());
        check(place.grant(next,true,true)&&place.granted());
        check(place.begin("https://127.0.0.1:4444/",false,true)==PreviewLocationPolicy.REUSE);
        check(place.begin("https://127.0.0.1:4444/",true,false)<0);
        check(place.begin("https://evil.test:4444/",true,true)<0);
        check(new PreviewLocationPolicy("https://127.0.0.1:4444").begin("https://127.0.0.1:4444/",false,true)<0);break;
      default:throw new AssertionError("Unknown test");
    }
  }
}`,
  );
  execFileSync(
    tool("javac"),
    [
      "-d",
      directory,
      ...[
        "PreviewMediaPolicy",
        "PreviewContactHold",
        "PreviewDeparture",
        "PreviewFilePolicy",
        "PreviewLocationPolicy",
      ].map((name) =>
        fileURLToPath(
          new URL(
            `../../../../modules/amble-client-preview/android/src/main/java/org/amble/preview/${name}.java`,
            import.meta.url,
          ),
        ),
      ),
      harness,
    ],
    { timeout: 30_000 },
  );
}, 35_000);
afterAll(() => {
  if (directory) {
    if (!directory.startsWith(join(tmpdir(), "amble-media-policy-")))
      throw new Error("Unexpected native test directory");
    rmSync(directory, { recursive: true, force: true });
  }
});

test.each(["origin", "resources", "lifecycle", "hold", "departure", "files", "location"])(
  "native device access policy enforces %s",
  (scenario) => {
    expect(() =>
      execFileSync(
        tool("java"),
        ["-cp", directory, "org.amble.preview.PreviewMediaPolicyTest", scenario],
        { timeout: 10_000 },
      ),
    ).not.toThrow();
  },
);
