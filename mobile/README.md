# تطبيقا الميزان الهندسي — iOS وAndroid

## البنية: مصدر واحد

- **الموقع** يُبنى بـ `node scripts/build.mjs` إلى `dist/client`، ويُنشر كما هو دون أي تغيير.
- **نسخة التطبيق** تُبنى من `dist/client` نفسه بـ `node scripts/build-app.mjs` إلى `dist/app`:
  - تُستبعد لوحة الإدارة.
  - يُحقن غلاف التطبيق من `mobile/web/` في كل صفحة:
    - `app-boot.js`: يعمل قبل أي نص في الصفحة.
    - `app-shell.mjs` و`app-shell.css`.
    - صفحتا «مشاريعي» والفحص الذاتي.
- **المحركات واحدة:** شرعاء وعزيز وMizan Score والمولّد والمرسم و3D والمخرجات هي ملفات `dist/` نفسها. يتحقق اختبار `tests/mobile-app.test.mjs` أنها متطابقة حرفيًا.
- **Capacitor 8** (`mobile/capacitor.config.json`) يحمّل `dist/app` من داخل التطبيق. لا يوجد `server.url`، فالتطبيق ليس إطارًا يعرض الموقع من الإنترنت.
- **مسارات `/api`** تذهب إلى خادم الميزان نفسه بلا ملفات تعريف ارتباط. يقبل الخادم أصلي التطبيق (`capacitor://localhost` و`https://localhost`) عبر `worker/app-origin.mjs`. الإدارة مرفوضة من التطبيق.

## ما يضيفه التطبيق

| الميزة | الملف |
|---|---|
| شريط تبويب للجوال وشريط جانبي للتابلت، مناطق الأمان، زر الرجوع في Android، شريط «بلا اتصال» | `web/app-shell.mjs`، `web/app-shell.css` |
| «مشاريعي»: مكتبة المشاريع على ملفات الجهاز، مشروع جديد، فتح ملف مشروع ومشاركته، المزامنة | `web/app-home.mjs`، `dist/project-library.mjs`، `dist/project-sync.mjs` |
| حفظ المخرجات ومشاركتها (الكتاب، اللوحة، DXF، ZIP، Excel) | `web/app-boot.js` → `web/native.mjs` (Filesystem + Share) |
| الكاميرا لصور الأرض (تظهر في المخرجات وكتاب المشروع) | `dist/site-photos.mjs` (الموقع أيضًا بحقل ملف) |
| القلم واللمس في المرسم: راحة اليد لا ترسم، والإصبع يحرّك مع القلم، والالتقاط أعرض للإصبع | `dist/draw/editor/editor.mjs` (يستفيد منه الموقع على iPad أيضًا) |
| روابط `almizan://selftest` و`almizan://open/<صفحة>` | `web/app-links.mjs` |
| الفحص الذاتي للمحركات الهندسية على الجهاز | `web/app-selftest.mjs` |

**أين تُحفظ الملفات على الجهاز:** مكتبة المشاريع في مجلد التطبيق الخاص (`Library` في iOS، ومجلد ملفات التطبيق في Android)، فلا تظهر في تطبيق «الملفات». الملفات التي يحفظها المستخدم أو يشاركها تُنسخ في `Documents` في iOS، فتظهر في «الملفات ← على iPhone ← الميزان الهندسي».

**الفحص الآلي على المحاكيات:** سكربت الفحص يكتب `mizan-ci.json` (مثل `{"open":"app-selftest"}`) في مجلد التطبيق الخاص قبل التشغيل. يفتح الغلاف الصفحة المطلوبة مرة واحدة ثم يحذف الملف. لا يكتبه إلا من يصل إلى حاوية التطبيق، ولا يفتح إلا صفحات القائمة البيضاء نفسها لروابط `almizan://`.

## البناء محليًا

يحتاج إلى شبكة وNode 22 وJDK 21 وAndroid SDK. ولـ iOS يحتاج إلى macOS وXcode 26.

```bash
npm ci && node scripts/build.mjs
cd mobile && npm install && cd ..
node scripts/build-app.mjs
cd mobile
npx cap add android && npx capacitor-assets generate --android && node scripts/configure-native.mjs android && npx cap sync android
npx cap add ios && npx capacitor-assets generate --ios && node scripts/configure-native.mjs ios && ruby scripts/ios-add-resource.rb ios/App/App.xcodeproj App/PrivacyInfo.xcprivacy && npx cap sync ios
```

المجلدان `android/` و`ios/` يُولَّدان في كل بناء ولا يُحفظان في المستودع. كل تخصيص لهما في `scripts/configure-native.mjs`.

## GitHub Actions (`.github/workflows/mobile.yml`)

| المهمة | ماذا تفعل |
|---|---|
| `web` | اختبارات التطبيق، ثم `dist/app` بالخطوط المحلية |
| `android` | APK تجريبي (موقّع بمفتاح التصحيح)، وAAB موقّع إن وُجدت أسرار المخزن |
| `android-device-test` | محاكي Android (API 35): الفحص الذاتي برابط `almizan://`، ولقطات الصفحات وأخطاء JavaScript لكل صفحة، واستهلاك الذاكرة بعد 3D |
| `ios` | بناء للمحاكي وفحص Info.plist وبيان الخصوصية، ثم الفحص الذاتي ولقطات الصفحات وأخطاء JavaScript على iPhone وiPad |
| `testflight` | يدوي فقط (`workflow_dispatch` مع `testflight=true`) وبأسرار التوقيع. يرفع إلى App Store Connect للاختبار ولا ينشر في المتجر |

### الأسرار (تُضبط في GitHub، لا في المستودع)

- **Android:** `ANDROID_KEYSTORE_BASE64`، `ANDROID_KEYSTORE_PASSWORD`، `ANDROID_KEY_ALIAS`، `ANDROID_KEY_PASSWORD`
- **iOS / TestFlight:** `APPLE_TEAM_ID`، `ASC_KEY_ID`، `ASC_ISSUER_ID`، `ASC_KEY_P8_BASE64` (مفتاح App Store Connect API بدور App Manager)

## الأيقونات وشاشة الافتتاح

مولّدة من شعار الميزان (`dist/assets/mizan-logo.svg`) بـ `node mobile/scripts/make-icons.mjs`، وتوجد في `mobile/assets/`. يوزّعها `@capacitor/assets` على مقاسات كل منصة أثناء البناء.
