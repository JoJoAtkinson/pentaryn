/*
 * fork() for a Node process, for mother.mjs: a page's loaded code and the rest of the process is there a second time in
 * about 10 ms, and what the copy does to it the original never sees. fork.mjs compiles this file when it is first needed.
 *
 *   fork()     0 in the copy, its pid in the original
 *   heard(ms)  1 when there is something to read on standard input, waiting up to ms (-1: for as long as it takes)
 *   ended()    the pid of a copy that has ended since, or 0; status() is how (0: well; else what waitpid says)
 *   quit()     end this process now, with no exit handlers
 *
 * Node's V8 marks its heap MADV_DONTFORK (a child process normally becomes another program at once), so that is taken
 * back first. A copy has only the thread that forked: V8 must run with --single-threaded, or it waits for the others.
 * The few N-API and libuv functions used are declared here, so no headers of Node's are needed.
 */
#include <dirent.h>
#include <poll.h>
#include <signal.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#ifdef __linux__
#include <sys/prctl.h>
#endif
#include <sys/types.h>
#include <sys/wait.h>
#include <unistd.h>

typedef struct napi_env__ *napi_env;
typedef struct napi_value__ *napi_value;
typedef struct napi_callback_info__ *napi_callback_info;
typedef napi_value (*napi_callback)(napi_env, napi_callback_info);
struct uv_loop_s;
extern int napi_create_function(napi_env, const char *, size_t, napi_callback, void *, napi_value *);
extern int napi_set_named_property(napi_env, napi_value, const char *, napi_value);
extern int napi_create_int32(napi_env, int32_t, napi_value *);
extern int napi_get_value_int32(napi_env, napi_value, int32_t *);
extern int napi_get_cb_info(napi_env, napi_callback_info, size_t *, napi_value *, napi_value *, void **);
extern int napi_get_uv_event_loop(napi_env, struct uv_loop_s **);
extern int uv_loop_fork(struct uv_loop_s *);

static int last_status = 0;
static napi_value number(napi_env env, int v) { napi_value r; napi_create_int32(env, v, &r); return r; }

static void keep_all_memory(void) {
#ifdef MADV_DOFORK
  char line[1024];
  unsigned long from, to;
  FILE *maps = fopen("/proc/self/maps", "r");
  if (!maps) return;
  while (fgets(line, sizeof line, maps))
    if (sscanf(line, "%lx-%lx", &from, &to) == 2) madvise((void *)from, to - from, MADV_DOFORK);
  fclose(maps);
#endif
}

/*
 * Is any other thread of this process at work? One that is copied in the middle of something is gone in the copy, and
 * what it held stays held for ever. Waiting threads hold nothing.
 */
static int others_at_work(void) {
#ifdef __linux__
  char path[64], line[512];
  int busy = 0;
  struct dirent *e;
  DIR *tasks = opendir("/proc/self/task");
  if (!tasks) return 0;
  while ((e = readdir(tasks))) {
    int tid = atoi(e->d_name);
    if (!tid || tid == getpid()) continue;
    snprintf(path, sizeof path, "/proc/self/task/%d/stat", tid);
    FILE *f = fopen(path, "r");
    if (!f) continue;
    char *end = fgets(line, sizeof line, f) ? strrchr(line, ')') : NULL;
    if (end && end[2] != 'S') busy = 1;
    fclose(f);
  }
  closedir(tasks);
  return busy;
#else
  return 0;
#endif
}

static napi_value do_fork(napi_env env, napi_callback_info info) {
  keep_all_memory();
  for (int calm = 0, tries = 0; calm < 2 && tries < 2000; tries++) { calm = others_at_work() ? 0 : calm + 1; if (calm < 2) usleep(200); }
  pid_t pid = fork();
  if (pid == 0) {
#ifdef __linux__
    prctl(PR_SET_PDEATHSIG, SIGKILL);                    /* no copy outlives the run it belongs to */
#endif
    struct uv_loop_s *loop;
    if (napi_get_uv_event_loop(env, &loop) == 0) uv_loop_fork(loop);
  }
  return number(env, pid);
}

static napi_value do_heard(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1];
  int32_t ms = 0;
  napi_get_cb_info(env, info, &argc, argv, NULL, NULL);
  napi_get_value_int32(env, argv[0], &ms);
  struct pollfd in = { .fd = 0, .events = POLLIN };
  return number(env, poll(&in, 1, ms) > 0);
}

static napi_value do_ended(napi_env env, napi_callback_info info) {
  pid_t pid = waitpid(-1, &last_status, WNOHANG);
  return number(env, pid > 0 ? pid : 0);
}
static napi_value do_status(napi_env env, napi_callback_info info) { return number(env, last_status); }
static napi_value do_quit(napi_env env, napi_callback_info info) { _exit(0); }

__attribute__((visibility("default"))) napi_value napi_register_module_v1(napi_env env, napi_value exports) {
  static const struct { const char *name; napi_callback fn; } all[] = { { "fork", do_fork }, { "heard", do_heard }, { "ended", do_ended }, { "status", do_status }, { "quit", do_quit } };
  for (size_t i = 0; i < sizeof all / sizeof *all; i++) {
    napi_value f;
    napi_create_function(env, all[i].name, (size_t)-1, all[i].fn, NULL, &f);
    napi_set_named_property(env, exports, all[i].name, f);
  }
  return exports;
}
