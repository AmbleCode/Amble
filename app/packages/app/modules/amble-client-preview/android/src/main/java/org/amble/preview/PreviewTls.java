package org.amble.preview;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import javax.net.ssl.SSLHandshakeException;
import javax.net.ssl.SSLServerSocket;
import javax.net.ssl.SSLSocket;

/** Protocol restriction only; certificate identity and stream authority keep their owners. */
final class PreviewTls {
  static String[] protocols(String[] supported) throws SSLHandshakeException {
    List<String> available = Arrays.asList(supported);
    List<String> enabled = new ArrayList<>();
    for (String protocol : new String[]{"TLSv1.3", "TLSv1.2"}) {
      if (available.contains(protocol)) enabled.add(protocol);
    }
    if (enabled.isEmpty()) throw new SSLHandshakeException("PREVIEW_ACCESS_DENIED");
    return enabled.toArray(new String[0]);
  }

  static void configure(SSLServerSocket socket) throws SSLHandshakeException {
    socket.setEnabledProtocols(protocols(socket.getSupportedProtocols()));
  }

  static void configure(SSLSocket socket) throws SSLHandshakeException {
    socket.setEnabledProtocols(protocols(socket.getSupportedProtocols()));
  }
}
