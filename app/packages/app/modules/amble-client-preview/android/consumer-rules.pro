# PreviewCertificates explicitly uses BC for SHA256withRSA and X.509 conversion.
# BC finds these mappings and JCA implementations by class-name strings. Preserve
# only those reflection entry points; the remaining application stays optimized.
-keep,allowoptimization class org.bouncycastle.jcajce.provider.asymmetric.RSA$Mappings {
    public <init>();
    public void configure(org.bouncycastle.jcajce.provider.config.ConfigurableProvider);
}
-keep,allowoptimization class org.bouncycastle.jcajce.provider.asymmetric.X509$Mappings {
    public <init>();
    public void configure(org.bouncycastle.jcajce.provider.config.ConfigurableProvider);
}
-keep,allowoptimization class org.bouncycastle.jcajce.provider.asymmetric.rsa.DigestSignatureSpi$SHA256 {
    public <init>();
}
-keep,allowoptimization class org.bouncycastle.jcajce.provider.asymmetric.x509.CertificateFactory {
    public <init>();
}
