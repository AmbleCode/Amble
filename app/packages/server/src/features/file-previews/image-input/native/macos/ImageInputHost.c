// Direct-distribution macOS decoder owner. No credentials, provider or image codec.
#include <spawn.h>
#include <sys/event.h>
#include <sys/resource.h>
#include <sys/wait.h>
#include <mach-o/dyld.h>
#include <errno.h>
#include <fcntl.h>
#include <limits.h>
#include <poll.h>
#include <signal.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>

// Apple libsystem SPI. Absence or failed runtime enforcement makes images unavailable.
extern int posix_spawnattr_setjetsam_ext(posix_spawnattr_t *, short, int, int, int)
  __attribute__((weak_import));

#define IMAGE_WIRE_LIMIT (32U * 1024U * 1024U)
#define MAX_OUTPUT 4096U
#define GUARD_READY "IMAGE_GUARD_READY\n"
#define GUARD_LENGTH (sizeof(GUARD_READY) - 1)
static volatile sig_atomic_t canceled;
static pid_t child = -1;
static int parent_watch = -1;
static uint64_t deadline;
static char own_path[PATH_MAX];

static uint64_t milliseconds(void) {
  struct timespec value;
  if (clock_gettime(CLOCK_MONOTONIC, &value)) _exit(2);
  return (uint64_t)value.tv_sec * 1000 + (uint64_t)value.tv_nsec / 1000000;
}

static void cancel(int signal_number) { (void)signal_number; canceled = 1; }

static int owner_alive(void) {
  struct kevent event;
  struct timespec immediate = {0, 0};
  int count = kevent(parent_watch, NULL, 0, &event, 1, &immediate);
  return !canceled && count == 0 && milliseconds() < deadline;
}

static int stop_child(void) {
  if (child <= 0) return 1;
  if (kill(child, SIGKILL) && errno != ESRCH) return 0;
  uint64_t stop_deadline = milliseconds() + 5000;
  int status;
  do {
    pid_t stopped = waitpid(child, &status, WNOHANG);
    if (stopped == child) { child = -1; return 1; }
    if (stopped < 0 && errno != EINTR) return 0;
    (void)poll(NULL, 0, 5);
  } while (milliseconds() < stop_deadline);
  return 0;
}

static int result(const char *status, int code) {
  if (!stop_child()) { status = "unavailable"; code = 2; }
  printf("{\"status\":\"%s\"}\n", status);
  return code;
}

static int nonblocking(int descriptor) {
  int flags = fcntl(descriptor, F_GETFL);
  return flags >= 0 && fcntl(descriptor, F_SETFL, flags | O_NONBLOCK) == 0;
}

static int read_frame(unsigned char *frame, size_t *length) {
  unsigned char buffer[65536];
  *length = 0;
  while (owner_alive()) {
    struct pollfd input = {STDIN_FILENO, POLLIN, 0};
    int ready = poll(&input, 1, 5);
    if (ready < 0 && errno == EINTR) continue;
    if (ready < 0) return 0;
    if (!ready) continue;
    ssize_t count = read(STDIN_FILENO, buffer, sizeof(buffer));
    if (count <= 0) return 0;
    unsigned char *end = memchr(buffer, '\n', (size_t)count);
    size_t take = end ? (size_t)(end - buffer) : (size_t)count;
    if (take > IMAGE_WIRE_LIMIT - *length || (end && take + 1 != (size_t)count)) return 0;
    memcpy(frame + *length, buffer, take);
    *length += take;
    if (end) return *length > 0;
  }
  return 0;
}

struct capture {
  unsigned char bytes[MAX_OUTPUT + 1];
  size_t length;
  int done;
};

static int capture(int descriptor, struct capture *output) {
  unsigned char buffer[1024];
  ssize_t count = read(descriptor, buffer, sizeof(buffer));
  if (count < 0) return errno == EAGAIN || errno == EINTR;
  if (!count) { output->done = 1; return 1; }
  if ((size_t)count > MAX_OUTPUT - output->length) return 0;
  memcpy(output->bytes + output->length, buffer, (size_t)count);
  output->length += (size_t)count;
  output->bytes[output->length] = 0;
  return 1;
}

