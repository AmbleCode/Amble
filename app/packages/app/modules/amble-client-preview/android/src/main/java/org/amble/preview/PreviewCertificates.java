package org.amble.preview;

import java.math.BigInteger;
import java.net.InetSocketAddress;
import java.security.*;
import java.security.cert.X509Certificate;
import java.util.Date;
import javax.net.ssl.*;
import org.bouncycastle.asn1.x500.X500Name;
import org.bouncycastle.asn1.x509.*;
import org.bouncycastle.cert.jcajce.*;
import org.bouncycastle.operator.jcajce.JcaContentSignerBuilder;
import org.bouncycastle.jce.provider.BouncyCastleProvider;

/** Ephemeral keys never leave the dedicated process or enter a file/Keystore alias. */
final class PreviewCertificates {
  final KeyPair client;
  final X509Certificate clientCertificate;
  final byte[] serverPin;
  final SSLContext serverContext;
  private static final Provider provider = new BouncyCastleProvider();

  PreviewCertificates() throws Exception {
    KeyPairGenerator generator = KeyPairGenerator.getInstance("RSA");
    generator.initialize(2048);
    client = generator.generateKeyPair();
    clientCertificate = certificate(client, false);
    KeyPair server = generator.generateKeyPair();
    X509Certificate serverCertificate = certificate(server, true);
    serverPin = MessageDigest.getInstance("SHA-256").digest(serverCertificate.getEncoded());
    KeyStore keys = KeyStore.getInstance("PKCS12");
    keys.load(null, null);
    char[] password = java.util.UUID.randomUUID().toString().toCharArray();
    keys.setKeyEntry("preview", server.getPrivate(), password, new java.security.cert.Certificate[]{serverCertificate});
    KeyManagerFactory manager = KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm());
    manager.init(keys, password);
    java.util.Arrays.fill(password, '\0');
    byte[] expected = clientCertificate.getEncoded();
    X509TrustManager trust = new X509TrustManager() {
      public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
      public void checkServerTrusted(X509Certificate[] chain, String auth) throws java.security.cert.CertificateException { throw new java.security.cert.CertificateException("PREVIEW_ACCESS_DENIED"); }
      public void checkClientTrusted(X509Certificate[] chain, String auth) throws java.security.cert.CertificateException {
        if (chain.length != 1 || !MessageDigest.isEqual(expected, chain[0].getEncoded())) throw new java.security.cert.CertificateException("PREVIEW_ACCESS_DENIED");
      }
    };
    serverContext = SSLContext.getInstance("TLS");
    serverContext.init(manager.getKeyManagers(), new TrustManager[]{trust}, new SecureRandom());
  }
  private static X509Certificate certificate(KeyPair key, boolean server) throws Exception {
    long now = System.currentTimeMillis();
    X500Name name = new X500Name(server ? "CN=localhost" : "CN=Amble ephemeral viewer");
    JcaX509v3CertificateBuilder builder = new JcaX509v3CertificateBuilder(name, new BigInteger(128, new SecureRandom()), new Date(now - 60000), new Date(now + 86400000), name, key.getPublic());
    builder.addExtension(Extension.basicConstraints, true, new BasicConstraints(false));
    builder.addExtension(Extension.keyUsage, true, new KeyUsage(KeyUsage.digitalSignature | KeyUsage.keyEncipherment));
    builder.addExtension(Extension.extendedKeyUsage, false, new ExtendedKeyUsage(server ? KeyPurposeId.id_kp_serverAuth : KeyPurposeId.id_kp_clientAuth));
    if (server) builder.addExtension(Extension.subjectAlternativeName, false, new GeneralNames(new GeneralName[]{new GeneralName(GeneralName.iPAddress, "127.0.0.1"), new GeneralName(GeneralName.dNSName, "localhost")}));
    return new JcaX509CertificateConverter().setProvider(provider).getCertificate(builder.build(new JcaContentSignerBuilder("SHA256withRSA").setProvider(provider).build(key.getPrivate())));
  }
  SSLServerSocket listen() throws Exception {
    SSLServerSocket socket = (SSLServerSocket) serverContext.getServerSocketFactory().createServerSocket();
    try {
      PreviewTls.configure(socket);
      socket.bind(new InetSocketAddress("127.0.0.1", 0), 8);
      socket.setNeedClientAuth(true);
      return socket;
    } catch (Exception error) {
      try { socket.close(); } catch (java.io.IOException ignored) {}
      throw error;
    }
  }
}
