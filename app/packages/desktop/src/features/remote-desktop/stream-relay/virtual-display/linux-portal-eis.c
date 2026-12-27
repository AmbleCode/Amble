/* SPDX-License-Identifier: LicenseRef-PolyForm-Shield-1.0.0
 * One portal-owned EIS sender. The parent supplies the exact consented EIS FD
 * and mapping id; no global input socket or compositor shortcut is opened.
 */
#define _GNU_SOURCE
#include <errno.h>
#include <linux/input-event-codes.h>
#include <poll.h>
#include <signal.h>
#include <sys/prctl.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <libei.h>

#define INPUT_BYTES 12u
#define MAX_MAPPING_BYTES 256u

/* Fixed local binary command. Node validates the remote grant before writing.
 * x/y are normalized 0..16384; kind: move/down/up/key-down/key-up. */
enum { INPUT_MOVE = 1, INPUT_DOWN, INPUT_UP, INPUT_KEY_DOWN, INPUT_KEY_UP, INPUT_SCROLL };

struct input_command {
  uint8_t kind;
  uint8_t button;
  uint16_t code;
  uint16_t x;
  uint16_t y;
};

struct sender {
  struct ei *ei;
  struct ei_device *pointer;
  struct ei_device *keyboard;
  struct ei_seat *seat;
  struct ei_region *region;
  char mapping[MAX_MAPPING_BYTES + 1];
  int pointer_active;
  int keyboard_active;
  int scroll_available;
  uint32_t emulation_sequence;
  uint8_t held_buttons[3];
  uint8_t held_keys[KEY_MAX + 1];
};

static uint16_t little16(const uint8_t *bytes) {
  return (uint16_t)bytes[0] | (uint16_t)((uint16_t)bytes[1] << 8);
}

static int decode_input(const uint8_t raw[INPUT_BYTES], struct input_command *out) {
  if (memcmp(raw, "LEI1", 4)) return 0;
  out->kind = raw[4];
  out->button = raw[5];
  out->code = little16(raw + 6);
  out->x = little16(raw + 8);
  out->y = little16(raw + 10);
  if (out->kind < INPUT_MOVE || out->kind > INPUT_SCROLL) return 0;
  if (out->kind != INPUT_SCROLL && (out->x > 16384 || out->y > 16384)) return 0;
  if ((out->kind == INPUT_DOWN || out->kind == INPUT_UP) && out->button > 2) return 0;
  if ((out->kind == INPUT_KEY_DOWN || out->kind == INPUT_KEY_UP) &&
      (out->code == 0 || out->code > KEY_MAX)) return 0;
  return 1;
}

static double region_coordinate(uint32_t origin, uint32_t length, uint16_t normalized) {
  return (double)origin + (double)normalized * (double)(length - 1u) / 16384.0;
}

static uint32_t next_emulation_sequence(struct sender *state) {
  state->emulation_sequence++;
  if (state->emulation_sequence == 0) state->emulation_sequence++;
  return state->emulation_sequence;
}

static void release_device(struct sender *state, struct ei_device *device) {
  const int shared = state->pointer == device && state->keyboard == device;
  if (state->pointer == device) {
    if (state->pointer_active) ei_device_stop_emulating(state->pointer);
    state->pointer = ei_device_unref(state->pointer);
    state->region = NULL;
    state->pointer_active = 0;
    state->scroll_available = 0;
  }
  if (state->keyboard == device) {
    if (state->keyboard_active && !shared) ei_device_stop_emulating(state->keyboard);
    state->keyboard = ei_device_unref(state->keyboard);
    state->keyboard_active = 0;
  }
}

