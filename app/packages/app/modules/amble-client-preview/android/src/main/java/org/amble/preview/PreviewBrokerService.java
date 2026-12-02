package org.amble.preview;
import android.app.Service;
import android.content.Intent;
import android.os.IBinder;
public final class PreviewBrokerService extends Service {
  @Override public IBinder onBind(Intent intent){return PreviewBroker.endpoint.getBinder();}
}
