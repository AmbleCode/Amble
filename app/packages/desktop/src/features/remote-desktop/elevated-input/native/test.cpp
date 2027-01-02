// Native tests: fixed vectors from the TypeScript reference (vectors.h), then the
// handshake and parsing negatives. Nothing here needs administrator rights or touches the
// real service, its key, its grant list or its pipe.
#include <cstdio>
#include <cstring>
#include "crypto.h"
#include "grants.h"
#include "input_event.h"
#include "lock_policy.h"
#include "sas_policy.h"
#include "screen_chunks.h"
#include "session.h"
#include "target_policy.h"
#include "vectors.h"
#include "wire.h"

using namespace amble::elevated;

static int failures = 0;
static int checks = 0;
#define CHECK(cond) do { ++checks; if (!(cond)) { ++failures; std::printf("FAIL %s:%d  %s\n", __FILE__, __LINE__, #cond); } } while (0)

static Bytes H(const char* hex) { Bytes b; if (!fromHex(hex, b)) std::printf("bad vector hex\n"); return b; }
static Bytes S(const std::string& s) { return Bytes(s.begin(), s.end()); }

static KeyPair pairOf(const char* priv, const char* pub) {
  KeyPair k; k.priv = H(priv); k.pub = H(pub); return k;
}

static void testPrimitives() {
  const Bytes deviceKey = H(vectors::deviceKeyPub), serviceKey = H(vectors::serviceKeyPub);
  const Bytes deviceEph = H(vectors::deviceEphPub), serviceEph = H(vectors::serviceEphPub);
  const Bytes challenge = H(vectors::challenge);

  CHECK(sessionTranscript("device", deviceKey, serviceKey, deviceEph, serviceEph, challenge) == H(vectors::transcriptDevice));
  CHECK(sessionTranscript("service", deviceKey, serviceKey, deviceEph, serviceEph, challenge) == H(vectors::transcriptService));
  CHECK(sessionTranscript("other", deviceKey, serviceKey, deviceEph, serviceEph, challenge).empty());
  CHECK(sessionTranscript("device", Bytes(64, 4), serviceKey, deviceEph, serviceEph, challenge).empty());
  CHECK(sessionTranscript("device", deviceKey, serviceKey, deviceEph, serviceEph, Bytes(31, 0)).empty());
  Bytes unprefixed = deviceKey; unprefixed[0] = 2;
  CHECK(sessionTranscript("device", unprefixed, serviceKey, deviceEph, serviceEph, challenge).empty());

  // Signatures made by the reference verify here; wrong key, message or length do not.
  CHECK(verify(deviceKey, H(vectors::transcriptDevice), H(vectors::signatureDevice)));
  CHECK(verify(serviceKey, H(vectors::transcriptService), H(vectors::signatureService)));
  CHECK(!verify(serviceKey, H(vectors::transcriptDevice), H(vectors::signatureDevice)));
  CHECK(!verify(deviceKey, H(vectors::transcriptService), H(vectors::signatureDevice)));
  Bytes flipped = H(vectors::signatureDevice); flipped[10] ^= 1;
  CHECK(!verify(deviceKey, H(vectors::transcriptDevice), flipped));
  Bytes shortSig = H(vectors::signatureDevice); shortSig.pop_back();
  CHECK(!verify(deviceKey, H(vectors::transcriptDevice), shortSig));
  Bytes tampered = H(vectors::transcriptDevice); tampered.back() ^= 1;
  CHECK(!verify(deviceKey, tampered, H(vectors::signatureDevice)));

  // Our signatures verify, and the scalar yields the same public point as the reference.
  const KeyPair identity = pairOf(vectors::deviceKeyPriv, vectors::deviceKeyPub);
  Bytes signature;
  CHECK(sign(identity, H(vectors::transcriptDevice), signature) && signature.size() == 64);
  CHECK(verify(deviceKey, H(vectors::transcriptDevice), signature));
  Bytes derived;
  CHECK(publicFromScalar(H(vectors::deviceKeyPriv), derived) && derived == deviceKey);
  KeyPair fresh;
  CHECK(generateKeyPair(fresh) && fresh.pub.size() == 65 && fresh.pub[0] == 4 && validPoint(fresh.pub));

  // Points: off-curve and malformed are refused.
  CHECK(validPoint(deviceKey));
  Bytes off = deviceKey; off[64] ^= 1;
  CHECK(!validPoint(off));
  CHECK(!validPoint(Bytes(65, 0)));
  CHECK(!validPoint(Bytes(64, 4)));

  // RFC 5869 test case 1, first 32 bytes.
  Bytes okm;
  CHECK(hkdfSha256(H("000102030405060708090a0b0c"), H("0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b"),
                   H("f0f1f2f3f4f5f6f7f8f9"), 32, okm));
  CHECK(toHex(okm) == "3cb25f25faacd57a90434f64d0362f2a2d2d0a90cf1a5a4c5db02d56ecc4c5bf");

  // Session key from either side equals the reference key.
  Bytes keyDevice, keyService;
  CHECK(deriveSessionKey(pairOf(vectors::deviceEphPriv, vectors::deviceEphPub), serviceEph, deviceEph, serviceEph, challenge, keyDevice));
  CHECK(deriveSessionKey(pairOf(vectors::serviceEphPriv, vectors::serviceEphPub), deviceEph, deviceEph, serviceEph, challenge, keyService));
  CHECK(toHex(keyDevice) == vectors::sessionKey);
  CHECK(keyDevice == keyService);
  Bytes wrongKey;
  CHECK(deriveSessionKey(pairOf(vectors::deviceEphPriv, vectors::deviceEphPub), off, deviceEph, serviceEph, challenge, wrongKey) == false);

  // Sealed frames: nonce, associated data and ciphertext all match the reference.
  const Bytes key = H(vectors::sessionKey);
  for (const auto& c : vectors::sealedCases) {
    const Direction direction = std::strcmp(c.direction, "to-service") == 0 ? Direction::ToService : Direction::ToDevice;
    CHECK(toHex(inputNonce(direction, c.counter)) == c.nonce);
    CHECK(inputAssociatedData(direction, c.counter) == c.aad);
    Bytes sealed;
    CHECK(seal(key, direction, c.counter, H(c.plaintext), sealed));
    CHECK(toHex(sealed) == c.sealed);
    Bytes plain;
    CHECK(open(key, direction, c.counter, H(c.sealed), plain) && plain == H(c.plaintext));
    // Negatives: other direction, other counter, flipped ciphertext bit, flipped tag bit.
    const Direction other = direction == Direction::ToService ? Direction::ToDevice : Direction::ToService;
    CHECK(!open(key, other, c.counter, H(c.sealed), plain) && plain.empty());
    CHECK(!open(key, direction, c.counter - 1, H(c.sealed), plain));
    Bytes bad = H(c.sealed); bad[0] ^= 1;
    CHECK(!open(key, direction, c.counter, bad, plain));
    bad = H(c.sealed); bad.back() ^= 1;
    CHECK(!open(key, direction, c.counter, bad, plain));
    bad = H(c.sealed); bad.pop_back();
    CHECK(!open(key, direction, c.counter, bad, plain));
    bad = H(c.sealed); bad.push_back(0);
    CHECK(!open(key, direction, c.counter, bad, plain));
    Bytes wrong = key; wrong[0] ^= 1;
    CHECK(!open(wrong, direction, c.counter, H(c.sealed), plain));
  }
  Bytes out;
  CHECK(!seal(key, Direction::ToService, 1, Bytes(4097, 'a'), out));
  CHECK(seal(key, Direction::ToService, 1, Bytes(4096, 'a'), out) && out.size() == 4096 + 16);
  CHECK(!open(key, Direction::ToService, 1, Bytes(4096 + 16 + 1, 0), out));
  CHECK(!open(key, Direction::ToService, 1, Bytes(15, 0), out));
  CHECK(!seal(key, Direction::ToService, 0, Bytes(1, 'a'), out));
  CHECK(!seal(key, Direction::ToService, kMaxCounter + 1, Bytes(1, 'a'), out));
  CHECK(!open(key, Direction::ToService, 0, H(vectors::sealedCases[0].sealed), out));

  CHECK(enrollmentCode(deviceKey, serviceKey) == vectors::enrollmentCode);
  for (const auto& c : vectors::codeCases) CHECK(enrollmentCodeFromDigest(H(c.digest)) == c.code);
  CHECK(enrollmentCodeFromDigest(Bytes(31, 0)).empty());
}

