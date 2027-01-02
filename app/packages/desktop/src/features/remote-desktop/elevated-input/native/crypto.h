// Amble elevated input service: session cryptography on Windows CNG.
// Byte-for-byte compatible with packages/protocol/src/desktop-elevated-crypto.ts
// and desktop-elevated-session.ts. Checked by test.cpp against vectors.h.
#pragma once
#include <cstddef>
#include <cstdint>
#include <string>
#include <vector>

namespace amble::elevated {

using Bytes = std::vector<uint8_t>;

constexpr size_t kPoint = 65;
constexpr size_t kScalar = 32;
constexpr size_t kChallenge = 32;
constexpr size_t kSignature = 64;
constexpr size_t kSessionKey = 32;
constexpr size_t kNonce = 12;
constexpr size_t kTag = 16;
constexpr size_t kMaxPlaintext = 4096;
// The largest counter the TypeScript reference accepts (Number.MAX_SAFE_INTEGER).
constexpr uint64_t kMaxCounter = 9007199254740991ULL;

enum class Direction : uint32_t { ToService = 1, ToDevice = 2 };

// A P-256 key: `pub` is the 65-byte uncompressed point, `priv` the 32-byte scalar.
struct KeyPair {
  Bytes pub;
  Bytes priv;
  ~KeyPair();
  KeyPair() = default;
  KeyPair(const KeyPair&) = default;
  KeyPair& operator=(const KeyPair&) = default;
};

// Fills `out` with random bytes from the system generator.
bool randomBytes(uint8_t* out, size_t n);
void wipe(Bytes& bytes);

// New P-256 key pair. A key pair may serve both ECDSA and ECDH.
bool generateKeyPair(KeyPair& out);
// Size, 0x04 prefix and curve membership. Nothing else is trusted as a point.
bool validPoint(const Bytes& point);
// Public point for a scalar (used to load a stored identity).
bool publicFromScalar(const Bytes& scalar, Bytes& pub);

Bytes sha256(const Bytes& data);

// Transcript bytes as elevatedSessionTranscript(); empty when a field has the wrong size.
Bytes sessionTranscript(const char* signer /* "device" | "service" */, const Bytes& deviceKey,
                        const Bytes& serviceKey, const Bytes& deviceEph, const Bytes& serviceEph,
                        const Bytes& challenge);

// ECDSA P-256 / SHA-256, raw r||s (64 bytes).
bool sign(const KeyPair& identity, const Bytes& message, Bytes& signature);
bool verify(const Bytes& publicPoint, const Bytes& message, const Bytes& signature);

// ECDH of the ephemerals, then HKDF-SHA-256 (salt = challenge, info = label || deviceEph || serviceEph).
bool deriveSessionKey(const KeyPair& ownEphemeral, const Bytes& peerEphemeral,
                      const Bytes& deviceEph, const Bytes& serviceEph, const Bytes& challenge,
                      Bytes& key);

// Raw HKDF-SHA-256 (exposed for the tests).
bool hkdfSha256(const Bytes& salt, const Bytes& ikm, const Bytes& info, size_t length, Bytes& out);

// 12-byte nonce: u32BE(direction), u32BE(counter >> 32), u32BE(counter & 0xffffffff).
Bytes inputNonce(Direction direction, uint64_t counter);
// ASCII "<direction>:<counter>".
std::string inputAssociatedData(Direction direction, uint64_t counter);

// AES-256-GCM. The result is ciphertext || 16-byte tag.
bool seal(const Bytes& key, Direction direction, uint64_t counter, const Bytes& plaintext,
          Bytes& sealed);
// False for a bad counter, an oversized frame or any authentication failure.
bool open(const Bytes& key, Direction direction, uint64_t counter, const Bytes& sealed,
          Bytes& plaintext);

// First 120 bits of the digest as six XXXX groups (alphabet 0-9 A-Z minus I L O U).
std::string enrollmentCodeFromDigest(const Bytes& digest);
std::string enrollmentCode(const Bytes& deviceKey, const Bytes& serviceKey);

std::string toHex(const Bytes& bytes);
bool fromHex(const std::string& text, Bytes& out);

}  // namespace amble::elevated
