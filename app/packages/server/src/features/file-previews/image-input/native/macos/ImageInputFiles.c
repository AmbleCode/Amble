// Private input storage only. This helper never decodes images or invokes a provider.
#include <sys/acl.h>
#include <sys/file.h>
#include <sys/resource.h>
#include <sys/stat.h>
#include <libproc.h>
#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <limits.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

#define IMAGE_LIMIT (6U * 1024U * 1024U)
#define RECORD "owner.txt"
#define OPEN_DIRECTORY (O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC)

static void require(int condition) {
  if (!condition) {
    (void)write(STDOUT_FILENO, "IMAGE_INPUT_FILES_DENIED\n", 25);
    _exit(2);
  }
}

static int hex_name(const char *name, const char *prefix, size_t digits) {
  size_t begin = strlen(prefix);
  if (strncmp(name, prefix, begin) || strlen(name) != begin + digits) return 0;
  for (size_t i = begin; i < begin + digits; i++) {
    if (!((name[i] >= 'a' && name[i] <= 'f') || (name[i] >= '0' && name[i] <= '9'))) return 0;
  }
  return 1;
}

static int image_name(const char *name) {
  size_t total = strlen(name);
  if (total < 68 || total > 74) return 0;
  char hash[65];
  memcpy(hash, name, 64);
  hash[64] = 0;
  if (!hex_name(hash, "", 64)) return 0;
  static const char *const suffixes[] = {".png",      ".jpg",      ".gif",      ".webp",
                                         ".png.part", ".jpg.part", ".gif.part", ".webp.part"};
  for (size_t i = 0; i < sizeof(suffixes) / sizeof(suffixes[0]); i++) {
    if (!strcmp(name + 64, suffixes[i])) return 1;
  }
  return 0;
}

static void verify_acl(int descriptor, int private_object) {
  // Query presence explicitly: acl_get_fd_np reports ENOENT for an absent ACL,
  // which must not be confused with failure to inspect the descriptor.
  filesec_t security = filesec_init();
  require(security != NULL);
  struct stat metadata;
  require(fstatx_np(descriptor, &metadata, security) == 0);
  int present = 0;
  require(filesec_query_property(security, FILESEC_ACL, &present) == 0);
  if (!present) { filesec_free(security); return; }
  acl_t acl = NULL;
  require(filesec_get_property(security, FILESEC_ACL, &acl) == 0);
  filesec_free(security);
  require(acl != NULL);
  require(acl_valid(acl) == 0);
  acl_entry_t entry;
  errno = 0;
  int result = acl_get_entry(acl, ACL_FIRST_ENTRY, &entry);
  while (result == 0) {
    require(!private_object);
    acl_tag_t tag;
    require(acl_get_tag_type(entry, &tag) == 0);
    if (tag == ACL_EXTENDED_ALLOW) {
      acl_permset_t permissions;
      require(acl_get_permset(entry, &permissions) == 0);
      const acl_perm_t mutations[] = {ACL_WRITE_DATA, ACL_APPEND_DATA, ACL_DELETE,
          ACL_DELETE_CHILD, ACL_WRITE_ATTRIBUTES, ACL_WRITE_EXTATTRIBUTES,
          ACL_WRITE_SECURITY, ACL_CHANGE_OWNER};
      for (size_t i = 0; i < sizeof(mutations) / sizeof(mutations[0]); i++)
        require(acl_get_perm_np(permissions, mutations[i]) == 0);
    }
    errno = 0;
    result = acl_get_entry(acl, ACL_NEXT_ENTRY, &entry);
  }
  // Darwin returns -1 with errno=EINVAL at the end of an ACL's entry list.
  require(result == -1 && errno == EINVAL);
  require(acl_free(acl) == 0);
}

static void verify_private(int descriptor, int directory) {
  struct stat metadata;
  require(fstat(descriptor, &metadata) == 0 && metadata.st_uid == geteuid());
  require((metadata.st_mode & 07777) == (directory ? 0700 : 0600));
  require(directory ? S_ISDIR(metadata.st_mode) : S_ISREG(metadata.st_mode));
  if (!directory) require(metadata.st_nlink == 1);
  verify_acl(descriptor, 1);
}

static void make_private(int descriptor, int directory) {
  acl_t empty = acl_init(0);
  require(empty != NULL);
  require(acl_set_fd_np(descriptor, empty, ACL_TYPE_EXTENDED) == 0);
  require(acl_free(empty) == 0);
  require(fchmod(descriptor, directory ? 0700 : 0600) == 0);
  verify_private(descriptor, directory);
}

