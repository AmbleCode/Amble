package org.amble.preview;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.net.Uri;
import android.webkit.WebView;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import org.json.JSONObject;
import java.util.Collections;
import java.util.function.BooleanSupplier;

/** Fixed completion predicate only: no arbitrary page commands or credential access. */
final class PreviewAuthenticationUi {
  interface Emit{void send(int type,String stream,String data);}
  interface Done{void finish(boolean accepted);}
  private final Activity activity;private final WebView browser;private final String origin;
  private final BooleanSupplier active,granted;private final Emit emit;
  private final PreviewAuthentication permits=new PreviewAuthentication();
  private int generation,executionRevision;private String document,request,provider,attempt,cancelledAttempt,execution,promptKey;private long deadline;
  private boolean departed,closed,retired;private AlertDialog dialog;
  private String delivery;private Done deliveryDone;private boolean dispatchAccepted;
  final boolean supported;
  PreviewAuthenticationUi(Activity activity,WebView browser,String origin,BooleanSupplier active,BooleanSupplier granted,Emit emit){
    this.activity=activity;this.browser=browser;this.origin=origin;this.active=active;this.granted=granted;this.emit=emit;
    supported=WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER);
    if(supported)WebViewCompat.addWebMessageListener(browser,"__amblePreviewAuthDispatch",Collections.singleton(origin),(view,message,source,isMainFrame,reply)->{
      // Check the actual owner/frame before reading or consuming the opaque payload.
      boolean exact=!closed&&view==this.browser&&isMainFrame&&origin.equals(source.toString())&&active.getAsBoolean()&&!granted.getAsBoolean()&&document!=null&&(attempt!=null||cancelledAttempt!=null);
      String value=exact?message.getData():null;
      if(exact&&System.currentTimeMillis()<deadline&&value!=null&&value.equals(delivery)&&dispatchAccepted){finishDelivery(true);reply.postMessage("");return;}
      boolean accepted=execution!=null&&permits.consume(value,exact,active.getAsBoolean(),granted.getAsBoolean(),executionRevision,System.currentTimeMillis());if(accepted&&value.equals(delivery))dispatchAccepted=true;reply.postMessage(accepted?value:"");
    });
  }
  boolean intercept(String url,boolean mainFrame){
    String[] intent=mainFrame?PreviewAuthentication.intent(url,origin):null;if(intent==null)return false;
    if(!supported){android.widget.Toast.makeText(activity,"Update Android System WebView to use preview sign-in.",android.widget.Toast.LENGTH_LONG).show();return true;}
    if(closed||!active.getAsBoolean()||granted.getAsBoolean())return true;
    retire();final int captured=++generation;provider=intent[0];request=intent[1];
    browser.evaluateJavascript(PreviewAuthenticationScripts.capture(origin),value->{if(closed||captured!=generation||!active.getAsBoolean()||granted.getAsBoolean())return;try{String nonce=new org.json.JSONTokener(value).nextValue().toString();if(!PreviewAuthentication.id(nonce))return;document=nonce;installExecution(()->{try{JSONObject payload=new JSONObject().put("providerId",provider).put("appAttemptId",request).put("documentId",document);emit.send(PreviewBroker.AUTH_INTENT,"",payload.toString());}catch(Exception ignored){}});}catch(Exception ignored){}});return true;
  }
  private boolean owns(JSONObject value){return !closed&&document!=null&&document.equals(value.optString("documentId"))&&request.equals(value.optString("appAttemptId",request));}
  void prompt(String raw){try{if(raw.length()>2048)return;JSONObject value=new JSONObject(raw);if(!owns(value))return;String phase=value.optString("phase");
    if("ready".equals(phase)){if(retired)return;String next=value.optString("attemptId");long proposed=value.optLong("localDeadlineAt");long remaining=proposed-System.currentTimeMillis();if(!PreviewAuthentication.id(next)||remaining<=0||remaining>180000)return;deadline=next.equals(attempt)?Math.min(deadline,proposed):proposed;attempt=next;}
    if(!active.getAsBoolean()||"idle".equals(phase)||"unavailable".equals(phase)){dismiss();return;}
    String text=value.optString("message");if(text.length()>1024)return;
    String key=document+request+attempt+phase+text+value.optString("hostname");if(dialog!=null&&dialog.isShowing()&&key.equals(promptKey))return;dismiss();promptKey=key;
    final int captured=generation;final String doc=document,appRequest=request,id=attempt;final AlertDialog[] shown={null};
    PreviewAuthenticationPrompt outcome=new PreviewAuthenticationPrompt(phase,()->!closed&&captured==generation&&doc.equals(document)&&appRequest.equals(request)&&id!=null&&id.equals(attempt)&&key.equals(promptKey)&&dialog==shown[0]&&active.getAsBoolean()&&!granted.getAsBoolean()&&System.currentTimeMillis()<deadline,()->emit.send(PreviewBroker.AUTH_CONTINUE,id,null),()->emit.send(PreviewBroker.AUTH_CANCEL,id,null));
    AlertDialog.Builder builder=new AlertDialog.Builder(activity).setTitle("App sign-in").setMessage(text+(value.isNull("hostname")?"":"\n"+value.optString("hostname")));
    if("ready".equals(phase))builder.setPositiveButton("Continue sign-in",(d,w)->outcome.continueSignIn());
    if(outcome.cancelable())builder.setNegativeButton("Cancel",(d,w)->outcome.cancel());else builder.setPositiveButton("OK",null);
    dialog=builder.create();shown[0]=dialog;dialog.setCanceledOnTouchOutside(false);dialog.setCancelable(!"returning".equals(phase));dialog.setOnCancelListener(d->outcome.cancel());dialog.show();
  }catch(Exception ignored){}}
  void launch(String raw,Done done){try{JSONObject value=new JSONObject(raw);if(raw.length()>3072||!owns(value)||!active.getAsBoolean()||granted.getAsBoolean()||!value.optString("attemptId").equals(attempt)||System.currentTimeMillis()>=deadline||!PreviewAuthentication.publicLaunch(value.optString("url"))){done.finish(false);return;}
    Uri url=Uri.parse(value.getString("url")).buildUpon().appendQueryParameter("amble_return","amble://preview-auth/return?attempt="+attempt).build();
    departed=true;activity.startActivity(new Intent(Intent.ACTION_VIEW,url));done.finish(true);
  }catch(Exception error){departed=false;done.finish(false);}}
  boolean suspend(){dismiss();retireExecution();boolean retain=departed&&!granted.getAsBoolean()&&System.currentTimeMillis()<deadline;if(!retain)retire();return retain;}
  void authorized(){if(departed&&document!=null&&active.getAsBoolean()&&!granted.getAsBoolean()&&System.currentTimeMillis()<deadline)installExecution(()->emit.send(PreviewBroker.AUTH_AUTHORIZED,"",null));}
  void complete(String raw,Done done){try{JSONObject value=new JSONObject(raw),signal=value.getJSONObject("signal"),completion=signal.getJSONObject("completion");String mode=completion.getString("mode"),path=completion.getString("path");
    boolean notification="cancelled".equals(signal.optString("outcome"))&&value.optString("attemptId").equals(cancelledAttempt);
    if(raw.length()>3072||!owns(value)||!active.getAsBoolean()||granted.getAsBoolean()||!(notification||value.optString("attemptId").equals(attempt))||!request.equals(signal.optString("appAttemptId"))||signal.optInt("version")!=1||!("returned".equals(signal.optString("outcome"))||"cancelled".equals(signal.optString("outcome")))||!("event".equals(mode)||"navigate".equals(mode))||!PreviewAuthentication.completionPath(path)||System.currentTimeMillis()>=deadline){done.finish(false);return;}
    if(notification&&execution==null){installExecution(()->complete(raw,done),()->done.finish(false));return;}
    long proposed=value.optLong("localDeadlineAt"),remaining=proposed-System.currentTimeMillis();if(execution==null||remaining<=0||remaining>180000){done.finish(false);return;}deadline=Math.min(deadline,proposed);final int captured=generation;String ticket=permits.issue(executionRevision,deadline);
    finishDelivery(false);delivery=ticket;deliveryDone=done;dispatchAccepted=false;
    String script=PreviewAuthenticationScripts.complete(origin,document,execution,executionRevision,deadline,ticket,signal.toString(),path,request,signal.getString("outcome"),"navigate".equals(mode));
    browser.evaluateJavascript(script,result->{if(!closed&&captured==generation&&ticket.equals(delivery)&&(!active.getAsBoolean()||System.currentTimeMillis()>=deadline||!"true".equals(result)))retireExecution();});
    browser.postDelayed(()->{if(ticket.equals(delivery))retireExecution();},Math.min(5000,remaining));
  }catch(Exception error){done.finish(false);}}
  void documentChanged(){retire();emit.send(PreviewBroker.AUTH_DOCUMENT,"",null);}
  void retire(String raw){try{if(raw.length()>1024)return;JSONObject value=new JSONObject(raw);if(owns(value)&&request.equals(value.optString("appAttemptId"))&&(value.isNull("attemptId")||value.optString("attemptId").equals(attempt)||value.optString("attemptId").equals(cancelledAttempt))){retireExecution();retired=true;boolean notify=value.optBoolean("cancelledNotification")&&attempt!=null&&System.currentTimeMillis()<deadline;cancelledAttempt=notify?attempt:null;attempt=null;if(!notify){deadline=0;departed=false;}}}catch(Exception ignored){}}
  private void installExecution(Runnable ready){installExecution(ready,()->{});}
  private void installExecution(Runnable ready,Runnable failed){final int captured=generation,executionId=++executionRevision;final String doc=document;final String next=java.util.UUID.randomUUID().toString().replace("-","");execution=next;browser.evaluateJavascript(PreviewAuthenticationScripts.install(doc,next,executionId),result->{if(!closed&&captured==generation&&executionId==executionRevision&&next.equals(execution)&&doc.equals(document)&&active.getAsBoolean()&&!granted.getAsBoolean()&&"true".equals(result))ready.run();else failed.run();});}
  private void finishDelivery(boolean accepted){Done done=deliveryDone;delivery=null;deliveryDone=null;dispatchAccepted=false;if(accepted&&cancelledAttempt!=null){cancelledAttempt=null;deadline=0;departed=false;retireExecution();}if(done!=null)done.finish(accepted);}
  private void retireExecution(){permits.retire();executionRevision++;if(document!=null&&execution!=null)browser.evaluateJavascript(PreviewAuthenticationScripts.retire(document,execution),null);execution=null;finishDelivery(false);}
  void retire(){retireExecution();generation++;document=null;request=null;provider=null;attempt=null;cancelledAttempt=null;deadline=0;departed=false;retired=false;dismiss();}
  private void dismiss(){if(dialog!=null){dialog.setOnCancelListener(null);dialog.dismiss();dialog=null;}promptKey=null;}
  void close(){retire();closed=true;if(supported)WebViewCompat.removeWebMessageListener(browser,"__amblePreviewAuthDispatch");}
}