static int execute(char *executable, char *entry, int electron, int limit,
                   const unsigned char *frame, size_t length,
                   struct capture *output, int *status) {
  int input[2] = {-1, -1}, out[2] = {-1, -1}, error[2] = {-1, -1};
  posix_spawnattr_t attributes;
  posix_spawn_file_actions_t actions;
  int attributes_ready = 0, actions_ready = 0, success = 0;
  struct capture errors = {0};
  size_t written = 0;
  int exited = 0;
  if (pipe(input) || pipe(out) || pipe(error)) goto cleanup;
  if (posix_spawnattr_init(&attributes)) goto cleanup;
  attributes_ready = 1;
  // Bootstrap repeats these attributes with SETEXEC; plain exec loses the limit.
  if (posix_spawnattr_setjetsam_ext(&attributes, 0x04 | 0x08, -1, limit, limit) ||
      posix_spawnattr_setflags(&attributes, POSIX_SPAWN_CLOEXEC_DEFAULT)) goto cleanup;
  if (posix_spawn_file_actions_init(&actions)) goto cleanup;
  actions_ready = 1;
  if (posix_spawn_file_actions_adddup2(&actions, input[0], STDIN_FILENO) ||
      posix_spawn_file_actions_adddup2(&actions, out[1], STDOUT_FILENO) ||
      posix_spawn_file_actions_adddup2(&actions, error[1], STDERR_FILENO)) goto cleanup;
  char parent[64];
  if (snprintf(parent, sizeof(parent), "AMBLE_IMAGE_SUPERVISOR_PID=%d", getpid()) <= 0) goto cleanup;
  char *environment[] = {parent, "UV_THREADPOOL_SIZE=1", "AMBLE_NODE_ENV=production",
    electron ? "ELECTRON_RUN_AS_NODE=1" : NULL, NULL};
  char *arguments[] = {executable, entry, NULL};
  char *bootstrap[] = {own_path, "--bootstrap", executable, entry, NULL};
  int guarded = limit == 512;
  char *launch = guarded ? own_path : executable;
  if (!owner_alive() || posix_spawn(&child, launch, &actions, &attributes,
                                  guarded ? bootstrap : arguments, environment)) {
    child = -1;
    goto cleanup;
  }
  close(input[0]); input[0] = -1;
  close(out[1]); out[1] = -1;
  close(error[1]); error[1] = -1;
  if (!nonblocking(input[1]) || !nonblocking(out[0]) || !nonblocking(error[0])) goto cleanup;
  while (owner_alive()) {
    struct pollfd descriptors[] = {
      {STDIN_FILENO, POLLIN, 0}, {out[0], output->done ? 0 : POLLIN, 0},
      {error[0], errors.done ? 0 : POLLIN, 0}, {input[1], POLLOUT, 0}
    };
    int ready = poll(descriptors, 4, 5);
    if (ready < 0 && errno == EINTR) continue;
    if (ready < 0) goto cleanup;
    // EOF, a second frame, or any parent pipe failure cancels this request.
    if (descriptors[0].revents) goto cleanup;
    if (!output->done && descriptors[1].revents && !capture(out[0], output)) goto cleanup;
    if (!errors.done && descriptors[2].revents && !capture(error[0], &errors)) goto cleanup;
    if (input[1] >= 0 && written == length) { close(input[1]); input[1] = -1; }
    int ready_for_input = !guarded || (output->length >= GUARD_LENGTH &&
        !memcmp(output->bytes, GUARD_READY, GUARD_LENGTH));
    if (input[1] >= 0 && descriptors[3].revents && ready_for_input) {
      size_t remaining = length - written;
      ssize_t count = write(input[1], frame + written, remaining > 65536 ? 65536 : remaining);
      if (count > 0) written += (size_t)count;
      else if (count < 0 && errno != EAGAIN && errno != EINTR) goto cleanup;
    }
    if (!exited) {
      pid_t ended = waitpid(child, status, WNOHANG);
      if (ended == child) { child = -1; exited = 1; }
      else if (ended < 0 && errno != EINTR) goto cleanup;
    }
    if (exited && output->done && errors.done) { success = 1; break; }
  }
cleanup:
  if (actions_ready) posix_spawn_file_actions_destroy(&actions);
  if (attributes_ready) posix_spawnattr_destroy(&attributes);
  for (size_t i = 0; i < 2; i++) {
    if (input[i] >= 0) close(input[i]);
    if (out[i] >= 0) close(out[i]);
    if (error[i] >= 0) close(error[i]);
  }
  return stop_child() && success;
}

static int arm_deadline(void) {
  sigset_t empty;
  sigemptyset(&empty);
  if (signal(SIGALRM, SIG_DFL) == SIG_ERR || sigprocmask(SIG_SETMASK, &empty, NULL)) return 0;
  alarm(10);
  return 1;
}

static int memory_probe(void) {
  if (!arm_deadline()) return 2;
  struct rlimit processes = {1, 1};
  if (setrlimit(RLIMIT_NPROC, &processes)) return 2;
  pid_t parent = getppid();
  if (parent <= 1 || write(STDOUT_FILENO, "IMAGE_MEMORY_PROBE_READY\n", 25) != 25) return 2;
  volatile unsigned char *blocks[64];
  for (size_t block = 0; block < 64; block++) {
    if (getppid() != parent) return 2;
    blocks[block] = malloc(1024 * 1024);
    if (!blocks[block]) return 2;
    for (size_t offset = 0; offset < 1024 * 1024; offset += 4096) blocks[block][offset] = 0xa5;
  }
  return 3;
}

