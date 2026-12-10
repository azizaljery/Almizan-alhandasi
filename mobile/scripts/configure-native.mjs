// يضبط مشروعي Android وiOS بعد توليدهما (npx cap add): الأذونات ونصوصها العربية، والملفات في «الملفات» على iOS،
// وشريط النظام، وبيان الخصوصية، ورابط التطبيق almizan://، ورقم الإصدار، والتوقيع من متغيرات البيئة فقط (لا أسرار في المستودع).
// الاستعمال (من mobile/): node scripts/configure-native.mjs android|ios
import { readFileSync, writeFileSync, existsSync, copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const target = process.argv[2];
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const cfg = JSON.parse(readFileSync('capacitor.config.json', 'utf8'));
const version = process.env.MIZAN_APP_VERSION || pkg.version;
const build = Number(process.env.MIZAN_APP_BUILD || process.env.GITHUB_RUN_NUMBER || 1);
const SCHEME = 'almizan';
const edit = (file, fn) => { assert.ok(existsSync(file), 'غير موجود: ' + file); const before = readFileSync(file, 'utf8'), after = fn(before); writeFileSync(file, after); return before !== after; };

if (target === 'android') {
  const manifest = 'android/app/src/main/AndroidManifest.xml';
  edit(manifest, x => {
    // رابط التطبيق: almizan://selftest أو almizan://open/<صفحة> (للفحص الآلي ولفتح ملفات المشروع لاحقًا)
    if (!x.includes(`android:scheme="${SCHEME}"`)) x = x.replace(/(<activity[^>]*MainActivity[\s\S]*?<\/intent-filter>)/, `$1
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="${SCHEME}" />
            </intent-filter>`);
    // الكاميرا عبر تطبيق الكاميرا في الجهاز (لا إذن تخزين ولا إذن صور واسع؛ اختيار الصور بمنتقي النظام)
    if (!x.includes('android.media.action.IMAGE_CAPTURE')) x = x.replace(/<application/, `<queries>
        <intent><action android:name="android.media.action.IMAGE_CAPTURE" /></intent>
    </queries>
    <application`);
    if (!/android:supportsRtl="true"/.test(x)) x = x.replace(/<application/, '<application android:supportsRtl="true"');
    return x;
  });
  edit('android/app/build.gradle', x => {
    x = x.replace(/versionCode\s+\d+/, `versionCode ${build}`).replace(/versionName\s+"[^"]*"/, `versionName "${version}"`);
    // التوقيع: فقط إن وُجدت أسرار المخزن في بيئة البناء (GitHub Secrets)، وإلا تُبنى نسخة تجريبية موقّعة بمفتاح التصحيح
    if (!x.includes('MIZAN_SIGNING')) x += `
// MIZAN_SIGNING: من متغيرات البيئة فقط (ANDROID_KEYSTORE_PATH وكلمات المرور)؛ لا مفاتيح في المستودع
if (System.getenv("ANDROID_KEYSTORE_PATH")) {
    android {
        signingConfigs {
            release {
                storeFile file(System.getenv("ANDROID_KEYSTORE_PATH"))
                storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias System.getenv("ANDROID_KEY_ALIAS")
                keyPassword System.getenv("ANDROID_KEY_PASSWORD")
            }
        }
        buildTypes { release { signingConfig signingConfigs.release } }
    }
}
`;
    return x;
  });
  // مستوى API: Capacitor 8 يضبط compile/target 36 (اشتراط Google Play منذ 31 أغسطس 2026) و minSdk 24
  const vars = 'android/variables.gradle';
  if (existsSync(vars)) { const v = readFileSync(vars, 'utf8'); const t = Number((v.match(/targetSdkVersion\s*=\s*(\d+)/) || [])[1]); assert.ok(t >= 36, 'targetSdkVersion يجب ألا يقل عن 36 (Google Play): ' + t); }
  console.log(`Android configured: ${cfg.appId} ${version} (${build}), scheme ${SCHEME}://`);
} else if (target === 'ios') {
  const plist = 'ios/App/App/Info.plist';
  const keys = {
    NSCameraUsageDescription: 'يستخدم الميزان الهندسي الكاميرا لتصوير أرضك وموقعك وإضافة الصور إلى مشروعك وكتاب المشروع.',
    NSPhotoLibraryUsageDescription: 'لاختيار صور أرضك وموقعك من مكتبة الصور وإضافتها إلى مشروعك.',
    NSPhotoLibraryAddUsageDescription: 'لحفظ صور التصميم التي تختار حفظها في مكتبة صورك.',
    UIFileSharingEnabled: true, LSSupportsOpeningDocumentsInPlace: true, UIViewControllerBasedStatusBarAppearance: true,
    ITSAppUsesNonExemptEncryption: false, CFBundleDevelopmentRegion: 'ar',
  };
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  edit(plist, x => {
    for (const [k, v] of Object.entries(keys)) {
      const val = typeof v === 'boolean' ? `<${v}/>` : `<string>${esc(v)}</string>`;
      const re = new RegExp(`<key>${k}</key>\\s*(<string>[^<]*</string>|<true/>|<false/>)`);
      x = re.test(x) ? x.replace(re, `<key>${k}</key>\n\t${val}`) : x.replace(/<\/dict>\s*<\/plist>\s*$/, `\t<key>${k}</key>\n\t${val}\n</dict>\n</plist>\n`);
    }
    if (!x.includes('<key>CFBundleLocalizations</key>')) x = x.replace(/<\/dict>\s*<\/plist>\s*$/, '\t<key>CFBundleLocalizations</key>\n\t<array>\n\t\t<string>ar</string>\n\t</array>\n</dict>\n</plist>\n');
    if (!x.includes(`<string>${SCHEME}</string>`)) x = x.replace(/<\/dict>\s*<\/plist>\s*$/, `\t<key>CFBundleURLTypes</key>\n\t<array>\n\t\t<dict>\n\t\t\t<key>CFBundleURLName</key>\n\t\t\t<string>${cfg.appId}</string>\n\t\t\t<key>CFBundleURLSchemes</key>\n\t\t\t<array>\n\t\t\t\t<string>${SCHEME}</string>\n\t\t\t</array>\n\t\t</dict>\n\t</array>\n</dict>\n</plist>\n`);
    return x;
  });
  // بيان الخصوصية: يُنسخ إلى المجلد ثم يُضاف إلى موارد الهدف (scripts/ios-add-resource.rb في مسار البناء)
  mkdirSync('ios/App/App', { recursive: true });
  copyFileSync(join('native', 'ios', 'PrivacyInfo.xcprivacy'), 'ios/App/App/PrivacyInfo.xcprivacy');
  console.log(`iOS configured: ${cfg.appId} ${version} (${build}), scheme ${SCHEME}://, PrivacyInfo.xcprivacy copied`);
} else {
  console.error('الاستعمال: node scripts/configure-native.mjs android|ios'); process.exit(2);
}