static int child_directory(int parent, const char *name) {
  int descriptor = openat(parent, name, OPEN_DIRECTORY);
  require(descriptor >= 0);
  verify_private(descriptor, 1);
  return descriptor;
}

static int create_directory(int parent, const char *name) {
  require(mkdirat(parent, name, 0700) == 0);
  int descriptor = openat(parent, name, OPEN_DIRECTORY);
  require(descriptor >= 0);
  make_private(descriptor, 1);
  require(fsync(parent) == 0);
  return descriptor;
}

static void verify_ancestor(int descriptor) {
  struct stat metadata;
  require(fstat(descriptor, &metadata) == 0 && S_ISDIR(metadata.st_mode));
  require(metadata.st_uid == 0 || metadata.st_uid == geteuid());
  int root_sticky = metadata.st_uid == 0 && (metadata.st_mode & S_ISVTX);
  require(!(metadata.st_mode & 0022) || root_sticky);
  verify_acl(descriptor, 0);
}

// Each path component is opened relative to the previous verified descriptor.
// Root-owned sticky temporary ancestors are allowed, never linked components.
static int open_root(const char *input, int create) {
  size_t length = strlen(input);
  require(length > 3 && length < PATH_MAX && input[0] == '/' && input[length - 1] != '/');
  char path[PATH_MAX];
  memcpy(path, input + 1, length);
  int parent = open("/", OPEN_DIRECTORY);
  require(parent >= 0);
  verify_ancestor(parent);
  char *component = path;
  for (;;) {
    char *separator = strchr(component, '/');
    if (separator) *separator = 0;
    require(component[0] && strcmp(component, ".") && strcmp(component, ".."));
    int descriptor = openat(parent, component, OPEN_DIRECTORY);
    if (descriptor < 0 && !separator && create && errno == ENOENT)
      descriptor = create_directory(parent, component);
    require(descriptor >= 0);
    if (separator) verify_ancestor(descriptor);
    else verify_private(descriptor, 1);
    require(close(parent) == 0);
    parent = descriptor;
    if (!separator) break;
    component = separator + 1;
  }
  require(flock(parent, LOCK_EX) == 0);
  return parent;
}

struct process_identity { uint64_t seconds; uint64_t microseconds; };

// Inspection failure never means dead. PID reuse is distinguished at microsecond precision.
static int live_identity(pid_t pid, struct process_identity *identity) {
  struct proc_bsdinfo info;
  errno = 0;
  int length = proc_pidinfo(pid, PROC_PIDTBSDINFO, 0, &info, sizeof(info));
  if (!length && errno == ESRCH) return 0;
  require(length == sizeof(info) && info.pbi_uid == geteuid());
  require(info.pbi_start_tvsec > 0);
  identity->seconds = info.pbi_start_tvsec;
  identity->microseconds = info.pbi_start_tvusec;
  return 1;
}

static uint64_t parse_number(const char *text, uint64_t maximum) {
  require(text[0] && strlen(text) <= 20);
  for (const char *digit = text; *digit; digit++) require(*digit >= '0' && *digit <= '9');
  char *end;
  errno = 0;
  unsigned long long number = strtoull(text, &end, 10);
  require(!errno && !*end && number <= maximum);
  return number;
}

static pid_t parse_pid(const char *text) {
  uint64_t number = parse_number(text, INT_MAX);
  require(number > 0);
  return (pid_t)number;
}

static void write_all(int descriptor, const void *data, size_t length) {
  const unsigned char *cursor = data;
  while (length) {
    ssize_t written = write(descriptor, cursor, length);
    if (written < 0 && errno == EINTR) continue;
    require(written > 0);
    cursor += written;
    length -= (size_t)written;
  }
}

static int create_file(int parent, const char *name) {
  int descriptor = openat(parent, name, O_WRONLY | O_CREAT | O_EXCL | O_NOFOLLOW | O_CLOEXEC, 0600);
  require(descriptor >= 0);
  make_private(descriptor, 0);
  return descriptor;
}

static int verify_file(int parent, const char *name, off_t maximum) {
  int descriptor = openat(parent, name, O_RDONLY | O_NOFOLLOW | O_NONBLOCK | O_CLOEXEC);
  require(descriptor >= 0);
  verify_private(descriptor, 0);
  struct stat metadata;
  require(fstat(descriptor, &metadata) == 0 && metadata.st_size >= 0 && metadata.st_size <= maximum);
  return descriptor;
}