static void process_ei_event(struct sender *state, struct ei_event *event) {
  const enum ei_event_type type = ei_event_get_type(event);
  if (type == EI_EVENT_SEAT_ADDED) {
    struct ei_seat *seat = ei_event_get_seat(event);
    if (state->seat || !ei_seat_has_capability(seat, EI_DEVICE_CAP_POINTER_ABSOLUTE) ||
        !ei_seat_has_capability(seat, EI_DEVICE_CAP_BUTTON) ||
        !ei_seat_has_capability(seat, EI_DEVICE_CAP_KEYBOARD)) return;
    state->seat = ei_seat_ref(seat);
    if (ei_seat_has_capability(seat, EI_DEVICE_CAP_SCROLL))
      ei_seat_bind_capabilities(seat, EI_DEVICE_CAP_POINTER_ABSOLUTE,
                                EI_DEVICE_CAP_BUTTON, EI_DEVICE_CAP_SCROLL,
                                EI_DEVICE_CAP_KEYBOARD, NULL);
    else
      ei_seat_bind_capabilities(seat, EI_DEVICE_CAP_POINTER_ABSOLUTE,
                                EI_DEVICE_CAP_BUTTON, EI_DEVICE_CAP_KEYBOARD, NULL);
    return;
  }
  struct ei_device *device = ei_event_get_device(event);
  if (type == EI_EVENT_DEVICE_REMOVED || type == EI_EVENT_DEVICE_PAUSED) {
    if (device) release_device(state, device);
    return;
  }
  if (type != EI_EVENT_DEVICE_RESUMED) return;
  if (!device || ei_device_get_seat(device) != state->seat) return;
  if (!state->pointer && ei_device_has_capability(device, EI_DEVICE_CAP_POINTER_ABSOLUTE) &&
      ei_device_has_capability(device, EI_DEVICE_CAP_BUTTON) &&
      ei_device_get_type(device) == EI_DEVICE_TYPE_VIRTUAL) {
    for (size_t i = 0; ; i++) {
      struct ei_region *region = ei_device_get_region(device, i);
      if (!region) break;
      const char *mapping = ei_region_get_mapping_id(region);
      if (mapping && strcmp(mapping, state->mapping) == 0 &&
          ei_region_get_width(region) > 0 && ei_region_get_height(region) > 0) {
        state->pointer = ei_device_ref(device);
        state->region = region;
        state->scroll_available = ei_device_has_capability(device, EI_DEVICE_CAP_SCROLL);
        ei_device_start_emulating(device, next_emulation_sequence(state));
        state->pointer_active = 1;
        break;
      }
    }
  }
  if (!state->keyboard && ei_device_get_type(device) == EI_DEVICE_TYPE_VIRTUAL &&
      ei_device_has_capability(device, EI_DEVICE_CAP_KEYBOARD)) {
    /* Keyboard has no screen coordinates. The consented portal session and
     * exact matching seat of the virtual pointer bound its authority. */
    state->keyboard = ei_device_ref(device);
    if (state->pointer != device)
      ei_device_start_emulating(device, next_emulation_sequence(state));
    state->keyboard_active = 1;
  }
}

static int emit_input(struct sender *state, const struct input_command *event) {
  if (!state->pointer_active || !state->keyboard_active || !state->region) return 0;
  if (event->kind == INPUT_SCROLL) {
    if (!state->scroll_available) return 0;
    ei_device_scroll_delta(state->pointer, (int16_t)event->x, (int16_t)event->y);
    ei_device_frame(state->pointer, ei_now(state->ei));
  } else if (event->kind <= INPUT_UP) {
    const double x = region_coordinate(ei_region_get_x(state->region),
                                       ei_region_get_width(state->region), event->x);
    const double y = region_coordinate(ei_region_get_y(state->region),
                                       ei_region_get_height(state->region), event->y);
    ei_device_pointer_motion_absolute(state->pointer, x, y);
    if (event->kind != INPUT_MOVE) {
      const uint32_t button = event->button == 0 ? BTN_LEFT :
                              event->button == 1 ? BTN_RIGHT : BTN_MIDDLE;
      ei_device_button_button(state->pointer, button, event->kind == INPUT_DOWN);
      state->held_buttons[event->button] = event->kind == INPUT_DOWN;
    }
    ei_device_frame(state->pointer, ei_now(state->ei));
  } else {
    ei_device_keyboard_key(state->keyboard, event->code, event->kind == INPUT_KEY_DOWN);
    state->held_keys[event->code] = event->kind == INPUT_KEY_DOWN;
    ei_device_frame(state->keyboard, ei_now(state->ei));
  }
  return 1;
}

