// One pipe connection's handshake and sealed-input state machine. It performs no I/O and
// reads no files: everything it needs comes through `Env`, so the same code runs in the
// service and in the tests. Order is fixed:
//   HELLO_DEVICE -> grant lookup -> HELLO_SERVICE -> DEVICE_PROOF verified against the
//   granted key -> only then is a session key derived -> READY -> SEALED_INPUT.
#pragma once
#include <functional>
#include "crypto.h"
#include "grants.h"
#include "wire.h"

namespace amble::elevated {

struct SessionEnv {
  Bytes serviceKey;  // 65-byte identity public point
  // Signs a transcript with the service identity key (raw r||s).
  std::function<bool(const Bytes& transcript, Bytes& signature)> signAsService;
  // The device's CURRENT saved level; false when the key is not in the grant list.
  std::function<bool(const Bytes& deviceKey, Level& level)> lookupGrant;
  // Optional: the device's CURRENT level and capabilities in one read. When set it is used
  // instead of `lookupGrant`; capabilities never apply at standard.
  std::function<bool(const Bytes& deviceKey, Level& level, uint8_t& caps)> lookupGrantCaps;
  // Records a device that asked, so `--enroll` can offer it (known or unknown).
  std::function<void(const Bytes& deviceKey)> noteRequest;
  // Fresh ephemeral key and challenge. Replaceable in tests only.
  std::function<bool(KeyPair& ephemeral)> makeEphemeral;
  std::function<bool(Bytes& challenge)> makeChallenge;
  // At most one authenticated session at a time.
  std::function<bool()> claimSlot;
  std::function<void()> releaseSlot;
};

class Session {
 public:
  explicit Session(SessionEnv env) : env_(std::move(env)) {}
  ~Session();
  Session(const Session&) = delete;
  Session& operator=(const Session&) = delete;

  struct Result {
    std::vector<Bytes> replies;  // already framed
    bool close = false;          // end the connection (after sending the replies)
    bool hasInput = false;
    Bytes input;                 // authenticated plaintext, valid when hasInput
    Level level = Level::Standard;
    uint8_t caps = 0;            // the device's capabilities as read for this frame
  };

  // Largest frame length the next frame may declare. Used before any buffer is sized.
  uint32_t nextLimit() const;
  Result onFrame(uint8_t type, const Bytes& payload);
  // One sealed frame for the viewing device, already framed. False before READY. Counters
  // for this direction are separate, only go up, and use their own nonce space.
  bool sealToDevice(const Bytes& plaintext, Bytes& frame);

  // The device's level and capabilities as saved now; false unless READY and still granted.
  bool currentGrant(Level& level, uint8_t& caps) const {
    return state_ == State::Ready && lookup(level, caps);
  }

  bool ready() const { return state_ == State::Ready; }
  Level level() const { return level_; }

 private:
  enum class State { AwaitHello, AwaitProof, Ready, Closed };
  bool lookup(Level& level, uint8_t& caps) const;
  Result refuse(RefusalCode code);
  Result closeSilently();

  SessionEnv env_;
  State state_ = State::AwaitHello;
  Bytes deviceKey_, deviceEph_, serviceEph_, challenge_;
  KeyPair serviceEphemeral_;
  Bytes sessionKey_;
  uint64_t lastCounter_ = 0;
  uint64_t sentCounter_ = 0;
  Level level_ = Level::Standard;
  bool holdsSlot_ = false;
};

}  // namespace amble::elevated
