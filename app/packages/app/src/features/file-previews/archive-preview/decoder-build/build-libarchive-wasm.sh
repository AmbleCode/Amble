#!/usr/bin/env bash
# Builds the archive preview decoder: the libarchive-wasm 1.2.0 C glue and export list, linked
# against the libarchive, zlib, xz and bzip2 sources pinned in sources.json. Windows (Git Bash)
# only. Nothing is installed: the toolchain stays inside the work directory and PATH changes end
# with this process.
#
# Usage: build-libarchive-wasm.sh <work-directory> [--update]
#   work-directory  a new or empty directory, or one this script used before. Keep the path short;
#                   the toolchain has deep folders. Downloads are reused after a checksum check.
#   --update        write ../decoder even when the result differs from the recorded outputs.
#                   Without it the script only verifies that this host reproduces them.
#
# The link flags follow the wrapper's lib/build.bash at the pinned commit. OpenSSL is left out:
# the preview never supplies a passphrase and refuses encrypted archives.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
work="${1:?usage: build-libarchive-wasm.sh <work-directory> [--update]}"
update="${2:-}"
mkdir -p "$work"
work="$(cd "$work" && pwd)"
marker="$work/.amble-libarchive-work"
if [ ! -f "$marker" ] && [ -n "$(ls -A "$work")" ]; then
  echo "Refusing to use $work: it is not empty and this script did not create it." >&2
  exit 1
fi
touch "$marker"
win() { cygpath -m "$1"; }
sources_json="$(win "$here/sources.json")"

pin() { # group key field
  node -e 'const [file,g,k,f]=process.argv.slice(1);process.stdout.write(String(require(file)[g][k][f]))' \
    "$sources_json" "$@"
}

fetch() { # group key: downloads once, verifies every time, leaves the path in $fetched
  local url sha actual
  url="$(pin "$1" "$2" url)"
  sha="$(pin "$1" "$2" sha256)"
  fetched="$work/downloads/$(pin "$1" "$2" file)"
  mkdir -p "$work/downloads"
  if [ ! -f "$fetched" ]; then
    curl -fsSL --retry 3 -o "$fetched.part" "$url"
    mv "$fetched.part" "$fetched"
  fi
  actual="$(sha256sum "$fetched" | cut -d' ' -f1)"
  if [ "$actual" != "$sha" ]; then
    echo "SHA-256 mismatch for $2: expected $sha, got $actual ($fetched)" >&2
    exit 1
  fi
}

unpack() { # archive new-directory
  rm -rf "$2"
  mkdir -p "$2"
  case "$1" in
    *.zip) unzip -q "$1" -d "$2" ;;
    *.tar.xz) tar -xJf "$1" -C "$2" ;;
    *.tar.gz) tar -xzf "$1" -C "$2" ;;
    *)
      echo "Unknown archive type: $1" >&2
      exit 1
      ;;
  esac
}

# --- Toolchain, rebuilt from the verified archives on every run ------------------------------
tools="$work/tools"
for name in emscripten node python cmake ninja; do
  fetch toolchain "$name"
  stamp="$tools/.$name-$(pin toolchain "$name" sha256)"
  if [ ! -f "$stamp" ]; then
    unpack "$fetched" "$tools/$name"
    touch "$stamp"
  fi
done
node_exe="$(win "$(echo "$tools"/node/node-*/node.exe)")"
python_exe="$(win "$tools/python/python.exe")"
llvm="$(win "$tools/emscripten/install")"
emroot="$tools/emscripten/install/emscripten"
cat >"$tools/emscripten.config" <<CONFIG
LLVM_ROOT = '$llvm/bin'
BINARYEN_ROOT = '$llvm'
EMSCRIPTEN_ROOT = '$llvm/emscripten'
NODE_JS = '$node_exe'
PYTHON = '$python_exe'
CONFIG

