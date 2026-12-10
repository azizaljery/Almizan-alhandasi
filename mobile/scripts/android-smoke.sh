#!/usr/bin/env bash
# فحص النسخة التجريبية على محاكي Android: تثبيت، فتح الفحص الذاتي برابط almizan:// (يختبر الروابط العميقة أيضًا)،
# قراءة النتيجة من سجل الجهاز، لقطات الصفحات الرئيسية (ونسخ مصغّرة في السجل MZSHOT إن توفّر ImageMagick)،
# أخطاء JavaScript لكل صفحة، واستهلاك الذاكرة بعد العرض ثلاثي الأبعاد. يفشل إن فشل أي فحص هندسي.
set -u
APP=sa.almizan.handasi APK=${1:-app-debug.apk} OUT=${2:-android-report}
mkdir -p "$OUT"
IM=$(command -v magick || command -v convert || true)
shot() { # $1 name
  adb exec-out screencap -p > "$OUT/$1.png" 2>/dev/null || return 0
  if [ -n "$IM" ] && "$IM" "$OUT/$1.png" -resize 560x560 -quality 38 "$OUT/$1.small.jpg" 2>/dev/null; then
    base64 -w0 "$OUT/$1.small.jpg" | fold -w 8000 | awk -v n="android-$1" '{ print "MZSHOT " n " " NR " " $0 }'
  fi
}
js_errors() { # $1 name — أخطاء وحدة تحكم الصفحة منذ آخر مسح
  adb logcat -d -s Capacitor/Console:E chromium:E Capacitor:E > "$OUT/$1-errors.txt" 2>/dev/null
  local n; n=$(grep -cvE "^-+ beginning of|^$" "$OUT/$1-errors.txt"); echo "   أخطاء السجل: ${n:-0}"
  [ "${n:-0}" -gt 0 ] && grep -vE "^-+ beginning of|^$" "$OUT/$1-errors.txt" | head -6 | cut -c1-300 | sed 's/^/     /'
  return 0
}

echo "== $(adb shell getprop ro.product.model | tr -d '\r') — Android $(adb shell getprop ro.build.version.release | tr -d '\r') — WebView $(adb shell dumpsys package com.google.android.webview | grep -m1 versionName | tr -d ' \r')"
adb install -r "$APK" || exit 1
adb logcat -c
adb shell am start -W -a android.intent.action.VIEW -d "almizan://selftest" "$APP" > /dev/null
found=""
for i in $(seq 1 120); do
  line=$(adb logcat -d -s Capacitor/Console:* chromium:* | grep -m1 "MIZAN_SELFTEST" || true)
  if [ -n "$line" ]; then found="$line"; break; fi
  sleep 3
done
adb logcat -d -s Capacitor/Console:* Capacitor:* chromium:* > "$OUT/logcat-selftest.txt"
js_errors selftest
shot selftest
if [ -z "$found" ]; then echo "لم تظهر نتيجة الفحص الذاتي خلال 6 دقائق"; tail -60 "$OUT/logcat-selftest.txt"; exit 1; fi
echo "$found" | sed 's/.*MIZAN_SELFTEST //' > "$OUT/selftest.json"
for p in app-home home studio view3d final request; do
  adb logcat -c
  adb shell am start -a android.intent.action.VIEW -d "almizan://open/$p" "$APP" > /dev/null
  sleep $([ "$p" = view3d ] && echo 24 || echo 15)
  echo " - $p"; js_errors "$p"
  [ "$p" = view3d ] && { adb shell dumpsys meminfo "$APP" > "$OUT/meminfo-view3d.txt"; grep -E "TOTAL PSS|TOTAL RSS|Native Heap|Graphics|GL mtrack|EGL mtrack" "$OUT/meminfo-view3d.txt" | head -8 | sed 's/^/   /'; }
  shot "$p"
done
adb shell dumpsys meminfo "$APP" > "$OUT/meminfo.txt"
node -e '
const r = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
console.log(`selftest ${r.passed}/${r.total} in ${r.ms} ms on ${r.platform}`, r.gl ? JSON.stringify(r.gl) : "");
if (!r.ok) { console.log("FAILED:", (r.failed || []).join(" | ")); process.exit(1); }' "$OUT/selftest.json"