static void release_held_input(struct sender *state) {
  int pointer_changed = 0;
  int keyboard_changed = 0;
  if (state->pointer_active) for (size_t i = 0; i < 3; i++) {
    if (!state->held_buttons[i]) continue;
    const uint32_t button = i == 0 ? BTN_LEFT : i == 1 ? BTN_RIGHT : BTN_MIDDLE;
    ei_device_button_button(state->pointer, button, false);
    state->held_buttons[i] = 0;
    pointer_changed = 1;
  }
  if (state->keyboard_active) for (size_t i = 1; i <= KEY_MAX; i++) {
    if (!state->held_keys[i]) continue;
    ei_device_keyboard_key(state->keyboard, (uint32_t)i, false);
    state->held_keys[i] = 0;
    keyboard_changed = 1;
  }
  if (pointer_changed || keyboard_changed) {
    if (pointer_changed) ei_device_frame(state->pointer, ei_now(state->ei));
    if (keyboard_changed && (!pointer_changed || state->keyboard != state->pointer))
      ei_device_frame(state->keyboard, ei_now(state->ei));
  }
}

static int read_exact(int fd, uint8_t *out, size_t length) {
  while (length > 0) {
    ssize_t count = read(fd, out, length);
    if (count < 0 && errno == EINTR) continue;
    if (count <= 0) return 0;
    out += count;
    length -= (size_t)count;
  }
  return 1;
}

int main(int argc, char **argv) {
  if (argc != 3 || !*argv[2] || strlen(argv[2]) > MAX_MAPPING_BYTES) return 2;
  if (prctl(PR_SET_PDEATHSIG, SIGKILL) != 0 || getppid() == 1) return 3;
  char *end = NULL;
  errno = 0;
  long fd = strtol(argv[1], &end, 10);
  if (errno || !end || *end || fd < 3 || fd > 65535) return 2;
  struct sender state = {0};
  memcpy(state.mapping, argv[2], strlen(argv[2]) + 1);
  state.ei = ei_new_sender(NULL);
  if (!state.ei || ei_setup_backend_fd(state.ei, (int)fd) < 0) return 3;
  ei_configure_name(state.ei, "Amble virtual screen control");
  int announced = 0;
  for (;;) {
    struct pollfd fds[2] = {
      { .fd = ei_get_fd(state.ei), .events = POLLIN },
      { .fd = STDIN_FILENO, .events = announced ? POLLIN : 0 },
    };
    int result = poll(fds, 2, announced ? -1 : 15000);
    if (result <= 0 || (fds[0].revents & (POLLHUP | POLLERR)) ||
        (fds[1].revents & (POLLHUP | POLLERR))) break;
    if (fds[0].revents & POLLIN) {
      ei_dispatch(state.ei);
      struct ei_event *event;
      while ((event = ei_get_event(state.ei))) {
        if (ei_event_get_type(event) == EI_EVENT_DISCONNECT) {
          ei_event_unref(event);
          goto done;
        }
        if (ei_event_get_type(event) == EI_EVENT_SEAT_REMOVED &&
            ei_event_get_seat(event) == state.seat) {
          if (state.pointer) release_device(&state, state.pointer);
          if (state.keyboard) release_device(&state, state.keyboard);
          state.seat = ei_seat_unref(state.seat);
          ei_event_unref(event);
          goto done;
        }
        process_ei_event(&state, event);
        ei_event_unref(event);
        if (announced && (!state.pointer_active || !state.keyboard_active)) goto done;
      }
      if (!announced && state.pointer_active && state.keyboard_active) {
        const char *status = state.scroll_available ? "EIS_READY_SCROLL\n" : "EIS_READY\n";
        const size_t length = strlen(status);
        if (write(STDOUT_FILENO, status, length) != (ssize_t)length) break;
        announced = 1;
      }
    }
    if (announced && (fds[1].revents & POLLIN)) {
      uint8_t raw[INPUT_BYTES];
      struct input_command input;
      if (!read_exact(STDIN_FILENO, raw, sizeof(raw)) || !decode_input(raw, &input)) break;
      emit_input(&state, &input);
    }
  }
done:
  release_held_input(&state);
  if (state.pointer) release_device(&state, state.pointer);
  if (state.keyboard) release_device(&state, state.keyboard);
  if (state.seat) ei_seat_unref(state.seat);
  ei_unref(state.ei);
  return announced ? 0 : 3;
}