// ---- handshake -----------------------------------------------------------------------

struct Rig {
  Level level = Level::SecurityPrompts;
  bool known = true;
  bool slotFree = true;
  bool slotHeld = false;
  uint8_t caps = 0;        // granted capabilities, read only when withCaps is set
  bool withCaps = false;   // false: the older lookup, which carries no capabilities
  int requests = 0;
  bool fixed = true;
  KeyPair serviceIdentity = pairOf(vectors::serviceKeyPriv, vectors::serviceKeyPub);
  SessionEnv env() {
    SessionEnv e;
    e.serviceKey = serviceIdentity.pub;
    e.signAsService = [this](const Bytes& t, Bytes& s) { return sign(serviceIdentity, t, s); };
    e.lookupGrant = [this](const Bytes& key, Level& l) {
      if (!known || key != H(vectors::deviceKeyPub)) return false;
      l = level;
      return true;
    };
    if (withCaps) {
      e.lookupGrantCaps = [this](const Bytes& key, Level& l, uint8_t& c) {
        if (!known || key != H(vectors::deviceKeyPub)) return false;
        l = level;
        c = caps;  // deliberately NOT masked here: the session must do it
        return true;
      };
    }
    e.noteRequest = [this](const Bytes&) { ++requests; };
    e.makeEphemeral = [this](KeyPair& k) {
      if (fixed) { k = pairOf(vectors::serviceEphPriv, vectors::serviceEphPub); return true; }
      return generateKeyPair(k);
    };
    e.makeChallenge = [this](Bytes& c) {
      if (fixed) { c = H(vectors::challenge); return true; }
      c.resize(32);
      return randomBytes(c.data(), 32);
    };
    e.claimSlot = [this]() { if (!slotFree) return false; slotFree = false; slotHeld = true; return true; };
    e.releaseSlot = [this]() { slotFree = true; slotHeld = false; };
    return e;
  }
};

static Bytes helloDevice(const Bytes& key, const Bytes& eph) {
  Bytes p = key; p.insert(p.end(), eph.begin(), eph.end()); return p;
}
static uint8_t refusalCode(const Session::Result& r) {
  if (r.replies.size() != 1) return 0;
  const Bytes& f = r.replies[0];
  return f.size() == 6 && f[4] == kRefused ? f[5] : 0;
}
static Bytes sealedPayload(const Bytes& key, Direction d, uint64_t counter, const Bytes& plaintext) {
  Bytes sealed; seal(key, d, counter, plaintext, sealed);
  Bytes p(8);
  for (int i = 0; i < 8; ++i) p[i] = static_cast<uint8_t>(counter >> (56 - 8 * i));
  p.insert(p.end(), sealed.begin(), sealed.end());
  return p;
}

// Runs the handshake as the device would. Returns the session key when READY arrived.
static bool handshake(Session& s, Rig&, const KeyPair& deviceIdentity, const KeyPair& deviceEph,
                      Bytes& key, Bytes* proofOut = nullptr, Session::Result* last = nullptr) {
  Session::Result hello = s.onFrame(kHelloDevice, helloDevice(deviceIdentity.pub, deviceEph.pub));
  if (hello.replies.size() != 1 || hello.close || hello.replies[0][4] != kHelloService) { if (last) *last = hello; return false; }
  const Bytes body(hello.replies[0].begin() + 5, hello.replies[0].end());
  if (body.size() != kHelloServiceSize) return false;
  const Bytes serviceKey(body.begin(), body.begin() + 65);
  const Bytes serviceEph(body.begin() + 65, body.begin() + 130);
  const Bytes challenge(body.begin() + 130, body.begin() + 162);
  const Bytes serviceSig(body.begin() + 162, body.end());
  CHECK(verify(serviceKey, sessionTranscript("service", deviceIdentity.pub, serviceKey, deviceEph.pub, serviceEph, challenge), serviceSig));
  Bytes proof;
  sign(deviceIdentity, sessionTranscript("device", deviceIdentity.pub, serviceKey, deviceEph.pub, serviceEph, challenge), proof);
  if (proofOut) *proofOut = proof;
  Session::Result ready = s.onFrame(kDeviceProof, proof);
  if (last) *last = ready;
  if (ready.replies.size() != 1 || ready.replies[0][4] != kReady) return false;
  return deriveSessionKey(deviceEph, serviceEph, deviceEph.pub, serviceEph, challenge, key);
}

