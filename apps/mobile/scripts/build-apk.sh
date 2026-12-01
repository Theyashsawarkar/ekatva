#!/usr/bin/env bash
# Builds ekatva's phone app as a standalone APK, signed with YOUR key.
#
# There's no hosted APK: ekatva needs a laptop running its service, so whoever
# has that builds the app from this code too. The key that signs it lives
# outside the repo (~/.config/ekatva-release, or $EKATVA_KEYS) and is made on
# the first run; keep it (back it up): an update must be signed with the same
# key, or the phone refuses it and the app has to be reinstalled and paired again.
#
# An install signed with the Android debug key (a development build) updates
# in place: the key carries a rotation proof from the debug key (lineage.bin).
#
#   apps/mobile/scripts/build-apk.sh [out.apk]      default: apps/mobile/dist/ekatva.apk
#   adb install -r apps/mobile/dist/ekatva.apk
#
# --dev: a development build (hot reload), a separate app beside the release
# one (io.github.theyashsawarkar.ekatva.dev, paired on its own) signed with the
# debug key only: a debuggable build must never be able to replace, or pose
# as, the paired release app (its dev menu runs any JS: 2026-12-01 review).
# Its JS comes from Metro on the laptop (`pnpm start`, phone on USB with
# `adb reverse tcp:8081 tcp:8081`) and edits show up live; the JS is bundled
# in too, so away from Metro it runs what was built. Default out:
# apps/mobile/dist/ekatva-dev.apk. Don't keep it on the phone you use.
#   apps/mobile/scripts/build-apk.sh --dev [out.apk]
set -euo pipefail
variant=release
if [ "${1:-}" = --dev ]; then
  variant=debug
  shift
fi
here=$(cd "$(dirname "$0")/.." && pwd)
keys=${EKATVA_KEYS:-$HOME/.config/ekatva-release}
sdk=${ANDROID_HOME:-$HOME/Android/Sdk}
# Gradle finds the SDK here (android/local.properties goes when prebuild regenerates android/).
export ANDROID_HOME=$sdk
tools=$(ls -d "$sdk"/build-tools/* | sort -V | tail -1)
if [ "$variant" = debug ]; then
  out=${1:-$here/dist/ekatva-dev.apk}
else
  out=${1:-$here/dist/ekatva.apk}
fi
apk=$here/android/app/build/outputs/apk/$variant/app-$variant.apk
debug=$here/android/app/debug.keystore

# 1. Your key, made once. The password is random and stays in a file only you can read.
if [ ! -f "$keys/release.jks" ]; then
  mkdir -p "$keys" && chmod 700 "$keys"
  (umask 077; head -c 32 /dev/urandom | base64 | tr -d '\n=+/' > "$keys/keystore.pass")
  keytool -genkeypair -keystore "$keys/release.jks" -storetype PKCS12 -alias ekatva \
    -keyalg RSA -keysize 4096 -validity 36500 -dname "CN=ekatva" \
    -storepass:file "$keys/keystore.pass" -keypass:file "$keys/keystore.pass" >/dev/null
  echo "Made your signing key in $keys: back it up."
fi

# 2. The native project (generated, not in git) and the release build, JS bundled in.
cd "$here"
[ -d android ] || npx expo prebuild --platform android --no-install
# --no-daemon: Gradle's daemon would stay for hours holding ~5 GB (2026-11-30:
# with other builds it filled memory, and earlyoom killed the laptop's service).
# The JS bundle is always made again: Gradle thinks it's up to date when only a
# workspace package changed (@ekatva/protocol's dist), and an APK went out with
# the old JS (2026-11-30: the phone had no packages.logs).
Variant=${variant^}
rm -rf "$here/android/app/build/generated/assets/createBundle${Variant}JsAndAssets" \
  "$here/android/app/build/generated/assets/react/$variant"
# The debug build bundles its JS too (debuggableVariants = []): the fallback
# when Metro can't be reached. android/ is generated: set it on every build.
if [ "$variant" = debug ] && ! grep -q '^    debuggableVariants = \[\]' android/app/build.gradle; then
  sed -i 's|^    // debuggableVariants = \["liteDebug", "prodDebug"\]|&\n    debuggableVariants = []|' android/app/build.gradle
  grep -q '^    debuggableVariants = \[\]' android/app/build.gradle
fi
# The dev build is its own app (.dev): set on every build too.
if [ "$variant" = debug ] && ! grep -q 'applicationIdSuffix ".dev"' android/app/build.gradle; then
  python3 - android/app/build.gradle <<'PY'
import re, sys
p = sys.argv[1]
s = open(p).read()
s, n = re.subn(r"(buildTypes \{\s*debug \{)", r'\1\n            applicationIdSuffix ".dev"', s, count=1)
assert n == 1, "no debug build type in build.gradle"
open(p, "w").write(s)
PY
fi
(cd android && ./gradlew --quiet --no-daemon "assemble$Variant")

# A worklet (code Reanimated runs on the UI thread) must never call a plain JS
# function: that crashes the app ("Tried to synchronously call a Remote
# Function"). The compiler can hoist a helper written inside one out of it
# (2026-11-30: the media tile's seek label, as _temp6): catch it here.
bundle=$here/android/app/build/generated/assets/react/$variant/index.android.bundle
if strings -n 20 "$bundle" | grep -o 'function [A-Za-z]*Tsx[0-9]*([^)]*){const\[[^]]*_temp[^]]*\]' | grep -v Pnpm; then
  echo "A worklet above calls a hoisted helper: make the helper a worklet (\"worklet\";) of its own." >&2
  exit 1
fi

# 3. The dev build: the debug key only (Gradle signed it), never yours.
if [ "$variant" = debug ]; then
  mkdir -p "$(dirname "$out")"
  cp "$apk" "$out"
  "$tools/apksigner" verify --print-certs "$out" | grep 'certificate DN' | tail -1 || true
  echo "$out"
  exit 0
fi

# 4. Signed with your key; the lineage lets it update a debug-signed install.
if [ ! -f "$keys/lineage.bin" ]; then
  "$tools/apksigner" rotate --out "$keys/lineage.bin" \
    --old-signer --ks "$debug" --ks-pass pass:android --ks-key-alias androiddebugkey --key-pass pass:android \
    --new-signer --ks "$keys/release.jks" --ks-pass "file:$keys/keystore.pass" --ks-key-alias ekatva
fi
mkdir -p "$(dirname "$out")"
"$tools/apksigner" sign --out "$out" --lineage "$keys/lineage.bin" --rotation-min-sdk-version 28 \
  --ks "$debug" --ks-pass pass:android --ks-key-alias androiddebugkey --key-pass pass:android \
  --next-signer --ks "$keys/release.jks" --ks-pass "file:$keys/keystore.pass" --ks-key-alias ekatva \
  "$apk"
rm -f "$out.idsig"
"$tools/apksigner" verify --print-certs "$out" | grep 'certificate DN' | tail -1 || true
echo "$out"