static int read_owner(int directory, const char *owner, pid_t *pid, struct process_identity *identity) {
  int descriptor = verify_file(directory, RECORD, 255);
  char record[256] = {0};
  size_t length = 0;
  for (;;) {
    ssize_t count = read(descriptor, record + length, sizeof(record) - length);
    if (count < 0 && errno == EINTR) continue;
    require(count >= 0);
    if (!count) break;
    length += (size_t)count;
    require(length < sizeof(record));
  }
  require(length > 0 && strlen(record) == length && close(descriptor) == 0);
  char *cursor = record;
  char *fields[5];
  for (size_t i = 0; i < 5; i++) { fields[i] = strsep(&cursor, "\n"); require(fields[i] != NULL); }
  require(cursor == NULL && (!strcmp(fields[0], "amble-image-input-macos-v1") || !strcmp(fields[0], "amble-image-input-macos-v1")));
  require(!strcmp(owner, fields[4]) && hex_name(fields[4], "owner-", 32));
  *pid = parse_pid(fields[1]);
  identity->seconds = parse_number(fields[2], UINT64_MAX);
  require(identity->seconds > 0);
  identity->microseconds = parse_number(fields[3], 999999);
  return 1;
}

static int same_identity(struct process_identity a, struct process_identity b) {
  return a.seconds == b.seconds && a.microseconds == b.microseconds;
}

static DIR *entries(int directory) {
  int cursor = openat(directory, ".", OPEN_DIRECTORY);
  require(cursor >= 0);
  DIR *stream = fdopendir(cursor);
  require(stream != NULL);
  return stream;
}

static struct dirent *next_entry(DIR *stream) {
  for (;;) {
    errno = 0;
    struct dirent *entry = readdir(stream);
    if (!entry) { require(errno == 0); return NULL; }
    if (strcmp(entry->d_name, ".") && strcmp(entry->d_name, "..")) return entry;
  }
}

static void verify_request(int directory) {
  verify_private(directory, 1);
  DIR *stream = entries(directory);
  struct dirent *entry;
  while ((entry = next_entry(stream))) {
    require(image_name(entry->d_name));
    int file = verify_file(directory, entry->d_name, IMAGE_LIMIT);
    require(close(file) == 0);
  }
  require(closedir(stream) == 0);
}

static void remove_request(int owner, const char *name) {
  int directory = openat(owner, name, OPEN_DIRECTORY);
  if (directory < 0 && errno == ENOENT) return;
  require(directory >= 0);
  verify_request(directory);
  DIR *stream = entries(directory);
  struct dirent *entry;
  while ((entry = next_entry(stream))) require(unlinkat(directory, entry->d_name, 0) == 0);
  require(closedir(stream) == 0 && close(directory) == 0);
  require(unlinkat(owner, name, AT_REMOVEDIR) == 0 && fsync(owner) == 0);
}

static void remove_owner(int root, const char *name, int owner) {
  DIR *stream = entries(owner);
  struct dirent *entry;
  while ((entry = next_entry(stream))) {
    if (!strcmp(entry->d_name, RECORD)) continue;
    require(hex_name(entry->d_name, "request-", 32));
    int directory = child_directory(owner, entry->d_name);
    verify_request(directory);
    require(close(directory) == 0);
  }
  require(closedir(stream) == 0);
  stream = entries(owner);
  while ((entry = next_entry(stream)))
    if (strcmp(entry->d_name, RECORD)) remove_request(owner, entry->d_name);
  require(closedir(stream) == 0);
  require(unlinkat(owner, RECORD, 0) == 0);
  require(unlinkat(root, name, AT_REMOVEDIR) == 0 && fsync(root) == 0);
}

static void recover(int root) {
  DIR *stream = entries(root);
  struct dirent *entry;
  while ((entry = next_entry(stream))) {
    if (hex_name(entry->d_name, "preparing-", 32)) {
      // The root lock excludes live initialization. This namespace is never
      // published to a caller and can contain only a partial ownership record.
      int incomplete = child_directory(root, entry->d_name);
      DIR *contents = entries(incomplete);
      struct dirent *part;
      while ((part = next_entry(contents))) {
        require(!strcmp(part->d_name, RECORD));
        int file = verify_file(incomplete, RECORD, 255);
        require(close(file) == 0);
      }
      require(closedir(contents) == 0);
      int removed = unlinkat(incomplete, RECORD, 0);
      require(removed == 0 || errno == ENOENT);
      require(close(incomplete) == 0 && unlinkat(root, entry->d_name, AT_REMOVEDIR) == 0);
      require(fsync(root) == 0);
      continue;
    }
    require(hex_name(entry->d_name, "owner-", 32));
    int owner = child_directory(root, entry->d_name);
    pid_t pid;
    struct process_identity recorded, current;
    read_owner(owner, entry->d_name, &pid, &recorded);
    if (!live_identity(pid, &current) || !same_identity(current, recorded))
      remove_owner(root, entry->d_name, owner);
    require(close(owner) == 0);
  }
  require(closedir(stream) == 0);
}

