/* Compile with the same PipeWire flags as linux-portal-media.c. */
#define main portal_media_main
#include "linux-portal-media.c"
#undef main

#include <assert.h>

int main(void) {
  struct capture state = {0};
  assert(oldest_ready_slot(&state) == -1);
  state.slots[0].state = SLOT_WRITING;
  state.slots[0].sequence = 1;
  state.slots[1].state = SLOT_READY;
  state.slots[1].sequence = 2;
  assert(oldest_ready_slot(&state) == 1);
  state.slots[0].state = SLOT_FREE;
  state.slots[0].state = SLOT_READY;
  state.slots[0].sequence = 3;
  /* A refilled slot must not overtake an older queued frame. */
  assert(oldest_ready_slot(&state) == 1);
  state.slots[1].state = SLOT_FREE;
  assert(oldest_ready_slot(&state) == 0);
  return 0;
}
