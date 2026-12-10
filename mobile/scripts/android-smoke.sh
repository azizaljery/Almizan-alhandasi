#!/usr/bin/env bash
# فحص النسخة التجريبية على محاكي Android: تثبيت، فتح الفحص الذاتي برابط almizan://، قراءة النتيجة من سجل الجهاز،
# لقطات الشاشات الرئيسية، واستهلاك الذاكرة. يفشل إن فشل أي فحص هندسي.
set -u
APP=sa.almizan.handasi APK=${1:-app-debug.apk} OUT=${2:-android-report}
mkdir -p "$OUT"
adb install -r "$APK" || exit 1
adb logcat -c
adb shell am start -W -a android.intent.action.VIEW -d "almizan://selftest" "$APP"
found=""
for i in $(seq 1 120); do
  line=$(adb logcat -d -s Capacitor/Console:* chromium:* | grep -m1 "MIZAN_SELFTEST" || true)
  if [ -n "$line" ]; then found="$line"; break; fi
  sleep 3
done
adb exec-out screencap -p > "$OUT/selftest.png"
adb logcat -d -s Capacitor/Console:* Capacitor:* chromium:* > "$OUT/logcat.txt"
if [ -z "$found" ]; then echo "لم تظهر نتيجة الفحص الذاتي خلال 6 دقائق"; exit 1; fi
echo "$found" | sed 's/.*MIZAN_SELFTEST //' > "$OUT/selftest.json"
for p in app-home home studio view3d final; do
  adb shell am start -a android.intent.action.VIEW -d "almizan://open/$p" "$APP" >/dev/null
  sleep 15
  adb exec-out screencap -p > "$OUT/$p.png"
done
adb shell dumpsys meminfo "$APP" > "$OUT/meminfo.txt"
node -e '
const r = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
console.log(`selftest ${r.passed}/${r.total} in ${r.ms} ms on ${r.platform}`, r.gl ? JSON.stringify(r.gl) : "");
if (!r.ok) { console.log("FAILED:", r.failed.join(" | ")); process.exit(1); }' "$OUT/selftest.json"
