// Qualification-only: holds one of this fixture's own threads at a libvips PC.
// Never built into the app, never requests another process's task port.
#include <node_api.h>
#include <mach/mach.h>
#include <mach/thread_status.h>
#include <mach-o/dyld.h>
#include <mach-o/loader.h>
#include <pthread.h>
#include <signal.h>
#include <spawn.h>
#include <sys/wait.h>
#include <errno.h>
#include <fcntl.h>
#include <limits.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>

struct checkpoint {
  uintptr_t begin, end;
  thread_t main_thread;
  int marker;
};

static uint64_t now_ms(void) {
  struct timespec value;
  if (clock_gettime(CLOCK_MONOTONIC, &value)) _exit(3);
  return (uint64_t)value.tv_sec * 1000 + value.tv_nsec / 1000000;
}

static uintptr_t instruction(thread_t thread) {
#if defined(__aarch64__)
  arm_thread_state64_t state;
  mach_msg_type_number_t size = ARM_THREAD_STATE64_COUNT;
  if (thread_get_state(thread, ARM_THREAD_STATE64, (thread_state_t)&state, &size) != KERN_SUCCESS) return 0;
  return arm_thread_state64_get_pc(state);
#elif defined(__x86_64__)
  x86_thread_state64_t state;
  mach_msg_type_number_t size = x86_THREAD_STATE64_COUNT;
  if (thread_get_state(thread, x86_THREAD_STATE64, (thread_state_t)&state, &size) != KERN_SUCCESS) return 0;
  return state.__rip;
#else
#error Unsupported qualification architecture
#endif
}

static void *observe(void *argument) {
  struct checkpoint *probe = argument;
  thread_t observer = mach_thread_self();
  uint64_t deadline = now_ms() + 5000;
  int held = 0;
  while (!held && now_ms() < deadline) {
    thread_act_array_t threads;
    mach_msg_type_number_t count;
    if (task_threads(mach_task_self(), &threads, &count) != KERN_SUCCESS) _exit(3);
    for (mach_msg_type_number_t i = 0; i < count; i++) {
      if (!held && threads[i] != observer && threads[i] != probe->main_thread) {
        if (thread_suspend(threads[i]) != KERN_SUCCESS) _exit(3);
        uintptr_t pc = instruction(threads[i]);
        if (pc >= probe->begin && pc < probe->end) {
          // This thread stays suspended until the production owner kills the
          // worker. Guard/watchdog threads and Node's main thread remain live.
          held = 1;
          if (dprintf(probe->marker, "{\"pid\":%d,\"pc\":\"%llx\",\"begin\":\"%llx\",\"end\":\"%llx\"}\n",
                      getpid(), (unsigned long long)pc, (unsigned long long)probe->begin,
                      (unsigned long long)probe->end) <= 0 || fsync(probe->marker)) _exit(3);
        } else if (thread_resume(threads[i]) != KERN_SUCCESS) _exit(3);
      }
      mach_port_deallocate(mach_task_self(), threads[i]);
    }
    vm_deallocate(mach_task_self(), (vm_address_t)threads, count * sizeof(thread_t));
    if (!held) usleep(50);
  }
  close(probe->marker);
  mach_port_deallocate(mach_task_self(), probe->main_thread);
  mach_port_deallocate(mach_task_self(), observer);
  free(probe);
  return NULL;
}

static napi_value arm(napi_env environment, napi_callback_info information) {
  size_t count = 1, length = 0;
  napi_value arguments[1], success;
  char marker[PATH_MAX];
  struct checkpoint *probe = calloc(1, sizeof(*probe));
  if (!probe) _exit(3);
  if (napi_get_cb_info(environment, information, &count, arguments, NULL, NULL) != napi_ok || count != 1 ||
      napi_get_value_string_utf8(environment, arguments[0], marker, sizeof(marker), &length) != napi_ok ||
      !length || length >= sizeof(marker) - 1 || marker[0] != '/') _exit(3);
  for (uint32_t i = 0; i < _dyld_image_count(); i++) {
    const char *name = _dyld_get_image_name(i);
    if (!name || !strstr(name, "/libvips-cpp.") || !strstr(name, ".dylib")) continue;
    const struct mach_header_64 *header = (const struct mach_header_64 *)_dyld_get_image_header(i);
    if (header->magic != MH_MAGIC_64) _exit(3);
    const struct load_command *command = (const struct load_command *)(header + 1);
    for (uint32_t c = 0; c < header->ncmds; c++) {
      if (command->cmd == LC_SEGMENT_64) {
        const struct segment_command_64 *segment = (const struct segment_command_64 *)command;
        if ((segment->initprot & VM_PROT_EXECUTE) && segment->vmsize) {
          if (probe->begin) _exit(3);
          probe->begin = segment->vmaddr + _dyld_get_image_vmaddr_slide(i);
          probe->end = probe->begin + segment->vmsize;
        }
      }
      command = (const struct load_command *)((const char *)command + command->cmdsize);
    }
  }
  if (!probe->begin) _exit(3);
  probe->marker = open(marker, O_WRONLY | O_CREAT | O_EXCL | O_NOFOLLOW, 0600);
  if (probe->marker < 0) _exit(3);
  probe->main_thread = mach_thread_self();
  pthread_t watcher;
  if (pthread_create(&watcher, NULL, observe, probe) || pthread_detach(watcher)) _exit(3);
  if (napi_get_boolean(environment, 1, &success) != napi_ok) _exit(3);
  return success;
}

static napi_value process_denial(napi_env environment, napi_callback_info information) {
  (void)information;
  errno = 0;
  pid_t forked = fork();
  if (!forked) _exit(3);
  int denied_fork = forked < 0 && errno == EAGAIN;
  if (forked > 0) { kill(forked, SIGKILL); waitpid(forked, NULL, 0); }
  pid_t spawned;
  char *arguments[] = {"/usr/bin/true", NULL}, *variables[] = {NULL};
  int result = posix_spawn(&spawned, arguments[0], NULL, NULL, arguments, variables);
  if (!result) { kill(spawned, SIGKILL); waitpid(spawned, NULL, 0); }
  napi_value success;
  if (napi_get_boolean(environment, denied_fork && result == EAGAIN, &success) != napi_ok) _exit(3);
  return success;
}

static napi_value register_module(napi_env environment, napi_value module) {
  napi_value function;
  if (napi_create_function(environment, "arm", NAPI_AUTO_LENGTH, arm, NULL, &function) != napi_ok ||
      napi_set_named_property(environment, module, "arm", function) != napi_ok ||
      napi_create_function(environment, "processDenial", NAPI_AUTO_LENGTH, process_denial, NULL, &function) != napi_ok ||
      napi_set_named_property(environment, module, "processDenial", function) != napi_ok) _exit(3);
  return module;
}
NAPI_MODULE(NODE_GYP_MODULE_NAME, register_module)
