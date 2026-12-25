// GHSA-86w9-cpqp-85rv; narrow, independently reviewed adaptation of upstream
// https://github.com/digitalbazaar/forge/pull/1152 at ceba34402e329f0365134f23fe19898756527d65.
// That proposal is unmerged. These tests never disable verification checks.
import assert from "node:assert/strict";
import { constants, createHash, generateKeyPairSync, privateEncrypt, sign } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

// A disposable test key exercises real padding and RSA verification. It is never
// persisted or used for application trust. A signed malformed structure is a
// direct validator regression, not a claimed private-key-free forgery demo.
let fixture;
function keys() {
  fixture ??= generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicExponent: 65537,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });
  return fixture;
}

export function probeForge(directory) {
  const parentRequire = createRequire(path.join(directory, "package.json"));
  const metadata = JSON.parse(readFileSync(path.join(directory, "package.json"), "utf8"));
  assert.equal(metadata.name, "node-forge");
  assert.equal(metadata.version, "1.4.0");
  const forge = parentRequire(directory);
  const { privateKey, publicKey } = keys();
  const publicRsa = forge.pki.publicKeyFromPem(publicKey);
  const message = Buffer.from("Amble bounded RSA verification fixture");
  const digest = createHash("sha256").update(message).digest();
  const binaryDigest = digest.toString("binary");
  assert.equal(
    publicRsa.verify(binaryDigest, sign("sha256", message, privateKey).toString("binary")),
    true,
  );

  const a = forge.asn1;
  const node = (type, constructed, value) => a.create(a.Class.UNIVERSAL, type, constructed, value);
  const oid = () => node(a.Type.OID, false, a.oidToDer(forge.oids.sha256).getBytes());
  const nil = () => node(a.Type.NULL, false, "");
  const octet = (bytes) => node(a.Type.OCTETSTRING, false, bytes);
  const signature = (algorithm, extra = []) => {
    const info = node(a.Type.SEQUENCE, true, [
      node(a.Type.SEQUENCE, true, algorithm),
      octet(binaryDigest),
      ...extra,
    ]);
    const der = Buffer.from(a.toDer(info).getBytes(), "binary");
    // Standard RSA PKCS1 type-1 padding, normal public verify() defaults.
    return privateEncrypt({ key: privateKey, padding: constants.RSA_PKCS1_PADDING }, der).toString(
      "binary",
    );
  };
  for (const algorithm of [[oid()], [oid(), nil()]]) {
    assert.equal(publicRsa.verify(binaryDigest, signature(algorithm)), true);
  }
  for (const algorithm of [
    [oid(), nil(), octet("garbage")],
    [oid(), octet("garbage")],
    [oid(), nil(), nil()],
    [nil(), oid()],
    [node(a.Type.INTEGER, false, "\x01")],
  ]) {
    assert.throws(() => publicRsa.verify(binaryDigest, signature(algorithm)), /DigestInfo/u);
  }
  assert.throws(
    () => publicRsa.verify(binaryDigest, signature([oid(), nil()], [octet("outer garbage")])),
    /DigestInfo/u,
  );
  const wrong = createHash("sha256").update("wrong message").digest("binary");
  assert.equal(
    publicRsa.verify(wrong, sign("sha256", message, privateKey).toString("binary")),
    false,
  );

  const pss = forge.pss.create({
    md: forge.md.sha256.create(),
    mgf: forge.mgf.mgf1.create(forge.md.sha256.create()),
    saltLength: 32,
  });
  const pssSignature = sign("sha256", message, {
    key: privateKey,
    padding: constants.RSA_PKCS1_PSS_PADDING,
    saltLength: 32,
  });
  assert.equal(publicRsa.verify(binaryDigest, pssSignature.toString("binary"), pss), true);
  const certificate = forge.pki.createCertificate();
  certificate.publicKey = publicRsa;
  certificate.serialNumber = "01";
  certificate.validity.notBefore = new Date("2020-01-01T00:00:00Z");
  certificate.validity.notAfter = new Date("2100-01-01T00:00:00Z");
  const subject = [{ name: "commonName", value: "fixture.invalid" }];
  certificate.setSubject(subject);
  certificate.setIssuer(subject);
  certificate.setExtensions([{ name: "basicConstraints", cA: true }]);
  certificate.sign(forge.pki.privateKeyFromPem(privateKey), forge.md.sha256.create());
  assert.equal(certificate.verify(certificate), true);
  const encoded = forge.pki.certificateToPem(certificate);
  assert.equal(forge.pki.certificateFromPem(encoded).verify(certificate), true);
}
