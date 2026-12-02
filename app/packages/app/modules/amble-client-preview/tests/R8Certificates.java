package org.amble.preview;

/** Exercises the real certificate constructor after shrinking, without a viewer or app data. */
public final class R8Certificates {
  public static void main(String[] args) throws Exception {
    PreviewCertificates certificates = new PreviewCertificates();
    certificates.clientCertificate.checkValidity();
    certificates.clientCertificate.verify(certificates.client.getPublic());
    if (!certificates.clientCertificate.getExtendedKeyUsage().contains("1.3.6.1.5.5.7.3.2"))
      throw new AssertionError("Client-auth certificate use missing");
    if (certificates.serverPin.length != 32) throw new AssertionError("Server pin missing");
    try (javax.net.ssl.SSLServerSocket server = certificates.listen()) {
      if (!server.getInetAddress().isLoopbackAddress() || !server.getNeedClientAuth())
        throw new AssertionError("Private mutual-TLS listener boundary changed");
    }
    System.out.println("R8_CERTIFICATES_PASS");
  }
}
