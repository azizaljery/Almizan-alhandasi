#!/usr/bin/env bash
# فحص نسخة iOS على المحاكي (iPhone ثم iPad):
# 1) تثبيت التطبيق، ثم لكل صفحة: كتابة mizan-ci.json في مجلد التطبيق الخاص (Library) وإعادة التشغيل مع التقاط سجل التطبيق.
#    (لا نعتمد على simctl openurl لأن iOS قد يعرض تنبيه «فتح في التطبيق؟» فيتوقف الفحص.)
# 2) الفحص الذاتي الهندسي داخل التطبيق (MIZAN_SELFTEST في السجل) — يفشل المسار إن فشل أي فحص.
# 3) لقطات الصفحات الرئيسية + نسخ مصغّرة في السجل (MZSHOT) لمراجعتها دون تنزيل الملفات، وأخطاء JavaScript لكل صفحة، وذاكرة العمليات.
# 4) تجربة رابط almizan:// أثناء عمل التطبيق (معلومة فقط، لا تُفشل المسار).
set -u
APP_ID=sa.almizan.handasi APP=${1:?App.app} OUT=${2:-ios-report}
mkdir -p "$OUT"

# أحدث نظام iOS متاح، ثم أول جهاز يطابق التفضيلات بالترتيب
pick() {
  xcrun simctl list devices available -j | node -e '
const d = JSON.parse(require("fs").readFileSync(0, "utf8")); const prefs = process.argv.slice(1).map(p => new RegExp(p));
const ver = k => (k.match(/iOS-(\d+)-(\d+)/) || [0, 0, 0]).slice(1).map(Number);
const runtimes = Object.keys(d.devices).filter(k => /iOS/.test(k)).sort((a, b) => { const [x1, y1] = ver(a), [x2, y2] = ver(b); return x2 - x1 || y2 - y1; });
for (const p of prefs) for (const r of runtimes) { const m = d.devices[r].find(x => p.test(x.name)); if (m) { console.log(m.udid + " " + m.name + " (" + r.split(".").pop() + ")"); process.exit(0); } }' "$@"
}

shot() { # $1 udid  $2 name
  local f="$OUT/$2.png"
  xcrun simctl io "$1" screenshot "$f" >/dev/null 2>&1 || return 0
  if sips -s format jpeg -s formatOptions 38 -Z 560 "$f" --out "$OUT/$2.small.jpg" >/dev/null 2>&1; then
    base64 -i "$OUT/$2.small.jpg" | tr -d '\n' | fold -w 8000 | awk -v n="$2" '{ print "MZSHOT " n " " NR " " $0 }'
  fi
}

launch_with() { # $1 udid  $2 log  $3 json — يكتب ملف الفحص في Library ثم يعيد تشغيل التطبيق مع سجله
  local C w
  C=$(xcrun simctl get_app_container "$1" "$APP_ID" data) || { echo "لا حاوية بيانات للتطبيق"; return 1; }
  mkdir -p "$C/Library"; printf '%s' "$3" > "$C/Library/mizan-ci.json"
  xcrun simctl terminate "$1" "$APP_ID" >/dev/null 2>&1 || true
  for w in $(seq 1 20); do pgrep -f "App.app/App" >/dev/null || break; sleep 0.5; done
  xcrun simctl launch --console-pty "$1" "$APP_ID" > "$OUT/$2" 2>&1 &
  sleep 3
  grep -qiE "error|failed" <(head -5 "$OUT/$2") && { echo "   تعذّر التشغيل:"; head -5 "$OUT/$2" | sed 's/^/     /'; }
  return 0
}

js_errors() { # أخطاء JavaScript وأخطاء الإضافات في سجل الصفحة
  local n; n=$(grep -cE "\[error\]|ERROR MESSAGE" "$1" 2>/dev/null); n=${n:-0}
  echo "   أخطاء السجل: $n"; [ "$n" -gt 0 ] && grep -E "\[error\]|ERROR MESSAGE" "$1" | head -6 | cut -c1-300 | sed 's/^/     /'
  return 0
}

mem() { # ذاكرة عملية التطبيق وعمليات WebKit (تقريبية: قد تشمل عمليات WebKit أخرى على المحاكي)
  ps -axo rss=,command= | grep -E "App\.app/App( |$)|com\.apple\.WebKit\.(WebContent|GPU)" | grep -v grep | awk '{ printf "   ذاكرة %6.1f MB  %s\n", $1/1024, $NF }' | head -6
}