static void testHandshake() {
  const KeyPair device = pairOf(vectors::deviceKeyPriv, vectors::deviceKeyPub);
  const KeyPair eph = pairOf(vectors::deviceEphPriv, vectors::deviceEphPub);
  const Bytes eventKey = S("{\"kind\":\"key\",\"key\":\"Escape\",\"code\":\"Escape\",\"down\":true}");

  {  // Happy path, with the fixed ephemeral and challenge: key equals the reference key.
    Rig rig; Session s(rig.env()); Bytes key; Session::Result r;
    CHECK(s.nextLimit() == 1 + 130);
    CHECK(handshake(s, rig, device, eph, key, nullptr, &r));
    CHECK(toHex(key) == vectors::sessionKey);
    CHECK(r.replies[0][5] == 1 && s.ready() && rig.slotHeld && rig.requests == 1);
    CHECK(s.nextLimit() == 1 + 8 + 4096 + 16);
    Session::Result in = s.onFrame(kSealedInput, sealedPayload(key, Direction::ToService, 1, eventKey));
    CHECK(in.hasInput && in.input == eventKey && !in.close && in.level == Level::SecurityPrompts);
    // Replay of the same frame, a lower counter and a repeated counter all end the session.
    Session::Result replay = s.onFrame(kSealedInput, sealedPayload(key, Direction::ToService, 1, eventKey));
    CHECK(!replay.hasInput && replay.close);
    CHECK(!s.onFrame(kSealedInput, sealedPayload(key, Direction::ToService, 2, eventKey)).hasInput);  // closed stays closed
  }
  {  // Gaps are fine (strictly increasing), going backwards is not.
    Rig rig; Session s(rig.env()); Bytes key;
    CHECK(handshake(s, rig, device, eph, key));
    CHECK(s.onFrame(kSealedInput, sealedPayload(key, Direction::ToService, 5, eventKey)).hasInput);
    CHECK(s.onFrame(kSealedInput, sealedPayload(key, Direction::ToService, 4294967301ULL, eventKey)).hasInput);
    Session::Result back = s.onFrame(kSealedInput, sealedPayload(key, Direction::ToService, 6, eventKey));
    CHECK(!back.hasInput && back.close);
  }
  {  // Wrong direction, tampered ciphertext, counter zero and a bad counter field.
    Rig rig; Session s(rig.env()); Bytes key;
    CHECK(handshake(s, rig, device, eph, key));
    Session::Result wrongDirection = s.onFrame(kSealedInput, sealedPayload(key, Direction::ToDevice, 1, eventKey));
    CHECK(!wrongDirection.hasInput && wrongDirection.close);
  }
  {
    Rig rig; Session s(rig.env()); Bytes key;
    CHECK(handshake(s, rig, device, eph, key));
    Bytes p = sealedPayload(key, Direction::ToService, 1, eventKey); p[12] ^= 1;
    Session::Result bad = s.onFrame(kSealedInput, p);
    CHECK(!bad.hasInput && bad.close);
  }
  {
    Rig rig; Session s(rig.env()); Bytes key;
    CHECK(handshake(s, rig, device, eph, key));
    Bytes p = sealedPayload(key, Direction::ToService, 1, eventKey); p.back() ^= 1;
    CHECK(s.onFrame(kSealedInput, p).close);
  }
  {
    Rig rig; Session s(rig.env()); Bytes key;
    CHECK(handshake(s, rig, device, eph, key));
    Bytes p = sealedPayload(key, Direction::ToService, 1, eventKey); p[7] = 9;  // header counter != sealed counter
    Session::Result r = s.onFrame(kSealedInput, p);
    CHECK(!r.hasInput && r.close);
  }
  {
    Rig rig; Session s(rig.env()); Bytes key;
    CHECK(handshake(s, rig, device, eph, key));
    Bytes p(8, 0);  // counter 0
    Bytes sealed; seal(key, Direction::ToService, 1, eventKey, sealed);
    p.insert(p.end(), sealed.begin(), sealed.end());
    CHECK(s.onFrame(kSealedInput, p).close);
  }
  {  // Oversized and undersized sealed payloads are refused as malformed before decryption.
    Rig rig; Session s(rig.env()); Bytes key;
    CHECK(handshake(s, rig, device, eph, key));
    Session::Result big = s.onFrame(kSealedInput, Bytes(8 + 4096 + 16 + 1, 0));
    CHECK(refusalCode(big) == kMalformed && big.close);
  }
  {
    Rig rig; Session s(rig.env()); Bytes key;
    CHECK(handshake(s, rig, device, eph, key));
    CHECK(refusalCode(s.onFrame(kSealedInput, Bytes(8 + 16, 0))) == kMalformed);
  }
  {  // Unknown device: REFUSED(1), the request is noted, no HELLO_SERVICE is produced.
    Rig rig; rig.known = false; Session s(rig.env());
    Session::Result r = s.onFrame(kHelloDevice, helloDevice(device.pub, eph.pub));
    CHECK(r.close && !rig.slotHeld && rig.requests == 1 && r.replies.size() == 1);
    CHECK(r.replies[0] == encodeFrame(kEnrollPending, rig.serviceIdentity.pub) && r.replies[0].size() == 4 + 1 + 65);
    CHECK(!r.hasInput && !s.ready());
    // Nothing else is accepted afterwards, and nothing was signed or derived.
    Session::Result after = s.onFrame(kDeviceProof, Bytes(64, 1));
    CHECK(after.close && after.replies.empty());
    // A malformed hello from an unknown device is still refused as malformed, not recorded.
    Rig rig2; rig2.known = false;
    Session t(rig2.env());
    Bytes offCurve = eph.pub; offCurve[40] ^= 1;
    CHECK(refusalCode(t.onFrame(kHelloDevice, helloDevice(device.pub, offCurve))) == kMalformed && rig2.requests == 0);
    Session u(rig2.env());
    CHECK(refusalCode(u.onFrame(kHelloDevice, Bytes(129, 4))) == kMalformed && rig2.requests == 0);
  }
  {  // Granted at standard: REFUSED(3).
    Rig rig; rig.level = Level::Standard; Session s(rig.env());
    CHECK(refusalCode(s.onFrame(kHelloDevice, helloDevice(device.pub, eph.pub))) == kNotGranted);
  }
  {  // Malformed hellos.
    Rig rig;
    { Session s(rig.env()); CHECK(refusalCode(s.onFrame(kHelloDevice, Bytes(129, 4))) == kMalformed); }
    { Session s(rig.env()); CHECK(refusalCode(s.onFrame(kHelloDevice, Bytes(131, 4))) == kMalformed); }
    { Session s(rig.env()); CHECK(refusalCode(s.onFrame(kHelloDevice, Bytes())) == kMalformed); }
    { Session s(rig.env()); CHECK(refusalCode(s.onFrame(kDeviceProof, Bytes(64, 1))) == kMalformed); }
    { Session s(rig.env()); CHECK(refusalCode(s.onFrame(kSealedInput, Bytes(40, 1))) == kMalformed); }
    { Session s(rig.env()); CHECK(refusalCode(s.onFrame(99, helloDevice(device.pub, eph.pub))) == kMalformed); }
    Bytes offCurve = eph.pub; offCurve[40] ^= 1;
    { Session s(rig.env()); CHECK(refusalCode(s.onFrame(kHelloDevice, helloDevice(device.pub, offCurve))) == kMalformed); }
    Bytes badPrefix = device.pub; badPrefix[0] = 2;
    { Session s(rig.env()); CHECK(refusalCode(s.onFrame(kHelloDevice, helloDevice(badPrefix, eph.pub))) == kMalformed); }
    { Session s(rig.env()); CHECK(refusalCode(s.onFrame(kHelloDevice, Bytes(130, 0))) == kMalformed); }
    CHECK(rig.requests == 0);  // malformed hellos are not recorded as enrollment requests
    // A second HELLO, and a proof of the wrong size.
    Session s(rig.env());
    CHECK(s.onFrame(kHelloDevice, helloDevice(device.pub, eph.pub)).replies.size() == 1);
    CHECK(refusalCode(s.onFrame(kHelloDevice, helloDevice(device.pub, eph.pub))) == kMalformed);
    Session t(rig.env());
    t.onFrame(kHelloDevice, helloDevice(device.pub, eph.pub));
    CHECK(refusalCode(t.onFrame(kDeviceProof, Bytes(63, 0))) == kMalformed);
    Session u(rig.env());
    u.onFrame(kHelloDevice, helloDevice(device.pub, eph.pub));
    CHECK(refusalCode(u.onFrame(kSealedInput, Bytes(40, 0))) == kMalformed);  // input before the proof
  }
  {  // Bad signatures: wrong key, flipped bit, and a proof replayed from another session.
    Rig rig; rig.fixed = false;
    Session first(rig.env()); Bytes key, proof;
    CHECK(handshake(first, rig, device, eph, key, &proof));
    Session second(rig.env());
    Session::Result hello = second.onFrame(kHelloDevice, helloDevice(device.pub, eph.pub));
    CHECK(hello.replies.size() == 1);
    Session::Result replayed = second.onFrame(kDeviceProof, proof);
    CHECK(refusalCode(replayed) == kBadSignature && !second.ready());
    Rig rig2; Session third(rig2.env());
    third.onFrame(kHelloDevice, helloDevice(device.pub, eph.pub));
    Bytes junk(64, 7);
    CHECK(refusalCode(third.onFrame(kDeviceProof, junk)) == kBadSignature && !rig2.slotHeld);
    // A proof by a different identity over the right transcript.
    Rig rig3; Session fourth(rig3.env());
    Session::Result h = fourth.onFrame(kHelloDevice, helloDevice(device.pub, eph.pub));
    const Bytes serviceEph(h.replies[0].begin() + 5 + 65, h.replies[0].begin() + 5 + 130);
    KeyPair stranger; generateKeyPair(stranger);
    Bytes forged;
    sign(stranger, sessionTranscript("device", device.pub, rig3.serviceIdentity.pub, eph.pub, serviceEph, H(vectors::challenge)), forged);
    CHECK(refusalCode(fourth.onFrame(kDeviceProof, forged)) == kBadSignature && !rig3.slotHeld);
    // A proof signed as "service" does not pass as "device".
    Rig rig4; Session fifth(rig4.env());
    fifth.onFrame(kHelloDevice, helloDevice(device.pub, eph.pub));
    Bytes wrongRole;
    sign(device, sessionTranscript("service", device.pub, rig4.serviceIdentity.pub, eph.pub, serviceEph, H(vectors::challenge)), wrongRole);
    CHECK(refusalCode(fifth.onFrame(kDeviceProof, wrongRole)) == kBadSignature);
  }
  {  // Only one authenticated session at a time.
    Rig rig; rig.fixed = false;
    Session first(rig.env()); Bytes key;
    CHECK(handshake(first, rig, device, eph, key));
    Session second(rig.env()); Session::Result r; Bytes key2;
    CHECK(!handshake(second, rig, device, eph, key2, nullptr, &r));
    CHECK(refusalCode(r) == kBusy);
    CHECK(rig.slotHeld);  // the first session still owns the slot
  }
  {  // The slot is released when a session ends.
    Rig rig; rig.fixed = false;
    { Session first(rig.env()); Bytes key; CHECK(handshake(first, rig, device, eph, key)); CHECK(rig.slotHeld); }
    CHECK(!rig.slotHeld);
  }
  {  // Lowering to standard or removing the grant stops input at the next frame.
    Rig rig; Session s(rig.env()); Bytes key;
    CHECK(handshake(s, rig, device, eph, key));
    CHECK(s.onFrame(kSealedInput, sealedPayload(key, Direction::ToService, 1, eventKey)).hasInput);
    rig.level = Level::Standard;
    Session::Result r = s.onFrame(kSealedInput, sealedPayload(key, Direction::ToService, 2, eventKey));
    CHECK(!r.hasInput && refusalCode(r) == kNotGranted);
    Rig rig2; Session t(rig2.env()); Bytes key2;
    CHECK(handshake(t, rig2, device, eph, key2));
    rig2.known = false;
    CHECK(!t.onFrame(kSealedInput, sealedPayload(key2, Direction::ToService, 1, eventKey)).hasInput);
  }
  {  // The level in each result is the current one.
    Rig rig; rig.level = Level::AdministratorWindows; Session s(rig.env()); Bytes key;
    CHECK(handshake(s, rig, device, eph, key));
    rig.level = Level::SecurityPrompts;
    Session::Result r = s.onFrame(kSealedInput, sealedPayload(key, Direction::ToService, 1, eventKey));
    CHECK(r.hasInput && r.level == Level::SecurityPrompts);
  }
}

