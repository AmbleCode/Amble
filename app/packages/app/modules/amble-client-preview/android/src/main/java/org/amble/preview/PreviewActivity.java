package org.amble.preview;

import android.app.Activity;
import android.content.*;
import android.os.*;
import android.webkit.*;
import android.net.http.SslError;
import android.os.SystemClock;
import android.widget.*;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import androidx.webkit.ProfileStore;
import java.net.URI;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicBoolean;

/** Sole WebView in an isolated native process. Never creates an Expo/React runtime or JS bridge. */
public final class PreviewActivity extends Activity {
  private final AtomicBoolean closed=new AtomicBoolean();
  private Messenger broker;
  private String viewer,origin,profile,initialPath;
  private PreviewCertificates certificates;
  private PreviewGateway gateway;
  private WebView webview;
  private PreviewMediaPermissions media;
  private PreviewAuthenticationUi authentication;
  private boolean authDeparture;
  private PreviewFileUploads uploads;
  private PreviewLocationPermissions location;
  // Lost-contact retention and owned departures (ADR-0019 addendum 2026-11-25).
  private final PreviewContactHold hold=new PreviewContactHold();
  private final PreviewDeparture departure=new PreviewDeparture();
  private boolean holdAllowed,accessLost,departedStop;
  private Runnable deferred;
  private BroadcastReceiver screenOff;
  private final Runnable departureExpiry=this::expireDeparture;
  private Button stopMedia;
  private boolean bound;
  private boolean stopped,suspended,reloadAfterRecovery;
  private int resumeGeneration,swipeResumeGeneration;
  private boolean workspaceTools,swipeCandidate,swipeCaptured,touchTopBar,touchRightEdge,expanded,navigationVisible;
  private boolean pageReady,developerGesture,developerTouchOwned;
  private boolean keepContentInSafeArea,immersive,lightSystemIcons;
  private String destination="app";
  private Button floatingControls;
  private PreviewFloatingControls floatingDrag;
  private boolean floatingTouchOwned;
  private LinearLayout toolbar,rootLayout,workspaceDock;
  private Button appDestination,agentActivity;
  private android.app.AlertDialog idleDialog;
  private long idleDeadlineAt;
  private long dismissedIdleDeadlineAt;
  private boolean idleKeepFailed;
  private boolean idleStopFailed;
  private Button back,forward;
  private float touchX,touchY,touchWidthDp;
  private int diagnosticCount;
  private final byte[] diagnosticSalt=new byte[32];
  private final Handler lifecycle=new Handler(Looper.getMainLooper());
  private final Messenger endpoint=new Messenger(new Handler(Looper.getMainLooper(),message->{
    if(message.sendingUid!=android.os.Process.myUid()||!viewer.equals(message.getData().getString("viewerId")))return true;
    if(message.what>=PreviewBroker.AUTH_PROMPT&&message.what<=PreviewBroker.AUTH_RETIRE){
      if(authentication==null||broker==null||message.replyTo==null||!broker.getBinder().equals(message.replyTo.getBinder()))return true;
      String payload=message.getData().getString("detail","");final int request=message.arg1;
      PreviewAuthenticationUi.Done done=accepted->{Bundle fields=new Bundle();fields.putBoolean("accepted",accepted);send(PreviewBroker.AUTH_DONE,"",null,request,fields);};
      if(payload.length()>3072){done.finish(false);return true;}
      if(message.what==PreviewBroker.AUTH_PROMPT){authentication.prompt(payload);done.finish(true);}
      else if(message.what==PreviewBroker.AUTH_LAUNCH)authentication.launch(payload,done);
      else if(message.what==PreviewBroker.AUTH_COMPLETE)authentication.complete(payload,done);
      else {authentication.retire(payload);done.finish(true);}return true;
    }
    if(message.what==PreviewBroker.SHUTDOWN){shutdown();return true;}
    // The authorized workspace can request a viewport capture from the app tools.
    if(message.what==PreviewBroker.CAPTURE){captureDraftScreenshot();return true;}
    // Bounded developer-only display data for the in-viewer Library overlay.
    if(message.what==PreviewBroker.QUICK_ACCESS){updateQuickAccess(message.getData().getString("streamId",""));return true;}
    if(message.what==PreviewBroker.IDLE){updateIdleDeadline(message.getData().getLong("deadlineAt",0));return true;}
    if(message.what==PreviewBroker.IDLE_FAILED){idleKeepFailed=true;dismissedIdleDeadlineAt=0;showIdleWarning();return true;}
    if(message.what==PreviewBroker.IDLE_STOP_FAILED){if(!idleStopFailed)dismissedIdleDeadlineAt=0;idleStopFailed=true;showIdleWarning();return true;}
    if(message.what==PreviewBroker.ALLOW_HOLD){holdAllowed=true;return true;}
    if(message.what==PreviewBroker.AUTHORIZED){accessLost=false;return true;}
    // The app learned that the host denied access: this is never treated as a connection drop.
    if(message.what==PreviewBroker.ACCESS_DENIED){
      if(deviceAccess()){Toast.makeText(this,"PREVIEW_ACCESS_DENIED: Preview closed because the computer denied access.",Toast.LENGTH_LONG).show();end("PREVIEW_ACCESS_DENIED");}
      else{accessLost=true;cancelDeviceRequests();endDeparture();}
      return true;
    }
    if(message.what==PreviewBroker.LEFT){leftDuringDeparture();return true;}
    if(message.what==PreviewBroker.RECOVER){
      if(authentication!=null)authentication.documentChanged();authDeparture=false;
      // An owned departure already suspends this viewer and requires fresh authorization.
      if(stopped&&departure.active(SystemClock.elapsedRealtime()))return true;
      if(PreviewContactHold.eligible(holdAllowed,deviceAccess(),!closed.get()&&!stopped&&!suspended&&webview!=null,accessLost,departure.pending())){beginHold();return true;}
      if(stopDeviceAccess())return true;
      cancelDeviceRequests();endDeparture();
      if(!closed.get()&&!stopped&&!suspended&&webview!=null){
        suspended=true;reloadAfterRecovery=true;
        webview.setVisibility(android.view.View.INVISIBLE);webview.setEnabled(false);
        webview.evaluateJavascript("document.querySelectorAll('video,audio').forEach(e=>e.pause())",null);
        webview.onPause();webview.pauseTimers();gateway.suspend();
        Toast.makeText(this,"Reconnecting…",Toast.LENGTH_SHORT).show();toolbar.setVisibility(android.view.View.VISIBLE);
        final int attempt=++resumeGeneration;
        send(PreviewBroker.RESUME,"",null,attempt,null);
        lifecycle.postDelayed(()->{if(!closed.get()&&suspended&&!stopped&&resumeGeneration==attempt)shutdown();},60000);
      }return true;
    }
    if(message.what==PreviewBroker.RESUME_ALLOWED){
      if(hold.held()){
        // Only a fresh authorization for this exact hold, inside its limit, reopens host streams.
        if(!closed.get()&&!stopped&&webview!=null&&hold.restore(message.arg1,SystemClock.elapsedRealtime())){accessLost=false;gateway.resume();showDeviceAccess();}
        return true;
      }
      if(!closed.get()&&!stopped&&suspended&&message.arg1==resumeGeneration&&webview!=null){
        // An ordinary foreground resume retains the loaded page (pageReady) and no navigation
        // callback follows. Only a recovery reload needs an explicit reload.
        boolean reloading=reloadAfterRecovery;
        suspended=false;gateway.resume();webview.onResume();webview.resumeTimers();webview.setEnabled(true);webview.setVisibility(android.view.View.VISIBLE);
        applyPresentation();
        if(reloading){reloadAfterRecovery=false;webview.reload();}
        if(authentication!=null)authentication.authorized();
        accessLost=false;departedStop=false;
        Runnable next=deferred;deferred=null;if(next!=null&&!reloading)next.run();
      }return true;
    }
    if(gateway==null)return true;
    String stream=message.getData().getString("streamId","");
    switch(message.what){
      case PreviewBroker.START:gateway.start(stream,message.arg2);break;
      case PreviewBroker.CREDIT:gateway.credit(stream,message.arg2);break;
      case PreviewBroker.WRITE:gateway.write(stream,message.getData().getByteArray("bytes"),message.arg1);break;
      case PreviewBroker.CLOSED:gateway.close(stream);break;
      default:shutdown();
    }return true;
  }));
  private final ServiceConnection connection=new ServiceConnection(){
    public void onServiceConnected(ComponentName name,IBinder binder){
      broker=new Messenger(binder);
      try{binder.linkToDeath(()->runOnUiThread(()->shutdown()),0);send(PreviewBroker.HELLO,"",null,0,null);}catch(Exception error){shutdown();return;}
      new Thread(()->{
        try{certificates=new PreviewCertificates();gateway=new PreviewGateway(certificates,(type,stream,bytes,request)->send(type,stream,bytes,request,null));origin=gateway.origin();runOnUiThread(()->showViewer());}
        catch(Exception error){runOnUiThread(()->shutdown());}
      },"amble-preview-create").start();
    }
    public void onServiceDisconnected(ComponentName name){shutdown();}
  };
  @Override public void onCreate(Bundle saved){
    super.onCreate(saved);
    viewer=getIntent().getStringExtra("viewerId");
    new SecureRandom().nextBytes(diagnosticSalt);
    expanded=getIntent().getBooleanExtra("expanded",false);
    workspaceTools=getIntent().getBooleanExtra("workspaceTools",false);
    initialPath=getIntent().getStringExtra("initialPath");
    if(initialPath==null)initialPath="/";
    if(!PreviewPage.validPath(initialPath)||(!workspaceTools&&!"/".equals(initialPath))){finish();return;}
    if(viewer==null||viewer.length()>80||!android.app.Application.getProcessName().endsWith(":amble_preview")||Build.VERSION.SDK_INT<29){finish();return;}
    WebView.setDataDirectorySuffix("amble-private-preview");
    if(!WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)){shutdown();return;}
    for(String orphan:ProfileStore.getInstance().getAllProfileNames())if(orphan.startsWith("amble-viewer-"))ProfileStore.getInstance().deleteProfile(orphan);
    bound=bindService(new Intent(this,PreviewBrokerService.class),connection,Context.BIND_AUTO_CREATE);
    if(!bound)shutdown();
  }
  @Override protected void onStop(){
    super.onStop();stopped=true;
    if(floatingDrag!=null)floatingDrag.cancel();floatingTouchOwned=false;
    // Only a picker, camera app or OS prompt this viewer opened keeps a device-access document.
    boolean departing=departure.active(SystemClock.elapsedRealtime());
    authDeparture=authentication!=null&&authentication.suspend();
    dismissIdleWarning();
    if(departing)watchScreen();
    else{cancelDeviceRequests();endDeparture();if(stopDeviceAccess())return;}
    departedStop=departing;
    if(webview!=null&&!closed.get()){
      suspended=true;resumeGeneration++;
      webview.setVisibility(android.view.View.INVISIBLE);webview.setEnabled(false);
      webview.evaluateJavascript("document.querySelectorAll('video,audio').forEach(e=>e.pause())",null);
      webview.onPause();webview.pauseTimers();gateway.suspend();
      Bundle authFields=new Bundle();authFields.putBoolean("authDeparture",authDeparture);authFields.putBoolean("ownedDeparture",departing);send(PreviewBroker.SUSPEND,"",null,resumeGeneration,authFields);
    }
  }
  @Override protected void onStart(){
    // The device may have slept past the limit; expiry is judged while still treated as away.
    if(departure.expired(SystemClock.elapsedRealtime()))expireDeparture();
    super.onStart();stopped=false;unwatchScreen();
    if(suspended&&!closed.get()){
      final int attempt=++resumeGeneration;
      Bundle authFields=new Bundle();authFields.putBoolean("authDeparture",authDeparture);send(PreviewBroker.RESUME,"",null,attempt,authFields);
      boolean extended=reloadAfterRecovery||departedStop;
      lifecycle.postDelayed(()->{if(!closed.get()&&suspended&&!stopped&&resumeGeneration==attempt)end("PREVIEW_DISCONNECTED");},extended?60000:10000);
    }
  }
  /** A viewer that may prompt, grant or hand files to its page right now. */
  private boolean interactive(){return !closed.get()&&!stopped&&!suspended&&!hold.held()&&!accessLost&&webview!=null;}
  private boolean deviceAccess(){return media!=null&&media.hasGrantedMedia()||location!=null&&location.granted();}
  private void cancelDeviceRequests(){
    deferred=null;
    if(media!=null)media.cancel();
    if(location!=null)location.cancel();
    if(uploads!=null)uploads.cancel();
  }
  private boolean depart(){
    if(!interactive()||!departure.begin(SystemClock.elapsedRealtime()))return false;
    lifecycle.removeCallbacks(departureExpiry);lifecycle.postDelayed(departureExpiry,PreviewDeparture.LIMIT_MS);return true;
  }
  /** The picker or prompt answered. Its result waits until fresh authorization when suspended. */
  private void returned(Runnable deliver){
    if(closed.get())return;
    if(departure.expired(SystemClock.elapsedRealtime())){expireDeparture();return;}
    if(!departure.pending())return;
    endDeparture();
    if(!stopped&&!suspended)deliver.run();else deferred=deliver;
  }
  private void endDeparture(){departure.end();lifecycle.removeCallbacks(departureExpiry);unwatchScreen();}
  private void expireDeparture(){
    if(closed.get()||!departure.pending())return;
    boolean away=stopped;
    diagnostic("amble-mobile","error","RUNTIME_CAPABILITY_DENIED",null,null,null,null,null,null,null);
    cancelDeviceRequests();endDeparture();departedStop=false;
    if(away)stopDeviceAccess();
  }
  /** The screen turned off, or the user opened Amble itself, while a picker was in front. */
  private void leftDuringDeparture(){
    if(closed.get()||!stopped||!departure.pending())return;
    cancelDeviceRequests();endDeparture();departedStop=false;stopDeviceAccess();
  }
  private void watchScreen(){
    if(screenOff!=null)return;
    screenOff=new BroadcastReceiver(){@Override public void onReceive(Context context,Intent intent){leftDuringDeparture();}};
    registerReceiver(screenOff,new IntentFilter(Intent.ACTION_SCREEN_OFF));
  }
  private void unwatchScreen(){
    if(screenOff==null)return;
    unregisterReceiver(screenOff);screenOff=null;
  }
  /** Keep the visible document and its device access while host streams stay closed. */
  private void beginHold(){
    cancelDeviceRequests();endDeparture();dismissIdleWarning();swipeCandidate=false;
    final int generation=++resumeGeneration;
    long now=SystemClock.elapsedRealtime();
    hold.begin(generation,now-PreviewContactHold.UNANSWERED_MS);
    gateway.suspend();showDeviceAccess();
    Toast.makeText(this,"Reconnecting… Device access stays on for up to 60 seconds.",Toast.LENGTH_LONG).show();
    send(PreviewBroker.HOLD,"",null,generation,null);
    lifecycle.postDelayed(()->{if(!closed.get()&&hold.held()&&resumeGeneration==generation)end("PREVIEW_DISCONNECTED");},hold.remaining(now));
  }
  /** Close with an exact diagnostic code for the app's viewer state. */
  private void end(String code){
    if(closed.get())return;
    Bundle data=new Bundle();data.putString("code",code);send(PreviewBroker.END,"",null,0,data);
    shutdown();
  }
  private void send(int type,String stream,byte[] bytes,int request,Bundle fields){
    Messenger target=broker;if(target==null||closed.get())return;
    Message message=Message.obtain(null,type,request,0);message.replyTo=endpoint;
    Bundle data=fields==null?new Bundle():fields;data.putString("viewerId",viewer);data.putString("streamId",stream);if(bytes!=null)data.putByteArray("bytes",bytes);message.setData(data);
    try{target.send(message);}catch(RemoteException error){runOnUiThread(()->shutdown());}
  }
  private void state(String value,String code){
    if(!"ready".equals(value)){pageReady=false;swipeCandidate=false;}
    Bundle data=new Bundle();data.putString("state",value);data.putString("code",code);send(PreviewBroker.STATE,"",null,0,data);
    if("error".equals(value)&&!code.isEmpty()){expanded=false;Toast.makeText(this,"Issue: "+code,Toast.LENGTH_LONG).show();applyPresentation();}
  }
  private final Runnable idleTick=new Runnable(){@Override public void run(){showIdleWarning();if(idleDialog!=null)lifecycle.postDelayed(this,1000);}};
  private void dismissIdleWarning(){
    lifecycle.removeCallbacks(idleTick);
    if(idleDialog!=null){idleDialog.dismiss();idleDialog=null;}
  }
  private void updateIdleDeadline(long deadlineAt){
    if(closed.get())return;
    if(deadlineAt!=idleDeadlineAt){dismissedIdleDeadlineAt=0;idleKeepFailed=false;idleStopFailed=false;}
    idleDeadlineAt=deadlineAt;
    showIdleWarning();
  }
  private void showIdleWarning(){
    long seconds=(idleDeadlineAt-System.currentTimeMillis()+999)/1000;
    if(closed.get()||stopped||idleDeadlineAt<=0||seconds>30||dismissedIdleDeadlineAt==idleDeadlineAt){dismissIdleWarning();return;}
    String message=idleStopFailed?"Automatic app stop failed. Keep running to reset its idle timer.":(idleKeepFailed?"Could not keep the app running. Try again.\n":"")+(seconds>0?"App stops in "+seconds+"s":"Stopping idle app…");
    if(idleDialog==null){
      idleDialog=new android.app.AlertDialog.Builder(this)
        .setTitle("App idle warning")
        .setMessage(message)
        .setPositiveButton("Keep running",(dialog,which)->{
          idleDialog=null;lifecycle.removeCallbacks(idleTick);
          dismissedIdleDeadlineAt=idleDeadlineAt;
          send(PreviewBroker.KEEP_RUNNING,"",null,0,null);
        })
        .setNegativeButton("Dismiss",(dialog,which)->{dismissedIdleDeadlineAt=idleDeadlineAt;idleDialog=null;lifecycle.removeCallbacks(idleTick);})
        .create();
      idleDialog.show();
      lifecycle.removeCallbacks(idleTick);lifecycle.postDelayed(idleTick,1000);
    }else idleDialog.setMessage(message);
    idleDialog.getButton(android.app.AlertDialog.BUTTON_POSITIVE).setEnabled(seconds>0||idleStopFailed);
  }
  private void diagnostic(String source,String level,String code,Integer line,Integer status,Integer nativeErrorCode,Integer messageLength,String fingerprint,Boolean mainFrame,Boolean rendererCrashed){
    if(closed.get()||diagnosticCount++>=128)return;
    Bundle data=new Bundle();data.putString("source",source);data.putString("level",level);data.putString("code",code);
    if(line!=null)data.putInt("line",line);if(status!=null)data.putInt("status",status);if(nativeErrorCode!=null)data.putInt("nativeErrorCode",nativeErrorCode);if(messageLength!=null)data.putInt("messageLength",messageLength);if(fingerprint!=null)data.putString("fingerprint",fingerprint);if(mainFrame!=null)data.putBoolean("mainFrame",mainFrame);if(rendererCrashed!=null)data.putBoolean("rendererCrashed",rendererCrashed);
    send(PreviewBroker.DIAGNOSTIC,"",null,0,data);
  }
  private String fingerprint(String value){
    try{MessageDigest digest=MessageDigest.getInstance("SHA-256");digest.update(diagnosticSalt);byte[] hash=digest.digest(value.getBytes(StandardCharsets.UTF_8));StringBuilder result=new StringBuilder(64);for(byte item:hash)result.append(String.format(java.util.Locale.ROOT,"%02x",item&0xff));return result.toString();}
    catch(Exception error){return null;}
  }
  private boolean stopDeviceAccess(){
    if(!deviceAccess())return false;
    Toast.makeText(this,"Preview closed to stop camera, microphone or location access. Reopen it to continue.",Toast.LENGTH_LONG).show();
    shutdown();return true;
  }
  private void showDeviceAccess(){
    if(stopMedia==null||!deviceAccess())return;
    stopMedia.setText(hold.held()?"Reconnecting · Device access on · Stop and close":"Device access on · Stop and close");
    stopMedia.setVisibility(android.view.View.VISIBLE);applyPresentation();
  }
  @Override public void onRequestPermissionsResult(int requestCode,String[] permissions,int[] results){
    super.onRequestPermissionsResult(requestCode,permissions,results);
    if(requestCode==PreviewMediaPermissions.REQUEST_CODE&&media!=null){media.permissionsResult();returned(media::resume);}
    else if(requestCode==PreviewLocationPermissions.REQUEST_CODE&&location!=null){location.permissionsResult();returned(location::resume);}
    else if(requestCode==PreviewFileUploads.CAMERA_PERMISSION&&uploads!=null)uploads.permissionsResult();
  }
  @Override protected void onActivityResult(int requestCode,int resultCode,Intent data){
    super.onActivityResult(requestCode,resultCode,data);
    if(uploads!=null)uploads.result(requestCode,resultCode,data);
  }
  private void showViewer(){
    if(closed.get()){if(gateway!=null)gateway.close();return;}
    if(stopped){shutdown();return;}
    LinearLayout layout=new LinearLayout(this);rootLayout=layout;layout.setOrientation(LinearLayout.VERTICAL);
    android.content.pm.PackageInfo engine=WebView.getCurrentWebViewPackage();
    keepContentInSafeArea=!PreviewPresentation.supportsInsets(engine==null?null:engine.versionName);
    lightSystemIcons=(getResources().getConfiguration().uiMode&android.content.res.Configuration.UI_MODE_NIGHT_MASK)==android.content.res.Configuration.UI_MODE_NIGHT_YES;
    layout.setOnApplyWindowInsetsListener((view,insets)->applyPreviewInsets(insets));
    android.widget.FrameLayout preview=new android.widget.FrameLayout(this);
    // The chrome is the page-history toolbar only; app selection belongs to the main Library.
    toolbar=new LinearLayout(this);toolbar.setGravity(android.view.Gravity.CENTER_VERTICAL);
    toolbar.setBackgroundColor(android.graphics.Color.rgb(20,22,24));
    // Equal thirds keep Settings centred with page Back and Forward on the sides. The
    // device label is not shown; the header is browser chrome, not a title bar.
    back=new Button(this);back.setText("‹");back.setContentDescription("Back");back.setEnabled(false);
    back.setOnClickListener(v->previewBack());
    Button controls=new Button(this);controls.setText("Settings");controls.setContentDescription("Preview settings");
    controls.setOnClickListener(v->showPreviewSettings());
    forward=new Button(this);forward.setText("›");forward.setContentDescription("Forward");forward.setEnabled(false);
    forward.setOnClickListener(v->previewForward());
    back.setTextColor(android.graphics.Color.rgb(236,239,243));back.setBackgroundColor(android.graphics.Color.TRANSPARENT);
    forward.setTextColor(android.graphics.Color.rgb(236,239,243));forward.setBackgroundColor(android.graphics.Color.TRANSPARENT);
    controls.setTextColor(android.graphics.Color.rgb(236,239,243));controls.setBackgroundColor(android.graphics.Color.TRANSPARENT);
    toolbar.addView(back,new LinearLayout.LayoutParams(0,-1,1));toolbar.addView(controls,new LinearLayout.LayoutParams(0,-1,1));toolbar.addView(forward,new LinearLayout.LayoutParams(0,-1,1));
    layout.addView(toolbar,new LinearLayout.LayoutParams(-1,(int)(52*getResources().getDisplayMetrics().density)));
    stopMedia=new Button(this);stopMedia.setText("Device access on · Stop and close");stopMedia.setContentDescription("Stop camera, microphone and location access and close preview");stopMedia.setVisibility(android.view.View.GONE);stopMedia.setOnClickListener(view->stopDeviceAccess());layout.addView(stopMedia,new LinearLayout.LayoutParams(-1,-2));
    webview=new WebView(this);profile="amble-viewer-"+UUID.randomUUID();WebViewCompat.setProfile(webview,profile);diagnostic("amble-mobile","info","PREVIEW_WEBVIEW_CREATED",null,null,null,null,null,null,null);
    webview.getSettings().setJavaScriptEnabled(true);webview.getSettings().setDomStorageEnabled(true);webview.getSettings().setAllowFileAccess(false);webview.getSettings().setAllowContentAccess(false);webview.getSettings().setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);webview.getSettings().setJavaScriptCanOpenWindowsAutomatically(false);webview.getSettings().setSupportMultipleWindows(false);webview.getSettings().setMediaPlaybackRequiresUserGesture(true);
    // WebView can advertise speech recognition without the hosted service this preview
    // needs. Remove it before page scripts so apps take their getUserMedia/MediaRecorder
    // fallback and use this device's microphone instead.
    if(WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)){WebViewCompat.addDocumentStartJavaScript(webview,"for (const key of ['SpeechRecognition','webkitSpeechRecognition']) { try { delete window[key]; } catch {} }",java.util.Collections.singleton(origin));}
    // Generated pages have no bridge, so the viewer identifies itself through the user
    // agent. It is a presentation hint for apps that must offer a same-origin sign-in
    // path here; the origin check in the WebView client stays the enforcement boundary.
    webview.getSettings().setUserAgentString(webview.getSettings().getUserAgentString()+" AmblePreview/1");
    CookieManager.getInstance().setAcceptThirdPartyCookies(webview,false);
    if((getApplicationInfo().flags&android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE)!=0)WebView.setWebContentsDebuggingEnabled(true);
    Runnable refused=()->diagnostic("amble-mobile","warning","RUNTIME_CAPABILITY_DENIED",null,null,null,null,null,null,null);
    media=new PreviewMediaPermissions(this,origin,this::interactive,this::depart,this::endDeparture,refused,this::showDeviceAccess);
    location=new PreviewLocationPermissions(this,origin,this::interactive,()->!closed.get()&&webview!=null,this::depart,refused,this::showDeviceAccess);
    uploads=new PreviewFileUploads(this,this::interactive,new PreviewFileUploads.Host(){
      public boolean depart(){return PreviewActivity.this.depart();}
      public void returned(Runnable deliver){PreviewActivity.this.returned(deliver);}
      public void abandoned(){endDeparture();}
      public void diagnostic(String level){PreviewActivity.this.diagnostic("amble-mobile",level,"RUNTIME_CAPABILITY_DENIED",null,null,null,null,null,null,null);}
    });
    authentication=new PreviewAuthenticationUi(this,webview,origin,()->!closed.get()&&!stopped&&!suspended&&!hold.held()&&webview!=null,this::deviceAccess,(type,stream,data)->{Bundle fields=new Bundle();if(data!=null)fields.putString("detail",data);send(type,stream,null,0,fields);});
    if(authentication.supported)webview.getSettings().setUserAgentString(webview.getSettings().getUserAgentString()+" AmblePreviewAuth/1");
    webview.setWebChromeClient(new WebChromeClient(){
      @Override public void onPermissionRequest(PermissionRequest request){media.request(request);}
      @Override public void onPermissionRequestCanceled(PermissionRequest request){media.cancelled(request);}
      @Override public boolean onShowFileChooser(WebView view,ValueCallback<android.net.Uri[]> callback,FileChooserParams params){
        if(view!=webview){callback.onReceiveValue(null);diagnostic("amble-mobile","warning","RUNTIME_CAPABILITY_DENIED",null,null,null,null,null,null,null);return true;}
        uploads.request(callback,params);return true;
      }
      @Override public void onGeolocationPermissionsShowPrompt(String origin,GeolocationPermissions.Callback callback){location.request(origin,callback);}
      @Override public void onGeolocationPermissionsHidePrompt(){location.hidden();}
      @Override public boolean onConsoleMessage(ConsoleMessage message){
        ConsoleMessage.MessageLevel level=message.messageLevel();
        if(level==ConsoleMessage.MessageLevel.ERROR||level==ConsoleMessage.MessageLevel.WARNING){String value=message.message()==null?"":message.message();diagnostic("generated-app",level==ConsoleMessage.MessageLevel.ERROR?"error":"warning",level==ConsoleMessage.MessageLevel.ERROR?"GENERATED_APP_CONSOLE_ERROR":"GENERATED_APP_CONSOLE_WARNING",Math.min(10_000_000,Math.max(0,message.lineNumber())),null,null,Math.min(10_000_000,value.length()),fingerprint(value),null,null);}
        return false;
      }
    });
    webview.setWebViewClient(new WebViewClient(){
      private boolean navigationFailed;
      public void onPageStarted(WebView view,String url,android.graphics.Bitmap icon){if(authentication!=null)authentication.documentChanged();authDeparture=false;pageReady=false;swipeCandidate=false;cancelDeviceRequests();endDeparture();if(stopDeviceAccess())return;navigationFailed=false;diagnostic("generated-app","info","PREVIEW_PAGE_STARTED",null,null,null,null,null,true,null);}
      public void onReceivedClientCertRequest(WebView view,ClientCertRequest request){
        try{URI allowed=new URI(origin);if(!closed.get()&&view==webview&&request.getHost().equals(allowed.getHost())&&request.getPort()==allowed.getPort()){request.proceed(certificates.client.getPrivate(),new java.security.cert.X509Certificate[]{certificates.clientCertificate});return;}}catch(Exception ignored){}request.cancel();
      }
      public void onReceivedSslError(WebView view,SslErrorHandler handler,SslError error){
        try{
          URI target=new URI(error.getUrl()),allowed=new URI(origin);
          boolean onlyUntrusted=error.hasError(SslError.SSL_UNTRUSTED);for(int i=0;i<SslError.SSL_MAX_ERROR;i++)if(i!=SslError.SSL_UNTRUSTED&&error.hasError(i))onlyUntrusted=false;
          if(!closed.get()&&view==webview&&onlyUntrusted&&("https".equals(target.getScheme())||"wss".equals(target.getScheme()))&&target.getHost().equals(allowed.getHost())&&target.getPort()==allowed.getPort()&&MessageDigest.isEqual(certificates.serverPin,MessageDigest.getInstance("SHA-256").digest(error.getCertificate().getX509Certificate().getEncoded()))){handler.proceed();return;}
        }catch(Exception ignored){}handler.cancel();navigationFailed=true;diagnostic("amble-mobile","error","PREVIEW_TLS_REJECTED",null,null,error.getPrimaryError(),null,null,true,null);state("error","PREVIEW_RENDER_FAILED");
      }
      public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest request){if(view==webview&&authentication!=null&&authentication.intercept(request.getUrl().toString(),request.isForMainFrame()))return true;try{URI target=new URI(request.getUrl().toString()),allowed=new URI(origin);boolean blocked=!"https".equals(target.getScheme())||!target.getHost().equals(allowed.getHost())||target.getPort()!=allowed.getPort();if(blocked)diagnostic("generated-app","warning","PREVIEW_NAVIGATION_BLOCKED",null,null,null,null,null,request.isForMainFrame(),null);return blocked;}catch(Exception error){diagnostic("generated-app","warning","PREVIEW_NAVIGATION_BLOCKED",null,null,null,null,null,request.isForMainFrame(),null);return true;}}
      public void onPageFinished(WebView view,String url){updateNavigationButtons();if(!closed.get()&&!navigationFailed){pageReady=true;diagnostic("generated-app","info","PREVIEW_PAGE_READY",null,null,null,null,null,true,null);state("ready","");}}
      public void doUpdateVisitedHistory(WebView view,String url,boolean isReload){updateNavigationButtons();}
      public void onReceivedError(WebView view,WebResourceRequest request,WebResourceError error){diagnostic("generated-app","error","PREVIEW_WEB_RESOURCE_FAILED",null,null,error.getErrorCode(),null,null,request.isForMainFrame(),null);if(request.isForMainFrame()){navigationFailed=true;state("error","PREVIEW_RENDER_FAILED");}}
      public void onReceivedHttpError(WebView view,WebResourceRequest request,WebResourceResponse response){diagnostic("generated-app","error","PREVIEW_WEB_HTTP_FAILED",null,response.getStatusCode(),null,null,null,request.isForMainFrame(),null);if(request.isForMainFrame()){navigationFailed=true;state("error","PREVIEW_RENDER_FAILED");}}
      public boolean onRenderProcessGone(WebView view,RenderProcessGoneDetail detail){diagnostic("generated-app","error","PREVIEW_WEB_RENDERER_GONE",null,null,null,null,null,true,detail.didCrash());shutdown();return true;}
    });
    preview.addView(webview,new android.widget.FrameLayout.LayoutParams(-1,-1));
    floatingControls=new Button(this);floatingControls.setText("•••");floatingControls.setContentDescription("Preview controls");floatingControls.setOnClickListener(v->showPreviewSettings());
    android.widget.FrameLayout.LayoutParams floating=new android.widget.FrameLayout.LayoutParams(-2,-2,android.view.Gravity.TOP|android.view.Gravity.END);
    floating.topMargin=(int)(12*getResources().getDisplayMetrics().density);floating.rightMargin=floating.topMargin;
    preview.addView(floatingControls,floating);
    floatingDrag=new PreviewFloatingControls(floatingControls,preview);
    layout.addView(preview,new LinearLayout.LayoutParams(-1,0,1));
    workspaceDock=new LinearLayout(this);
    workspaceDock.setBackgroundColor(android.graphics.Color.rgb(20,22,24));
    appDestination=new Button(this);appDestination.setText("App");appDestination.setAllCaps(false);
    appDestination.setContentDescription("App");appDestination.setOnClickListener(v->setDestination("app"));
    Button agentDestination=new Button(this);agentDestination.setText("Agent");agentDestination.setAllCaps(false);
    agentDestination.setContentDescription("Agent");agentDestination.setOnClickListener(v->setDestination("agent"));
    for(Button button:new Button[]{appDestination,agentDestination}){
      button.setTextColor(android.graphics.Color.rgb(236,239,243));
      button.setBackgroundColor(android.graphics.Color.TRANSPARENT);
      button.setMinHeight((int)(52*getResources().getDisplayMetrics().density));
      workspaceDock.addView(button,new LinearLayout.LayoutParams(0,-2,1));
    }
    agentActivity=new Button(this);agentActivity.setAllCaps(false);agentActivity.setVisibility(android.view.View.GONE);
    agentActivity.setOnClickListener(v->setDestination("agent"));
    layout.addView(agentActivity,new LinearLayout.LayoutParams(-1,-2));
    layout.addView(workspaceDock,new LinearLayout.LayoutParams(-1,-2));
    setContentView(layout);applyPresentation();
    String initialUrl;
    try{initialUrl=PreviewPage.url(origin,initialPath);}catch(IllegalArgumentException error){shutdown();return;}
    Bundle ready=new Bundle();ready.putString("url",origin);send(PreviewBroker.READY,"",null,0,ready);webview.loadUrl(initialUrl);
  }
  private void applyPresentation(){
    swipeCandidate=false;
    updateNavigationButtons();
    if(agentActivity!=null)agentActivity.setVisibility(workspaceTools&&!expanded&&agentActivity.getText().length()>0?android.view.View.VISIBLE:android.view.View.GONE);
    if(workspaceDock!=null)workspaceDock.setVisibility(workspaceTools&&!expanded?android.view.View.VISIBLE:android.view.View.GONE);
    if(appDestination!=null){boolean appSelected="app".equals(destination);appDestination.setSelected(appSelected);appDestination.setBackgroundColor(appSelected?android.graphics.Color.rgb(37,99,235):android.graphics.Color.TRANSPARENT);appDestination.setTextColor(appSelected?android.graphics.Color.WHITE:android.graphics.Color.rgb(236,239,243));}
    if(toolbar!=null)toolbar.setVisibility(expanded&&!navigationVisible?android.view.View.GONE:android.view.View.VISIBLE);
    if(floatingControls!=null)floatingControls.setVisibility(expanded&&!navigationVisible?android.view.View.VISIBLE:android.view.View.GONE);
    if(floatingDrag!=null)floatingDrag.cancel();
    android.view.View decor=getWindow().getDecorView();
    if(Build.VERSION.SDK_INT>=30){
      // The native listener reserves chrome/fitted space once. The WebView gets
      // the remaining insets, including keyboard updates.
      getWindow().setDecorFitsSystemWindows(false);
      android.view.WindowInsetsController controller=getWindow().getInsetsController();
      if(controller!=null){
        controller.setSystemBarsBehavior(android.view.WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        if(expanded&&immersive)controller.hide(android.view.WindowInsets.Type.systemBars());else controller.show(android.view.WindowInsets.Type.systemBars());
        int appearance=android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS|android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
        controller.setSystemBarsAppearance(lightSystemIcons?0:appearance,appearance);
      }
    }else {
      int flags=android.view.View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN|android.view.View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION|android.view.View.SYSTEM_UI_FLAG_LAYOUT_STABLE;
      if(expanded&&immersive)flags|=android.view.View.SYSTEM_UI_FLAG_FULLSCREEN|android.view.View.SYSTEM_UI_FLAG_HIDE_NAVIGATION|android.view.View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY;
      if(!lightSystemIcons)flags|=android.view.View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR|android.view.View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
      decor.setSystemUiVisibility(flags);
    }
    getWindow().setStatusBarColor(android.graphics.Color.TRANSPARENT);
    getWindow().setNavigationBarColor(android.graphics.Color.TRANSPARENT);
    if(Build.VERSION.SDK_INT>=28){android.view.WindowManager.LayoutParams params=getWindow().getAttributes();params.layoutInDisplayCutoutMode=android.view.WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;getWindow().setAttributes(params);}
    if(rootLayout!=null){rootLayout.requestApplyInsets();rootLayout.post(()->{
      // Reserve a centered edge band for app navigation without taking over interior app gestures.
      int edge=(int)(28*getResources().getDisplayMetrics().density),band=(int)(200*getResources().getDisplayMetrics().density);
      int top=Math.max(0,(rootLayout.getHeight()-band)/2),bottom=Math.min(rootLayout.getHeight(),top+band),width=rootLayout.getWidth();
      rootLayout.setSystemGestureExclusionRects(expanded?java.util.Collections.singletonList(new android.graphics.Rect(width-edge,top,width,bottom)):java.util.Collections.emptyList());
    });}
  }
  private android.view.WindowInsets applyPreviewInsets(android.view.WindowInsets insets){
    int left,top,right,bottom;
    if(Build.VERSION.SDK_INT>=30){
      android.graphics.Insets safe=insets.getInsets(android.view.WindowInsets.Type.systemBars()|android.view.WindowInsets.Type.displayCutout());
      left=safe.left;top=safe.top;right=safe.right;bottom=safe.bottom;
    }else{
      // Android 29 folds the keyboard into systemWindowInsets. Reserve only
      // stable system-bar space here and leave the keyboard remainder to WebView.
      left=Math.min(insets.getSystemWindowInsetLeft(),insets.getStableInsetLeft());top=Math.min(insets.getSystemWindowInsetTop(),insets.getStableInsetTop());right=Math.min(insets.getSystemWindowInsetRight(),insets.getStableInsetRight());bottom=Math.min(insets.getSystemWindowInsetBottom(),insets.getStableInsetBottom());
      if(Build.VERSION.SDK_INT>=28&&insets.getDisplayCutout()!=null){android.view.DisplayCutout cutout=insets.getDisplayCutout();left=Math.max(left,cutout.getSafeInsetLeft());top=Math.max(top,cutout.getSafeInsetTop());right=Math.max(right,cutout.getSafeInsetRight());bottom=Math.max(bottom,cutout.getSafeInsetBottom());}
    }
    boolean fitted=PreviewPresentation.fitted(expanded,keepContentInSafeArea);
    rootLayout.setPadding(fitted?left:0,fitted?top:0,fitted?right:0,fitted?bottom:0);
    if(toolbar!=null){
      toolbar.setPadding(fitted?0:left,fitted?0:top,fitted?0:right,0);
      android.view.ViewGroup.LayoutParams params=toolbar.getLayoutParams();params.height=(int)(52*getResources().getDisplayMetrics().density)+(fitted?0:top);toolbar.setLayoutParams(params);
    }
    int margin=(int)(12*getResources().getDisplayMetrics().density);
    if(floatingControls!=null){android.widget.FrameLayout.LayoutParams params=(android.widget.FrameLayout.LayoutParams)floatingControls.getLayoutParams();params.topMargin=margin+(fitted||navigationVisible?0:top);params.rightMargin=margin+(fitted?0:right);params.leftMargin=margin+(fitted?0:left);floatingControls.setLayoutParams(params);}
    if(floatingDrag!=null)floatingDrag.setBottomInset(fitted?0:bottom);
    if(stopMedia!=null){LinearLayout.LayoutParams params=(LinearLayout.LayoutParams)stopMedia.getLayoutParams();params.topMargin=fitted||navigationVisible?0:top;params.leftMargin=fitted?0:left;params.rightMargin=fitted?0:right;stopMedia.setLayoutParams(params);}
    if(!fitted)return insets;
    // Clear only the system/cutout insets already reserved by the native frame.
    // Consuming the whole update would discard keyboard and future zero updates.
    if(Build.VERSION.SDK_INT>=30)return new android.view.WindowInsets.Builder(insets).setInsets(android.view.WindowInsets.Type.systemBars()|android.view.WindowInsets.Type.displayCutout(),android.graphics.Insets.NONE).build();
    return insets.inset(left,top,right,bottom);
  }
  @Override public void onConfigurationChanged(android.content.res.Configuration configuration){super.onConfigurationChanged(configuration);applyPresentation();}
  @Override public void onWindowFocusChanged(boolean focused){
    super.onWindowFocusChanged(focused);
    swipeCandidate=false;
    if(!focused&&floatingDrag!=null)floatingDrag.cancel();
    if(focused&&!closed.get())applyPresentation();
  }
  private void showPreviewSettings(){
    if(closed.get())return;
    // Leaving lives here because the header back arrow belongs to page history.
    java.util.List<String> actions=new java.util.ArrayList<>();
    if(!workspaceTools)actions.add(expanded?"Restore preview":"Full screen");
    if(expanded)actions.add(navigationVisible?"Hide browser navigation":"Show browser navigation");
    if(expanded){actions.add(keepContentInSafeArea?"Let app fill screen":"Keep content within safe area");actions.add(immersive?"Show system bars":"Hide system bars");}
    actions.add(lightSystemIcons?"Use dark system icons":"Use light system icons");
    actions.add("Reload preview");
    if(workspaceTools){
      actions.add("Return to agent");actions.add("Workspace tools");actions.add("Attach screenshot to AI draft");
    }else actions.add("Return to library");
    android.app.AlertDialog dialog=new android.app.AlertDialog.Builder(this,android.R.style.Theme_Material_Dialog_Alert).setTitle("Preview settings")
      .setItems(actions.toArray(new String[0]),(sheet,which)->{
        String action=actions.get(which);
        if("Restore preview".equals(action)){expanded=false;applyPresentation();}
        else if("Full screen".equals(action)){expanded=true;applyPresentation();}
        else if("Show browser navigation".equals(action)||"Hide browser navigation".equals(action)){navigationVisible=!navigationVisible;applyPresentation();}
        else if("Let app fill screen".equals(action)||"Keep content within safe area".equals(action)){keepContentInSafeArea=!keepContentInSafeArea;applyPresentation();}
        else if("Show system bars".equals(action)||"Hide system bars".equals(action)){immersive=!immersive;applyPresentation();}
        else if("Use dark system icons".equals(action)||"Use light system icons".equals(action)){lightSystemIcons=!lightSystemIcons;applyPresentation();}
        else if("Reload preview".equals(action)){if(webview!=null&&!closed.get()&&!suspended&&!stopped)webview.reload();}
        else if("Return to agent".equals(action)||"Return to library".equals(action))returnToWorkspace("agent");
        else if("Workspace tools".equals(action))returnToWorkspace("tools");
        else if("Attach screenshot to AI draft".equals(action))captureDraftScreenshot();
      })
      .setNegativeButton("Done",null).create();
    dialog.show();
    if(dialog.getWindow()!=null)dialog.getWindow().setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(android.graphics.Color.rgb(20,22,24)));
  }
  private void setDestination(String next){
    if(!workspaceTools||stopped||closed.get())return;
    // Agent leaves for the standard running agent; the viewer contains only the app.
    if("agent".equals(next)){returnToWorkspace("agent");return;}
    if(!"app".equals(next))return;
    destination=next;swipeCandidate=false;applyPresentation();
  }
  private void updateQuickAccess(String json){
    if(!workspaceTools||stopped||closed.get()||json==null||json.length()==0||json.length()>32000)return;
    try{
      org.json.JSONObject root=new org.json.JSONObject(json);
      org.json.JSONArray projects=root.optJSONArray("projects");
      if(projects==null)throw new IllegalStateException();
      org.json.JSONObject activity=root.optJSONObject("activity");
      String activityState=activity==null?"":activity.optString("state","");
      String activityLabel="working".equals(activityState)?"Agent working…":"finished".equals(activityState)?"Agent finished · View reply":"needs-input".equals(activityState)?"Agent needs your input":"error".equals(activityState)?"Agent needs attention":"";
      if(agentActivity!=null){agentActivity.setText(activityLabel);agentActivity.setVisibility(workspaceTools&&!expanded&&!activityLabel.isEmpty()?android.view.View.VISIBLE:android.view.View.GONE);}
    }catch(Exception error){diagnostic("amble-mobile","warning","PREVIEW_QUICK_ACCESS_REJECTED",null,null,null,null,null,null,null);}
  }
  private void returnToWorkspace(String action){
    if(!closed.get()){Bundle fields=new Bundle();fields.putBoolean("expanded",expanded);send(PreviewBroker.WORKSPACE,action,null,0,fields);}
  }
  /** Mirror the WebView history state on the header so each arrow disables when it cannot move. */
  private void updateNavigationButtons(){
    boolean active=webview!=null&&!closed.get()&&!stopped&&!suspended;
    if(back!=null)back.setEnabled(active&&webview.canGoBack());
    if(forward!=null)forward.setEnabled(active&&webview.canGoForward());
  }
  /** Page history, not workspace navigation; leaving stays in Preview settings. */
  private void previewBack(){
    if(webview!=null&&!closed.get()&&!stopped&&!suspended&&webview.canGoBack())webview.goBack();
  }
  private void previewForward(){
    if(webview!=null&&!closed.get()&&!stopped&&!suspended&&webview.canGoForward())webview.goForward();
  }
  private void captureDraftScreenshot(){
    if(!workspaceTools||closed.get()||webview==null||webview.getWidth()<1||webview.getHeight()<1)return;
    android.graphics.Bitmap bitmap=null;java.io.File file=null;
    try{
      double scale=Math.min(1.0,Math.min(2048.0/webview.getWidth(),2048.0/webview.getHeight()));
      int width=Math.max(1,(int)(webview.getWidth()*scale)),height=Math.max(1,(int)(webview.getHeight()*scale));
      bitmap=android.graphics.Bitmap.createBitmap(width,height,android.graphics.Bitmap.Config.ARGB_8888);
      android.graphics.Canvas canvas=new android.graphics.Canvas(bitmap);canvas.scale((float)scale,(float)scale);
      webview.draw(canvas);
      file=new java.io.File(getCacheDir(),"preview-shot-"+UUID.randomUUID().toString()+".jpg");
      try(java.io.FileOutputStream output=new java.io.FileOutputStream(file)){
        if(!bitmap.compress(android.graphics.Bitmap.CompressFormat.JPEG,85,output))throw new IllegalStateException();
      }
      if(file.length()>4000000)throw new IllegalStateException();
      Bundle fields=new Bundle();fields.putString("screenshot",file.getName());
      send(PreviewBroker.WORKSPACE,"screenshot",null,0,fields);
    }catch(Exception error){
      if(file!=null)file.delete();
      Toast.makeText(this,"PREVIEW_SCREENSHOT_FAILED: Unable to capture the app. Try again.",Toast.LENGTH_LONG).show();
    }finally{if(bitmap!=null)bitmap.recycle();}
  }
  @Override protected void onNewIntent(Intent intent){
    super.onNewIntent(intent);
    if(!viewer.equals(intent.getStringExtra("viewerId"))){shutdown();return;}
    if(intent.hasExtra("expanded")){expanded=intent.getBooleanExtra("expanded",false);destination="app";applyPresentation();}
  }
  @Override public boolean dispatchTouchEvent(android.view.MotionEvent event){
    if(event.getActionMasked()==android.view.MotionEvent.ACTION_DOWN)
      floatingTouchOwned=floatingDrag!=null&&floatingDrag.contains(event.getRawX(),event.getRawY());
    // Reserve the entire stream at DOWN, including before the hold activates.
    // Edge navigation must never capture a touch that started on this button.
    if(floatingTouchOwned){
      swipeCandidate=false;swipeCaptured=false;developerTouchOwned=false;
      if(event.getActionMasked()==android.view.MotionEvent.ACTION_DOWN&&!suspended&&!stopped&&!closed.get())send(PreviewBroker.INTERACTION,"",null,0,null);
      boolean handled=super.dispatchTouchEvent(event);
      if(event.getActionMasked()==android.view.MotionEvent.ACTION_UP||event.getActionMasked()==android.view.MotionEvent.ACTION_CANCEL)floatingTouchOwned=false;
      return handled;
    }
    float density=getResources().getDisplayMetrics().density;
    if(event.getActionMasked()==android.view.MotionEvent.ACTION_DOWN){
      if(webview!=null&&!suspended&&!stopped&&!closed.get()&&"app".equals(destination)
        &&!(workspaceTools&&pageReady&&PreviewNavigation.beginsInEdgeBand(event.getX()/density,getWindow().getDecorView().getWidth()/density))){
        int[] browserPosition=new int[2];webview.getLocationOnScreen(browserPosition);
        float x=event.getRawX(),y=event.getRawY();
        if(x>=browserPosition[0]&&x<browserPosition[0]+webview.getWidth()&&y>=browserPosition[1]&&y<browserPosition[1]+webview.getHeight())
          send(PreviewBroker.INTERACTION,"",null,0,null);
      }
      touchX=event.getX();touchY=event.getY();swipeCaptured=false;developerTouchOwned=false;swipeResumeGeneration=resumeGeneration;
      float widthDp=getWindow().getDecorView().getWidth()/density;touchWidthDp=widthDp;
      // Reserve edges and native chrome; ordinary page drags stay with the app.
      int[] position=new int[2];if(toolbar!=null)toolbar.getLocationOnScreen(position);
      touchTopBar=toolbar!=null&&toolbar.getVisibility()==android.view.View.VISIBLE&&event.getRawY()>=position[1]&&event.getRawY()<=position[1]+toolbar.getHeight();
      touchRightEdge=expanded&&touchX>=getWindow().getDecorView().getWidth()-28*density;
      developerGesture=workspaceTools&&pageReady&&!suspended&&!stopped&&!closed.get()&&hasWindowFocus()
        &&(touchTopBar||PreviewNavigation.beginsInEdgeBand(touchX/density,widthDp))
        &&(!expanded||touchTopBar||touchRightEdge);
      swipeCandidate=developerGesture||((!workspaceTools||expanded)&&(touchX<=28*density||touchTopBar||touchRightEdge));
    }else if(event.getActionMasked()==android.view.MotionEvent.ACTION_POINTER_DOWN||event.getActionMasked()==android.view.MotionEvent.ACTION_CANCEL){
      swipeCandidate=false;
    }else if((event.getActionMasked()==android.view.MotionEvent.ACTION_MOVE||event.getActionMasked()==android.view.MotionEvent.ACTION_UP)&&swipeCandidate&&!swipeCaptured){
      float dx=event.getX()-touchX,dy=event.getY()-touchY;
      if(developerGesture){
        if(Math.abs(dy)>32*density&&Math.abs(dy)>Math.abs(dx)){swipeCandidate=false;return developerTouchOwned||super.dispatchTouchEvent(event);}
        // Once a reserved horizontal gesture owns the stream, cancel WebView delivery before
        // it can become an app drag. Destination still commits only on an uncancelled UP.
        if(!developerTouchOwned&&dx< -16*density&&Math.abs(dx)>Math.abs(dy)*2){
          android.view.MotionEvent cancel=android.view.MotionEvent.obtain(event);cancel.setAction(android.view.MotionEvent.ACTION_CANCEL);super.dispatchTouchEvent(cancel);cancel.recycle();
          developerTouchOwned=true;
        }
        String next=event.getActionMasked()==android.view.MotionEvent.ACTION_UP
          ?PreviewNavigation.swipeDestination(this.destination,touchX/density,touchTopBar,dx/density,dy/density,getWindow().getDecorView().getWidth()/density,workspaceTools,expanded,pageReady,!suspended&&!stopped&&!closed.get()&&hasWindowFocus()&&swipeResumeGeneration==resumeGeneration&&touchWidthDp==getWindow().getDecorView().getWidth()/density,false):null;
        if(next!=null){
          swipeCaptured=true;android.view.MotionEvent cancel=android.view.MotionEvent.obtain(event);cancel.setAction(android.view.MotionEvent.ACTION_CANCEL);super.dispatchTouchEvent(cancel);cancel.recycle();
          setDestination(next);return true;
        }
        return developerTouchOwned||super.dispatchTouchEvent(event);
      }
      if(touchTopBar&&dy>48*density&&dy>Math.abs(dx)*2){
        swipeCaptured=true;android.view.MotionEvent cancel=android.view.MotionEvent.obtain(event);cancel.setAction(android.view.MotionEvent.ACTION_CANCEL);super.dispatchTouchEvent(cancel);cancel.recycle();
        showPreviewSettings();return true;
      }
      if(Math.abs(dy)>32*density&&!touchTopBar)swipeCandidate=false;
      else if(touchRightEdge&&dx< -72*density&&-dx>Math.abs(dy)*2){
        swipeCaptured=true;android.view.MotionEvent cancel=android.view.MotionEvent.obtain(event);cancel.setAction(android.view.MotionEvent.ACTION_CANCEL);super.dispatchTouchEvent(cancel);cancel.recycle();
        showPreviewSettings();return true;
      }
      else if(!touchRightEdge&&dx>72*density&&dx>Math.abs(dy)*2){
        swipeCaptured=true;android.view.MotionEvent cancel=android.view.MotionEvent.obtain(event);cancel.setAction(android.view.MotionEvent.ACTION_CANCEL);super.dispatchTouchEvent(cancel);cancel.recycle();
        returnToWorkspace("agent");return true;
      }
    }
    if(swipeCaptured||developerTouchOwned)return true;
    return super.dispatchTouchEvent(event);
  }
  @Override public boolean dispatchKeyEvent(android.view.KeyEvent event){
    if(event.getAction()==android.view.KeyEvent.ACTION_DOWN&&webview!=null&&webview.hasFocus()&&!suspended&&!stopped&&!closed.get())
      send(PreviewBroker.INTERACTION,"",null,0,null);
    return super.dispatchKeyEvent(event);
  }
  @Override public void onBackPressed(){returnToWorkspace("agent");}
  @Override protected void onDestroy(){shutdown();super.onDestroy();}
  private void shutdown(){
    if(floatingDrag!=null){floatingDrag.dispose();floatingDrag=null;}floatingTouchOwned=false;
    if(authentication!=null){authentication.close();authentication=null;}
    if(closed.get())return;state("disconnected","PREVIEW_VIEWER_CLOSED");if(!closed.compareAndSet(false,true))return;
    dismissIdleWarning();
    hold.end();cancelDeviceRequests();endDeparture();if(uploads!=null)uploads.dispose();
    if(gateway!=null)gateway.close();
    if(webview!=null){webview.stopLoading();webview.destroy();webview=null;}
    // WebView may release its profile asynchronously after destroy. The next isolated
    // process removes orphan profiles before creating any viewer; never crash teardown.
    if(profile!=null)try{ProfileStore.getInstance().deleteProfile(profile);}catch(IllegalStateException ignored){}
    certificates=null;gateway=null;
    if(bound){try{unbindService(connection);}catch(Exception ignored){}bound=false;}
    finish();android.os.Process.killProcess(android.os.Process.myPid());
  }
}
