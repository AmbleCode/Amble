#define main portal_eis_main
#include "linux-portal-eis.c"
#undef main

#include <assert.h>
#include <math.h>

int main(void) {
  struct sender sender = {0};
  assert(next_emulation_sequence(&sender) == 1);
  assert(next_emulation_sequence(&sender) == 2);
  sender.emulation_sequence = UINT32_MAX;
  assert(next_emulation_sequence(&sender) == 1);
  struct input_command command;
  uint8_t raw[INPUT_BYTES] = { 'L', 'E', 'I', '1', INPUT_MOVE, 0, 0, 0, 0, 0, 0, 64 };
  assert(decode_input(raw, &command));
  assert(command.x == 0 && command.y == 16384);
  assert(region_coordinate(40, 1920, command.x) == 40.0);
  assert(region_coordinate(40, 1920, command.y) == 1959.0);
  raw[0] = 'X';
  assert(!decode_input(raw, &command));
  raw[0] = 'L';
  raw[4] = INPUT_DOWN;
  raw[5] = 3;
  assert(!decode_input(raw, &command));
  raw[5] = 0;
  raw[10] = 1;
  raw[11] = 64;
  assert(!decode_input(raw, &command));
  return 0;
}
