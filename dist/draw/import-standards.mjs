// معايير تسمية الطبقات وأسماء الفراغات للاستيراد — مصادر موثقة، وكل تصنيف يحمل ثقته ومصدره. لا يُستنتج دور من اسم مجهول.
//
// المصادر:
//  [AIA]   U.S. National CAD Standard — AIA CAD Layer Guidelines (NCS v6): الحقل الأول للتخصص (A معماري، S إنشائي…)، ثم المجموعة الرئيسية
//          مثل WALL، DOOR، GLAZ (زجاج/نوافذ)، FURN، CLNG (أسقف)، ROOF، STRS، COLS، FLOR، ANNO، والمعدِّل DIMS/TEXT/PATT (تهشير).
//  [ISO]   ISO 13567-1/-2:2017 — حقول الطبقة: الوكيل (A=معماري) ثم رمز العنصر من نظام تصنيف وطني، ثم الرسم/العرض…
//  [SfB]   CI/SfB (المستعمل في الدنمارك/السويد/النرويج داخل حقل ISO 13567): (21) جدران خارجية، (22) جدران داخلية، (23) أرضيات، (24) أدراج،
//          (27) أسطح، (28) هيكل، (31) فتحات الجدران الخارجية، (32) فتحات الجدران الداخلية، (33) فتحات الأرضيات، (35) أسقف معلقة،
//          (37) فتحات الأسطح، (7-) تجهيزات، (8-) أثاث ومعدات منقولة، (9-) الموقع.
//  [UNI]   Uniclass 2015 (NBS): Ss_25_10 أنظمة الجدران، Pr_30_59 الأبواب والنوافذ، Ss_40 أنظمة الأثاث… (رموز تظهر أحيانًا في أسماء الطبقات).
//  [DIN]   DIN 276 (مجموعات التكلفة الألمانية): 330 جدران خارجية، 340 جدران داخلية، 334/344 فتحات… (تُستعمل في بعض أسماء الطبقات).
//  [KW]    كلمات متعددة اللغات في أسماء الطبقات (عربي، إنجليزي، فرنسي، ألماني، إسباني، تركي، دنماركي) — ثقة متوسطة.

export const ROLES = Object.freeze(['wall', 'door', 'window', 'opening', 'furniture', 'dimension', 'annotation', 'ceiling', 'roof', 'stair', 'column', 'floor', 'site', 'hatch', 'unknown']);
export const ARCHITECTURAL = new Set(['wall', 'door', 'window', 'opening', 'column', 'stair']);
export const NON_ARCHITECTURAL = new Set(['furniture', 'dimension', 'annotation', 'ceiling', 'roof', 'site', 'hatch', 'floor']);

const AIA = [[/-DIMS?\b/i, 'dimension'], [/^[A-Z]-?WALL/i, 'wall'], [/^[A-Z]-?DOOR/i, 'door'], [/^[A-Z]-?GLAZ/i, 'window'], [/^[A-Z]-?WIND/i, 'window'], [/^[A-Z]-?FURN/i, 'furniture'], [/^[A-Z]-?EQPM/i, 'furniture'],
  [/^[A-Z]-?CLNG/i, 'ceiling'], [/^[A-Z]-?ROOF/i, 'roof'], [/^[A-Z]-?STRS/i, 'stair'], [/^[A-Z]-?COLS/i, 'column'], [/^S-?COLS/i, 'column'], [/^[A-Z]-?FLOR/i, 'floor'],
  [/^[A-Z]-?ANNO/i, 'annotation'], [/-DIMS?\b/i, 'dimension'], [/-PATT|-HATC/i, 'hatch'], [/^[A-Z]-?AREA/i, 'annotation'], [/^C-|^L-/i, 'site']];
// ISO 13567 بحقل تصنيف SfB: حرف الوكيل ثم رقمان أو ثلاثة (مثل A21----، A22--U-، A314---، A321---)
const SFB = { '21': 'wall', '22': 'wall', '23': 'floor', '24': 'stair', '27': 'roof', '28': 'column', '31': 'opening', '32': 'opening', '33': 'floor', '34': 'annotation', '35': 'ceiling', '37': 'roof', '7': 'furniture', '8': 'furniture', '9': 'site', '0': 'annotation' };
const KW = [[/wall|murs?\b|w[aä]nde?\b|muro|parede|duvar|væg|vaeg|جدار|حائط|جدران/i, 'wall'], [/door|porte|t[uü]r\b|puerta|kap[iı]|d[oø]r\b|باب|أبواب/i, 'door'],
  [/window|fen[eê]tre|fenster|ventana|pencere|vindue|نافذ|شباك|زجاج/i, 'window'], [/furn|mobil|m[oö]bel|mueble|mobilya|inventar|أثاث|فرش/i, 'furniture'],
  [/dim|cote|bema[sß]|cota|[oö]l[cç][uü]|m[aå]l|أبعاد|بعد/i, 'dimension'], [/text|texte|schrift|texto|yaz[iı]|tekst|anno|نص|كتاب/i, 'annotation'],
  [/ceil|plafond|decke|techo|tavan|loft|سقف/i, 'ceiling'], [/roof|toit|dach|tejado|çat[iı]|tag\b|سطح/i, 'roof'], [/stair|escal|treppe|merdiven|trappe|درج|سلم/i, 'stair'],
  [/col(umn)?s?\b|poteau|st[uü]tze|columna|kolon|s[oø]jle|عمود|أعمدة/i, 'column'], [/hatch|hachur|schraff|sombread|tarama|skravur|تهشير/i, 'hatch'], [/defpoints|viewport|vport|frame|titel|title|tegning|layout/i, 'annotation']];