unset CFLAGS CPPFLAGS CXXFLAGS LDFLAGS EMCC_CFLAGS
export LC_ALL=C TZ=UTC SOURCE_DATE_EPOCH=0
export EM_CONFIG="$(win "$tools/emscripten.config")"
export EMSDK_PYTHON="$python_exe"
export CMAKE_BUILD_PARALLEL_LEVEL="${CMAKE_BUILD_PARALLEL_LEVEL:-2}"
export PATH="$emroot:$(dirname "$(cygpath -u "$node_exe")"):$tools/cmake/$(ls "$tools/cmake")/bin:$tools/ninja:$PATH"
cmake="$(echo "$tools"/cmake/cmake-*/bin/cmake.exe)"
emcc="$emroot/emcc.bat"
emar="$emroot/emar.bat"
toolchain_file="$(win "$emroot/cmake/Modules/Platform/Emscripten.cmake")"
"$emcc" --version | head -1

build="$work/build"
prefix="$work/prefix"
rm -rf "$build" "$prefix" "$work/out"
mkdir -p "$build" "$prefix/include" "$prefix/lib" "$work/out"
cflags="-O3 -ffile-prefix-map=$(win "$work")=/build"

cmake_build() { # source-dir build-dir [cmake args...]
  local src="$1" bld="$2"
  shift 2
  "$cmake" -S "$(win "$src")" -B "$(win "$bld")" -G Ninja \
    -DCMAKE_TOOLCHAIN_FILE="$toolchain_file" \
    -DCMAKE_MAKE_PROGRAM="$(win "$tools/ninja/ninja.exe")" \
    -DCMAKE_BUILD_TYPE=Release \
    -DCMAKE_C_FLAGS_RELEASE="$cflags -DNDEBUG" \
    -DCMAKE_INSTALL_PREFIX="$(win "$prefix")" \
    -DCMAKE_PREFIX_PATH="$(win "$prefix")" \
    -DCMAKE_FIND_ROOT_PATH="$(win "$prefix")" \
    -DCMAKE_POLICY_VERSION_MINIMUM=3.5 \
    -DBUILD_SHARED_LIBS=OFF \
    "$@"
  "$cmake" --build "$(win "$bld")"
  "$cmake" --install "$(win "$bld")"
}

# --- zlib ------------------------------------------------------------------------------------
fetch sources zlib
unpack "$fetched" "$build/zlib-src"
cmake_build "$(echo "$build"/zlib-src/zlib-*)" "$build/zlib" \
  -DZLIB_BUILD_TESTING=OFF -DZLIB_BUILD_SHARED=OFF -DZLIB_BUILD_STATIC=ON -DZLIB_INSTALL=ON
# zlib's CMake names the static archive zs on Windows hosts; libarchive looks for z.
[ -f "$prefix/lib/libz.a" ] || cp "$prefix/lib/libzs.a" "$prefix/lib/libz.a"

# --- bzip2 (1.0.8 has no CMake files: compile the library sources directly) ------------------
fetch sources bzip2
unpack "$fetched" "$build/bzip2-src"
bz="$(echo "$build"/bzip2-src/bzip2-*)"
objects=()
for name in blocksort huffman crctable randtable compress decompress bzlib; do
  "$emcc" $cflags -D_FILE_OFFSET_BITS=64 -c "$(win "$bz/$name.c")" -o "$(win "$build/bz-$name.o")"
  objects+=("$(win "$build/bz-$name.o")")
done
"$emar" rcsD "$(win "$prefix/lib/libbz2.a")" "${objects[@]}"
cp "$bz/bzlib.h" "$prefix/include/"

# --- liblzma (single threaded) ---------------------------------------------------------------
fetch sources xz
unpack "$fetched" "$build/xz-src"
cmake_build "$(echo "$build"/xz-src/xz-*)" "$build/xz" \
  -DXZ_THREADS=no -DXZ_NLS=OFF -DXZ_DOC=OFF -DXZ_SANDBOX=no -DXZ_SYMBOL_VERSIONING=no \
  -DXZ_TOOL_XZ=OFF -DXZ_TOOL_XZDEC=OFF -DXZ_TOOL_LZMADEC=OFF -DXZ_TOOL_LZMAINFO=OFF \
  -DXZ_TOOL_SCRIPTS=OFF -DXZ_TOOL_SYMLINKS=OFF -DXZ_TOOL_SYMLINKS_LZMA=OFF -DBUILD_TESTING=OFF

