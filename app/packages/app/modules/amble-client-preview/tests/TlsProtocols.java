package org.amble.preview;

import java.io.IOException;
import java.net.InetAddress;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.security.cert.CertificateException;
import java.security.cert.X509Certificate;
import java.util.Arrays;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import javax.net.ssl.KeyManager;
import javax.net.ssl.KeyManagerFactory;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLHandshakeException;
import javax.net.ssl.SSLServerSocket;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;

/** Actual JVM listener/mutual-TLS checks, never an Android-device acceptance claim. */
public final class TlsProtocols {
  private static void check(boolean result, String message) {
    if (!result) throw new AssertionError(message);
  }

  private static SSLContext clientContext(PreviewCertificates identity, byte[] pin)
      throws Exception {
    KeyManager[] keys = new KeyManager[0];
    if (identity != null) {
      KeyStore store = KeyStore.getInstance("PKCS12");
      store.load(null, null);
      char[] password = "inert-fixture".toCharArray();
      store.setKeyEntry("client", identity.client.getPrivate(), password,
          new java.security.cert.Certificate[]{identity.clientCertificate});
      KeyManagerFactory manager = KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm());
      manager.init(store, password);
      Arrays.fill(password, '\0');
      keys = manager.getKeyManagers();
    }
    X509TrustManager trust = new X509TrustManager() {
      public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
      public void checkClientTrusted(X509Certificate[] chain, String auth) throws CertificateException {
        throw new CertificateException("Not a server fixture");
      }
      public void checkServerTrusted(X509Certificate[] chain, String auth) throws CertificateException {
        try {
          if (chain.length != 1 || !MessageDigest.isEqual(pin,
              MessageDigest.getInstance("SHA-256").digest(chain[0].getEncoded())))
            throw new CertificateException("Wrong server pin");
        } catch (java.security.GeneralSecurityException error) {
          throw new CertificateException(error);
        }
      }
    };
    SSLContext context = SSLContext.getInstance("TLS");
    context.init(keys, new TrustManager[]{trust}, new SecureRandom());
    return context;
  }

  private static void exchange(PreviewCertificates serverIdentity, PreviewCertificates clientIdentity,
      String protocol, boolean expected) throws Exception {
    ExecutorService worker = Executors.newSingleThreadExecutor();
    try (SSLServerSocket server = serverIdentity.listen()) {
      check(server.getInetAddress().isLoopbackAddress(), "Listener must stay loopback-only");
      check(server.getNeedClientAuth(), "Client certificate must remain required");
      server.setSoTimeout(3000);
      Future<Boolean> accepted = worker.submit(() -> {
        try (SSLSocket connection = (SSLSocket) server.accept()) {
          PreviewTls.configure(connection);
          connection.setSoTimeout(3000);
          connection.startHandshake();
          check(Arrays.asList("TLSv1.2", "TLSv1.3").contains(connection.getSession().getProtocol()),
              "An older protocol reached the authenticated stream");
          connection.getOutputStream().write(17);
          connection.getOutputStream().flush();
          return true;
        } catch (IOException denied) {
          return false;
        }
      });
      boolean received = false;
      try (SSLSocket client = (SSLSocket) clientContext(clientIdentity, serverIdentity.serverPin)
          .getSocketFactory().createSocket(InetAddress.getByName("127.0.0.1"), server.getLocalPort())) {
        client.setEnabledProtocols(new String[]{protocol});
        client.setSoTimeout(3000);
        client.startHandshake();
        received = client.getInputStream().read() == 17;
      } catch (IOException denied) {
        if (expected) throw denied;
      }
      check(accepted.get(4, TimeUnit.SECONDS) == expected, "Unexpected server handshake outcome: " + protocol);
      check(received == expected, "Unexpected authenticated application data: " + protocol);
    } finally {
      worker.shutdownNow();
      check(worker.awaitTermination(4, TimeUnit.SECONDS), "Fixture worker did not close");
    }
  }

  public static void main(String[] args) throws Exception {
    check(Arrays.equals(PreviewTls.protocols(new String[]{"SSLv3", "TLSv1", "TLSv1.1", "TLSv1.2", "TLSv1.3"}),
        new String[]{"TLSv1.3", "TLSv1.2"}), "Modern protocols must be the only enabled choices");
    check(Arrays.equals(PreviewTls.protocols(new String[]{"TLSv1.2"}), new String[]{"TLSv1.2"}),
        "Retain a TLS1.2-only supported runtime");
    for (String[] supported : new String[][]{{}, {"SSLv3", "TLSv1", "TLSv1.1"}}) {
      try {
        PreviewTls.protocols(supported);
        throw new AssertionError("An old-protocol-only runtime must fail closed");
      } catch (SSLHandshakeException expected) {
        check("PREVIEW_ACCESS_DENIED".equals(expected.getMessage()), "Preserve safe denial code");
      }
    }
    PreviewCertificates identity = new PreviewCertificates();
    PreviewCertificates wrongClient = new PreviewCertificates();
    String[] supported;
    try (SSLServerSocket server = identity.listen()) {
      supported = server.getSupportedProtocols();
      check(Arrays.equals(server.getEnabledProtocols(), PreviewTls.protocols(supported)),
          "Production listener did not apply the restriction");
      // Force an intentionally broad fixture setting before applying the real
      // helper: modern JVM defaults alone must not make the policy check pass.
      server.setEnabledProtocols(supported);
      PreviewTls.configure(server);
      check(Arrays.equals(server.getEnabledProtocols(), PreviewTls.protocols(supported)),
          "Listener policy did not remove explicitly enabled old protocols");
    }
    try (SSLSocket socket = (SSLSocket) clientContext(identity, identity.serverPin)
        .getSocketFactory().createSocket()) {
      socket.setEnabledProtocols(socket.getSupportedProtocols());
      PreviewTls.configure(socket);
      check(Arrays.equals(socket.getEnabledProtocols(), PreviewTls.protocols(socket.getSupportedProtocols())),
          "Accepted-socket policy did not remove explicitly enabled old protocols");
    }
    for (String protocol : PreviewTls.protocols(supported)) {
      exchange(identity, identity, protocol, true);
      exchange(identity, null, protocol, false);
      exchange(identity, wrongClient, protocol, false);
    }
    for (String protocol : new String[]{"TLSv1", "TLSv1.1"}) {
      if (Arrays.asList(supported).contains(protocol)) exchange(identity, identity, protocol, false);
    }
    System.out.println("TLS_PROTOCOLS_PASS: modern handshakes, mutual-authentication denial, protocol restriction");
    System.out.println("SCOPE: JVM only; older-protocol attempts may also be refused by JVM policy. Android-device checks remain required.");
  }
}
