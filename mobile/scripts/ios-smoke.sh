#!/usr/bin/env bash
# فحص نسخة iOS على المحاكي: تثبيت، تشغيل مع التقاط سجل التطبيق، فتح الفحص الذاتي برابط almizan://، لقطات iPhone وiPad.
set -u
APP_ID=sa.almizan.handasi APP=${1:?App.app} OUT=${2:-ios-report}
mkdir -p "$OUT"
pick() { xcrun simctl list devices available -j | node -e 'const d=JSON.parse(require("fs").readFileSync(0));const want=process.argv[1];const all=Object.entries(d.devices).filter(([r])=>/iOS/.test(r)).flatMap(([,l])=>l);const m=all.filter(x=>x.name.startsWith(want));console.log((m.at(-1)||{}).udid||"")' "$1"; }
run_on() {
  local NAME=$1 TAG=$2 UDID; UDID=$(pick "$NAME"); [ -z "$UDID" ] && { echo "لا محاكي $NAME"; return 1; }
  xcrun simctl boot "$UDID" 2>/dev/null || true; xcrun simctl bootstatus "$UDID" -b
  xcrun simctl install "$UDID" "$APP"
  xcrun simctl launch --console-pty --terminate-running-process "$UDID" "$APP_ID" > "$OUT/$TAG-console.log" 2>&1 &
  sleep 20
  xcrun simctl openurl "$UDID" "almizan://selftest"
  for i in $(seq 1 100); do grep -q "MIZAN_SELFTEST" "$OUT/$TAG-console.log" && break; sleep 3; done
  xcrun simctl io "$UDID" screenshot "$OUT/$TAG-selftest.png"
  for p in app-home studio view3d final; do xcrun simctl openurl "$UDID" "almizan://open/$p"; sleep 14; xcrun simctl io "$UDID" screenshot "$OUT/$TAG-$p.png"; done
  grep -m1 "MIZAN_SELFTEST" "$OUT/$TAG-console.log" | sed 's/.*MIZAN_SELFTEST //' > "$OUT/$TAG-selftest.json"
  xcrun simctl shutdown "$UDID" || true
}
run_on "iPhone" iphone
run_on "iPad" ipad || true
test -s "$OUT/iphone-selftest.json" || { echo "لم تظهر نتيجة الفحص الذاتي على iPhone"; tail -50 "$OUT/iphone-console.log"; exit 1; }
node -e '
const fs = require("fs"); let bad = 0;
for (const t of ["iphone", "ipad"]) { const f = process.argv[1] + "/" + t + "-selftest.json"; if (!fs.existsSync(f) || !fs.statSync(f).size) continue;
  const r = JSON.parse(fs.readFileSync(f, "utf8")); console.log(`${t}: selftest ${r.passed}/${r.total} in ${r.ms} ms`, JSON.stringify(r.gl || {})); if (!r.ok) { bad++; console.log("FAILED:", r.failed.join(" | ")); } }
process.exit(bad ? 1 : 0);' "$OUT"
