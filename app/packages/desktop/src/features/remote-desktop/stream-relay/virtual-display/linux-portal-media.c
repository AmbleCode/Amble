/* SPDX-License-Identifier: LicenseRef-PolyForm-Shield-1.0.0
 * Local PipeWire RGBA frame adapter for one portal-owned virtual stream.
 * The portal owner passes an already-consented PipeWire FD and stream serial.
 * It never connects to the unrestricted PipeWire daemon socket or chooses a
 * source by reusable node id. stdout carries bounded LVR1 frames only.
 */
#define _GNU_SOURCE
#include <errno.h>
#include <pthread.h>
#include <signal.h>
#include <sys/prctl.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>
#include <pipewire/pipewire.h>
#include <spa/param/video/format-utils.h>

/* The portal chooses the size, so the bound matches the protocol's own ceiling
 * instead of a smaller fixed mode. Anything beyond it fails Create. */
#define MAX_WIDTH 3840u
#define MAX_HEIGHT 2160u
#define MAX_PIXELS ((size_t)MAX_WIDTH * MAX_HEIGHT * 4u)
#define HEADER_BYTES 20u

struct frame_slot {
  uint8_t *pixels;
  uint16_t width;
  uint16_t height;
  uint32_t sequence;
  enum { SLOT_FREE, SLOT_READY, SLOT_WRITING } state;
};

struct capture {
  struct pw_main_loop *loop;
  struct pw_context *context;
  struct pw_core *core;
  struct pw_stream *stream;
  struct spa_hook listener;
  struct spa_video_info_raw format;
  pthread_mutex_t lock;
  pthread_cond_t changed;
  struct frame_slot slots[2];
  int stopped;
  uint32_t sequence;
  struct timespec last_frame;
};

static void encode_header(uint8_t out[HEADER_BYTES], const struct frame_slot *frame) {
  const uint32_t stride = (uint32_t)frame->width * 4u;
  const uint32_t size = stride * frame->height;
  memcpy(out, "LVR1", 4);
  out[4] = (uint8_t)frame->width;
  out[5] = (uint8_t)(frame->width >> 8);
  out[6] = (uint8_t)frame->height;
  out[7] = (uint8_t)(frame->height >> 8);
  for (int i = 0; i < 4; i++) {
    out[8 + i] = (uint8_t)(stride >> (i * 8));
    out[12 + i] = (uint8_t)(size >> (i * 8));
    out[16 + i] = (uint8_t)(frame->sequence >> (i * 8));
  }
}

static int write_all(int fd, const uint8_t *data, size_t length) {
  while (length > 0) {
    ssize_t count = write(fd, data, length);
    if (count < 0 && errno == EINTR) continue;
    if (count <= 0) return -1;
    data += (size_t)count;
    length -= (size_t)count;
  }
  return 0;
}

static int oldest_ready_slot(const struct capture *state) {
  if (state->slots[0].state != SLOT_READY)
    return state->slots[1].state == SLOT_READY ? 1 : -1;
  if (state->slots[1].state != SLOT_READY) return 0;
  return (int32_t)(state->slots[0].sequence - state->slots[1].sequence) < 0 ? 0 : 1;
}

static void *write_frames(void *opaque) {
  struct capture *state = opaque;
  for (;;) {
    pthread_mutex_lock(&state->lock);
    while (oldest_ready_slot(state) < 0 && !state->stopped)
      pthread_cond_wait(&state->changed, &state->lock);
    if (state->stopped) {
      pthread_mutex_unlock(&state->lock);
      return NULL;
    }
    /* Preserve monotonic frame order if the producer refills a freed slot
     * before this writer wakes. A blocked writer still owns its slot. */
    const int slot_index = oldest_ready_slot(state);
    struct frame_slot *frame = &state->slots[slot_index];
    frame->state = SLOT_WRITING;
    pthread_mutex_unlock(&state->lock);
    uint8_t header[HEADER_BYTES];
    encode_header(header, frame);
    const size_t bytes = (size_t)frame->width * frame->height * 4u;
    if (write_all(STDOUT_FILENO, header, sizeof(header)) ||
        write_all(STDOUT_FILENO, frame->pixels, bytes)) {
      pw_main_loop_quit(state->loop);
      return NULL;
    }
    pthread_mutex_lock(&state->lock);
    frame->state = SLOT_FREE;
    pthread_mutex_unlock(&state->lock);
  }
}