static void initialize(int root, const char *name, pid_t pid) {
  recover(root);
  struct process_identity identity;
  require(live_identity(pid, &identity));
  char pending[43];
  require(snprintf(pending, sizeof(pending), "preparing-%s", name + 6) == 42);
  int owner = create_directory(root, pending);
  char record[256];
  int length = snprintf(record, sizeof(record), "amble-image-input-macos-v1\n%d\n%llu\n%llu\n%s",
      pid, (unsigned long long)identity.seconds, (unsigned long long)identity.microseconds, name);
  require(length > 0 && (size_t)length < sizeof(record));
  int file = create_file(owner, RECORD);
  write_all(file, record, (size_t)length);
  require(fsync(file) == 0 && close(file) == 0 && fsync(owner) == 0 && close(owner) == 0);
  require(renameatx_np(root, pending, root, name, RENAME_EXCL) == 0 && fsync(root) == 0);
}

static void publish(int directory, const char *name) {
  require(image_name(name) && strstr(name, ".part") == NULL);
  unsigned char *bytes = malloc(IMAGE_LIMIT + 1);
  require(bytes != NULL);
  size_t length = 0;
  for (;;) {
    ssize_t count = read(STDIN_FILENO, bytes + length, IMAGE_LIMIT + 1 - length);
    if (count < 0 && errno == EINTR) continue;
    require(count >= 0);
    if (!count) break;
    length += (size_t)count;
    require(length <= IMAGE_LIMIT);
  }
  require(length > 0);
  char temporary[75];
  require(snprintf(temporary, sizeof(temporary), "%s.part", name) == (int)strlen(name) + 5);
  int file = create_file(directory, temporary);
  write_all(file, bytes, length);
  free(bytes);
  require(fsync(file) == 0 && close(file) == 0);
  require(renameatx_np(directory, temporary, directory, name, RENAME_EXCL) == 0);
  require(fsync(directory) == 0);
}

int main(int argc, char **argv) {
  alarm(10);
  umask(0077);
  struct rlimit core = {0, 0};
  require(setrlimit(RLIMIT_CORE, &core) == 0 && getuid() == geteuid() && geteuid() != 0);
  require(argc >= 5 && argc <= 7);
  const char *operation = argv[1], *name = argv[3];
  int initializing = !strcmp(operation, "initialize");
  int disposing = !strcmp(operation, "dispose");
  int creating = !strcmp(operation, "create-request");
  int verifying = !strcmp(operation, "verify-request");
  int removing = !strcmp(operation, "remove-request");
  int publishing = !strcmp(operation, "publish");
  require((argc == 5 && (initializing || disposing)) ||
      (argc == 6 && (creating || verifying || removing)) || (argc == 7 && publishing));
  require(hex_name(name, "owner-", 32));
  pid_t pid = parse_pid(argv[4]);
  require(pid == getppid());
  if (argc >= 6) require(hex_name(argv[5], "request-", 32));
  int root = open_root(argv[2], initializing);
  if (initializing) initialize(root, name, pid);
  else {
    int owner = child_directory(root, name);
    pid_t recorded_pid;
    struct process_identity recorded, current;
    read_owner(owner, name, &recorded_pid, &recorded);
    require(recorded_pid == pid && live_identity(pid, &current) && same_identity(recorded, current));
    if (disposing) remove_owner(root, name, owner);
    else if (removing) remove_request(owner, argv[5]);
    else {
      int request = creating ? create_directory(owner, argv[5]) : child_directory(owner, argv[5]);
      verify_request(request);
      if (publishing) publish(request, argv[6]);
      require(close(request) == 0);
    }
    require(close(owner) == 0);
  }
  require(close(root) == 0);
  require(write(STDOUT_FILENO, "IMAGE_INPUT_FILES_OK\n", 21) == 21);
  return 0;
}