static void testFraming() {
  const Bytes payload(130, 9);
  const Bytes wire = encodeFrame(kHelloDevice, payload);
  CHECK(wire.size() == 4 + 1 + 130 && wire[0] == 131 && wire[1] == 0 && wire[4] == kHelloDevice);
  Frame f;
  CHECK(decodeFrame(wire.data(), wire.size(), kMaxFrame, f) == DecodeStatus::Ok && f.type == kHelloDevice && f.payload == payload);
  for (size_t n = 0; n < wire.size(); ++n)  // every truncation is rejected
    CHECK(decodeFrame(wire.data(), n, kMaxFrame, f) == DecodeStatus::Truncated);
  Bytes trailing = wire; trailing.push_back(0);
  CHECK(decodeFrame(trailing.data(), trailing.size(), kMaxFrame, f) == DecodeStatus::Trailing);
  const uint8_t zero[] = {0, 0, 0, 0};
  CHECK(decodeFrame(zero, 4, kMaxFrame, f) == DecodeStatus::Empty);
  // Oversized: the declared length alone decides, even when no body follows.
  const uint8_t huge[] = {0x01, 0x20, 0x00, 0x00};  // 8193
  CHECK(decodeFrame(huge, 4, kMaxFrame, f) == DecodeStatus::TooLarge);
  const uint8_t giant[] = {0xff, 0xff, 0xff, 0xff};
  CHECK(decodeFrame(giant, 4, kMaxFrame, f) == DecodeStatus::TooLarge);
  const uint8_t exact[] = {0x00, 0x20, 0x00, 0x00};  // 8192 is the most allowed
  CHECK(decodeFrame(exact, 4, kMaxFrame, f) == DecodeStatus::Truncated);
  // A state may allow less than the global maximum.
  CHECK(decodeFrame(wire.data(), wire.size(), 100, f) == DecodeStatus::TooLarge);
  uint32_t length = 0;
  CHECK(parseLength(huge, kMaxFrame, length) == false);
  CHECK(parseLength(zero, kMaxFrame, length) == false);
  CHECK(parseLength(exact, kMaxFrame, length) && length == 8192);
  CHECK(parseLength(exact, 100, length) == false);
  CHECK(decodeFrame(wire.data(), 3, kMaxFrame, f) == DecodeStatus::Truncated);
  // The session never lets a frame larger than its state needs be read.
  Rig rig; Session s(rig.env());
  CHECK(s.nextLimit() < kMaxFrame);
}

static void testGrants() {
  const Bytes a = H(vectors::deviceKeyPub), b = H(vectors::serviceKeyPub);
  GrantList list;
  list.entries.push_back({a, Level::SecurityPrompts});
  list.entries.push_back({b, Level::AdministratorApproval});
  const std::string text = formatGrants(list);
  GrantList back;
  CHECK(parseGrants(text, back) && back.entries.size() == 2 && back.find(a)->level == Level::SecurityPrompts);
  CHECK(back.find(b)->level == Level::AdministratorApproval && back.find(Bytes(65, 4)) == nullptr);
  CHECK(parseGrants("", back) && back.entries.empty());
  const std::string line = toHex(a) + " security-prompts\n";
  CHECK(!parseGrants(line + line, back) && back.entries.empty());                      // duplicate
  CHECK(!parseGrants(toHex(a) + " root\n", back));                                      // unknown level
  CHECK(!parseGrants(toHex(a).substr(2) + " standard\n", back));                        // short key
  CHECK(!parseGrants("zz" + toHex(a).substr(2) + " standard\n", back));                 // bad hex
  CHECK(!parseGrants(toHex(a) + "  standard\n", back));                                 // double space
  CHECK(!parseGrants(std::string(kMaxGrantFile + 1, '#'), back));                       // oversize
  Level l;
  CHECK(parseLevel("administrator-windows", l) && l == Level::AdministratorWindows && !parseLevel("", l));
  CHECK(levelFromByte(9) == Level::Standard && levelFromByte(2) == Level::AdministratorWindows);

  std::vector<PendingDevice> pending;
  CHECK(notePending(pending, a, 1000) && pending.size() == 1);
  CHECK(notePending(pending, a, 1100) && pending.size() == 1 && pending[0].seen == 1100);
  CHECK(notePending(pending, b, 1200) && pending.size() == 2);
  CHECK(notePending(pending, b, 1000 + kPendingLifetimeSeconds + 500) && pending.size() == 1);  // expired first
  std::vector<PendingDevice> full;
  for (size_t i = 0; i < kMaxPending; ++i) { Bytes k = a; k[1] = static_cast<uint8_t>(i); full.push_back({k, 5000}); }
  CHECK(!notePending(full, b, 5001) && full.size() == kMaxPending);                     // never evicts
  {  // A flood of distinct keys stays bounded, and entries already listed are kept.
    std::vector<PendingDevice> flood;
    for (int i = 0; i < 1000; ++i) { Bytes k = a; k[1] = static_cast<uint8_t>(i); k[2] = static_cast<uint8_t>(i >> 8); notePending(flood, k, 7000); }
    CHECK(flood.size() == kMaxPending && flood[0].deviceKey[1] == 0 && flood[0].deviceKey[2] == 0);
  }
  std::vector<PendingDevice> round;
  CHECK(parsePending(formatPending(pending), round) && round.size() == 1 && round[0].seen == pending[0].seen);
  CHECK(!parsePending(toHex(a) + " 12x\n", round));
}

static bool parse(const char* json, InputEvent& e) {
  return parseInputEvent(reinterpret_cast<const uint8_t*>(json), std::strlen(json), e);
}