static void on_param_changed(void *opaque, uint32_t id, const struct spa_pod *param) {
  struct capture *state = opaque;
  if (id != SPA_PARAM_Format || !param) return;
  struct spa_video_info parsed = {0};
  if (spa_format_parse(param, &parsed.media_type, &parsed.media_subtype) < 0 ||
      parsed.media_type != SPA_MEDIA_TYPE_video ||
      parsed.media_subtype != SPA_MEDIA_SUBTYPE_raw ||
      spa_format_video_raw_parse(param, &parsed.info.raw) < 0) {
    pw_main_loop_quit(state->loop);
    return;
  }
  const struct spa_video_info_raw raw = parsed.info.raw;
  if ((raw.format != SPA_VIDEO_FORMAT_RGBA && raw.format != SPA_VIDEO_FORMAT_BGRA) ||
      raw.size.width < 320 || raw.size.width > MAX_WIDTH ||
      raw.size.height < 200 || raw.size.height > MAX_HEIGHT) {
    pw_main_loop_quit(state->loop);
    return;
  }
  state->format = raw;
}

static void on_process(void *opaque) {
  struct capture *state = opaque;
  struct pw_buffer *pwbuf = pw_stream_dequeue_buffer(state->stream);
  if (!pwbuf) return;
  struct spa_buffer *buf = pwbuf->buffer;
  if (!buf || buf->n_datas == 0 || !buf->datas[0].data || !buf->datas[0].chunk ||
      !state->format.size.width || !state->format.size.height) goto done;
  const struct spa_data *data = &buf->datas[0];
  const struct spa_chunk *chunk = data->chunk;
  const size_t row_bytes = (size_t)state->format.size.width * 4u;
  const size_t required_span =
      (size_t)(state->format.size.height - 1u) * (size_t)chunk->stride + row_bytes;
  if (chunk->stride < (int32_t)row_bytes || chunk->offset > data->maxsize ||
      required_span > (size_t)data->maxsize - chunk->offset ||
      required_span > (size_t)chunk->size)
    goto done;
  struct timespec now;
  clock_gettime(CLOCK_MONOTONIC, &now);
  const int64_t elapsed_ns = (int64_t)(now.tv_sec - state->last_frame.tv_sec) * 1000000000LL +
                             now.tv_nsec - state->last_frame.tv_nsec;
  if (elapsed_ns < 16666666LL) goto done;
  if (pthread_mutex_trylock(&state->lock)) goto done;
  struct frame_slot *slot = state->slots[0].state == SLOT_FREE ? &state->slots[0] :
                            state->slots[1].state == SLOT_FREE ? &state->slots[1] : NULL;
  if (!slot) {
    pthread_mutex_unlock(&state->lock);
    goto done;
  }
  const uint8_t *source = (const uint8_t *)data->data + chunk->offset;
  for (uint32_t y = 0; y < state->format.size.height; y++) {
    const uint8_t *row = source + (size_t)y * chunk->stride;
    uint8_t *dest = slot->pixels + (size_t)y * row_bytes;
    if (state->format.format == SPA_VIDEO_FORMAT_RGBA) memcpy(dest, row, row_bytes);
    else for (size_t x = 0; x < row_bytes; x += 4) {
      dest[x] = row[x + 2]; dest[x + 1] = row[x + 1];
      dest[x + 2] = row[x]; dest[x + 3] = row[x + 3];
    }
  }
  slot->width = (uint16_t)state->format.size.width;
  slot->height = (uint16_t)state->format.size.height;
  slot->sequence = ++state->sequence;
  slot->state = SLOT_READY;
  state->last_frame = now;
  pthread_cond_signal(&state->changed);
  pthread_mutex_unlock(&state->lock);
done:
  pw_stream_queue_buffer(state->stream, pwbuf);
}