run_on() { # $1 tag  $2.. تفضيلات اسم الجهاز
  local TAG=$1; shift
  local LINE UDID; LINE=$(pick "$@"); UDID=${LINE%% *}
  [ -z "$UDID" ] && { echo "لا محاكي مناسب لـ $TAG"; return 1; }
  echo "== $TAG: ${LINE#* }"
  xcrun simctl boot "$UDID" 2>/dev/null || true
  xcrun simctl bootstatus "$UDID" -b > /dev/null
  xcrun simctl install "$UDID" "$APP" || return 1

  # الفحص الذاتي
  launch_with "$UDID" "$TAG-selftest.log" '{"open":"app-selftest"}' || return 1
  for k in $(seq 1 120); do grep -q "MIZAN_SELFTEST" "$OUT/$TAG-selftest.log" && break; sleep 3; done
  grep -m1 "MIZAN_SELFTEST" "$OUT/$TAG-selftest.log" | sed 's/.*MIZAN_SELFTEST //' > "$OUT/$TAG-selftest.json"
  echo " - الفحص الذاتي: $(head -c 400 "$OUT/$TAG-selftest.json")"
  js_errors "$OUT/$TAG-selftest.log"
  shot "$UDID" "$TAG-selftest"

  # جولة الصفحات الرئيسية في تشغيل واحد: التطبيق يتنقّل بنفسه ويكتب MZ_TOUR بمقاسات العرض لكل صفحة
  local PAGES=(app-home home studio view3d final request) step=0 k
  launch_with "$UDID" "$TAG-tour.log" '{"tour":["app-home","home","studio","view3d","final","request"],"dwell":20000}' || return 1
  for p in "${PAGES[@]}"; do
    local ok=""
    for k in $(seq 1 40); do grep -q "MZ_TOUR {\"step\":$step," "$OUT/$TAG-tour.log" && { ok=1; break; }; sleep 1.5; done
    if [ -z "$ok" ]; then echo " - $p: لم تظهر الصفحة"; step=$((step+1)); continue; fi
    echo " - $p: $(grep -m1 "MZ_TOUR {\"step\":$step," "$OUT/$TAG-tour.log" | sed 's/.*MZ_TOUR //' | cut -c1-330)"
    sleep $([ "$p" = view3d ] && echo 13 || echo 8)
    grep -m1 "MZ_TOUR_LATE {\"step\":$step," "$OUT/$TAG-tour.log" | sed 's/.*MZ_TOUR_LATE /   بعد 5 ث: /' | cut -c1-330
    [ "$p" = view3d ] && mem
    shot "$UDID" "$TAG-$p"
    step=$((step+1))
  done
  js_errors "$OUT/$TAG-tour.log"
  grep "MZ_KB" "$OUT/$TAG-tour.log" | head -3 | sed 's/^/   لوحة المفاتيح: /'

  # رابط almizan:// من خارج التطبيق (معلومة: iOS يعرض تنبيه «فتح في التطبيق؟» لروابط simctl openurl)
  xcrun simctl openurl "$UDID" "almizan://open/studio" >/dev/null 2>&1 &
  sleep 8
  shot "$UDID" "$TAG-deeplink"

  xcrun simctl terminate "$UDID" "$APP_ID" >/dev/null 2>&1 || true
  xcrun simctl shutdown "$UDID" >/dev/null 2>&1 || true
}

run_on iphone "^iPhone 17 Pro$" "^iPhone 16 Pro$" "^iPhone 17$" "^iPhone 16$" "^iPhone 1[5-9]" "^iPhone"
run_on ipad "^iPad Pro 13" "^iPad Pro 11" "^iPad Pro" "^iPad Air" "^iPad" || echo "تعذّر فحص iPad"

test -s "$OUT/iphone-selftest.json" || { echo "لم تظهر نتيجة الفحص الذاتي على iPhone"; tail -60 "$OUT/iphone-selftest.log"; exit 1; }
node -e '
const fs = require("fs"); let bad = 0;
for (const t of ["iphone", "ipad"]) { const f = process.argv[1] + "/" + t + "-selftest.json"; if (!fs.existsSync(f) || !fs.statSync(f).size) { console.log(t + ": لا نتيجة"); continue; }
  const r = JSON.parse(fs.readFileSync(f, "utf8")); console.log(`${t}: selftest ${r.passed}/${r.total} in ${r.ms} ms`, JSON.stringify(r.gl || {})); if (!r.ok) { bad++; console.log("FAILED:", (r.failed || []).join(" | ")); } }
process.exit(bad ? 1 : 0);' "$OUT"