static void testInputEvents() {
  InputEvent e;
  CHECK(parse("{\"kind\":\"key\",\"key\":\"Escape\",\"code\":\"Escape\",\"down\":true}", e) && e.kind == EventKind::Key && e.vk == 0x1b && e.down && !e.extended);
  CHECK(parse("{\"kind\":\"key\",\"key\":\"a\",\"down\":false,\"vk\":65,\"sessionId\":\"s\"}", e) && e.vk == 65 && !e.down);
  CHECK(parse("{\"kind\":\"key\",\"key\":\"ArrowLeft\",\"code\":\"ArrowLeft\"}", e) && e.vk == 0x25 && e.extended && e.down);
  CHECK(parse("{\"kind\":\"key\",\"key\":\"x\",\"code\":\"KeyX\"}", e) && e.vk == 'X');
  CHECK(parse("{\"kind\":\"key\",\"key\":\"F5\",\"code\":\"F5\"}", e) && e.vk == 0x74);
  CHECK(parse("{\"kind\":\"key\",\"key\":\"Tab\"}", e) && e.vk == 9);
  CHECK(!parse("{\"kind\":\"key\",\"key\":\"F13\",\"code\":\"F13\"}", e));
  CHECK(!parse("{\"kind\":\"key\",\"vk\":27}", e));                                      // no raw virtual keys
  CHECK(!parse("{\"kind\":\"key\",\"key\":\"\\u00e9\"}", e));
  CHECK(!parse("{\"kind\":\"key\"}", e));
  CHECK(parse("{\"kind\":\"mouse\",\"action\":\"down\",\"x\":640,\"y\":360.4,\"button\":\"right\"}", e) && e.kind == EventKind::MouseDown && e.button == 1 && e.x == 640 && e.y == 360);
  CHECK(parse("{\"kind\":\"mouse\",\"action\":\"move\",\"x\":16384,\"y\":0,\"normalized\":true}", e) && e.normalized && e.x == 16384);
  CHECK(!parse("{\"kind\":\"mouse\",\"action\":\"move\",\"x\":16385,\"y\":0,\"normalized\":true}", e));
  CHECK(!parse("{\"kind\":\"mouse\",\"action\":\"move\",\"x\":1,\"y\":2,\"button\":\"left\"}", e));
  CHECK(!parse("{\"kind\":\"mouse\",\"action\":\"drag\",\"x\":1,\"y\":2}", e));
  CHECK(!parse("{\"kind\":\"mouse\",\"action\":\"up\",\"x\":1e3,\"y\":2}", e));
  CHECK(!parse("{\"kind\":\"mouse\",\"action\":\"up\",\"x\":100001,\"y\":2}", e));
  CHECK(!parse("{\"kind\":\"mouse\",\"action\":\"up\",\"x\":1,\"y\":2,\"button\":\"back\"}", e));
  CHECK(parse("{\"kind\":\"wheel\",\"dx\":0,\"dy\":-3}", e) && e.kind == EventKind::Wheel && e.dy == -3);
  CHECK(!parse("{\"kind\":\"wheel\",\"dx\":0,\"dy\":51}", e));
  CHECK(!parse("{\"kind\":\"wheel\",\"dx\":0,\"dy\":0}", e));
  CHECK(parse("{\"kind\":\"text\",\"text\":\"a\\nb\\ud83d\\ude00\",\"units\":[97,10,98]}", e) && e.text.size() == 5 && e.text[1] == 10);
  CHECK(parse("{\"kind\":\"text\",\"text\":\"h\xC3\xA9\"}", e) && e.text.size() == 2 && e.text[1] == 0xE9);
  CHECK(!parse("{\"kind\":\"text\",\"text\":\"\"}", e));
  CHECK(!parse("{\"kind\":\"text\",\"text\":\"\\ud83d\"}", e));                         // lone surrogate
  CHECK(!parse("{\"kind\":\"text\",\"text\":\"\\ude00\"}", e));
  CHECK(!parse("{\"kind\":\"text\",\"text\":\"\xC0\xAF\"}", e));                         // overlong
  CHECK(!parse("{\"kind\":\"text\",\"text\":\"\xED\xA0\x80\"}", e));                     // UTF-8 surrogate
  CHECK(!parse("{\"kind\":\"text\",\"text\":\"a\\u0001\"}", e));                         // control character
  CHECK(!parse("{\"kind\":\"text\",\"text\":\"a\\x\"}", e));
  { std::string big = "{\"kind\":\"text\",\"text\":\"" + std::string(513, 'a') + "\"}"; CHECK(!parse(big.c_str(), e)); }
  { std::string ok = "{\"kind\":\"text\",\"text\":\"" + std::string(512, 'a') + "\"}"; CHECK(parse(ok.c_str(), e) && e.text.size() == 512); }
  CHECK(!parse("{\"kind\":\"key\",\"kind\":\"key\",\"key\":\"a\"}", e));                 // duplicate key
  CHECK(!parse("{\"kind\":\"key\",\"key\":\"a\",\"extra\":1}", e));                      // unknown key
  CHECK(!parse("{\"kind\":\"bind\",\"sessionId\":\"s\",\"windowId\":\"1\"}", e));
  CHECK(!parse("{\"kind\":\"key\",\"key\":{\"a\":1}}", e));                              // nested
  CHECK(!parse("{\"kind\":\"key\",\"key\":\"a\"} x", e));                                // trailing
  CHECK(!parse("{\"kind\":\"key\",\"key\":\"a\"", e));                                   // truncated
  CHECK(!parse("[]", e));
  CHECK(!parse("", e));
  CHECK(!parse("{\"kind\":\"release-all\"}", e));
  CHECK(!parseInputEvent(nullptr, 0, e));
  { Bytes huge(4097, ' '); CHECK(!parseInputEvent(huge.data(), huge.size(), e)); }
}

static void testTargetPolicy() {
  const std::wstring system32 = L"C:\\Windows\\System32";
  WindowFacts broker;
  broker.inputDesktopIsDefault = true; broker.sessionLocked = false;
  broker.imageKnown = true; broker.imagePath = L"c:\\windows\\SYSTEM32\\CredentialUIBroker.exe";
  broker.integrityKnown = true; broker.integrityRid = 0x2000;
  CHECK(classifyWindow(broker, system32) == Target::CredentialPrompt);
  CHECK(mayInject(Level::SecurityPrompts, Target::CredentialPrompt));
  CHECK(mayInject(Level::AdministratorApproval, Target::CredentialPrompt));
  CHECK(!mayInject(Level::Standard, Target::CredentialPrompt));
  // Stage 1 reaches nothing else, at any level.
  for (int level = 0; level <= 3; ++level) {
    for (Target t : {Target::OrdinaryWindow, Target::AdministratorWindow, Target::AdministratorApproval, Target::LockScreen, Target::Unknown})
      CHECK(!mayInject(static_cast<Level>(level), t));
  }
  WindowFacts spoof = broker;
  spoof.imagePath = L"C:\\Users\\victim\\CredentialUIBroker.exe";
  CHECK(classifyWindow(spoof, system32) == Target::OrdinaryWindow);
  spoof.imagePath = L"C:\\Windows\\System32\\CredentialUIBroker.exe.evil.exe";
  CHECK(classifyWindow(spoof, system32) == Target::OrdinaryWindow);
  spoof.imagePath = L"C:\\Windows\\SysWOW64\\CredentialUIBroker.exe";
  CHECK(classifyWindow(spoof, system32) == Target::OrdinaryWindow);
  WindowFacts locked = broker; locked.sessionLocked = true;
  CHECK(classifyWindow(locked, system32) == Target::LockScreen);
  WindowFacts secure = broker; secure.inputDesktopIsDefault = false;
  CHECK(classifyWindow(secure, system32) == Target::LockScreen);
  WindowFacts logon = broker; logon.imagePath = L"C:\\Windows\\System32\\LogonUI.exe";
  CHECK(classifyWindow(logon, system32) == Target::LockScreen);
  WindowFacts admin = broker; admin.imagePath = L"C:\\Tools\\tool.exe"; admin.integrityRid = 0x3000;
  CHECK(classifyWindow(admin, system32) == Target::AdministratorWindow);
  WindowFacts noImage = broker; noImage.imageKnown = false;
  CHECK(classifyWindow(noImage, system32) == Target::Unknown);
  WindowFacts noIntegrity = broker; noIntegrity.imagePath = L"C:\\Tools\\tool.exe"; noIntegrity.integrityKnown = false;
  CHECK(classifyWindow(noIntegrity, system32) == Target::Unknown);
  CHECK(classifyWindow(broker, L"") == Target::Unknown);
  CHECK(classifyWindow(WindowFacts{}, system32) == Target::LockScreen);  // nothing known is never a pass
  CHECK(levelOffered(Level::Standard) && levelOffered(Level::SecurityPrompts));
  CHECK(!levelOffered(Level::AdministratorWindows) && !levelOffered(Level::AdministratorApproval));
}