/** يصنّف اسم طبقة: { role, confidence: 'high'|'medium'|'low', source } — المجهول «unknown» بثقة منخفضة ولا يُفترض دوره. */
export function classifyLayer(name) {
  const n = String(name || '').trim();
  if (!n || n === '0') return { role: 'unknown', confidence: 'low', source: 'default-layer' };
  for (const [re, role] of AIA) if (re.test(n)) return { role, confidence: 'high', source: 'AIA/NCS' };
  const iso = n.match(/^[A-Z]([0-9])([0-9])?([0-9])?/i);
  if (iso) { const two = (iso[1] || '') + (iso[2] || ''), one = iso[1]; const role = SFB[two] || (iso[2] === undefined ? SFB[one] : null) || (/^[789]$/.test(one) ? SFB[one] : null);
    if (role) return { role, confidence: 'high', source: `ISO 13567 + CI/SfB (${two || one})` }; }
  for (const [re, role] of KW) if (re.test(n)) return { role, confidence: 'medium', source: 'keyword' };
  return { role: 'unknown', confidence: 'low', source: 'none' };
}

// أسماء الفراغات متعددة اللغات → نوع الغرفة في الميزان. التطابق الكامل للكلمة ثقة عالية؛ الجزئي متوسطة.
const ROOM_DICT = [
  ['majlis', ['مجلس', 'ديوانية', 'majlis', 'diwan', 'guest room', 'reception', 'salon', 'salle de réception', 'empfang']],
  ['master', ['ماستر', 'نوم رئيسية', 'غرفة النوم الرئيسية', 'master', 'master bedroom', 'suite parentale', 'elternschlafzimmer']],
  ['bedroom', ['نوم', 'غرفة نوم', 'bedroom', 'bed', 'chambre', 'schlafzimmer', 'dormitorio', 'yatak odası', 'soveværelse', 'værelse', 'sovrum']],
  ['kitchen', ['مطبخ', 'kitchen', 'cuisine', 'küche', 'kueche', 'cocina', 'mutfak', 'køkken', 'kök', 'pantry']],
  ['dining', ['طعام', 'سفرة', 'dining', 'salle à manger', 'esszimmer', 'comedor', 'yemek odası', 'spisestue', 'matsal']],
  ['living', ['صالة', 'معيشة', 'جلوس', 'living', 'lounge', 'family', 'hall', 'séjour', 'wohnzimmer', 'salón', 'oturma', 'stue', 'vardagsrum']],
  ['bath', ['حمام', 'دورة مياه', 'مغاسل', 'wc', 'toilet', 'bath', 'bathroom', 'salle de bain', 'bad', 'baño', 'banyo', 'toilette', 'badeværelse']],
  ['entrance', ['مدخل', 'entrance', 'entry', 'foyer', 'lobby', 'entrée', 'eingang', 'diele', 'entrada', 'giriş', 'entré', 'vindfang']],
  ['corridor', ['ممر', 'corridor', 'hallway', 'passage', 'couloir', 'flur', 'gang', 'pasillo', 'koridor']],
  ['stairs', ['درج', 'سلم', 'stair', 'stairs', 'escalier', 'treppe', 'escalera', 'merdiven', 'trappe']],
  ['laundry', ['غسيل', 'laundry', 'buanderie', 'waschküche', 'lavandería', 'çamaşır', 'vaskerum', 'bryggers']],
  ['storage', ['مستودع', 'مخزن', 'خزانة', 'ملابس', 'store', 'storage', 'closet', 'wardrobe', 'débarras', 'abstellraum', 'almacén', 'depo', 'depot', 'skab', 'förråd']],
  ['service', ['خادمة', 'سائق', 'maid', 'driver', 'staff']],
  ['balcony', ['شرفة', 'بلكونة', 'تراس', 'balcony', 'terrace', 'veranda', 'loggia', 'balcon', 'terrasse', 'balkon', 'terraza', 'altan']],
  ['office', ['مكتب', 'office', 'study', 'bureau', 'arbeitszimmer', 'büro', 'despacho', 'çalışma odası', 'kontor']],
  ['garage', ['كراج', 'مرآب', 'garage', 'parking', 'carport', 'garaje', 'otopark', 'carport']],
  ['courtyard', ['فناء', 'حوش', 'courtyard', 'patio', 'cour', 'innenhof', 'avlu', 'gårdhave']],
];
const norm = s => String(s).toLowerCase().replace(/[ًٌٍَُِّْـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/\s+/g, ' ').trim();
/** يعيد { type, confidence, matched } أو null. */
export function roomTypeOf(text) {
  const t = norm(text); if (!t || /^[\d.,\s]*(m2|m²|م²)?$/.test(t)) return null;
  for (const [type, words] of ROOM_DICT) for (const w of words) { const n = norm(w); if (t === n || new RegExp(`(^|[\\s\\d-])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[\\s\\d-])`, 'u').test(t)) return { type, confidence: t === n ? 'high' : 'medium', matched: w }; }
  for (const [type, words] of ROOM_DICT) for (const w of words) if (norm(w).length >= 4 && t.includes(norm(w))) return { type, confidence: 'low', matched: w };
  return null;
}

export default { ROLES, ARCHITECTURAL, NON_ARCHITECTURAL, classifyLayer, roomTypeOf };
