#!/usr/bin/env bash
# Membuat Money-Tracker.apk dari aplikasi web di folder ini.
#   apk/bangun.sh            buat APK-nya saja
#   apk/bangun.sh --pasang   buat, lalu pasang ke HP yang tersambung kabel USB
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
stop() { printf '\n%s\n' "$1" >&2; exit 1; }

# Alat yang dibutuhkan. Cara memasangnya ada di docs/android.md.
jdk='' sdk=''
for d in "${JAVA_HOME:-}" /usr/lib/jvm/java-21-openjdk; do [ -n "$d" ] && "$d/bin/javac" -version 2>&1 | grep -q ' 21\.' && jdk=$d && break; done
[ -n "$jdk" ] || stop 'JDK 21 belum terpasang: sudo pacman -S --needed jdk21-openjdk'
for d in "${ANDROID_HOME:-}" "$HOME/Android/Sdk" /opt/android-sdk; do [ -n "$d" ] && [ -d "$d/platforms" ] && sdk=$d && break; done
[ -n "$sdk" ] || stop 'Android SDK belum terpasang di ~/Android/Sdk. Langkahnya ada di docs/android.md.'
command -v npm >/dev/null || stop 'Node.js dan npm belum terpasang: sudo pacman -S --needed nodejs npm'
[ "$(node -p 'parseInt(process.versions.node)')" -ge 24 ] || stop 'Node.js minimal versi 24. Perbarui dengan: sudo pacman -Syu'
export JAVA_HOME=$jdk ANDROID_HOME=$sdk CAP_TELEMETRY_DISABLED=1 # alat Capacitor tidak perlu mengirim data pemakaian

# Salinan aplikasi webnya
[ node_modules/.package-lock.json -nt package-lock.json ] || npm ci
node siapkan.mjs
npx cap sync android

# Kunci tanda tangan, dibuat sekali saja. APK baru hanya bisa menimpa yang lama kalau kuncinya sama.
if [ ! -f kunci/kunci.properties ]; then
  mkdir -p kunci && chmod 700 kunci
  password=$(LC_ALL=C tr -dc 'A-Za-z0-9' < <(head -c 512 /dev/urandom)) && export password=${password:0:32}
  "$JAVA_HOME/bin/keytool" -genkeypair -keystore kunci/money-tracker.p12 -storetype PKCS12 -storepass:env password -alias money-tracker -dname 'CN=Money Tracker' -keyalg RSA -keysize 3072 -validity 18250
  (umask 077 && printf 'storeFile=money-tracker.p12\nalias=money-tracker\npassword=%s\n' "$password" > kunci/kunci.properties)
fi

# Nomor versinya diambil dari jam sekarang, supaya APK yang lebih baru selalu dianggap lebih baru.
android/gradlew -p android assembleRelease -PversionCode="$(date +%y%m%d%H)"
out=../Money-Tracker.apk
cp android/app/build/outputs/apk/release/app-release.apk "$out"

tools=$(printf '%s\n' "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)
"$tools/apksigner" verify "$out" || stop 'Tanda tangan APK-nya tidak sah.'
printf '\nSelesai: %s (%s)\n' "$(readlink -f "$out")" "$(du -h "$out" | cut -f1)"
if [ "${1:-}" = --pasang ]; then "$ANDROID_HOME/platform-tools/adb" install -r "$out"; fi