static void testWorkerMessages() {
  InputEvent e, back; uint8_t level = 0, caps = 0;
  CHECK(parse("{\"kind\":\"text\",\"text\":\"a\\nb\"}", e));
  std::vector<uint8_t> wire = encodeWorkerMessage(1, 0, e);
  CHECK(wire.size() >= 2 && static_cast<size_t>(wire[0] | wire[1] << 8) == wire.size() - 2);
  CHECK(decodeWorkerBody(wire.data() + 2, wire.size() - 2, level, caps, back) && level == 1 && back.kind == EventKind::Text && back.text == e.text);
  CHECK(parse("{\"kind\":\"mouse\",\"action\":\"down\",\"x\":-5,\"y\":99999,\"button\":\"middle\"}", e));
  wire = encodeWorkerMessage(3, 0, e);
  CHECK(decodeWorkerBody(wire.data() + 2, wire.size() - 2, level, caps, back) && level == 3 && back.x == -5 && back.y == 99999 && back.button == 2);
  // Truncated, padded, out-of-range and inconsistent bodies are rejected.
  CHECK(!decodeWorkerBody(wire.data() + 2, wire.size() - 3, level, caps, back));
  std::vector<uint8_t> body(wire.begin() + 2, wire.end());
  std::vector<uint8_t> bad = body; bad[0] = 4; CHECK(!decodeWorkerBody(bad.data(), bad.size(), level, caps, back));
  bad = body; bad[2] = 9; CHECK(!decodeWorkerBody(bad.data(), bad.size(), level, caps, back));
  bad = body; bad[5] = 7; CHECK(!decodeWorkerBody(bad.data(), bad.size(), level, caps, back));
  bad = body; bad[29] = 1; CHECK(!decodeWorkerBody(bad.data(), bad.size(), level, caps, back));  // text on a mouse event
  bad = body; bad[12] = 0x7f; CHECK(!decodeWorkerBody(bad.data(), bad.size(), level, caps, back));  // x out of range
  CHECK(!decodeWorkerBody(nullptr, 0, level, caps, back));
  CHECK(!decodeWorkerBody(body.data(), kMaxWorkerBody + 1, level, caps, back));
}

static void testSecureAttention() {
  const KeyPair device = pairOf(vectors::deviceKeyPriv, vectors::deviceKeyPub);
  const KeyPair eph = pairOf(vectors::deviceEphPriv, vectors::deviceEphPub);
  const Bytes sas = S("{\"kind\":\"sas\"}");
  InputEvent e;

  // Parsing: its own event kind, with nothing else allowed beside it.
  CHECK(parse("{\"kind\":\"sas\"}", e) && e.kind == EventKind::Sas);
  CHECK(parse(" {\"kind\" : \"sas\" } ", e) && e.kind == EventKind::Sas);
  CHECK(!parse("{\"kind\":\"sas\",\"down\":true}", e));
  CHECK(!parse("{\"kind\":\"sas\",\"sessionId\":\"s\"}", e));                 // even an ignored field
  CHECK(!parse("{\"kind\":\"sas\",\"key\":\"Delete\"}", e));
  CHECK(!parse("{\"kind\":\"SAS\"}", e));
  CHECK(!parse("{\"kind\":\"sas \"}", e));
  CHECK(!parse("{\"kind\":\"sas\",\"kind\":\"sas\"}", e));                    // duplicate
  CHECK(!parse("{\"sas\":true}", e));
  CHECK(!parse("{\"kind\":\"sas\"} x", e));
  // A key combination is just keys and never becomes it.
  CHECK(parse("{\"kind\":\"key\",\"key\":\"Delete\",\"code\":\"Delete\",\"down\":true}", e) && e.kind == EventKind::Key);
  CHECK(parse("{\"kind\":\"key\",\"key\":\"Control\",\"code\":\"ControlLeft\",\"down\":true}", e) && e.kind == EventKind::Key);

  // The worker is never told about it: it cannot be encoded and a forged body is rejected.
  CHECK(parse("{\"kind\":\"sas\"}", e));
  CHECK(encodeWorkerMessage(3, 0, e).empty());
  {
    InputEvent text, back; uint8_t level = 0, caps = 0;
    CHECK(parse("{\"kind\":\"wheel\",\"dx\":0,\"dy\":1}", text));
    std::vector<uint8_t> wire = encodeWorkerMessage(3, 0, text);
    std::vector<uint8_t> body(wire.begin() + 2, wire.end());
    body[2] = static_cast<uint8_t>(EventKind::Sas);
    CHECK(!decodeWorkerBody(body.data(), body.size(), level, caps, back));
  }

  // Grant file: a trailing word, only the exact one, only above standard.
  const Bytes a = H(vectors::deviceKeyPub);
  GrantList list, back;
  list.entries.push_back({a, Level::SecurityPrompts, kCapSecureAttention});
  const std::string text = formatGrants(list);
  CHECK(text.find(" security-prompts secure-attention\n") != std::string::npos);
  CHECK(parseGrants(text, back) && back.find(a)->caps == kCapSecureAttention);
  CHECK(parseGrants(toHex(a) + " security-prompts\n", back) && back.find(a)->caps == 0);
  CHECK(!parseGrants(toHex(a) + " security-prompts sas\n", back));              // other word
  CHECK(!parseGrants(toHex(a) + " security-prompts secure-attention x\n", back));
  CHECK(!parseGrants(toHex(a) + " security-prompts  secure-attention\n", back)); // double space
  CHECK(!parseGrants(toHex(a) + " standard secure-attention\n", back));         // never on standard
  CHECK(!parseGrants(toHex(a) + " security-prompts secure-attention\n" + toHex(a) + " standard\n", back));
  {  // A standard grant carrying the flag in memory is written without it.
    GrantList odd; odd.entries.push_back({a, Level::Standard, kCapSecureAttention});
    CHECK(formatGrants(odd).find("secure-attention") == std::string::npos);
  }
  CHECK(effectiveCaps(Level::Standard, 0xff) == 0);
  CHECK(effectiveCaps(Level::AdministratorApproval, 0xff) == kKnownCaps);  // unknown bits dropped

  // Session: READY carries the capability byte only when granted, read per frame.
  {
    Rig rig; rig.withCaps = true; rig.caps = kCapSecureAttention; Session s(rig.env()); Bytes key; Session::Result r;
    CHECK(handshake(s, rig, device, eph, key, nullptr, &r));
    CHECK(r.replies[0].size() == 7 && r.replies[0][5] == 1 && r.replies[0][6] == kCapSecureAttention);
    CHECK(r.caps == kCapSecureAttention);
    Session::Result in = s.onFrame(kSealedInput, sealedPayload(key, Direction::ToService, 1, sas));
    CHECK(in.hasInput && in.input == sas && in.caps == kCapSecureAttention);
    rig.caps = 0;  // dropped at the computer: the very next frame reports it
    in = s.onFrame(kSealedInput, sealedPayload(key, Direction::ToService, 2, sas));
    CHECK(in.hasInput && in.caps == 0);
    rig.level = Level::Standard; rig.caps = kCapSecureAttention;  // lowered to standard: ends, with no input
    in = s.onFrame(kSealedInput, sealedPayload(key, Direction::ToService, 3, sas));
    CHECK(!in.hasInput && in.close && refusalCode(in) == kNotGranted);
  }
  {  // Without capabilities READY is the one byte it always was.
    Rig rig; rig.withCaps = true; Session s(rig.env()); Bytes key; Session::Result r;
    CHECK(handshake(s, rig, device, eph, key, nullptr, &r));
    CHECK(r.replies[0].size() == 6 && r.caps == 0);
  }
  {  // The older lookup carries no capability at all.
    Rig rig; Session s(rig.env()); Bytes key; Session::Result r;
    CHECK(handshake(s, rig, device, eph, key, nullptr, &r));
    CHECK(r.replies[0].size() == 6 && r.caps == 0);
  }
  {  // Unknown bits and the flag on standard are masked by the session, not trusted from the lookup.
    Rig rig; rig.withCaps = true; rig.caps = 0xff; Session s(rig.env()); Bytes key; Session::Result r;
    CHECK(handshake(s, rig, device, eph, key, nullptr, &r));
    CHECK(r.replies[0][6] == kKnownCaps);
  }

  // Decision: capability, lock, policy and rate limit, in that order.
  const Level L1 = Level::SecurityPrompts;
  SasLimiter lim;
  CHECK(decideSas(L1, 0, SessionLock::Unlocked, 1, 10000, lim) == SasDecision::NotGranted);
  CHECK(decideSas(Level::Standard, kCapSecureAttention, SessionLock::Unlocked, 1, 10000, lim) == SasDecision::NotGranted);
  CHECK(!lim.any);  // a refusal never touches the limiter
  CHECK(decideSas(L1, kCapSecureAttention, SessionLock::Locked, 1, 10000, lim) == SasDecision::Locked);
  CHECK(decideSas(L1, kCapSecureAttention, SessionLock::Unknown, 1, 10000, lim) == SasDecision::Locked);
  CHECK(decideSas(L1, kCapSecureAttention, SessionLock::Unlocked, 0, 10000, lim) == SasDecision::PolicyOff);
  CHECK(decideSas(L1, kCapSecureAttention, SessionLock::Unlocked, 2, 10000, lim) == SasDecision::PolicyOff);  // Ease of Access only
  CHECK(decideSas(L1, kCapSecureAttention, SessionLock::Unlocked, kSasPolicyUnreadable, 10000, lim) == SasDecision::PolicyOff);
  CHECK(!lim.any);  // dropped requests do not count against the limit
  CHECK(decideSas(L1, kCapSecureAttention, SessionLock::Unlocked, 1, 10000, lim) == SasDecision::Send);
  CHECK(decideSas(L1, kCapSecureAttention, SessionLock::Unlocked, 3, 10001, lim) == SasDecision::RateLimited);
  CHECK(decideSas(L1, kCapSecureAttention, SessionLock::Unlocked, 3, 11999, lim) == SasDecision::RateLimited);
  CHECK(decideSas(L1, kCapSecureAttention, SessionLock::Unlocked, 3, 5000, lim) == SasDecision::RateLimited);  // clock went back
  CHECK(decideSas(L1, kCapSecureAttention, SessionLock::Unlocked, 3, 12000, lim) == SasDecision::Send);
  CHECK(decideSas(L1, kCapSecureAttention, SessionLock::Unlocked, 3, 12001, lim) == SasDecision::RateLimited);
  CHECK(decideSas(L1, 0, SessionLock::Unlocked, 3, 12001, lim) == SasDecision::NotGranted);  // checked before the limit
  CHECK(!policyAllowsServices(0xFFFFFFFFu) && policyAllowsServices(1) && policyAllowsServices(3));

  // Lock state: only an active, level 1, explicitly unlocked session counts.
  CHECK(lockStateFrom(true, true, true, kWtsFlagUnlock) == SessionLock::Unlocked);
  CHECK(lockStateFrom(true, true, true, kWtsFlagLock) == SessionLock::Locked);
  CHECK(lockStateFrom(true, true, true, 0xFFFFFFFFu) == SessionLock::Unknown);
  CHECK(lockStateFrom(true, true, true, 7) == SessionLock::Unknown);
  CHECK(lockStateFrom(false, true, true, kWtsFlagUnlock) == SessionLock::Unknown);
  CHECK(lockStateFrom(true, false, true, kWtsFlagUnlock) == SessionLock::Unknown);
  CHECK(lockStateFrom(true, true, false, kWtsFlagUnlock) == SessionLock::Unknown);  // disconnected or not active

  // Sas is never an injection target: the level table has nothing for it.
  CHECK(!mayInject(Level::AdministratorApproval, Target::Unknown));
}

