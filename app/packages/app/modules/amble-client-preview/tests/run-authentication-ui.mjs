import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Compile the actual Android UI owner with small framework API doubles. This
// proves its callbacks and state, not Android's installed Back/event ordering.
const directory = dirname(fileURLToPath(import.meta.url));
const temporary = mkdtempSync(join(tmpdir(), "amble-auth-ui-"));
const sources = {
  "android/content/DialogInterface.java": `package android.content;
    public interface DialogInterface { interface OnClickListener { void onClick(DialogInterface dialog,int which); } interface OnCancelListener { void onCancel(DialogInterface dialog); } }`,
  "android/content/Intent.java": `package android.content;
    public class Intent { public static final String ACTION_VIEW="view"; public Intent(String action,android.net.Uri uri){} }`,
  "android/app/Activity.java": `package android.app;
    public class Activity { public int launches; public void startActivity(android.content.Intent intent){launches++;} }`,
  "android/app/AlertDialog.java": `package android.app;
    import android.content.DialogInterface;
    public class AlertDialog implements DialogInterface {
      public static AlertDialog latest; public boolean showing,cancelable=true,outside=true;
      public OnClickListener positive,negative; public OnCancelListener cancelled;
      public boolean isShowing(){return showing;} public void show(){showing=true;latest=this;} public void dismiss(){showing=false;}
      public void setCanceledOnTouchOutside(boolean value){outside=value;} public void setCancelable(boolean value){cancelable=value;}
      public void setOnCancelListener(OnCancelListener value){cancelled=value;}
      public void back(){if(cancelable){if(cancelled!=null)cancelled.onCancel(this);dismiss();}}
      public void positive(){if(positive!=null)positive.onClick(this,1);dismiss();}
      public static class Builder {
        private final AlertDialog dialog=new AlertDialog(); public Builder(Activity activity){}
        public Builder setTitle(String value){return this;} public Builder setMessage(String value){return this;}
        public Builder setPositiveButton(String value,OnClickListener listener){dialog.positive=listener;return this;}
        public Builder setNegativeButton(String value,OnClickListener listener){dialog.negative=listener;return this;}
        public AlertDialog create(){return dialog;}
      }
    }`,
  "android/net/Uri.java": `package android.net;
    public class Uri { private final String raw; public Uri(String raw){this.raw=raw;} public static Uri parse(String raw){return new Uri(raw);}
      public String toString(){return raw;} public Builder buildUpon(){return new Builder(raw);}
      public static class Builder { private String raw; Builder(String raw){this.raw=raw;} public Builder appendQueryParameter(String key,String value){raw+= "?"+key+"="+value;return this;} public Uri build(){return new Uri(raw);} }
    }`,
  "android/webkit/WebView.java": `package android.webkit;
    import java.util.function.Consumer; import java.util.*;
    public class WebView {
      public final List<String> scripts=new ArrayList<>(); public final List<Runnable> delays=new ArrayList<>();
      public final List<Consumer<String>> installs=new ArrayList<>(); public boolean holdInstall;
      public void evaluateJavascript(String script,Consumer<String> reply){scripts.add(script);if(reply==null)return;
        if(script.contains("const key='__amblePreviewAuthDocument'"))reply.accept("\\"dddddddddddddddddddddddddddddddd\\"");
        else if(holdInstall&&script.contains("const old=window.__amblePreviewAuthExecution"))installs.add(reply);else reply.accept("true");}
      public void postDelayed(Runnable runnable,long delay){delays.add(runnable);}
    }`,
  "android/widget/Toast.java": `package android.widget;
    public class Toast { public static final int LENGTH_LONG=1; public static Toast makeText(android.app.Activity a,String s,int n){return new Toast();} public void show(){} }`,
  "androidx/webkit/WebViewFeature.java": `package androidx.webkit;
    public class WebViewFeature { public static final String WEB_MESSAGE_LISTENER="listener"; public static boolean isFeatureSupported(String feature){return true;} }`,
  "androidx/webkit/WebViewCompat.java": `package androidx.webkit;
    import android.webkit.WebView; import android.net.Uri; import java.util.Set;
    public class WebViewCompat {
      public interface Listener {void receive(WebView view,Message message,Uri source,boolean mainFrame,Reply reply);}
      public static Listener listener; public static class Message {private final String value;public Message(String value){this.value=value;}public String getData(){return value;}}
      public static class Reply { public String value; public void postMessage(String value){this.value=value;} }
      public static void addWebMessageListener(WebView view,String name,Set<String> origins,Listener callback){listener=callback;}
      public static void removeWebMessageListener(WebView view,String name){listener=null;}
    }`,
  "org/json/JSONObject.java": `package org.json;
    import java.util.*;
    public class JSONObject {
      private static final Map<String,Map<String,Object>> encoded=new HashMap<>(); private final Map<String,Object> values;
      public JSONObject(){values=new HashMap<>();} public JSONObject(String raw){values=new HashMap<>(encoded.get(raw));}
      public JSONObject put(String key,Object value){values.put(key,value);return this;} public String toString(){String key="fixture:"+encoded.size();encoded.put(key,new HashMap<>(values));return key;}
      public String optString(String key){return optString(key,"");} public String optString(String key,String fallback){Object value=values.get(key);return value==null?fallback:value.toString();}
      public long optLong(String key){Object value=values.get(key);return value instanceof Number?((Number)value).longValue():0;}
      public int optInt(String key){return (int)optLong(key);} public boolean optBoolean(String key){return Boolean.TRUE.equals(values.get(key));}
      public boolean isNull(String key){return values.get(key)==null;} public String getString(String key){return optString(key);}
      public JSONObject getJSONObject(String key){return (JSONObject)values.get(key);}
    }`,
  "org/json/JSONTokener.java": `package org.json;
    public class JSONTokener { private final String raw; public JSONTokener(String raw){this.raw=raw;} public Object nextValue(){return raw.substring(1,raw.length()-1);} }`,
  "org/amble/preview/PreviewBroker.java": `package org.amble.preview;
    final class PreviewBroker {static final int AUTH_INTENT=1,AUTH_CONTINUE=2,AUTH_CANCEL=3,AUTH_AUTHORIZED=4,AUTH_DOCUMENT=5;}`,
  "org/amble/preview/AuthUiTest.java": `package org.amble.preview;
    import android.app.*; import android.webkit.*; import android.net.*; import androidx.webkit.*; import org.json.*; import java.util.*;
    public class AuthUiTest {
      static final String DOC="d".repeat(32),APP="a".repeat(32),HOST="h".repeat(32),ORIGIN="https://127.0.0.1:1234";
      static void check(boolean value,String reason){if(!value)throw new AssertionError(reason);}
      static JSONObject scope(){return new JSONObject().put("documentId",DOC).put("appAttemptId",APP).put("attemptId",HOST);}
      static class Fixture {
        final Activity activity=new Activity();final WebView web=new WebView();final List<String> events=new ArrayList<>();
        boolean active=true,granted=false;long deadline=System.currentTimeMillis()+60000;
        final PreviewAuthenticationUi ui=new PreviewAuthenticationUi(activity,web,ORIGIN,()->active,()->granted,(type,id,data)->events.add(type+":"+id));
        Fixture(){ui.intercept(ORIGIN+"/__amble/preview-auth/start?provider=google&request="+APP,true);prompt("ready");}
        void prompt(String phase){ui.prompt(scope().put("phase",phase).put("message",phase).put("hostname","auth.example.com").put("localDeadlineAt",deadline).toString());}
        int count(int type){return (int)events.stream().filter(value->value.equals(type+":"+HOST)).count();}
        void retire(boolean notification){ui.retire(scope().put("cancelledNotification",notification).toString());}
        String completion(String outcome){return scope().put("localDeadlineAt",deadline).put("signal",new JSONObject().put("version",1).put("appAttemptId",APP).put("outcome",outcome).put("completion",new JSONObject().put("mode","event").put("path","/complete"))).toString();}
        String ticket(){String script=web.scripts.get(web.scripts.size()-1);java.util.regex.Matcher matcher=java.util.regex.Pattern.compile("port.postMessage\\\\(\\"([a-f0-9]+)\\"\\\\)").matcher(script);check(matcher.find(),"actual fixed script ticket");return matcher.group(1);}
        String send(String ticket,boolean mainFrame){WebViewCompat.Reply reply=new WebViewCompat.Reply();WebViewCompat.listener.receive(web,new WebViewCompat.Message(ticket),Uri.parse(ORIGIN),mainFrame,reply);return reply.value;}
      }
      public static void main(String[] args) throws Exception{
        for(String phase:new String[]{"ready","waiting"}){Fixture f=new Fixture();f.prompt(phase);AlertDialog.latest.back();check(f.count(PreviewBroker.AUTH_CANCEL)==1,"Back cancels "+phase);check(f.count(PreviewBroker.AUTH_CONTINUE)==0,"Back cannot Continue");}
        Fixture f=new Fixture();AlertDialog first=AlertDialog.latest;f.prompt("ready");check(first==AlertDialog.latest,"identical prompt retained");first.positive();first.back();check(f.count(PreviewBroker.AUTH_CONTINUE)==1&&f.count(PreviewBroker.AUTH_CANCEL)==0,"Continue not Cancel");
        f=new Fixture();AlertDialog stale=AlertDialog.latest;android.content.DialogInterface.OnCancelListener old=stale.cancelled;f.prompt("waiting");old.onCancel(stale);check(f.count(PreviewBroker.AUTH_CANCEL)==0,"stale callback and programmatic replacement no Cancel");f.prompt("returning");AlertDialog.latest.back();check(AlertDialog.latest.isShowing()&&f.count(PreviewBroker.AUTH_CANCEL)==0,"returning committed");
        f=new Fixture();f.ui.launch(scope().put("url","https://auth.example.com/start").toString(),accepted->check(accepted,"launch"));f.active=false;check(f.ui.suspend(),"owned departure retained");f.retire(true);
        List<Boolean> done=new ArrayList<>();f.ui.complete(f.completion("returned"),done::add);f.ui.complete(f.completion("cancelled"),done::add);check(done.equals(List.of(false,false)),"no background effect");
        f.active=true;f.ui.authorized();done.clear();f.ui.complete(f.completion("returned"),done::add);check(done.equals(List.of(false)),"cancel receipt cannot authenticate");
        f.prompt("ready");f.ui.launch(scope().put("url","https://auth.example.com/start").toString(),accepted->check(!accepted,"late ready cannot resurrect launch"));check(f.activity.launches==1,"only original launch");
        done.clear();f.ui.complete(f.completion("cancelled"),done::add);String ticket=f.ticket();check(done.isEmpty(),"queue is not effect ack");check(f.send(ticket,false).isEmpty(),"subframe denied");check(f.send(ticket,true).equals(ticket),"fresh exact permit");check(done.isEmpty(),"permit is not effect ack");f.send(ticket,true);check(done.equals(List.of(true)),"actual effect receipt");done.clear();f.ui.complete(f.completion("cancelled"),done::add);check(done.equals(List.of(false)),"cancel notification one use");
        f=new Fixture();f.retire(true);f.web.holdInstall=true;done.clear();f.ui.complete(f.completion("cancelled"),done::add);check(f.web.installs.size()==1,"held fixed setup");f.ui.documentChanged();f.web.installs.get(0).accept("true");check(done.equals(List.of(false)),"replacement while cancelled setup denies");
        f=new Fixture();done.clear();f.ui.complete(f.completion("returned"),done::add);ticket=f.ticket();check(f.send(ticket,true).equals(ticket),"old permit before cancellation");f.retire(true);check(f.send(ticket,true).isEmpty(),"retired old reply cannot acknowledge");check(done.equals(List.of(false)),"old delivery retired");done.clear();f.ui.complete(f.completion("cancelled"),done::add);String fresh=f.ticket();check(!fresh.equals(ticket),"fresh cancellation permit");check(f.send(ticket,true).isEmpty(),"old ticket cannot consume new permit");check(f.send(fresh,true).equals(fresh),"fresh cancellation permit accepted");f.send(fresh,true);check(done.equals(List.of(true)),"fresh cancellation actual effect");
        f=new Fixture();f.retire(true);f.granted=true;done.clear();f.ui.complete(f.completion("cancelled"),done::add);check(done.equals(List.of(false)),"granted media cannot gain cancelled effects");
        f=new Fixture();f.retire(true);java.lang.reflect.Field deadline=PreviewAuthenticationUi.class.getDeclaredField("deadline");deadline.setAccessible(true);deadline.setLong(f.ui,System.currentTimeMillis()-1);done.clear();f.ui.complete(f.completion("cancelled"),done::add);check(done.equals(List.of(false)),"expired cancellation notification denied");
        f=new Fixture();f.retire(true);String next="b".repeat(32);f.ui.intercept(ORIGIN+"/__amble/preview-auth/start?provider=google&request="+next,true);f.ui.retire(scope().toString());f.ui.prompt(scope().put("appAttemptId",next).put("phase","ready").put("message","ready").put("localDeadlineAt",f.deadline).toString());done.clear();f.ui.complete(f.completion("cancelled"),done::add);check(done.equals(List.of(false)),"new request discards old cancelled notification");f.ui.launch(scope().put("appAttemptId",next).put("url","https://auth.example.com/start").toString(),accepted->check(accepted,"fresh request remains usable after old retirement"));
        System.out.println("PASS actual Android UI callbacks/state with API doubles: ready/waiting Back, Continue, programmatic/stale/returning, suspended cancellation-only resume, late ready/return denial, scoped one-use ACK and delayed setup/reply retirement. Installed framework ordering not exercised.");
      }
    }`,
};
try {
  const paths = [];
  for (const [name, source] of Object.entries(sources)) {
    const file = join(temporary, name);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, source);
    paths.push(file);
  }
  const production = resolve(directory, "../android/src/main/java/org/amble/preview");
  execFileSync(
    "javac",
    [
      "-d",
      temporary,
      ...paths,
      ...[
        "PreviewAuthentication.java",
        "PreviewAuthenticationScripts.java",
        "PreviewAuthenticationPrompt.java",
        "PreviewAuthenticationUi.java",
      ].map((name) => join(production, name)),
    ],
    { stdio: "inherit" },
  );
  const output = execFileSync("java", ["-cp", temporary, "org.amble.preview.AuthUiTest"], {
    encoding: "utf8",
  });
  assert.match(output, /PASS actual Android UI/);
  console.log(output.trim());
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
