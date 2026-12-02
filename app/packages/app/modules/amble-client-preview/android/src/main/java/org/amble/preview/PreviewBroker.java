package org.amble.preview;

import android.content.*;
import android.os.*;
import android.util.Base64;
import java.util.*;
import java.util.concurrent.*;

/** Main-process IPC boundary. No page can bind this non-exported service. */
public final class PreviewBroker {
  static final int AUTH_INTENT=26,AUTH_CONTINUE=27,AUTH_CANCEL=28,AUTH_RETURN=29,AUTH_DOCUMENT=30,AUTH_PROMPT=31,AUTH_LAUNCH=32,AUTH_COMPLETE=33,AUTH_RETIRE=34,AUTH_DONE=35,AUTH_AUTHORIZED=36;
  private static final Map<Integer,CompletableFuture<Void>> authentication=new HashMap<>();
  static final int HELLO=1, READY=2, OPEN=3, DATA=4, CREDIT=5, WRITE=6, WRITTEN=7, CLOSED=8, SHUTDOWN=9, START=10, STATE=11, SUSPEND=12, RESUME=13, RESUME_ALLOWED=14, WORKSPACE=15, DIAGNOSTIC=16, RECOVER=17, CAPTURE=18, QUICK_ACCESS=19, QUICK_ACTION=20, INTERACTION=21, IDLE=22, KEEP_RUNNING=23, IDLE_FAILED=24, IDLE_STOP_FAILED=25;
  static final int HOLD=37,ACCESS_DENIED=38,END=39,ALLOW_HOLD=40,LEFT=41,AUTHORIZED=42;
  static final int WINDOW=262144, FRAME=65536, MAX_STREAMS=8;
  public interface Events { void emit(Map<String,Object> event); }
  public static volatile Events events;
  private static final Handler handler = new Handler(Looper.getMainLooper());
  private static String viewer,statusOwner;
  private static long leaseExpiresAt;
  private static Runnable leaseExpiry;
  private static Messenger remote;
  private static CompletableFuture<Map<String,Object>> opening;
  private static String state="disconnected",code="PREVIEW_VIEWER_CLOSED";
  private static int sequence;
  private static int resumeGeneration;
  private static int statusSequence,pendingStatus;
  private static boolean suspended,workspaceTools,recovering,awaitingResume;
  // The viewer left the screen for a picker or prompt it opened itself.
  private static boolean ownedDeparture,watchingActivities;
  // The app reported a denial; the next fresh status lets the viewer grant again.
  private static boolean accessWithdrawn;
  private static Context application;
  private static final Map<String,Integer> readOutstanding=new HashMap<>(),writeOutstanding=new HashMap<>();
  private static final Map<Integer,CompletableFuture<Void>> writes=new HashMap<>();
  private static final Map<Integer,String> writeStreams=new HashMap<>();
  private static final Map<Integer,Integer> writeLengths=new HashMap<>();
  static final Messenger endpoint = new Messenger(new Handler(Looper.getMainLooper(), message -> {
    if (message.sendingUid != android.os.Process.myUid()) return true;
    Bundle data=message.getData();String id=data.getString("viewerId");
    if (viewer==null || !viewer.equals(id)) return true;
    String stream=data.getString("streamId", "");
    try {
      switch(message.what) {
        case AUTH_INTENT:case AUTH_CONTINUE:case AUTH_CANCEL:case AUTH_RETURN:case AUTH_DOCUMENT:case AUTH_AUTHORIZED:case AUTH_DONE: {
          if(remote==null||message.replyTo==null||!remote.getBinder().equals(message.replyTo.getBinder()))throw new IllegalStateException();
          if(message.what==AUTH_DONE){CompletableFuture<Void> pending=authentication.remove(message.arg1);if(pending!=null){if(data.getBoolean("accepted"))pending.complete(null);else pending.completeExceptionally(new Exception("PREVIEW_AUTH_CHANGED"));}break;}
          String detail=data.getString("detail");if(detail!=null&&detail.length()>1024)throw new IllegalStateException();
          if(stream.length()>128)throw new IllegalStateException();
          String name=message.what==AUTH_INTENT?"authIntent":message.what==AUTH_CONTINUE?"authContinue":message.what==AUTH_CANCEL?"authCancel":message.what==AUTH_RETURN?"authReturn":message.what==AUTH_DOCUMENT?"authDocumentChanged":"authAuthorized";
          emit(name,stream,detail);break;
        }
        case HELLO:
          if(remote!=null || message.replyTo==null)throw new IllegalStateException();
          remote=message.replyTo;IBinder bound=remote.getBinder();remote.getBinder().linkToDeath(()->handler.post(()->{if(remote!=null&&remote.getBinder()==bound)terminate("PREVIEW_DISCONNECTED");}),0);break;
        case READY:
          String url=data.getString("url","");
          java.net.URI parsed=new java.net.URI(url);
          if(!"https".equals(parsed.getScheme())||!"127.0.0.1".equals(parsed.getHost())||parsed.getPort()<1)throw new IllegalStateException();
          Map<String,Object> response=new HashMap<>();response.put("viewerId",viewer);response.put("url",url);response.put("partition","");
          if(opening!=null){opening.complete(response);opening=null;}break;
        case OPEN:
          if(stream.length()>80 || readOutstanding.containsKey(stream)||readOutstanding.size()>=MAX_STREAMS)throw new IllegalStateException();
          readOutstanding.put(stream,0);writeOutstanding.put(stream,0);emit("open",stream,null);break;
        case DATA:
          byte[] bytes=data.getByteArray("bytes");Integer pending=readOutstanding.get(stream);
          if(bytes==null||bytes.length==0||bytes.length>FRAME||pending==null||pending+bytes.length>WINDOW)throw new IllegalStateException();
          readOutstanding.put(stream,pending+bytes.length);emit("data",stream,Base64.encodeToString(bytes,Base64.NO_WRAP));break;
        case WRITTEN:
          if(!readOutstanding.containsKey(stream))break;
          int request=message.arg1;CompletableFuture<Void> written=writes.remove(request);String owner=writeStreams.remove(request);Integer length=writeLengths.remove(request);
          if(written==null||!stream.equals(owner)||length==null)throw new IllegalStateException();
          writeOutstanding.computeIfPresent(stream,(key,value)->value-length);written.complete(null);break;
        case CLOSED: closeStream(stream);break;
        case INTERACTION:
          if(!suspended)emit("interaction","",null);
          break;
        case KEEP_RUNNING:
          if(!suspended)emit("keepRunning","",null);
          break;
        case SUSPEND:
          suspended=true;awaitingResume=false;pendingStatus=0;resumeGeneration=message.arg1;ownedDeparture=data.getBoolean("ownedDeparture");emit(data.getBoolean("authDeparture")?"authSuspended":"suspended",Integer.toString(resumeGeneration),null);break;
        case RESUME:
          suspended=true;awaitingResume=true;pendingStatus=0;resumeGeneration=message.arg1;ownedDeparture=false;emit(recovering?"reconnect":data.getBoolean("authDeparture")?"authResume":"resume",Integer.toString(resumeGeneration),null);break;
        case HOLD:
          // The viewer keeps its document; status ticks now drive recovery for this generation.
          if(message.arg1<1)throw new IllegalStateException();
          suspended=true;recovering=false;awaitingResume=true;pendingStatus=0;resumeGeneration=message.arg1;emit("hold",Integer.toString(resumeGeneration),null);break;
        case END:
          String reason=data.getString("code","");
          if(!"PREVIEW_DISCONNECTED".equals(reason)&&!"PREVIEW_ACCESS_DENIED".equals(reason))throw new IllegalStateException();
          terminate(reason);break;
        case WORKSPACE:
          if(!"library".equals(stream)&&!"agent".equals(stream)&&!"tools".equals(stream)&&!"screenshot".equals(stream))throw new IllegalStateException();
          if(!workspaceTools&&!"agent".equals(stream))throw new IllegalStateException();
          String screenshot=null;
          if("screenshot".equals(stream)){
            String name=data.getString("screenshot","");
            if(!name.matches("preview-shot-[a-f0-9-]{36}\\.jpg"))throw new IllegalStateException();
            java.io.File shot=new java.io.File(application.getCacheDir(),name);
            if(!shot.getCanonicalFile().getParentFile().equals(application.getCacheDir().getCanonicalFile())||!shot.isFile()||shot.length()<1||shot.length()>4000000)throw new IllegalStateException();
            try(java.io.FileInputStream source=new java.io.FileInputStream(shot);java.io.ByteArrayOutputStream image=new java.io.ByteArrayOutputStream()){
              byte[] chunk=new byte[8192];int count,total=0;
              while((count=source.read(chunk))!=-1){total+=count;if(total>4000000)throw new IllegalStateException();image.write(chunk,0,count);}
              screenshot="data:image/jpeg;base64,"+Base64.encodeToString(image.toByteArray(),Base64.NO_WRAP);
            }finally{shot.delete();}
          }
          Intent main=application.getPackageManager().getLaunchIntentForPackage(application.getPackageName());
          if(main==null)throw new IllegalStateException();
          main.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_REORDER_TO_FRONT|Intent.FLAG_ACTIVITY_SINGLE_TOP);
          application.startActivity(main);
          if(workspaceTools)emit("workspace",stream,screenshot!=null?screenshot:Boolean.toString(data.getBoolean("expanded",false)));
          break;
        case STATE:
          String next=data.getString("state","");String diagnostic=data.getString("code","");
          if(!Arrays.asList("ready","error","disconnected").contains(next))throw new IllegalStateException();
          state=next;code=diagnostic.equals("PREVIEW_VIEWER_CLOSED")?diagnostic:next.equals("error")?"PREVIEW_RENDER_FAILED":"";emit("state","",null);
          if(next.equals("disconnected"))terminate(code.isEmpty()?"PREVIEW_DISCONNECTED":code);break;
          case DIAGNOSTIC:
            emitDiagnostic(data);break;
          case QUICK_ACTION: {
            // Developer-only quick-access actions; unknown actions and oversized detail are denied.
            if(!workspaceTools)throw new IllegalStateException();
            if(!Arrays.asList("open-project","refresh").contains(stream))throw new IllegalStateException();
            String detail=data.getString("detail","");
            if(detail==null||detail.length()>2600)throw new IllegalStateException();
            emit("quickAccess",stream,detail);
            break;
          }
        default: throw new IllegalStateException();
      }
    }catch(Exception error){terminate("PREVIEW_IPC_DENIED");}
    return true;
  }));
  private static void emit(String type,String stream,String bytes){
    Events listener=events;if(listener==null)return;
    Map<String,Object> event=new HashMap<>();event.put("type",type);event.put("viewerId",viewer==null?"":viewer);event.put("streamId",stream);if(bytes!=null)event.put("data",bytes);listener.emit(event);
  }
  private static void emitDiagnostic(Bundle data){
    String source=data.getString("source",""),level=data.getString("level",""),diagnostic=data.getString("code","");
    if(!Arrays.asList("amble-mobile","generated-app").contains(source)||!Arrays.asList("info","warning","error").contains(level)||!Arrays.asList(
      "PREVIEW_WEBVIEW_CREATED","PREVIEW_PAGE_STARTED","PREVIEW_PAGE_READY","PREVIEW_TLS_REJECTED","PREVIEW_NAVIGATION_BLOCKED","RUNTIME_CAPABILITY_DENIED","PREVIEW_WEB_RESOURCE_FAILED","PREVIEW_WEB_HTTP_FAILED","PREVIEW_WEB_RENDERER_GONE","GENERATED_APP_CONSOLE_WARNING","GENERATED_APP_CONSOLE_ERROR"
    ).contains(diagnostic))throw new IllegalStateException();
    Events listener=events;if(listener==null)return;
    Map<String,Object> event=new HashMap<>();event.put("type","diagnostic");event.put("viewerId",viewer==null?"":viewer);event.put("streamId","");event.put("source",source);event.put("level",level);event.put("code",diagnostic);
    for(String key:Arrays.asList("line","status","nativeErrorCode","messageLength"))if(data.containsKey(key)){
      int value=data.getInt(key);
      if(("status".equals(key)&&(value<100||value>599))
        ||("nativeErrorCode".equals(key)&&(value< -100_000||value>100_000))
        ||(("line".equals(key)||"messageLength".equals(key))&&(value<0||value>10_000_000)))throw new IllegalStateException();
      event.put(key,value);
    }
    if(data.containsKey("fingerprint")){String fingerprint=data.getString("fingerprint","");if(!fingerprint.matches("[a-f0-9]{64}"))throw new IllegalStateException();event.put("fingerprint",fingerprint);}
    for(String key:Arrays.asList("mainFrame","rendererCrashed"))if(data.containsKey(key))event.put(key,data.getBoolean(key));
    listener.emit(event);
  }
  public static CompletableFuture<Map<String,Object>> open(Context context,String id,String label,long expiresAt,boolean allowWorkspaceTools,boolean expanded){
    return open(context,id,label,expiresAt,allowWorkspaceTools,expanded,"/");
  }
  public static CompletableFuture<Map<String,Object>> open(Context context,String id,String label,long expiresAt,boolean allowWorkspaceTools,boolean expanded,String initialPath){
    CompletableFuture<Map<String,Object>> result=new CompletableFuture<>();handler.post(()->{
      if(viewer!=null||id.length()>80){result.completeExceptionally(new Exception("PREVIEW_VIEWER_BUSY"));return;}
      long remaining=expiresAt-System.currentTimeMillis();if(remaining<=0||remaining>86400000){result.completeExceptionally(new Exception("PREVIEW_SESSION_EXPIRED"));return;}
      if(!PreviewPage.validPath(initialPath)||(!allowWorkspaceTools&&!"/".equals(initialPath))){result.completeExceptionally(new Exception("PREVIEW_ACCESS_DENIED"));return;}
      application=context.getApplicationContext();workspaceTools=allowWorkspaceTools;ownedDeparture=false;accessWithdrawn=false;watchActivities();
      viewer=id;statusOwner=id;state="loading";code="";opening=result;suspended=false;recovering=false;awaitingResume=false;resumeGeneration=0;pendingStatus=0;
      try{context.startActivity(new Intent(context,PreviewActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK).putExtra("viewerId",id).putExtra("expanded",expanded).putExtra("workspaceTools",allowWorkspaceTools).putExtra("initialPath",initialPath).putExtra("label",label.length()>80?label.substring(0,80):label));}
      catch(Exception error){terminate("PREVIEW_CLIENT_UNAVAILABLE");}
      handler.postDelayed(()->{if(opening==result)terminate("PREVIEW_CONNECTION_TIMEOUT");},15000);
      leaseExpiresAt=expiresAt;
      armLeaseExpiry(id);
      handler.postDelayed(()->statusTick(id),2000);
    });return result;
  }
  public static CompletableFuture<Void> present(Context context,String id,int expanded){
    CompletableFuture<Void> result=new CompletableFuture<>();handler.post(()->{
      if(expanded < -1 || expanded > 1){result.completeExceptionally(new Exception("PREVIEW_IPC_DENIED"));return;}
      if(!id.equals(viewer)||remote==null){result.completeExceptionally(new Exception("PREVIEW_VIEWER_CLOSED"));return;}
      try{
        Intent intent=new Intent(context,PreviewActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_REORDER_TO_FRONT|Intent.FLAG_ACTIVITY_SINGLE_TOP).putExtra("viewerId",id);
        if(expanded!=-1)intent.putExtra("expanded",expanded==1);
        context.startActivity(intent);
        result.complete(null);
      }catch(Exception error){result.completeExceptionally(new Exception("PREVIEW_CLIENT_UNAVAILABLE"));}
    });return result;
  }
  private static void send(int what,String stream,byte[] bytes,int request,int amount)throws RemoteException{
    if(remote==null)throw new RemoteException();Message message=Message.obtain(null,what,request,amount);Bundle data=new Bundle();data.putString("viewerId",viewer);data.putString("streamId",stream);if(bytes!=null)data.putByteArray("bytes",bytes);message.setData(data);remote.send(message);
  }
  public static void start(String stream){handler.post(()->{try{if(!readOutstanding.containsKey(stream))return;send(START,stream,null,0,WINDOW);}catch(Exception error){terminate("PREVIEW_DISCONNECTED");}});}
  public static void credit(String stream,int bytes){handler.post(()->{try{Integer count=readOutstanding.get(stream);if(count==null)return;if(bytes<=0||bytes>count)throw new IllegalStateException();readOutstanding.put(stream,count-bytes);send(CREDIT,stream,null,0,bytes);}catch(Exception error){terminate("PREVIEW_CREDIT_DENIED");}});}
  public static CompletableFuture<Void> write(String stream,String encoded){
    CompletableFuture<Void> future=new CompletableFuture<>();
    if(encoded.length()>87384){future.completeExceptionally(new Exception("PREVIEW_BUFFER_LIMIT"));return future;}
    byte[] bytes;try{bytes=Base64.decode(encoded,Base64.NO_WRAP);}catch(Exception error){future.completeExceptionally(new Exception("PREVIEW_FRAME_DENIED"));return future;}
    handler.post(()->{Integer count=writeOutstanding.get(stream);if(count==null||bytes.length==0||bytes.length>FRAME||count+bytes.length>WINDOW){future.completeExceptionally(new Exception("PREVIEW_BUFFER_LIMIT"));return;}
      int request=++sequence;writes.put(request,future);writeStreams.put(request,stream);writeLengths.put(request,bytes.length);writeOutstanding.put(stream,count+bytes.length);
      try{send(WRITE,stream,bytes,request,0);}catch(Exception error){terminate("PREVIEW_DISCONNECTED");}
    });return future;
  }
  public static void closeConnection(String stream){handler.post(()->{try{send(CLOSED,stream,null,0,0);}catch(Exception ignored){}closeStream(stream);});}
  private static void closeStream(String stream){
    if(readOutstanding.remove(stream)==null)return;writeOutstanding.remove(stream);
    for(Integer request:new ArrayList<>(writes.keySet()))if(stream.equals(writeStreams.get(request))){writes.remove(request).completeExceptionally(new Exception("PREVIEW_DISCONNECTED"));writeStreams.remove(request);writeLengths.remove(request);}
    emit("closed",stream,null);
  }
  public static void close(String id,String reason){handler.post(()->{if(id.equals(viewer))terminate(reason);});}
  /** Ask the admitted viewer for a viewport capture; the viewer emits the screenshot workspace event. */
  public static void capture(String id){handler.post(()->{if(!id.equals(viewer)||remote==null)return;try{send(CAPTURE,"",null,0,0);}catch(Exception error){}});}
  /** Push bounded developer-only display data to the admitted viewer for its Library overlay. */
  public static void updateQuickAccess(String id,String json){handler.post(()->{if(!id.equals(viewer)||!workspaceTools||json==null||json.length()==0||json.length()>32000)return;try{send(QUICK_ACCESS,json,null,0,0);}catch(Exception error){}});}
  public static void updateIdleDeadline(String id,long deadlineAt){handler.post(()->{if(!id.equals(viewer)||remote==null)return;try{Message message=Message.obtain(null,IDLE);Bundle data=new Bundle();data.putString("viewerId",id);data.putLong("deadlineAt",deadlineAt>0&&deadlineAt<System.currentTimeMillis()+86400000L?deadlineAt:0);message.setData(data);remote.send(message);}catch(Exception ignored){}});}
  /** This app build understands lost-contact holds and reports learned access denials. */
  public static void allowContactHold(String id){handler.post(()->{if(!id.equals(viewer)||remote==null)return;try{send(ALLOW_HOLD,"",null,0,0);}catch(Exception ignored){}});}
  public static void accessDenied(String id){handler.post(()->{if(!id.equals(viewer)||remote==null)return;accessWithdrawn=true;try{send(ACCESS_DENIED,"",null,0,0);}catch(Exception error){terminate("PREVIEW_ACCESS_DENIED");}});}
  /** The preview runs in its own process, so any main-process activity means the user left it. */
  private static void watchActivities(){
    if(watchingActivities||!(application instanceof android.app.Application))return;
    watchingActivities=true;
    ((android.app.Application)application).registerActivityLifecycleCallbacks(new android.app.Application.ActivityLifecycleCallbacks(){
      @Override public void onActivityResumed(android.app.Activity activity){handler.post(()->{if(viewer==null||!ownedDeparture||remote==null)return;try{send(LEFT,"",null,0,0);}catch(Exception error){terminate("PREVIEW_DISCONNECTED");}});}
      @Override public void onActivityCreated(android.app.Activity activity,Bundle state){}
      @Override public void onActivityStarted(android.app.Activity activity){}
      @Override public void onActivityPaused(android.app.Activity activity){}
      @Override public void onActivityStopped(android.app.Activity activity){}
      @Override public void onActivitySaveInstanceState(android.app.Activity activity,Bundle state){}
      @Override public void onActivityDestroyed(android.app.Activity activity){}
    });
  }
  public static void idleKeepRunningFailed(String id){handler.post(()->{if(!id.equals(viewer)||remote==null)return;try{send(IDLE_FAILED,"",null,0,0);}catch(Exception ignored){}});}
  public static void reportIdleStopFailed(String id){handler.post(()->{if(!id.equals(viewer)||remote==null)return;try{send(IDLE_STOP_FAILED,"",null,0,0);}catch(Exception ignored){}});}
  private static void statusTick(String id){
    if(!id.equals(viewer))return;
    if(suspended&&awaitingResume&&resumeGeneration>0)emit("resume",Integer.toString(resumeGeneration),null);
    if(!suspended&&pendingStatus==0){final int request=++statusSequence;pendingStatus=request;emit("status",Integer.toString(request),null);handler.postDelayed(()->{
      if(id.equals(viewer)&&!suspended&&pendingStatus==request){
        // Hide and pause the retained document before waiting for fresh authorization.
        // The Activity owns a bounded recovery deadline; the lease expiry remains active.
        suspended=true;recovering=true;pendingStatus=0;
        try{send(RECOVER,"",null,0,0);}catch(Exception error){terminate("PREVIEW_DISCONNECTED");}
      }
    },10000);}
    handler.postDelayed(()->statusTick(id),2000);
  }
  public static void statusFresh(String id,int request){handler.post(()->{
    if(!id.equals(viewer)||suspended||pendingStatus!=request)return;
    pendingStatus=0;
    if(accessWithdrawn)try{accessWithdrawn=false;send(AUTHORIZED,"",null,0,0);}catch(Exception error){terminate("PREVIEW_DISCONNECTED");}
  });}
  private static void armLeaseExpiry(String id){
    if(leaseExpiry!=null)handler.removeCallbacks(leaseExpiry);
    leaseExpiry=()->{if(id.equals(viewer)&&System.currentTimeMillis()>=leaseExpiresAt)terminate("PREVIEW_SESSION_EXPIRED");};
    handler.postDelayed(leaseExpiry,Math.max(0,leaseExpiresAt-System.currentTimeMillis()));
  }
  public static void updateLeaseExpiry(String id,long expiresAt){handler.post(()->{
    long now=System.currentTimeMillis();
    if(!id.equals(viewer)||now>=leaseExpiresAt||expiresAt<=now||expiresAt-now>86400000L)return;
    leaseExpiresAt=expiresAt;armLeaseExpiry(id);
  });}
  public static void resume(String id,int generation){handler.post(()->{if(!id.equals(viewer)||generation!=resumeGeneration)return;try{suspended=false;recovering=false;awaitingResume=false;pendingStatus=0;send(RESUME_ALLOWED,"",null,generation,0);}catch(Exception error){terminate("PREVIEW_DISCONNECTED");}});}
  public static void dispose(){handler.post(()->terminate("PREVIEW_DISCONNECTED"));}
  public static CompletableFuture<Void> authCommand(String id,int type,String json){
    CompletableFuture<Void> result=new CompletableFuture<>();handler.post(()->{
      if(!id.equals(viewer)||remote==null||json==null||json.length()>3072||authentication.size()>=4){result.completeExceptionally(new Exception("PREVIEW_AUTH_CHANGED"));return;}
      int request=++sequence;authentication.put(request,result);
      try{Message message=Message.obtain(null,type,request,0);message.replyTo=endpoint;Bundle fields=new Bundle();fields.putString("viewerId",id);fields.putString("detail",json);message.setData(fields);remote.send(message);}catch(Exception error){authentication.remove(request);result.completeExceptionally(error);}
      handler.postDelayed(()->{CompletableFuture<Void> old=authentication.remove(request);if(old!=null)old.completeExceptionally(new Exception("PREVIEW_AUTH_EXPIRED"));},5000);
    });return result;
  }
  private static void terminate(String reason){
    if(leaseExpiry!=null){handler.removeCallbacks(leaseExpiry);leaseExpiry=null;}leaseExpiresAt=0;
    for(CompletableFuture<Void> pending:authentication.values())pending.completeExceptionally(new Exception("PREVIEW_AUTH_CHANGED"));authentication.clear();
    if(viewer==null)return;
    try{send(SHUTDOWN,"",null,0,0);}catch(Exception ignored){}
    state=reason.equals("PREVIEW_ACCESS_REVOKED")?"revoked":"disconnected";code=reason;
    for(String stream:new ArrayList<>(readOutstanding.keySet()))closeStream(stream);
    emit("closedViewer","",null);remote=null;viewer=null;
    if(opening!=null){opening.completeExceptionally(new Exception(reason));opening=null;}
  }
  public static CompletableFuture<Map<String,Object>> state(String id){CompletableFuture<Map<String,Object>> result=new CompletableFuture<>();handler.post(()->{Map<String,Object> value=new HashMap<>();boolean owns=id.equals(statusOwner);value.put("state",owns?state:"disconnected");if(!owns)value.put("code","PREVIEW_DISCONNECTED");else if(!code.isEmpty())value.put("code",code);result.complete(value);});return result;}
}
