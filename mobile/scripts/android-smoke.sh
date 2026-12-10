#!/usr/bin/env bash
# فحص النسخة التجريبية على محاكي Android:
# 1) الفحص الذاتي الهندسي برابط almizan://selftest (يختبر الروابط العميقة أيضًا) — يفشل المسار إن فشل أي فحص.
# 2) جولة الصفحات الرئيسية في تشغيل واحد: ملف mizan-ci.json في مجلد التطبيق الخاص (run-as، بناء التصحيح فقط)،
#    والتطبيق يتنقّل بنفسه ويكتب MZ_TOUR بمقاسات العرض ومناطق الأمان لكل صفحة.
# 3) لقطات كاملة في التقرير ونسخ مصغّرة في السجل (MZSHOT)، وأخطاء JavaScript، والذاكرة بعد العرض ثلاثي الأبعاد.
set -u
APP=sa.almizan.handasi APK=${1:-app-debug.apk} OUT=${2:-android-report}
HERE=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$OUT"
shot() { # $1 name — اللقطة كاملة في التقرير، ونسخة مصغّرة (Node وحده) في السجل
  adb exec-out screencap -p > "$OUT/$1.png" 2>/dev/null || return 0
  if node "$HERE/png-thumb.mjs" "$OUT/$1.png" "$OUT/$1.small.png" 400 > /dev/null 2>&1; then
    base64 -w0 "$OUT/$1.small.png" | fold -w 8000 | awk -v n="android-$1" '{ print "MZSHOT " n " " NR " " $0 }'
  fi
}
console() { adb logcat -d -s Capacitor/Console:* chromium:* 2>/dev/null; }
errors() { # $1 name — أخطاء وحدة التحكم منذ آخر مسح للسجل
  adb logcat -d -s Capacitor/Console:E chromium:E Capacitor:E 2>/dev/null | grep -vE "^-+ beginning of|^$" > "$OUT/$1-errors.txt"
  local n; n=$(wc -l < "$OUT/$1-errors.txt"); echo "   أخطاء السجل: $n"
  [ "$n" -gt 0 ] && cut -c1-260 "$OUT/$1-errors.txt" | sort | uniq -c | sort -rn | head -8 | sed 's/^/     /'
  return 0
}

echo "== $(adb shell getprop ro.product.model | tr -d '\r') — Android $(adb shell getprop ro.build.version.release | tr -d '\r') — WebView $(adb shell dumpsys package com.google.android.webview | grep -m1 versionName | tr -d ' \r')"
adb install -r "$APK" || exit 1
# محاكي CI بلا معالج رسوميات: نافذة «Pixel Launcher isn't responding» لتطبيق الواجهة الرئيسية في الخلفية تغطي اللقطات (ليست من تطبيقنا)
adb shell settings put global hide_error_dialogs 1 > /dev/null 2>&1 || true
adb shell settings put secure anr_show_background 0 > /dev/null 2>&1 || true

# 1) الفحص الذاتي
adb logcat -c
adb shell am start -W -a android.intent.action.VIEW -d "almizan://selftest" "$APP" > /dev/null
found=""
for i in $(seq 1 120); do
  found=$(console | grep -m1 "MIZAN_SELFTEST" || true); [ -n "$found" ] && break; sleep 3
done
console > "$OUT/logcat-selftest.txt"
echo " - الفحص الذاتي: $(echo "$found" | sed 's/.*MIZAN_SELFTEST //' | cut -c1-400)"
errors selftest
shot selftest
if [ -z "$found" ]; then echo "لم تظهر نتيجة الفحص الذاتي خلال 6 دقائق"; tail -60 "$OUT/logcat-selftest.txt"; exit 1; fi
echo "$found" | sed 's/.*MIZAN_SELFTEST //' > "$OUT/selftest.json"

# 2) جولة الصفحات
printf '%s' '{"tour":["app-home","home","studio","view3d","final","request"],"dwell":20000}' > "$OUT/ci.json"
adb push "$OUT/ci.json" /data/local/tmp/mizan-ci.json > /dev/null
adb shell "cat /data/local/tmp/mizan-ci.json | run-as $APP sh -c 'mkdir -p files && cat > files/mizan-ci.json'"
adb shell am force-stop "$APP"; adb logcat -c
adb shell am start -W -n "$APP/.MainActivity" > /dev/null
i=0
for p in app-home home studio view3d final request; do
  line=""
  for k in $(seq 1 40); do line=$(console | grep -m1 "MZ_TOUR {\"step\":$i," || true); [ -n "$line" ] && break; sleep 1.5; done
  if [ -z "$line" ]; then echo " - $p: لم تظهر الصفحة"; i=$((i+1)); continue; fi
  echo " - $p: $(echo "$line" | sed 's/.*MZ_TOUR //' | cut -c1-330)"
  sleep $([ "$p" = view3d ] && echo 13 || echo 8)
  console | grep -m1 "MZ_TOUR_LATE {\"step\":$i," | sed 's/.*MZ_TOUR_LATE /   بعد 5 ث: /' | cut -c1-330
  [ "$p" = view3d ] && { adb shell dumpsys meminfo "$APP" > "$OUT/meminfo-view3d.txt"; grep -E "TOTAL PSS|Native Heap:|Graphics:|GL mtrack|EGL mtrack" "$OUT/meminfo-view3d.txt" | head -6 | sed 's/^/   /'; }
  shot "$p"
  i=$((i+1))
done
console > "$OUT/logcat-tour.txt"
errors tour
adb shell dumpsys meminfo "$APP" > "$OUT/meminfo.txt"
node -e '
const r = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
console.log(`selftest ${r.passed}/${r.total} in ${r.ms} ms on ${r.platform}`, r.gl ? JSON.stringify(r.gl) : "");
if (!r.ok) { console.log("FAILED:", (r.failed || []).join(" | ")); process.exit(1); }' "$OUT/selftest.json"
