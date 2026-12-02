// Loaded after Node/Electron exec, before input parsing or native image imports.
#include <node_api.h>
#include <sys/event.h>
#include <sys/resource.h>
#include <sys/time.h>
#include <pthread.h>
#include <stdint.h>
#include <stdlib.h>
#include <unistd.h>

static int watching = 0;

static void *watch_parent(void *argument) {
  int descriptor = (int)(intptr_t)argument;
  struct kevent event;
  // Exit independently of JavaScript/libvips progress. Failure to observe the
  // supervisor is also fatal; this thread never grants decode success.
  (void)kevent(descriptor, NULL, 0, &event, 1, NULL);
  _exit(2);
}

static napi_value initialize(napi_env environment, napi_callback_info information) {
  size_t count = 1;
  napi_value arguments[1];
  int32_t parent = 0;
  struct rlimit processes = {1, 1}, core = {0, 0}, observed;
  struct itimerval lifetime;
  int descriptor = -1;
  if (watching || napi_get_cb_info(environment, information, &count, arguments, NULL, NULL) != napi_ok ||
      count != 1 || napi_get_value_int32(environment, arguments[0], &parent) != napi_ok ||
      parent <= 1 || getppid() != parent || getuid() != geteuid() || geteuid() == 0 ||
      setrlimit(RLIMIT_CORE, &core) || setrlimit(RLIMIT_NPROC, &processes) ||
      getrlimit(RLIMIT_NPROC, &observed) || observed.rlim_cur != 1 || observed.rlim_max != 1 ||
      getitimer(ITIMER_REAL, &lifetime) || lifetime.it_value.tv_sec < 0 ||
      lifetime.it_value.tv_sec > 10 || (!lifetime.it_value.tv_sec && !lifetime.it_value.tv_usec))
    goto denied;
  descriptor = kqueue();
  if (descriptor < 0) goto denied;
  struct kevent registration;
  EV_SET(&registration, parent, EVFILT_PROC, EV_ADD | EV_ONESHOT, NOTE_EXIT, 0, NULL);
  if (kevent(descriptor, &registration, 1, NULL, 0, NULL) || getppid() != parent) goto denied;
  pthread_t watcher;
  if (pthread_create(&watcher, NULL, watch_parent, (void *)(intptr_t)descriptor)) goto denied;
  if (pthread_detach(watcher)) _exit(2);
  watching = 1;
  if (write(STDOUT_FILENO, "IMAGE_GUARD_READY\n", 18) != 18) _exit(2);
  napi_value success;
  if (napi_get_boolean(environment, 1, &success) != napi_ok) _exit(2);
  return success;
denied:
  if (descriptor >= 0) close(descriptor);
  napi_throw_error(environment, NULL, "IMAGE_WORKER_GUARD_UNAVAILABLE");
  return NULL;
}

static napi_value register_module(napi_env environment, napi_value module) {
  napi_value function;
  if (napi_create_function(environment, "initialize", NAPI_AUTO_LENGTH, initialize, NULL, &function) != napi_ok ||
      napi_set_named_property(environment, module, "initialize", function) != napi_ok) return NULL;
  return module;
}
NAPI_MODULE(NODE_GYP_MODULE_NAME, register_module)
