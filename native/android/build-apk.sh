#!/usr/bin/env bash
# Builds KellyOS's native Rust Android app as an APK, with Android's own tools and no Gradle.
# Usage (Git Bash, from native/):  android/build-apk.sh [quick|release]
# Needs: Rust targets aarch64-linux-android and x86_64-linux-android, the Android NDK, and SDK
# build-tools 36 and platform android-36. Signs with the standard Android debug key, so the APK is
# for the owner's own testing only.
set -euo pipefail

PROFILE="${1:-quick}"
SDK="${ANDROID_HOME:-$LOCALAPPDATA/Android/Sdk}"
NDK="${ANDROID_NDK_HOME:-$SDK/ndk/30.0.16248370}"
TOOLS="$SDK/build-tools/36.0.0"
PLATFORM="$SDK/platforms/android-36/android.jar"
BIN="$NDK/toolchains/llvm/prebuilt/windows-x86_64/bin"
API=26
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"
OUT="$ROOT/target/apk/$PROFILE"

export PATH="$HOME/.cargo/bin:$(echo "$PATH" | tr ':' '\n' | grep -viE '^/c/MinGW' | paste -sd:)"

rm -rf "$OUT" && mkdir -p "$OUT/lib" "$OUT/res/mipmap"
for pair in "aarch64-linux-android:arm64-v8a" "x86_64-linux-android:x86_64"; do
  target="${pair%%:*}"; abi="${pair##*:}"
  upper="$(echo "$target" | tr 'a-z-' 'A-Z_')"
  linker="$(cygpath -w "$BIN/$target$API-clang.cmd")"
  export "CARGO_TARGET_${upper}_LINKER=$linker" "CC_${target//-/_}=$linker" "AR_${target//-/_}=$(cygpath -w "$BIN/llvm-ar.exe")"
  echo "Building $abi ($PROFILE)…"
  (cd "$ROOT" && cargo build --locked -p monify-android --target "$target" --profile "$PROFILE")
  mkdir -p "$OUT/lib/$abi"
  dir="$PROFILE"; [ "$PROFILE" = "dev" ] && dir="debug"
  "$BIN/llvm-strip.exe" --strip-unneeded -o "$OUT/lib/$abi/libmonify_android.so" "$ROOT/target/$target/$dir/libmonify_android.so"
done

cp "$ROOT/desktop/icon.png" "$OUT/res/mipmap/ic_launcher.png"
"$TOOLS/aapt2.exe" compile --dir "$(cygpath -w "$OUT/res")" -o "$(cygpath -w "$OUT/res.zip")"
"$TOOLS/aapt2.exe" link -o "$(cygpath -w "$OUT/base.apk")" -I "$(cygpath -w "$PLATFORM")" \
  --manifest "$(cygpath -w "$HERE/AndroidManifest.xml")" --min-sdk-version $API --target-sdk-version 36 \
  "$(cygpath -w "$OUT/res.zip")"
# Native libraries are stored uncompressed, so Android can load them straight from the APK.
(cd "$OUT" && zip -q -0 -r base.apk lib)
"$TOOLS/zipalign.exe" -P 16 -f 4 "$(cygpath -w "$OUT/base.apk")" "$(cygpath -w "$OUT/aligned.apk")"
cmd //c "$(cygpath -w "$TOOLS/apksigner.bat")" sign --ks "$(cygpath -w "$HOME/.android/debug.keystore")" \
  --ks-pass pass:android --key-pass pass:android --out "$(cygpath -w "$OUT/Monify-native.apk")" "$(cygpath -w "$OUT/aligned.apk")"
rm -f "$OUT/base.apk" "$OUT/aligned.apk" "$OUT/res.zip"
ls -la "$OUT/Monify-native.apk"
