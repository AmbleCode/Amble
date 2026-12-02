// Amble-owned public Foundation/N-API adapter. Each process acquires its own scopes.
#import <Foundation/Foundation.h>
#include <node_api.h>
#include <string>
#include <unordered_set>
#include <mutex>

struct BookmarkScope { NSURL *__strong url; bool active; };
static std::unordered_set<BookmarkScope *> ownedScopes;
static std::mutex scopesMutex;

static void ReleaseScope(BookmarkScope *scope) {
  if (scope && scope->active) {
    [scope->url stopAccessingSecurityScopedResource];
    scope->active = false;
  }
}

static void FinalizeScope(napi_env, void *data, void *) {
  std::lock_guard<std::mutex> lock(scopesMutex);
  auto *scope = static_cast<BookmarkScope *>(data);
  ReleaseScope(scope);
  ownedScopes.erase(scope);
  delete scope;
}

static napi_value Fail(napi_env env, const char *code) {
  napi_throw_error(env, code, code);
  return nullptr;
}

static napi_value Acquire(napi_env env, napi_callback_info info) {
  @autoreleasepool {
    size_t count = 1;
    napi_value args[1];
    if (napi_get_cb_info(env, info, &count, args, nullptr, nullptr) != napi_ok || count != 1)
      return Fail(env, "MAC_APP_STORE_BOOKMARK_INVALID");
    size_t length = 0;
    if (napi_get_value_string_utf8(env, args[0], nullptr, 0, &length) != napi_ok || length == 0 || length > 65536)
      return Fail(env, "MAC_APP_STORE_BOOKMARK_INVALID");
    std::string encoded(length + 1, '\0');
    if (napi_get_value_string_utf8(env, args[0], encoded.data(), encoded.size(), &length) != napi_ok)
      return Fail(env, "MAC_APP_STORE_BOOKMARK_INVALID");
    NSString *text = [[NSString alloc] initWithBytes:encoded.data() length:length encoding:NSUTF8StringEncoding];
    NSData *data = [[NSData alloc] initWithBase64EncodedString:text options:0];
    if (!data) return Fail(env, "MAC_APP_STORE_BOOKMARK_INVALID");
    BOOL stale = NO;
    NSError *error = nil;
    NSURL *url = [NSURL URLByResolvingBookmarkData:data
      options:NSURLBookmarkResolutionWithSecurityScope | NSURLBookmarkResolutionWithoutUI
      relativeToURL:nil bookmarkDataIsStale:&stale error:&error];
    if (!url || error || stale || !url.isFileURL)
      return Fail(env, "MAC_APP_STORE_FOLDER_RESELECT_REQUIRED");
    if (![url startAccessingSecurityScopedResource])
      return Fail(env, "MAC_APP_STORE_FOLDER_ACCESS_DENIED");
    auto *scope = new BookmarkScope{url, true};
    { std::lock_guard<std::mutex> lock(scopesMutex); ownedScopes.insert(scope); }
    napi_value result, handle, folder;
    if (napi_create_object(env, &result) != napi_ok ||
        napi_create_external(env, scope, FinalizeScope, nullptr, &handle) != napi_ok) {
      FinalizeScope(env, scope, nullptr);
      return Fail(env, "MAC_APP_STORE_BOOKMARK_UNAVAILABLE");
    }
    if (napi_create_string_utf8(env, url.path.UTF8String, NAPI_AUTO_LENGTH, &folder) != napi_ok ||
        napi_set_named_property(env, result, "path", folder) != napi_ok ||
        napi_set_named_property(env, result, "handle", handle) != napi_ok) {
      ReleaseScope(scope);
      return Fail(env, "MAC_APP_STORE_BOOKMARK_UNAVAILABLE");
    }
    return result;
  }
}

static napi_value Release(napi_env env, napi_callback_info info) {
  size_t count = 1;
  napi_value args[1], result;
  void *data = nullptr;
  if (napi_get_cb_info(env, info, &count, args, nullptr, nullptr) != napi_ok || count != 1 ||
      napi_get_value_external(env, args[0], &data) != napi_ok)
    return Fail(env, "MAC_APP_STORE_BOOKMARK_INVALID");
  auto *scope = static_cast<BookmarkScope *>(data);
  std::lock_guard<std::mutex> lock(scopesMutex);
  if (ownedScopes.find(scope) == ownedScopes.end()) return Fail(env, "MAC_APP_STORE_BOOKMARK_INVALID");
  ReleaseScope(scope);
  if (napi_get_undefined(env, &result) != napi_ok) return Fail(env, "MAC_APP_STORE_BOOKMARK_UNAVAILABLE");
  return result;
}

static napi_value Initialize(napi_env env, napi_value exports) {
  napi_property_descriptor properties[] = {
    {"acquire", nullptr, Acquire, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"release", nullptr, Release, nullptr, nullptr, nullptr, napi_default, nullptr},
  };
  if (napi_define_properties(env, exports, 2, properties) != napi_ok)
    return Fail(env, "MAC_APP_STORE_BOOKMARK_UNAVAILABLE");
  return exports;
}
NAPI_MODULE(NODE_GYP_MODULE_NAME, Initialize)