static void on_stream_state(void *opaque, enum pw_stream_state old,
                            enum pw_stream_state next, const char *error) {
  (void)old; (void)error;
  if (next == PW_STREAM_STATE_ERROR || next == PW_STREAM_STATE_UNCONNECTED)
    pw_main_loop_quit(((struct capture *)opaque)->loop);
}

static const struct pw_stream_events stream_events = {
  PW_VERSION_STREAM_EVENTS,
  .state_changed = on_stream_state,
  .param_changed = on_param_changed,
  .process = on_process,
};

int main(int argc, char **argv) {
  if (argc != 3) return 2;
  if (prctl(PR_SET_PDEATHSIG, SIGKILL) != 0 || getppid() == 1) return 3;
  char *end = NULL;
  errno = 0;
  long fd = strtol(argv[1], &end, 10);
  if (errno || !end || *end || fd < 3 || fd > 65535) return 2;
  const char *serial = argv[2];
  if (!*serial || strlen(serial) > 20) return 2;
  for (const char *p = serial; *p; p++) if (*p < '0' || *p > '9') return 2;
  signal(SIGPIPE, SIG_IGN);
  pw_init(NULL, NULL);
  struct capture state = {0};
  pthread_mutex_init(&state.lock, NULL);
  pthread_cond_init(&state.changed, NULL);
  state.slots[0].pixels = malloc(MAX_PIXELS);
  state.slots[1].pixels = malloc(MAX_PIXELS);
  if (!state.slots[0].pixels || !state.slots[1].pixels) return 3;
  state.loop = pw_main_loop_new(NULL);
  state.context = state.loop ? pw_context_new(pw_main_loop_get_loop(state.loop), NULL, 0) : NULL;
  state.core = state.context ? pw_context_connect_fd(state.context, (int)fd, NULL, 0) : NULL;
  if (!state.core) return 3;
  state.stream = pw_stream_new(state.core, "Amble portal capture",
    pw_properties_new(PW_KEY_MEDIA_TYPE, "Video", PW_KEY_MEDIA_CATEGORY, "Capture",
      PW_KEY_TARGET_OBJECT, serial, NULL));
  if (!state.stream) return 3;
  pw_stream_add_listener(state.stream, &state.listener, &stream_events, &state);
  uint8_t pod_buffer[1024];
  struct spa_pod_builder builder = SPA_POD_BUILDER_INIT(pod_buffer, sizeof(pod_buffer));
  const struct spa_pod *formats[1];
  formats[0] = spa_pod_builder_add_object(&builder,
    SPA_TYPE_OBJECT_Format, SPA_PARAM_EnumFormat,
    SPA_FORMAT_mediaType, SPA_POD_Id(SPA_MEDIA_TYPE_video),
    SPA_FORMAT_mediaSubtype, SPA_POD_Id(SPA_MEDIA_SUBTYPE_raw),
    SPA_FORMAT_VIDEO_format, SPA_POD_CHOICE_ENUM_Id(2, SPA_VIDEO_FORMAT_RGBA, SPA_VIDEO_FORMAT_BGRA),
    SPA_FORMAT_VIDEO_size, SPA_POD_CHOICE_RANGE_Rectangle(
      &SPA_RECTANGLE(1280, 720), &SPA_RECTANGLE(320, 200), &SPA_RECTANGLE(MAX_WIDTH, MAX_HEIGHT)));
  if (pw_stream_connect(state.stream, PW_DIRECTION_INPUT, PW_ID_ANY,
      PW_STREAM_FLAG_AUTOCONNECT | PW_STREAM_FLAG_MAP_BUFFERS | PW_STREAM_FLAG_DONT_RECONNECT,
      formats, 1) < 0) return 3;
  pthread_t writer;
  if (pthread_create(&writer, NULL, write_frames, &state)) return 3;
  pw_main_loop_run(state.loop);
  pthread_mutex_lock(&state.lock);
  state.stopped = 1;
  pthread_cond_signal(&state.changed);
  pthread_mutex_unlock(&state.lock);
  /* The OS reclaims a blocked writer when this child exits on owner cleanup. */
  return 0;
}