static int bootstrap(char *executable, char *entry) {
  // This kernel timer survives SETEXEC and bounds even a Node loader stall after
  // supervisor loss. The post-exec native watcher gives immediate decode teardown.
  sigset_t empty, defaults;
  sigemptyset(&empty);
  sigemptyset(&defaults);
  sigaddset(&defaults, SIGALRM);
  if (!arm_deadline()) return 2;
  struct rlimit processes = {1, 1};
  if (setrlimit(RLIMIT_NPROC, &processes) || executable[0] != '/' || entry[0] != '/' ||
      !posix_spawnattr_setjetsam_ext) return 2;
  posix_spawnattr_t attributes;
  if (posix_spawnattr_init(&attributes) ||
      posix_spawnattr_setjetsam_ext(&attributes, 0x04 | 0x08, -1, 512, 512) ||
      posix_spawnattr_setsigmask(&attributes, &empty) ||
      posix_spawnattr_setsigdefault(&attributes, &defaults) ||
      posix_spawnattr_setflags(&attributes, POSIX_SPAWN_SETEXEC | POSIX_SPAWN_SETSIGMASK | POSIX_SPAWN_SETSIGDEF))
    return 2;
  extern char **environ;
  char *arguments[] = {executable, entry, NULL};
  pid_t unused;
  (void)posix_spawn(&unused, executable, NULL, &attributes, arguments, environ);
  return 2;
}

int main(int argc, char **argv) {
  struct rlimit core = {0, 0};
  if (setrlimit(RLIMIT_CORE, &core) || getuid() != geteuid() || geteuid() == 0) return 2;
  if (argc == 4 && !strcmp(argv[1], "--bootstrap")) return bootstrap(argv[2], argv[3]);
  if (argc == 2 && !strcmp(argv[1], "--memory-probe")) return memory_probe();
  if (argc != 4 || argv[1][0] != '/' || argv[2][0] != '/' ||
      (strcmp(argv[3], "node") && strcmp(argv[3], "electron")) ||
      !posix_spawnattr_setjetsam_ext) return result("unavailable", 2);
  signal(SIGPIPE, SIG_IGN);
  signal(SIGTERM, cancel);
  signal(SIGINT, cancel);
  deadline = milliseconds() + 10000;
  pid_t parent = getppid();
  parent_watch = kqueue();
  if (parent <= 1 || parent_watch < 0) return result("unavailable", 2);
  struct kevent registration;
  EV_SET(&registration, parent, EVFILT_PROC, EV_ADD | EV_ONESHOT, NOTE_EXIT, 0, NULL);
  if (kevent(parent_watch, &registration, 1, NULL, 0, NULL) || getppid() != parent)
    return result("unavailable", 2);
  unsigned char *frame = malloc(IMAGE_WIRE_LIMIT);
  size_t length;
  if (!frame || !read_frame(frame, &length)) { free(frame); return result("unavailable", 2); }
  uint32_t capacity = sizeof(own_path);
  struct capture probe = {0};
  int status;
  // Kernel configurations can accept attributes without enforcement. No decoder
  // starts unless this bounded, codec-free child demonstrably reaches its limit.
  if (_NSGetExecutablePath(own_path, &capacity) ||
      !execute(own_path, "--memory-probe", 0, 32, NULL, 0, &probe, &status) ||
      !WIFSIGNALED(status) || WTERMSIG(status) != SIGKILL ||
      probe.length != 25 || memcmp(probe.bytes, "IMAGE_MEMORY_PROBE_READY\n", 25)) {
    free(frame);
    return result("unavailable", 2);
  }
  struct capture output = {0};
  int complete = execute(argv[1], argv[2], !strcmp(argv[3], "electron"), 512,
                         frame, length, &output, &status);
  free(frame);
  if (!complete || !WIFEXITED(status)) return result("unavailable", 2);
  if (output.length < GUARD_LENGTH || memcmp(output.bytes, GUARD_READY, GUARD_LENGTH))
    return result("unavailable", 2);
  if (WEXITSTATUS(status) == 0 && output.length == GUARD_LENGTH + 20 &&
      !memcmp(output.bytes + GUARD_LENGTH, "IMAGE_VALIDATION_OK\n", 20)) return result("valid", 0);
  if (WEXITSTATUS(status) == 1 && output.length == GUARD_LENGTH + 25 &&
      !memcmp(output.bytes + GUARD_LENGTH, "IMAGE_VALIDATION_INVALID\n", 25)) return result("invalid", 1);
  return result("unavailable", 2);
}