# --- libarchive ------------------------------------------------------------------------------
fetch sources libarchive
unpack "$fetched" "$build/libarchive-src"
cmake_build "$(echo "$build"/libarchive-src/libarchive-*)" "$build/libarchive" \
  -DENABLE_TEST=OFF -DENABLE_TAR=OFF -DENABLE_CPIO=OFF -DENABLE_CAT=OFF -DENABLE_UNZIP=OFF \
  -DENABLE_OPENSSL=OFF -DENABLE_MBEDTLS=OFF -DENABLE_NETTLE=OFF -DENABLE_CNG=OFF \
  -DENABLE_LIBB2=OFF -DENABLE_LZ4=OFF -DENABLE_LZO=OFF -DENABLE_ZSTD=OFF \
  -DENABLE_LIBXML2=OFF -DENABLE_EXPAT=OFF -DENABLE_PCREPOSIX=OFF -DENABLE_PCRE2POSIX=OFF \
  -DENABLE_LIBGCC=OFF -DENABLE_XATTR=OFF -DENABLE_ACL=OFF -DENABLE_ICONV=ON \
  -DENABLE_ZLIB=ON -DENABLE_BZip2=ON -DENABLE_LZMA=ON -DENABLE_WERROR=OFF \
  -DENABLE_INSTALL=ON -DENABLE_COVERAGE=OFF

# --- Link the wrapper's unchanged C glue and export list -------------------------------------
mkdir -p "$build/link"
fetch sources wrapperGlue
cp "$fetched" "$build/link/libarchive.c"
fetch sources wrapperExports
cp "$fetched" "$build/link/exported_functions.json"
(
  cd "$build/link"
  "$emcc" ./libarchive.c \
    -I "$(win "$prefix/include")" "$(win "$prefix/lib/libarchive.a")" \
    "$(win "$prefix/lib/libz.a")" "$(win "$prefix/lib/libbz2.a")" "$(win "$prefix/lib/liblzma.a")" \
    -o ./libarchive.js -ffile-prefix-map="$(win "$work")"=/build \
    -sMODULARIZE=1 -sEXPORT_NAME=libarchive -sWASM=1 -sWASM_BIGINT=0 -O3 -sALLOW_MEMORY_GROWTH=1 \
    -sEXPORTED_RUNTIME_METHODS=cwrap -sEXPORTED_FUNCTIONS=@./exported_functions.json
)
# The app package is an ES module package, so the CommonJS glue is stored as .cjs.
cp "$build/link/libarchive.js" "$work/out/libarchive.cjs"
cp "$build/link/libarchive.wasm" "$work/out/libarchive.wasm"

# --- Compare with the recorded outputs -------------------------------------------------------
different=0
for name in libarchive.cjs libarchive.wasm; do
  actual="$(sha256sum "$work/out/$name" | cut -d' ' -f1)"
  recorded="$(node -e 'process.stdout.write(require(process.argv[1]).outputs[process.argv[2]])' "$sources_json" "$name")"
  echo "$actual  $name"
  [ "$actual" = "$recorded" ] || different=1
done
if [ "$update" = "--update" ]; then
  cp "$work/out/libarchive.cjs" "$work/out/libarchive.wasm" "$here/../decoder/"
  echo "Wrote ../decoder. Record the hashes above in sources.json and cap-wasm-memory.mjs."
elif [ "$different" = 1 ]; then
  echo "The build does not match the outputs recorded in sources.json." >&2
  exit 1
else
  echo "Reproduced the recorded outputs."
fi
