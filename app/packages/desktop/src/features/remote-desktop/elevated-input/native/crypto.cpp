#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include "crypto.h"
#include <windows.h>
#include <bcrypt.h>
#include <algorithm>
#include <cstring>
#pragma comment(lib, "bcrypt.lib")

#ifndef NT_SUCCESS
#define NT_SUCCESS(status) (((NTSTATUS)(status)) >= 0)
#endif

namespace amble::elevated {

namespace {

struct Alg {
  BCRYPT_ALG_HANDLE h = nullptr;
  Alg(LPCWSTR id, ULONG flags = 0) {
    if (!NT_SUCCESS(BCryptOpenAlgorithmProvider(&h, id, nullptr, flags))) h = nullptr;
  }
  ~Alg() { if (h) BCryptCloseAlgorithmProvider(h, 0); }
  Alg(const Alg&) = delete;
  Alg& operator=(const Alg&) = delete;
};
struct Key {
  BCRYPT_KEY_HANDLE h = nullptr;
  ~Key() { if (h) BCryptDestroyKey(h); }
};
struct Secret {
  BCRYPT_SECRET_HANDLE h = nullptr;
  ~Secret() { if (h) BCryptDestroySecret(h); }
};

Bytes concat(std::initializer_list<const Bytes*> parts) {
  Bytes out;
  for (const Bytes* p : parts) out.insert(out.end(), p->begin(), p->end());
  return out;
}

// BCRYPT_ECCKEY_BLOB header, then X || Y [|| d], each 32 bytes.
Bytes eccBlob(ULONG magic, const Bytes& point, const Bytes* scalar) {
  Bytes blob(sizeof(BCRYPT_ECCKEY_BLOB));
  BCRYPT_ECCKEY_BLOB header = {magic, 32};
  std::memcpy(blob.data(), &header, sizeof(header));
  blob.insert(blob.end(), point.begin() + 1, point.end());
  if (scalar) blob.insert(blob.end(), scalar->begin(), scalar->end());
  return blob;
}

bool importPublic(BCRYPT_ALG_HANDLE alg, ULONG magic, const Bytes& point, Key& key) {
  if (point.size() != kPoint || point[0] != 4) return false;
  const Bytes blob = eccBlob(magic, point, nullptr);
  // CNG rejects a point that is not on the curve at import.
  return NT_SUCCESS(BCryptImportKeyPair(alg, nullptr, BCRYPT_ECCPUBLIC_BLOB, &key.h,
                                        const_cast<PUCHAR>(blob.data()),
                                        static_cast<ULONG>(blob.size()), 0));
}

bool importPrivate(BCRYPT_ALG_HANDLE alg, ULONG magic, const KeyPair& pair, Key& key) {
  if (pair.pub.size() != kPoint || pair.pub[0] != 4 || pair.priv.size() != kScalar) return false;
  Bytes blob = eccBlob(magic, pair.pub, &pair.priv);
  const bool ok = NT_SUCCESS(BCryptImportKeyPair(alg, nullptr, BCRYPT_ECCPRIVATE_BLOB, &key.h,
                                                 blob.data(), static_cast<ULONG>(blob.size()), 0));
  SecureZeroMemory(blob.data(), blob.size());
  return ok;
}

bool hmac(const Bytes& key, const Bytes& data, Bytes& out) {
  Alg alg(BCRYPT_SHA256_ALGORITHM, BCRYPT_ALG_HANDLE_HMAC_FLAG);
  if (!alg.h) return false;
  out.assign(32, 0);
  static const uint8_t zero = 0;
  return NT_SUCCESS(BCryptHash(alg.h, key.empty() ? const_cast<PUCHAR>(&zero) : const_cast<PUCHAR>(key.data()),
                               static_cast<ULONG>(key.size()),
                               data.empty() ? const_cast<PUCHAR>(&zero) : const_cast<PUCHAR>(data.data()),
                               static_cast<ULONG>(data.size()), out.data(), 32));
}

const char kLabel[] = "amble-elevated-input-v1";
const char kCodeAlphabet[] = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

}  // namespace

KeyPair::~KeyPair() { wipe(priv); }

void wipe(Bytes& bytes) {
  if (!bytes.empty()) SecureZeroMemory(bytes.data(), bytes.size());
}

bool randomBytes(uint8_t* out, size_t n) {
  return NT_SUCCESS(BCryptGenRandom(nullptr, out, static_cast<ULONG>(n), BCRYPT_USE_SYSTEM_PREFERRED_RNG));
}

bool generateKeyPair(KeyPair& out) {
  Alg alg(BCRYPT_ECDSA_P256_ALGORITHM);
  if (!alg.h) return false;
  Key key;
  if (!NT_SUCCESS(BCryptGenerateKeyPair(alg.h, &key.h, 256, 0)) ||
      !NT_SUCCESS(BCryptFinalizeKeyPair(key.h, 0))) return false;
  ULONG size = 0;
  if (!NT_SUCCESS(BCryptExportKey(key.h, nullptr, BCRYPT_ECCPRIVATE_BLOB, nullptr, 0, &size, 0)) ||
      size != sizeof(BCRYPT_ECCKEY_BLOB) + 96) return false;
  Bytes blob(size);
  if (!NT_SUCCESS(BCryptExportKey(key.h, nullptr, BCRYPT_ECCPRIVATE_BLOB, blob.data(), size, &size, 0)))
    return false;
  const uint8_t* body = blob.data() + sizeof(BCRYPT_ECCKEY_BLOB);
  out.pub.assign(1, 4);
  out.pub.insert(out.pub.end(), body, body + 64);
  out.priv.assign(body + 64, body + 96);
  SecureZeroMemory(blob.data(), blob.size());
  return true;
}

bool validPoint(const Bytes& point) {
  Alg alg(BCRYPT_ECDH_P256_ALGORITHM);
  Key key;
  return alg.h && importPublic(alg.h, BCRYPT_ECDH_PUBLIC_P256_MAGIC, point, key);
}

bool publicFromScalar(const Bytes& scalar, Bytes& pub) {
  if (scalar.size() != kScalar) return false;
  // CNG derives the public half on import only when it is given, so a scalar alone is
  // expanded by importing with a zero point and reading back the finalized key.
  Alg alg(BCRYPT_ECDSA_P256_ALGORITHM);
  if (!alg.h) return false;
  Bytes blob(sizeof(BCRYPT_ECCKEY_BLOB));
  BCRYPT_ECCKEY_BLOB header = {BCRYPT_ECDSA_PRIVATE_P256_MAGIC, 32};
  std::memcpy(blob.data(), &header, sizeof(header));
  blob.insert(blob.end(), 64, 0);
  blob.insert(blob.end(), scalar.begin(), scalar.end());
  Key key;
  if (!NT_SUCCESS(BCryptImportKeyPair(alg.h, nullptr, BCRYPT_ECCPRIVATE_BLOB, &key.h, blob.data(),
                                      static_cast<ULONG>(blob.size()), 0))) {
    SecureZeroMemory(blob.data(), blob.size());
    return false;
  }
  SecureZeroMemory(blob.data(), blob.size());
  ULONG size = 0;
  if (!NT_SUCCESS(BCryptExportKey(key.h, nullptr, BCRYPT_ECCPRIVATE_BLOB, nullptr, 0, &size, 0)) ||
      size != sizeof(BCRYPT_ECCKEY_BLOB) + 96) return false;
  Bytes out(size);
  if (!NT_SUCCESS(BCryptExportKey(key.h, nullptr, BCRYPT_ECCPRIVATE_BLOB, out.data(), size, &size, 0)))
    return false;
  pub.assign(1, 4);
  pub.insert(pub.end(), out.begin() + sizeof(BCRYPT_ECCKEY_BLOB),
             out.begin() + sizeof(BCRYPT_ECCKEY_BLOB) + 64);
  SecureZeroMemory(out.data(), out.size());
  return true;
}

Bytes sha256(const Bytes& data) {
  Alg alg(BCRYPT_SHA256_ALGORITHM);
  Bytes out(32, 0);
  static const uint8_t zero = 0;
  if (!alg.h || !NT_SUCCESS(BCryptHash(alg.h, nullptr, 0,
                                       data.empty() ? const_cast<PUCHAR>(&zero) : const_cast<PUCHAR>(data.data()),
                                       static_cast<ULONG>(data.size()), out.data(), 32)))
    return {};
  return out;
}

Bytes sessionTranscript(const char* signer, const Bytes& deviceKey, const Bytes& serviceKey,
                        const Bytes& deviceEph, const Bytes& serviceEph, const Bytes& challenge) {
  if (!signer || (std::strcmp(signer, "device") != 0 && std::strcmp(signer, "service") != 0)) return {};
  for (const Bytes* p : {&deviceKey, &serviceKey, &deviceEph, &serviceEph}) {
    if (p->size() != kPoint || (*p)[0] != 4) return {};
  }
  if (challenge.size() != kChallenge) return {};
  std::string domain = std::string(kLabel) + '\0' + signer + '\0';
  Bytes out(domain.begin(), domain.end());
  const Bytes tail = concat({&deviceKey, &serviceKey, &deviceEph, &serviceEph, &challenge});
  out.insert(out.end(), tail.begin(), tail.end());
  return out;
}

bool sign(const KeyPair& identity, const Bytes& message, Bytes& signature) {
  Alg alg(BCRYPT_ECDSA_P256_ALGORITHM);
  if (!alg.h) return false;
  Key key;
  if (!importPrivate(alg.h, BCRYPT_ECDSA_PRIVATE_P256_MAGIC, identity, key)) return false;
  const Bytes digest = sha256(message);
  if (digest.size() != 32) return false;
  signature.assign(kSignature, 0);
  ULONG written = 0;
  if (!NT_SUCCESS(BCryptSignHash(key.h, nullptr, const_cast<PUCHAR>(digest.data()), 32,
                                 signature.data(), kSignature, &written, 0)) || written != kSignature) {
    signature.clear();
    return false;
  }
  return true;
}

bool verify(const Bytes& publicPoint, const Bytes& message, const Bytes& signature) {
  if (signature.size() != kSignature) return false;
  Alg alg(BCRYPT_ECDSA_P256_ALGORITHM);
  if (!alg.h) return false;
  Key key;
  if (!importPublic(alg.h, BCRYPT_ECDSA_PUBLIC_P256_MAGIC, publicPoint, key)) return false;
  const Bytes digest = sha256(message);
  if (digest.size() != 32) return false;
  return NT_SUCCESS(BCryptVerifySignature(key.h, nullptr, const_cast<PUCHAR>(digest.data()), 32,
                                          const_cast<PUCHAR>(signature.data()), kSignature, 0));
}

bool hkdfSha256(const Bytes& salt, const Bytes& ikm, const Bytes& info, size_t length, Bytes& out) {
  if (length == 0 || length > 32) return false;  // one block is all the session needs
  Bytes prk;
  if (!hmac(salt, ikm, prk)) return false;
  Bytes input = info;
  input.push_back(1);
  Bytes block;
  const bool ok = hmac(prk, input, block);
  wipe(prk);
  if (!ok) return false;
  out.assign(block.begin(), block.begin() + length);
  wipe(block);
  return true;
}

bool deriveSessionKey(const KeyPair& ownEphemeral, const Bytes& peerEphemeral,
                      const Bytes& deviceEph, const Bytes& serviceEph, const Bytes& challenge,
                      Bytes& key) {
  if (deviceEph.size() != kPoint || serviceEph.size() != kPoint || challenge.size() != kChallenge)
    return false;
  Alg alg(BCRYPT_ECDH_P256_ALGORITHM);
  if (!alg.h) return false;
  Key own, peer;
  if (!importPrivate(alg.h, BCRYPT_ECDH_PRIVATE_P256_MAGIC, ownEphemeral, own) ||
      !importPublic(alg.h, BCRYPT_ECDH_PUBLIC_P256_MAGIC, peerEphemeral, peer)) return false;
  Secret secret;
  if (!NT_SUCCESS(BCryptSecretAgreement(own.h, peer.h, &secret.h, 0))) return false;
  Bytes raw(32, 0);
  ULONG written = 0;
  if (!NT_SUCCESS(BCryptDeriveKey(secret.h, BCRYPT_KDF_RAW_SECRET, nullptr, raw.data(), 32, &written, 0)) ||
      written != 32) {
    wipe(raw);
    return false;
  }
  // CNG hands back the raw shared secret little-endian; WebCrypto uses big-endian.
  std::reverse(raw.begin(), raw.end());
  const std::string label = std::string(kLabel) + '\0' + "key" + '\0';
  Bytes info(label.begin(), label.end());
  info.insert(info.end(), deviceEph.begin(), deviceEph.end());
  info.insert(info.end(), serviceEph.begin(), serviceEph.end());
  const bool ok = hkdfSha256(challenge, raw, info, kSessionKey, key);
  wipe(raw);
  return ok;
}

Bytes inputNonce(Direction direction, uint64_t counter) {
  Bytes nonce(kNonce, 0);
  auto put = [&](size_t at, uint32_t v) {
    nonce[at] = static_cast<uint8_t>(v >> 24);
    nonce[at + 1] = static_cast<uint8_t>(v >> 16);
    nonce[at + 2] = static_cast<uint8_t>(v >> 8);
    nonce[at + 3] = static_cast<uint8_t>(v);
  };
  put(0, static_cast<uint32_t>(direction));
  put(4, static_cast<uint32_t>(counter >> 32));
  put(8, static_cast<uint32_t>(counter & 0xffffffffULL));
  return nonce;
}

std::string inputAssociatedData(Direction direction, uint64_t counter) {
  return std::string(direction == Direction::ToService ? "to-service" : "to-device") + ":" +
         std::to_string(counter);
}

namespace {
bool gcm(bool encrypt, const Bytes& key, Direction direction, uint64_t counter, const uint8_t* in,
         size_t inSize, Bytes& out, Bytes& tag) {
  if (key.size() != kSessionKey || counter == 0 || counter > kMaxCounter) return false;
  Alg alg(BCRYPT_AES_ALGORITHM);
  if (!alg.h || !NT_SUCCESS(BCryptSetProperty(alg.h, BCRYPT_CHAINING_MODE,
                                              reinterpret_cast<PUCHAR>(const_cast<wchar_t*>(BCRYPT_CHAIN_MODE_GCM)),
                                              sizeof(BCRYPT_CHAIN_MODE_GCM), 0))) return false;
  Key k;
  if (!NT_SUCCESS(BCryptGenerateSymmetricKey(alg.h, &k.h, nullptr, 0, const_cast<PUCHAR>(key.data()),
                                             static_cast<ULONG>(key.size()), 0))) return false;
  Bytes nonce = inputNonce(direction, counter);
  const std::string aad = inputAssociatedData(direction, counter);
  BCRYPT_AUTHENTICATED_CIPHER_MODE_INFO info;
  BCRYPT_INIT_AUTH_MODE_INFO(info);
  info.pbNonce = nonce.data();
  info.cbNonce = static_cast<ULONG>(nonce.size());
  info.pbAuthData = reinterpret_cast<PUCHAR>(const_cast<char*>(aad.data()));
  info.cbAuthData = static_cast<ULONG>(aad.size());
  if (encrypt) tag.resize(kTag);
  if (tag.size() != kTag) return false;
  info.pbTag = tag.data();
  info.cbTag = kTag;
  static uint8_t dummy = 0;
  out.assign(inSize, 0);
  ULONG done = 0;
  const NTSTATUS status = encrypt
    ? BCryptEncrypt(k.h, inSize ? const_cast<PUCHAR>(in) : &dummy, static_cast<ULONG>(inSize), &info,
                    nullptr, 0, inSize ? out.data() : &dummy, static_cast<ULONG>(inSize), &done, 0)
    : BCryptDecrypt(k.h, inSize ? const_cast<PUCHAR>(in) : &dummy, static_cast<ULONG>(inSize), &info,
                    nullptr, 0, inSize ? out.data() : &dummy, static_cast<ULONG>(inSize), &done, 0);
  return NT_SUCCESS(status) && done == inSize;
}
}  // namespace

bool seal(const Bytes& key, Direction direction, uint64_t counter, const Bytes& plaintext,
          Bytes& sealed) {
  if (plaintext.size() > kMaxPlaintext) return false;
  Bytes cipher, tag;
  if (!gcm(true, key, direction, counter, plaintext.data(), plaintext.size(), cipher, tag)) return false;
  sealed = cipher;
  sealed.insert(sealed.end(), tag.begin(), tag.end());
  return true;
}

bool open(const Bytes& key, Direction direction, uint64_t counter, const Bytes& sealed,
          Bytes& plaintext) {
  plaintext.clear();
  if (sealed.size() < kTag || sealed.size() > kMaxPlaintext + kTag) return false;
  const size_t cipherSize = sealed.size() - kTag;
  Bytes tag(sealed.end() - kTag, sealed.end());
  Bytes out;
  if (!gcm(false, key, direction, counter, sealed.data(), cipherSize, out, tag)) {
    wipe(out);
    return false;
  }
  plaintext = out;
  return true;
}

std::string enrollmentCodeFromDigest(const Bytes& digest) {
  if (digest.size() != 32) return {};
  std::string code;
  for (int i = 0; i < 12; ++i) {
    const int bit = i * 5;
    const int byte = bit / 8;
    const int shift = bit % 8;
    // 5 bits starting `bit` from the top, spanning at most two bytes.
    const unsigned window = (digest[byte] << 8) | (byte + 1 < 32 ? digest[byte + 1] : 0);
    code += kCodeAlphabet[(window >> (11 - shift)) & 31];
    if (i % 4 == 3 && i != 11) code += '-';
  }
  return code;
}

std::string enrollmentCode(const Bytes& deviceKey, const Bytes& serviceKey) {
  return enrollmentCodeFromDigest(sha256(concat({&deviceKey, &serviceKey})));
}

std::string toHex(const Bytes& bytes) {
  static const char digits[] = "0123456789abcdef";
  std::string out;
  for (uint8_t b : bytes) {
    out += digits[b >> 4];
    out += digits[b & 15];
  }
  return out;
}

bool fromHex(const std::string& text, Bytes& out) {
  out.clear();
  if (text.size() % 2) return false;
  auto nibble = [](char c) -> int {
    if (c >= '0' && c <= '9') return c - '0';
    if (c >= 'a' && c <= 'f') return c - 'a' + 10;
    if (c >= 'A' && c <= 'F') return c - 'A' + 10;
    return -1;
  };
  for (size_t i = 0; i < text.size(); i += 2) {
    const int hi = nibble(text[i]), lo = nibble(text[i + 1]);
    if (hi < 0 || lo < 0) { out.clear(); return false; }
    out.push_back(static_cast<uint8_t>(hi << 4 | lo));
  }
  return true;
}

}  // namespace amble::elevated
