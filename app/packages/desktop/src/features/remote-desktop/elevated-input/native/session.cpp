#include "session.h"

namespace amble::elevated {

Session::~Session() {
  wipe(sessionKey_);
  if (holdsSlot_ && env_.releaseSlot) env_.releaseSlot();
}

uint32_t Session::nextLimit() const {
  switch (state_) {
    case State::AwaitHello: return 1 + static_cast<uint32_t>(kHelloDeviceSize);
    case State::AwaitProof: return 1 + static_cast<uint32_t>(kSignature);
    case State::Ready: return 1 + static_cast<uint32_t>(kSealedHeader + kMaxPlaintext + kTag);
    case State::Closed: break;
  }
  return 1;
}

bool Session::lookup(Level& level, uint8_t& caps) const {
  caps = 0;
  if (env_.lookupGrantCaps) {
    if (!env_.lookupGrantCaps(deviceKey_, level, caps)) return false;
  } else if (!env_.lookupGrant || !env_.lookupGrant(deviceKey_, level)) {
    return false;
  }
  caps = effectiveCaps(level, caps);
  return true;
}

bool Session::sealToDevice(const Bytes& plaintext, Bytes& frame) {
  if (state_ != State::Ready || plaintext.empty() || plaintext.size() > kMaxPlaintext || sentCounter_ >= kMaxCounter)
    return false;
  const uint64_t counter = sentCounter_ + 1;
  Bytes sealed;
  if (!seal(sessionKey_, Direction::ToDevice, counter, plaintext, sealed)) return false;
  sentCounter_ = counter;
  Bytes body;
  for (int shift = 56; shift >= 0; shift -= 8) body.push_back(static_cast<uint8_t>(counter >> shift));
  body.insert(body.end(), sealed.begin(), sealed.end());
  frame = encodeFrame(kSealedInput, body);
  return true;
}

Session::Result Session::refuse(RefusalCode code) {
  Result r;
  r.replies.push_back(encodeFrame(kRefused, Bytes{static_cast<uint8_t>(code)}));
  r.close = true;
  state_ = State::Closed;
  wipe(sessionKey_);
  return r;
}

Session::Result Session::closeSilently() {
  Result r;
  r.close = true;
  state_ = State::Closed;
  wipe(sessionKey_);
  return r;
}

Session::Result Session::onFrame(uint8_t type, const Bytes& payload) {
  switch (state_) {
    case State::AwaitHello: {
      if (type != kHelloDevice || payload.size() != kHelloDeviceSize) return refuse(kMalformed);
      deviceKey_.assign(payload.begin(), payload.begin() + kPoint);
      deviceEph_.assign(payload.begin() + kPoint, payload.end());
      if (!validPoint(deviceKey_) || !validPoint(deviceEph_)) return refuse(kMalformed);
      if (env_.noteRequest) env_.noteRequest(deviceKey_);
      Level level = Level::Standard;
      uint8_t helloCaps = 0;
      if (!lookup(level, helloCaps)) {
        // Recorded above. Reveal only the public identity key, so the device can show the
        // enrollment code; nothing is signed or derived and the connection ends.
        Result r;
        r.replies.push_back(encodeFrame(kEnrollPending, env_.serviceKey));
        r.close = true;
        state_ = State::Closed;
        return r;
      }
      if (level == Level::Standard) return refuse(kNotGranted);
      if (!env_.makeEphemeral || !env_.makeEphemeral(serviceEphemeral_) ||
          !env_.makeChallenge || !env_.makeChallenge(challenge_) || challenge_.size() != kChallenge ||
          serviceEphemeral_.pub.size() != kPoint)
        return closeSilently();
      serviceEph_ = serviceEphemeral_.pub;
      const Bytes transcript = sessionTranscript("service", deviceKey_, env_.serviceKey, deviceEph_,
                                                 serviceEph_, challenge_);
      Bytes signature;
      if (transcript.empty() || !env_.signAsService || !env_.signAsService(transcript, signature) ||
          signature.size() != kSignature)
        return closeSilently();
      Bytes body = env_.serviceKey;
      body.insert(body.end(), serviceEph_.begin(), serviceEph_.end());
      body.insert(body.end(), challenge_.begin(), challenge_.end());
      body.insert(body.end(), signature.begin(), signature.end());
      Result r;
      r.replies.push_back(encodeFrame(kHelloService, body));
      state_ = State::AwaitProof;
      return r;
    }
    case State::AwaitProof: {
      if (type != kDeviceProof || payload.size() != kSignature) return refuse(kMalformed);
      const Bytes transcript = sessionTranscript("device", deviceKey_, env_.serviceKey, deviceEph_,
                                                 serviceEph_, challenge_);
      // The signature is checked against the granted key before any key is derived.
      if (transcript.empty() || !verify(deviceKey_, transcript, payload)) return refuse(kBadSignature);
      Level level = Level::Standard;
      uint8_t caps = 0;
      if (!lookup(level, caps) || level == Level::Standard) return refuse(kNotGranted);
      if (!env_.claimSlot || !env_.claimSlot()) return refuse(kBusy);
      holdsSlot_ = true;
      if (!deriveSessionKey(serviceEphemeral_, deviceEph_, deviceEph_, serviceEph_, challenge_, sessionKey_))
        return closeSilently();
      wipe(serviceEphemeral_.priv);
      level_ = level;
      state_ = State::Ready;
      Result r;
      // The capabilities byte is sent only when something is granted, so a device without
      // any sees exactly the READY it always did.
      Bytes ready{static_cast<uint8_t>(level)};
      if (caps != 0) ready.push_back(caps);
      r.replies.push_back(encodeFrame(kReady, ready));
      r.level = level;
      r.caps = caps;
      return r;
    }
    case State::Ready: {
      if (type != kSealedInput || payload.size() < kSealedHeader + kTag + 1 ||
          payload.size() > kSealedHeader + kMaxPlaintext + kTag)
        return refuse(kMalformed);
      uint64_t counter = 0;
      for (size_t i = 0; i < kSealedHeader; ++i) counter = (counter << 8) | payload[i];
      // Strictly increasing, nonzero, within the range the reference implementation accepts.
      if (counter == 0 || counter > kMaxCounter || counter <= lastCounter_) return closeSilently();
      // The saved level is read again for every frame: lowering takes effect at once.
      Level level = Level::Standard;
      uint8_t caps = 0;
      if (!lookup(level, caps) || level == Level::Standard) return refuse(kNotGranted);
      Bytes plaintext;
      const Bytes sealed(payload.begin() + kSealedHeader, payload.end());
      if (!open(sessionKey_, Direction::ToService, counter, sealed, plaintext)) return closeSilently();
      lastCounter_ = counter;  // updated only after authentication succeeds
      level_ = level;
      Result r;
      r.hasInput = true;
      r.input = plaintext;
      r.level = level;
      r.caps = caps;
      return r;
    }
    case State::Closed:
      break;
  }
  return closeSilently();
}

}  // namespace amble::elevated
