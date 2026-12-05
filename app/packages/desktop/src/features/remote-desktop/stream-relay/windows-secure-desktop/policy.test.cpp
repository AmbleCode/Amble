#include "policy.h"
#include "caller-policy.h"
#include <cassert>
#include <fstream>
#include <iterator>
#include <vector>
using namespace ambleOwnerDesktop;
int main(int argc, char** argv) {
  Hello hello{{'L','W','I','1'}, -1280, 0, 1280, 720, 1, 30, 3840, 2160, 0};
  assert(validHello(hello)); hello.control = 2; assert(!validHello(hello));
  hello.control = 1; hello.width = 0xffffffff; assert(!validHello(hello));
  Command key{{'L','W','C','1'}, 1, 13, 0, 0, 5};
  assert(validCommand(key, true, true, true, 5, 0));
  assert(!validCommand(key, false, true, true, 5, 0));
  assert(!validCommand(key, true, false, true, 5, 0));
  assert(!validCommand(key, true, true, false, 5, 0));
  assert(!validCommand(key, true, true, true, 5, 501));
  assert(!validCommand(key, true, true, true, 14, 0));
  key.kind = 2; key.a = 16385; assert(!validCommand(key, true, true, true, 5, 0));
  key.kind = 100; assert(!validCommand(key, true, true, true, 5, 0));
  unsigned char wire[] = {1, 8, '0', '1', '0', '0', '1', '1', '0', '0'};
  assert(hardenedCallerWire(wire, sizeof(wire)));
  assert(!hardenedCallerWire(wire, 9));
  for (const int index : {2, 4, 5, 9}) {
    wire[index] = '1'; assert(!hardenedCallerWire(wire, sizeof(wire))); wire[index] = '0';
    wire[index] = 'r'; assert(!hardenedCallerWire(wire, sizeof(wire))); wire[index] = '0';
  }
  wire[6] = '0'; assert(!hardenedCallerWire(wire, sizeof(wire))); wire[6] = '1';
  wire[7] = '0'; assert(!hardenedCallerWire(wire, sizeof(wire))); wire[7] = '1';
  wire[0] = 2; assert(!hardenedCallerWire(wire, sizeof(wire))); wire[0] = 1;
  wire[1] = 33; assert(!hardenedCallerWire(wire, sizeof(wire))); wire[1] = 8;
  const char sentinel[] = "dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX";
  std::vector<unsigned char> image(sentinel, sentinel + sizeof(sentinel) - 1);
  image.insert(image.end(), wire, wire + sizeof(wire));
  assert(hardenedCallerBytes(image.data(), image.size()));
  image.push_back(0);
  image.insert(image.end(), sentinel, sentinel + sizeof(sentinel) - 1);
  assert(!hardenedCallerBytes(image.data(), image.size()));
  assert(!hardenedCallerBytes(nullptr, 0));
  // Frames need the proof before the secure desktop; default deny.
  assert(framesAllowed(false, false));
  assert(!framesAllowed(false, true));
  assert(framesAllowed(true, true));
  // The worker's only secure-pixel path is this gate; a no-proof client gets
  // no pixel write and no secure status header.
  int securePixels = 0;
  auto emitSecureFrame = [&](bool proof, bool secure) {
    if (!framesAllowed(proof, secure)) return;
    if (secure) ++securePixels;
  };
  emitSecureFrame(false, true);
  assert(securePixels == 0);
  emitSecureFrame(true, true);
  assert(securePixels == 1);
  // Owner secure-desktop enrollment policy.
  assert(enrollmentControlAllowed(true, EnrollmentPresence::PerUseBiometric, true));
  assert(!enrollmentControlAllowed(true, EnrollmentPresence::None, true));
  assert(!enrollmentControlAllowed(true, EnrollmentPresence::PerUseBiometric, false));
  assert(!enrollmentControlAllowed(false, EnrollmentPresence::PerUseBiometric, true));
  assert(validEnrollmentAlgorithm(EnrollmentAlgorithm::P256, 88));
  assert(!validEnrollmentAlgorithm(EnrollmentAlgorithm::P256, 44));
  assert(validEnrollmentAlgorithm(EnrollmentAlgorithm::RsaPss2048, 400));
  const char keyId[] = "0f7c8d3a-5b2e-4c19-9a83-2e6f1d4b7c50";
  assert(validEnrollmentKeyId(keyId, sizeof(keyId) - 1));
  const char upperId[] = "0F7C8D3A-5B2E-4C19-9A83-2E6F1D4B7C50";
  assert(!validEnrollmentKeyId(upperId, sizeof(upperId) - 1));
  const char shortId[] = "0f7c8d3a-5b2e-4c19-9a83";
  assert(!validEnrollmentKeyId(shortId, sizeof(shortId) - 1));
  assert(!validEnrollmentKeyId("0f7c8d3a/5b2e-4c19-9a83-2e6f1d4b7c50", 36));
  // 65-byte uncompressed P-256 point: 0x04 followed by 64 bytes of 0x07.
  const char p256Key[] =
    "BAcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwc=";
  assert(validEnrollmentP256PublicKey(p256Key, sizeof(p256Key) - 1));
  assert(!validEnrollmentP256PublicKey(p256Key, sizeof(p256Key) - 2));
  const AclEntry protectedAcl[] = {
    {AclAceType::Allow, true, false, true, false},
    {AclAceType::Allow, false, true, true, false}};
  assert(validEnrollmentAcl("S-1-5-18", true, true, protectedAcl, 2));
  assert(!validEnrollmentAcl("S-1-5-21-1", true, true, protectedAcl, 2));
  assert(!validEnrollmentAcl("S-1-5-18", false, true, protectedAcl, 2));
  assert(!validEnrollmentAcl("S-1-5-18", true, false, protectedAcl, 2));
  const AclEntry denyAcl[] = {
    {AclAceType::Allow, true, false, true, false},
    {AclAceType::Deny, false, true, true, false}};
  assert(!validEnrollmentAcl("S-1-5-32-544", true, true, denyAcl, 2));
  const AclEntry userAcl[] = {
    {AclAceType::Allow, true, false, true, false},
    {AclAceType::Allow, false, true, true, false},
    {AclAceType::Allow, false, false, true, false}};
  assert(!validEnrollmentAcl("S-1-5-18", true, true, userAcl, 3));
  const AclEntry inheritOnly[] = {
    {AclAceType::Allow, true, false, true, true},
    {AclAceType::Allow, false, true, true, false}};
  assert(!validEnrollmentAcl("S-1-5-18", true, true, inheritOnly, 2));
  assert(!validEnrollmentAcl("S-1-5-18", true, true, nullptr, 0));
  if (argc == 2) {
    std::ifstream runtime(argv[1], std::ios::binary);
    assert(runtime.good());
    std::vector<unsigned char> bytes((std::istreambuf_iterator<char>(runtime)), {});
    assert(!bytes.empty() && !hardenedCallerBytes(bytes.data(), bytes.size()));
  }
  return 0;
}