static void testLockScreen() {
  const Level L1 = Level::SecurityPrompts;
  // Every fact is needed.
  CHECK(mayDismissLockCurtain(L1, kCapLockScreen, SessionLock::Locked, true));
  CHECK(!mayDismissLockCurtain(L1, kCapLockScreen, SessionLock::Unlocked, true));   // never in a session in use
  CHECK(!mayDismissLockCurtain(L1, kCapLockScreen, SessionLock::Unknown, true));
  CHECK(!mayDismissLockCurtain(L1, kCapSecureAttention, SessionLock::Locked, true));  // no capability
  CHECK(!mayDismissLockCurtain(L1, kCapLockScreen, SessionLock::Locked, false));      // not on the sign-in desktop
  CHECK(mayReachLockScreen(L1, kCapLockScreen, true, SessionLock::Locked, true));
  CHECK(!mayReachLockScreen(L1, kCapLockScreen, false, SessionLock::Locked, true));   // switch off
  CHECK(!mayReachLockScreen(L1, kCapSecureAttention, true, SessionLock::Locked, true));  // no capability
  CHECK(!mayReachLockScreen(Level::Standard, kCapLockScreen, true, SessionLock::Locked, true));
  CHECK(!mayReachLockScreen(L1, kCapLockScreen, true, SessionLock::Unlocked, true));  // a UAC desktop
  CHECK(!mayReachLockScreen(L1, kCapLockScreen, true, SessionLock::Unknown, true));
  CHECK(!mayReachLockScreen(L1, kCapLockScreen, true, SessionLock::Locked, false));
  CHECK(capsWithSwitch(kKnownCaps, false) == kCapSecureAttention && capsWithSwitch(kKnownCaps, true) == kKnownCaps);
  CHECK(parseLockSwitch("on") && parseLockSwitch("on\n") && parseLockSwitch("on\r\n"));
  CHECK(!parseLockSwitch("") && !parseLockSwitch("off\n") && !parseLockSwitch("ON") && !parseLockSwitch("on \n"));

  const Bytes a = H(vectors::deviceKeyPub);
  GrantList back;
  for (uint8_t caps : {kCapLockScreen, kKnownCaps}) {
    GrantList list;
    list.entries.push_back({a, L1, caps});
    CHECK(parseGrants(formatGrants(list), back) && back.find(a)->caps == caps);
  }
  CHECK(!parseGrants(toHex(a) + " security-prompts lock-screen secure-attention\n", back));  // order
  CHECK(!parseGrants(toHex(a) + " security-prompts lock-screen lock-screen\n", back));
  CHECK(!parseGrants(toHex(a) + " standard lock-screen\n", back));

  InputEvent e;
  CHECK(parse("{\"kind\":\"screen\"}", e) && e.kind == EventKind::Screen);
  CHECK(!parse("{\"kind\":\"screen\",\"x\":1}", e));
  CHECK(parse("{\"kind\":\"screen\"}", e));
  std::vector<uint8_t> wire = encodeWorkerMessage(1, kCapLockScreen, e);
  InputEvent decoded; uint8_t level = 0, caps = 0;
  CHECK(decodeWorkerBody(wire.data() + 2, wire.size() - 2, level, caps, decoded));
  CHECK(level == 1 && caps == kCapLockScreen && decoded.kind == EventKind::Screen);

  // Chunking: bounded, ordered, and "no picture" for anything that does not fit.
  Bytes jpeg(kScreenChunkData * 2 + 5, 7);
  std::vector<Bytes> chunks = screenChunks(9, 1600, 900, jpeg, 0x01020304);
  CHECK(chunks.size() == 3 && chunks[0].size() == kMaxPlaintext && chunks[2].size() == kScreenHeader + 5);
  CHECK(chunks[1][5] == 9 && chunks[1][7] == 1 && chunks[1][9] == 3);
  CHECK(chunks[0][14] == 1 && chunks[0][17] == 4 && chunks[2][17] == 4);  // the lock instance
  CHECK(screenChunks(1, 1600, 900, Bytes{}, 1).size() == 1 && screenChunks(1, 1600, 900, Bytes{}, 1)[0][9] == 0);
  CHECK(screenChunks(1, 1600, 900, Bytes(kMaxScreenBytes + 1, 0), 1)[0][9] == 0);

  // Input made on a lock screen picture reaches only that lock screen.
  const SessionLock locked = SessionLock::Locked;
  CHECK(mayForwardInput(5, 5, false, kCapLockScreen, locked));
  CHECK(!mayForwardInput(5, 6, false, kCapLockScreen, locked));  // another session change since
  CHECK(!mayForwardInput(5, 5, false, kCapSecureAttention, locked));  // grant or switch gone
  CHECK(!mayForwardInput(5, 5, false, kCapLockScreen, SessionLock::Unlocked));
  CHECK(!mayForwardInput(5, 5, false, kCapLockScreen, SessionLock::Unknown));
  CHECK(mayForwardInput(5, 6, true, 0, SessionLock::Unlocked));  // letting go
  CHECK(mayForwardInput(0, 6, false, 0, SessionLock::Unlocked));  // ordinary input, the worker decides

  // The instance travels with the event, and only input may carry one.
  CHECK(parse("{\"kind\":\"text\",\"text\":\"1\",\"lock\":7}", e) && e.lock == 7 && !isRelease(e));
  CHECK(parse("{\"kind\":\"key\",\"key\":\"Enter\",\"down\":false,\"lock\":7}", e) && isRelease(e));
  wire = encodeWorkerMessage(1, kCapLockScreen, e);
  CHECK(decodeWorkerBody(wire.data() + 2, wire.size() - 2, level, caps, decoded) && decoded.lock == 7);
  CHECK(parse("{\"kind\":\"text\",\"text\":\"1\"}", e) && e.lock == 0);
  CHECK(!parse("{\"kind\":\"text\",\"text\":\"1\",\"lock\":0}", e));
  CHECK(!parse("{\"kind\":\"text\",\"text\":\"1\",\"lock\":1.5}", e));
  CHECK(!parse("{\"kind\":\"screen\",\"lock\":1}", e));

  // An approval changes that device only, in the list as it is now.
  {
    Bytes other = a;
    other[1] ^= 1;
    GrantList now;
    now.entries.push_back({other, L1, kCapSecureAttention});
    CHECK(applyApproval(now, a, L1, kCapLockScreen) && now.entries.size() == 2);
    CHECK(now.find(other)->caps == kCapSecureAttention && now.find(a)->caps == kCapLockScreen);
    CHECK(applyApproval(now, a, L1, 0) && now.entries.size() == 2 && now.find(a)->caps == 0);
  }

  // Frames toward the device: only after READY, counted separately, openable with the key.
  const KeyPair device = pairOf(vectors::deviceKeyPriv, vectors::deviceKeyPub);
  const KeyPair eph = pairOf(vectors::deviceEphPriv, vectors::deviceEphPub);
  Rig rig; Session s(rig.env()); Bytes key, frame;
  CHECK(!s.sealToDevice(chunks[2], frame));
  CHECK(handshake(s, rig, device, eph, key));
  for (uint64_t counter = 1; counter <= 2; ++counter) {
    CHECK(s.sealToDevice(chunks[2], frame) && frame[4] == kSealedInput && frame[12] == counter);
    Bytes plain;
    CHECK(open(key, Direction::ToDevice, counter, Bytes(frame.begin() + 13, frame.end()), plain) && plain == chunks[2]);
    CHECK(!open(key, Direction::ToService, counter, Bytes(frame.begin() + 13, frame.end()), plain));
  }
}

