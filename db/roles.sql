-- الأدوار والطلبات (إضافية، IF NOT EXISTS؛ لا تمسّ جداول الإدارة الحالية):
--   npx wrangler d1 execute almizan-archive --remote --file db/roles.sql
-- الأدوار: المالك (حساب الإدارة الحالي admin_auth، كل الصلاحيات)، المراجع (حسابات يُنشئها المالك)،
-- المستخدم (صاحب الطلب: لا حساب، بل رقم طلب ومفتاح خاص يُعطى له مرة واحدة ويُحفظ مجزّأً).

-- حسابات المراجعين: يُنشئها المالك بكلمة سر مؤقتة يلزم تغييرها عند أول دخول.
CREATE TABLE IF NOT EXISTS staff_accounts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL, login TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('reviewer')),
  hash TEXT NOT NULL, salt TEXT NOT NULL, params TEXT NOT NULL,
  must_change INTEGER NOT NULL DEFAULT 1, disabled INTEGER NOT NULL DEFAULT 0, epoch INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
-- جلسات المراجعين: تجزئة الرمز فقط.
CREATE TABLE IF NOT EXISTS staff_sessions (
  token_hash TEXT PRIMARY KEY, account_id INTEGER NOT NULL, epoch INTEGER NOT NULL,
  created_at INTEGER NOT NULL, last_seen INTEGER NOT NULL, expires_at INTEGER NOT NULL
);
-- طلبات المستخدمين: مراجعة تصميم، أو تصميم جديد، أو تعديل. المفتاح الخاص لا يُخزَّن، بل تجزئته.
CREATE TABLE IF NOT EXISTS client_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('review', 'design', 'change')),
  status TEXT NOT NULL CHECK (status IN ('new', 'assigned', 'in_review', 'needs_changes', 'approved', 'closed')),
  title TEXT NOT NULL, message TEXT NOT NULL DEFAULT '',
  contact_name TEXT NOT NULL DEFAULT '', contact TEXT NOT NULL DEFAULT '',
  design_payload TEXT, design_bytes INTEGER NOT NULL DEFAULT 0,
  key_hash TEXT NOT NULL,
  assigned_to INTEGER, verdict TEXT, verdict_note TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_client_requests_status ON client_requests (status);
CREATE INDEX IF NOT EXISTS idx_client_requests_assigned ON client_requests (assigned_to);
-- سجل كل طلب: من فعل ماذا ومتى. visible=1 يراه صاحب الطلب، و0 داخلي للفريق.
CREATE TABLE IF NOT EXISTS request_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, request_id INTEGER NOT NULL, at TEXT NOT NULL,
  actor TEXT NOT NULL, kind TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', visible INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS idx_request_events_req ON request_events (request_id);
