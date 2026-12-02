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
  if (argc == 2) {
    std::ifstream runtime(argv[1], std::ios::binary);
    assert(runtime.good());
    std::vector<unsigned char> bytes((std::istreambuf_iterator<char>(runtime)), {});
    assert(!bytes.empty() && !hardenedCallerBytes(bytes.data(), bytes.size()));
  }
  return 0;
}