// Emits what the TypeScript reference then checks (tools/cross-check.mjs).
static int emitInterop() {
  const KeyPair device = pairOf(vectors::deviceKeyPriv, vectors::deviceKeyPub);
  const KeyPair service = pairOf(vectors::serviceKeyPriv, vectors::serviceKeyPub);
  Bytes sigDevice, sigService, key, sealed;
  const Bytes tDevice = H(vectors::transcriptDevice), tService = H(vectors::transcriptService);
  const Bytes plain = S("{\"kind\":\"key\",\"key\":\"a\",\"down\":true}");
  if (!sign(device, tDevice, sigDevice) || !sign(service, tService, sigService)) return 2;
  if (!deriveSessionKey(pairOf(vectors::serviceEphPriv, vectors::serviceEphPub), H(vectors::deviceEphPub),
                        H(vectors::deviceEphPub), H(vectors::serviceEphPub), H(vectors::challenge), key)) return 2;
  if (!seal(key, Direction::ToService, 77, plain, sealed)) return 2;
  // The secure attention event, sealed the same way: the reference must open exactly these bytes.
  Bytes sasSealed;
  const Bytes sas = S("{\"kind\":\"sas\"}");
  if (!seal(key, Direction::ToService, 78, sas, sasSealed)) return 2;
  std::printf("{\"signatureDevice\":\"%s\",\"signatureService\":\"%s\",\"sealed\":\"%s\",\"counter\":77,\"plaintext\":\"%s\",\"sasSealed\":\"%s\",\"sasCounter\":78,\"sasPlaintext\":\"%s\"}\n",
              toHex(sigDevice).c_str(), toHex(sigService).c_str(), toHex(sealed).c_str(), toHex(plain).c_str(),
              toHex(sasSealed).c_str(), toHex(sas).c_str());
  return 0;
}

int main(int argc, char** argv) {
  {
    GrantList list;
    const Bytes a(kPoint, 4), b(kPoint, 5);
    CHECK(applyApproval(list, a, Level::SecurityPrompts, kCapLockScreen));
    CHECK(!removeGrant(list, b) && list.entries.size() == 1);
    CHECK(removeGrant(list, a) && list.entries.empty());
    // No picture until the password box has been emptied for this lock, and had time to be.
    CHECK(beforePicture(0, 1, 100000, 100000) == BeforePicture::Empty);
    CHECK(beforePicture(1, 2, 100000, 0) == BeforePicture::Empty);
    CHECK(beforePicture(2, 2, 0, 0) == BeforePicture::Wait);
    CHECK(beforePicture(2, 2, kEmptyingMs - 1, kEmptyingMs - 1) == BeforePicture::Wait);
    CHECK(beforePicture(2, 2, kEmptyingMs, kEmptyingMs) == BeforePicture::Show);
    // A viewer that was paused gets an emptied box again.
    CHECK(beforePicture(2, 2, 100000, kPausedMs - 1) == BeforePicture::Show);
    CHECK(beforePicture(2, 2, 100000, kPausedMs) == BeforePicture::Empty);
  }

  if (argc == 2 && std::strcmp(argv[1], "--interop") == 0) return emitInterop();
  testPrimitives();
  testHandshake();
  testFraming();
  testGrants();
  testInputEvents();
  testTargetPolicy();
  testWorkerMessages();
  testSecureAttention();
  testLockScreen();
  std::printf("%d checks, %d failed\n", checks, failures);
  return failures == 0 ? 0 : 1;
}
