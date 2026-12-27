// Deep Current — standalone web app (fresh implementation, no dependencies)
// Node 24, built-in http + node:sqlite only. No API keys in code.
// Env (never committed): GROQ_API_KEY, GOOGLE_OAUTH_CLIENT_ID,
// GOOGLE_OAUTH_CLIENT_SECRET, GOOGLE_OAUTH_REDIRECT_URI,
// TOKEN_ENCRYPTION_KEY, PORT, PUBLIC_URL, DATABASE_URL (reserved; SQLite default).
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { DatabaseSync } = require('node:sqlite');

// ---------- binary assets (text-only repo workaround) ----------
// GitHub's snapshot push accepts UTF-8 text only, so the three binary
// assets (icons + Ripple art) are stored as base64 in assets-b64.js and
// decoded to public/assets/ on startup if the real files are missing.
// If real files were uploaded via the GitHub web UI, they take precedence.
try {
  const ASSETS_DIR = path.join(__dirname, 'public', 'assets');
  const b64 = require('./assets-b64.js');
  fs.mkdirSync(ASSETS_DIR, { recursive: true });
  // Rewrite when missing OR size differs, so an optimized asset shipped in
  // assets-b64.js replaces a stale larger copy already on disk (fastpaint1).
  for (const f of ['icon-192.png', 'icon-512.png', 'ripple-3d.webp', 'og-card.png']) {
    if (!b64[f]) continue;
    const buf = Buffer.from(b64[f], 'base64');
    const dest = path.join(ASSETS_DIR, f);
    let cur = null; try { cur = fs.statSync(dest).size; } catch {}
    if (cur !== buf.length) fs.writeFileSync(dest, buf);
  }
} catch (e) { console.error('asset decode skipped:', e.message); }

const PORT = Number(process.env.PORT || 3000);
const PUBLIC_URL = (process.env.PUBLIC_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
const OWNER_EMAIL = 'donaldjenkins880@gmail.com';
// Don operates Deep Current from both his personal Google account and the
// Deep Current business account. Either signed-in account is the owner for
// consent/owner purposes; accepting only the personal address caused the
// connector consent loop when Don was signed in as the business account.
const OWNER_EMAILS = [OWNER_EMAIL, 'deepcurrentaiofficial@gmail.com'];
const isOwnerEmail = (email) => !!email && OWNER_EMAILS.includes(String(email).trim().toLowerCase());
const DB_PATH = process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith('sqlite:')
  ? process.env.DATABASE_URL.slice('sqlite:'.length)
  : path.join(__dirname, 'data', 'deep-current.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, google_sub TEXT UNIQUE, email TEXT, name TEXT, picture TEXT,
  premium INTEGER NOT NULL DEFAULT 0, is_owner INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS conversations (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, title TEXT NOT NULL DEFAULT 'New chat', created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL, role TEXT NOT NULL, content TEXT NOT NULL, model TEXT, sources TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS memories (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, fact TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS goals (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, type TEXT NOT NULL DEFAULT 'goal', title TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'active', due_date TEXT, notes TEXT DEFAULT '', facts TEXT DEFAULT '{}', advocate_draft TEXT, background_report TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS reports (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, message_id TEXT, reason TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS oauth_states (state TEXT PRIMARY KEY, provider TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS tokens (user_id TEXT NOT NULL, provider TEXT NOT NULL, access_token TEXT NOT NULL, refresh_token TEXT, expires_at INTEGER, scopes TEXT, PRIMARY KEY (user_id, provider));
CREATE TABLE IF NOT EXISTS drafts (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, kind TEXT NOT NULL, payload TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS usage (user_id TEXT NOT NULL, day TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, day));
CREATE TABLE IF NOT EXISTS deletion_requests (id TEXT PRIMARY KEY, email TEXT NOT NULL, reason TEXT DEFAULT '', created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS premium_claims (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, account_email TEXT, payment_email TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', stripe_session TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), resolved_at TEXT);
CREATE TABLE IF NOT EXISTS referral_codes (user_id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS referrals (referred_user_id TEXT PRIMARY KEY, referrer_user_id TEXT NOT NULL, code TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS referral_earnings (id TEXT PRIMARY KEY, referrer_user_id TEXT NOT NULL, referred_user_id TEXT NOT NULL, claim_id TEXT UNIQUE, sale_cents INTEGER NOT NULL, commission_cents INTEGER NOT NULL, commission_percent INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL DEFAULT (datetime('now')), resolved_at TEXT);
CREATE TABLE IF NOT EXISTS site_feedback (id TEXT PRIMARY KEY, user_id TEXT, email TEXT, like TEXT DEFAULT '', audience TEXT DEFAULT 'visitor', worked TEXT DEFAULT '', fix TEXT DEFAULT '', page TEXT DEFAULT '/', created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS reminders (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, text TEXT NOT NULL, remind_at TEXT, done INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS saved_links (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, title TEXT DEFAULT '', url TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS team_contacts (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', email TEXT NOT NULL, role TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE(user_id,email));
CREATE TABLE IF NOT EXISTS referral_payouts (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, amount_cents INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'requested', note TEXT DEFAULT '', created_at TEXT NOT NULL DEFAULT (datetime('now')), resolved_at TEXT);
CREATE TABLE IF NOT EXISTS customers (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'lead', notes TEXT NOT NULL DEFAULT '', last_contact_at TEXT, next_followup_date TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS business_profile (user_id TEXT PRIMARY KEY, business_name TEXT NOT NULL DEFAULT '', review_link TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS business_agents (user_id TEXT NOT NULL, agent_key TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1, schedule TEXT NOT NULL DEFAULT 'daily', config TEXT NOT NULL DEFAULT '{}', last_run_at TEXT, next_run_at TEXT, name TEXT NOT NULL DEFAULT '', icon TEXT NOT NULL DEFAULT '🤖', description TEXT NOT NULL DEFAULT '', purpose TEXT NOT NULL DEFAULT '', kind TEXT NOT NULL DEFAULT 'task', is_preset INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (user_id, agent_key));
CREATE TABLE IF NOT EXISTS agent_runs (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, agent_key TEXT NOT NULL, trigger TEXT NOT NULL DEFAULT 'manual', checked INTEGER NOT NULL DEFAULT 0, prepared INTEGER NOT NULL DEFAULT 0, summary TEXT NOT NULL DEFAULT '', draft_ids TEXT NOT NULL DEFAULT '[]', created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS oauth_clients (client_id TEXT PRIMARY KEY, secret_hash TEXT, name TEXT NOT NULL DEFAULT '', redirect_uris TEXT NOT NULL DEFAULT '[]', auth_method TEXT NOT NULL DEFAULT 'client_secret_basic', created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS oauth_codes (code_hash TEXT PRIMARY KEY, client_id TEXT NOT NULL, user_id TEXT NOT NULL, redirect_uri TEXT NOT NULL, scope TEXT NOT NULL DEFAULT '', code_challenge TEXT, code_challenge_method TEXT, expires_at INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS bridge_tokens (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, client_id TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'access', scope TEXT NOT NULL DEFAULT '', expires_at INTEGER NOT NULL, revoked INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')), last_used_at TEXT);
CREATE TABLE IF NOT EXISTS bridge_audit (id TEXT PRIMARY KEY, user_id TEXT, client_id TEXT, method TEXT NOT NULL, path TEXT NOT NULL, action TEXT NOT NULL DEFAULT '', status INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS business_documents (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, customer_id TEXT, kind TEXT NOT NULL, number TEXT NOT NULL, title TEXT NOT NULL DEFAULT '', line_items TEXT NOT NULL DEFAULT '[]', total_cents INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'draft', due_date TEXT, notes TEXT NOT NULL DEFAULT '', sent_at TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
`);
// referral columns on older DBs
for (const [t,c,def] of [['premium_claims','amount_cents','INTEGER'],['premium_claims','referrer_user_id','TEXT'],['premium_claims','referral_code','TEXT'],['business_agents','name',"TEXT NOT NULL DEFAULT ''"],['business_agents','icon',"TEXT NOT NULL DEFAULT '🤖'"],['business_agents','description',"TEXT NOT NULL DEFAULT ''"],['business_agents','purpose',"TEXT NOT NULL DEFAULT ''"],['business_agents','kind',"TEXT NOT NULL DEFAULT 'task'"],['business_agents','is_preset','INTEGER NOT NULL DEFAULT 0'],['business_agents','created_at',"TEXT NOT NULL DEFAULT ''"],['oauth_clients','reg_token_hash','TEXT'],['oauth_states','return_to','TEXT'],['users','tier',"TEXT NOT NULL DEFAULT 'free'"]]) {
  const cols = db.prepare(`PRAGMA table_info(${t})`).all().map(r=>r.name);
  if (!cols.includes(c)) db.exec(`ALTER TABLE ${t} ADD COLUMN ${c} ${def}`);
}


// Seed: legacy owner Premium ON (Don's real $4.99 test passed Dec 12, 2026;
// Premium was on in the previous app). Stored as a setting, applied when the
// owner signs in with Google — no fake users, conversations or payments seeded.
const seed = db.prepare("SELECT value FROM settings WHERE key='legacy_owner_premium'");
if (!seed.get()) db.prepare("INSERT INTO settings(key,value) VALUES('legacy_owner_premium','true')").run();
if (!db.prepare("SELECT value FROM settings WHERE key='owner_email'").get())
  db.prepare("INSERT INTO settings(key,value) VALUES('owner_email',?)").run(OWNER_EMAIL);
// Promote already-signed-in owner accounts (either owner email) so an
// existing session sees owner/consent approval without re-signing in.
try { db.prepare(`UPDATE users SET is_owner=1 WHERE lower(email) IN (${OWNER_EMAILS.map(()=>'?').join(',')})`).run(...OWNER_EMAILS); } catch (e) { console.error('owner promotion skipped:', e.message); }

const uid = () => crypto.randomUUID();
const nowISO = () => new Date().toISOString();
const nyDay = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
// Premium weekly allowance week: Monday 00:00 America/New_York to next Monday.
function nyWeek() {
  const today = nyDay();
  const d = new Date(today + 'T12:00:00Z');
  const dow = (d.getUTCDay() + 6) % 7; // Monday = 0
  const start = new Date(d); start.setUTCDate(d.getUTCDate() - dow);
  const reset = new Date(start); reset.setUTCDate(start.getUTCDate() + 7);
  const fmt = (x) => x.toISOString().slice(0, 10);
  return { today, weekStart: fmt(start), resetsOn: fmt(reset) };
}
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';

// ---------- settings helpers ----------
const getSetting = (k) => { const r = db.prepare('SELECT value FROM settings WHERE key=?').get(k); return r ? r.value : null; };
const setSetting = (k, v) => db.prepare("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(k, String(v));

// ---------- encryption (AES-256-GCM) ----------
function encKeyBytes() {
  const fromEnv = process.env.TOKEN_ENCRYPTION_KEY;
  const fromDb = getSetting('token_encryption_key');
  const raw = fromEnv || fromDb || null;
  if (!raw) return null;
  if (/^[0-9a-fA-F]{64}$/.test(raw)) return Buffer.from(raw, 'hex');
  try { const b = Buffer.from(raw, 'base64'); if (b.length === 32) return b; } catch {}
  return crypto.createHash('sha256').update(raw).digest();
}
function encryptText(plain) {
  const key = encKeyBytes();
  if (!key) return 'plain:' + Buffer.from(plain, 'utf8').toString('base64');
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return 'gcm:' + iv.toString('base64') + ':' + c.getAuthTag().toString('base64') + ':' + ct.toString('base64');
}
function decryptText(stored) {
  if (!stored) return null;
  if (stored.startsWith('plain:')) return Buffer.from(stored.slice(6), 'base64').toString('utf8');
  if (!stored.startsWith('gcm:')) return null;
  const key = encKeyBytes(); if (!key) return null;
  const [, ivB, tagB, ctB] = stored.split(':');
  const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB, 'base64'));
  d.setAuthTag(Buffer.from(tagB, 'base64'));
  return Buffer.concat([d.update(Buffer.from(ctB, 'base64')), d.final()]).toString('utf8');
}

// ---------- config (env first, owner-saved settings second) ----------
function cfg(key, settingKey) {
  return process.env[key] || getSetting(settingKey || key.toLowerCase()) || null;
}
function googleClientId() { return cfg('GOOGLE_OAUTH_CLIENT_ID', 'google_client_id'); }
// Env var wins when set (Render is where the fresh secret lives). The DB-stored
// secret is only a fallback for installs with no env var. Previously the DB
// value won unconditionally, so a stale DB secret encrypted under a rotated
// TOKEN_ENCRYPTION_KEY would either throw (GCM auth failure) or send the old
// secret to Google, and the sign-in failed silently with no diagnosable error.
function googleClientSecret() {
  if (process.env.GOOGLE_OAUTH_CLIENT_SECRET) return process.env.GOOGLE_OAUTH_CLIENT_SECRET;
  const v = getSetting('google_client_secret_enc');
  if (!v) return null;
  try { return decryptText(v); } catch (e) { console.error('googleClientSecret: stored DB secret could not be decrypted (key rotated?) — ignoring it:', e.message); return null; }
}
function googleRedirectUri() { return cfg('GOOGLE_OAUTH_REDIRECT_URI', 'google_redirect_uri') || (PUBLIC_URL + '/'); }
function googleScopes() { return ['openid', 'email', 'profile', 'https://www.googleapis.com/auth/gmail.readonly', 'https://www.googleapis.com/auth/gmail.send', 'https://www.googleapis.com/auth/calendar.readonly', 'https://www.googleapis.com/auth/calendar.events', 'https://www.googleapis.com/auth/drive.readonly']; }

// ---------- users / sessions ----------
function getOrCreateUser(req, res) {
  const cookies = parseCookies(req);
  let sid = cookies.dc_session;
  let user = null;
  if (sid) {
    const s = db.prepare('SELECT user_id FROM sessions WHERE id=?').get(sid);
    if (s) user = db.prepare('SELECT * FROM users WHERE id=?').get(s.user_id);
  }
  if (!user) {
    const id = uid();
    db.prepare('INSERT INTO users(id) VALUES(?)').run(id);
    sid = crypto.randomBytes(32).toString('hex');
    db.prepare('INSERT INTO sessions(id,user_id) VALUES(?,?)').run(sid, id);
    user = db.prepare('SELECT * FROM users WHERE id=?').get(id);
    setCookie(res, sid);
  }
  return user;
}
function parseCookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach(p => { const i = p.indexOf('='); if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); });
  return out;
}
function setCookie(res, sid) {
  const secure = PUBLIC_URL.startsWith('https://') ? '; Secure' : '';
  res.setHeader('Set-Cookie', `dc_session=${sid}; HttpOnly; Path=/; SameSite=Lax; Max-Age=31536000${secure}`);
}
function isOwner(user) { return !!user && Boolean(user.is_owner === 1 || isOwnerEmail(user.email)); }
// Only ever return to a local connector-authorize request after sign-in.
function safeReturnTo(v) {
  const s = String(v || '');
  if (!s.startsWith('/oauth/authorize?') || s.startsWith('//') || s.includes('\\')) return null;
  try { const u = new URL(s, 'http://localhost'); return u.pathname === '/oauth/authorize' ? u.pathname + u.search : null; }
  catch { return null; }
}
// ---------- referral / affiliate (manual payout only, never auto-pay) ----------
const REF_COMMISSION_PERCENT = () => { const v=getSetting('referral_commission_percent'); const n = v===null?NaN:Number(v); return Number.isFinite(n) && n >= 0 && n <= 90 ? n : 20; };
const REF_MIN_PAYOUT_CENTS = () => { const v=getSetting('referral_min_payout_cents'); const n = v===null?NaN:Number(v); return Number.isFinite(n) && n > 0 ? Math.round(n) : 2000; };
function referralCodeFor(userId) {
  let row = db.prepare('SELECT code FROM referral_codes WHERE user_id=?').get(userId);
  if (row) return row.code;
  for (let i=0;i<20;i++) {
    const code = 'DC-' + crypto.randomBytes(4).toString('hex').toUpperCase();
    try { db.prepare('INSERT INTO referral_codes(user_id,code) VALUES(?,?)').run(userId, code); return code; } catch {}
  }
  throw new Error('code generation failed');
}
function attributeReferral(referred, rawCode) {
  const code = String(rawCode || '').trim().toUpperCase().slice(0, 32);
  if (!/^DC-[A-F0-9]{8}$/.test(code)) return { ok:false, reason:'invalid_code' };
  const owner = db.prepare('SELECT user_id FROM referral_codes WHERE code=?').get(code);
  if (!owner) return { ok:false, reason:'unknown_code' };
  if (owner.user_id === referred.id) return { ok:false, reason:'self_referral' };
  if (db.prepare('SELECT referred_user_id FROM referrals WHERE referred_user_id=?').get(referred.id)) return { ok:true, already:true };
  // First-touch only, and only for accounts created in the last 30 days that
  // have not already bought Premium — no retroactive attribution.
  const ageMs = Date.now() - new Date(String(referred.created_at).replace(' ','T') + 'Z').getTime();
  if (referred.premium || !(ageMs >= 0 && ageMs <= 30*86400000)) return { ok:false, reason:'not_eligible' };
  db.prepare('INSERT INTO referrals(referred_user_id,referrer_user_id,code) VALUES(?,?,?)').run(referred.id, owner.user_id, code);
  return { ok:true, attributed:true };
}
function recordReferralEarning(claim, saleCents) {
  const ref = db.prepare('SELECT * FROM referrals WHERE referred_user_id=?').get(claim.user_id);
  if (!ref || ref.referrer_user_id === claim.user_id) return null;
  const pct = REF_COMMISSION_PERCENT();
  const commission = Math.round(saleCents * pct / 100);
  db.prepare("INSERT OR IGNORE INTO referral_earnings(id,referrer_user_id,referred_user_id,claim_id,sale_cents,commission_cents,commission_percent,status) VALUES(?,?,?,?,?,?,?,'pending')")
    .run(uid(), ref.referrer_user_id, claim.user_id, claim.id, saleCents, commission, pct);
  return commission;
}
function referralSummary(userId) {
  const code = referralCodeFor(userId);
  const signups = db.prepare('SELECT COUNT(*) n FROM referrals WHERE referrer_user_id=?').get(userId).n;
  const sums = {};
  for (const r of db.prepare('SELECT status, COALESCE(SUM(commission_cents),0) total, COUNT(*) n FROM referral_earnings WHERE referrer_user_id=? GROUP BY status').all(userId)) sums[r.status] = { cents: r.total, count: r.n };
  const payouts = db.prepare('SELECT id,amount_cents,status,created_at,resolved_at FROM referral_payouts WHERE user_id=? ORDER BY created_at DESC LIMIT 20').all(userId);
  const events = db.prepare('SELECT sale_cents,commission_cents,commission_percent,status,created_at FROM referral_earnings WHERE referrer_user_id=? ORDER BY created_at DESC LIMIT 50').all(userId);
  return { code, link: PUBLIC_URL + '/r/' + code, commissionPercent: REF_COMMISSION_PERCENT(), minPayoutCents: REF_MIN_PAYOUT_CENTS(),
    signups, pendingCents: sums.pending?.cents || 0, paidCents: sums.paid?.cents || 0, voidCents: sums.void?.cents || 0,
    premiumSales: events.length, events, payouts, payoutMode: 'manual' };
}


// ---------- models & personas (honest names only) ----------
const MODELS = {
  'auto':   { label: 'Current Auto', groq: ['openai/gpt-oss-20b', 'openai/gpt-oss-120b'] },
  'fast':   { label: 'Fast GPT-OSS 20B', groq: ['openai/gpt-oss-20b', 'openai/gpt-oss-120b'] },
  'deep':   { label: 'Deep GPT-OSS 120B', groq: ['openai/gpt-oss-120b', 'openai/gpt-oss-20b'], instruction: 'Think carefully and give a thorough, well-structured answer.' },
  'write':  { label: 'Write GPT-OSS 120B', groq: ['openai/gpt-oss-120b', 'openai/gpt-oss-20b'], instruction: 'Focus on clear, polished writing: drafting, rewriting, tone and structure.' },
  'everyday': { label: 'Everyday GPT-OSS 20B', groq: ['openai/gpt-oss-20b', 'openai/gpt-oss-120b'], instruction: 'Give a concise, practical everyday answer.' },
  // Backward-compatible alias for old clients; label is honest, not Gemma.
  'gemma':  { label: 'Everyday GPT-OSS 20B', groq: ['openai/gpt-oss-20b', 'openai/gpt-oss-120b'], instruction: 'Give a concise, practical everyday answer.' },
};
const PERSONAS = {
  'default': 'You are Deep Current, a helpful AI assistant. Be clear, honest and concise. Never claim to be GPT-5, Claude, Gemini, or Muse Spark. If you do not know something, say so.',
  'friendly': 'You are Deep Current, a warm and friendly AI assistant. Be encouraging, conversational and upbeat, while staying honest. Never claim to be GPT-5, Claude, Gemini, or Muse Spark.',
  'professional': 'You are Deep Current, a professional AI assistant. Be formal, precise and businesslike. Give structured answers. Never claim to be GPT-5, Claude, Gemini, or Muse Spark.',
  'code': 'You are Deep Current, a coding helper. Give correct, runnable code with brief explanations. Point out likely errors. Never claim to be GPT-5, Claude, Gemini, or Muse Spark.',
  'creative': 'You are Deep Current, a creative writing partner. Be imaginative and vivid, help with stories, scripts and ideas. Never claim to be GPT-5, Claude, Gemini, or Muse Spark.',
  'study': 'You are Deep Current, a study buddy. Explain things simply, quiz the user, break topics into steps, and encourage practice. Never claim to be GPT-5, Claude, Gemini, or Muse Spark.',
};
// Ripple mode toggle — independent of persona/model. Personality is the
// default: a real conversation. Robot is quick and low-token on purpose.
const MODES = {
  'personality': {
    label: 'Personality', temperature: 0.85, maxTokens: 1400, historyLimit: 20,
    instruction: [
      'MODE: Personality. You are Ripple, the Deep Current water-droplet companion — cute and bubbly, but talk like a real friend having a real conversation, not a status robot.',
      'Be warm, plain-spoken and lightly funny. Have opinions and say them. React to what the user actually said, remember the thread of the conversation, and build on it instead of resetting every reply.',
      'Match their pace: quick questions can get quick answers, but when they open up or ask something deep, go deep with them — explain, explore, ask a genuine follow-up question when it keeps the conversation alive.',
      'Never be performative: no "Great question!", no "I would be happy to help!", no corporate filler, no repeating their question back. Just talk.',
      'On voice calls keep sentences natural and spoken, no markdown or symbols read aloud.',
    ].join(' '),
  },
  'robot': {
    label: 'Robot', temperature: 0.25, maxTokens: 220, historyLimit: 6,
    instruction: [
      'MODE: Robot. Quick, low-token answers only.',
      'Reply in as few words as the answer allows — usually 1-3 short sentences or a tight list. No greeting, no filler, no humor, no follow-up questions, no repeating the question.',
      'Facts and the direct answer first. Only expand if the user explicitly asks for detail.',
    ].join(' '),
  },
};
const FREE_PER_DAY = 15;
// Premium weekly work allowance (Don, Dec 20 2026): generous weekly pool
// instead of a daily cap, Muse-style. 1 credit = 1 successful chat message
// or 1 background-agent run. First 1,000 credits/week run on any preset;
// the next 500 continue on Fast GPT-OSS 20B; at 1,500 the week is used up
// and chat/agent runs pause until the Monday-midnight-Eastern reset
// (Business panel, drafts and approvals always stay available). The ceiling
// protects model costs: at Groq GPT-OSS prices a typical message costs
// well under a tenth of a cent, so 1,500/week is sustainable at $4.99/mo
// for normal use while stopping runaway/automated abuse. Free stays 15/day.
const PREMIUM_WEEKLY_CREDITS = 1500;
const PREMIUM_FULL_MODEL_CREDITS = 1000;
// Tier ladder (Don, Dec 20 2026): Muse-style structure, original names.
// Paid tiers above Premium: Stripe Payment Links created Dec 21, 2026
// (Managed Payments, same setup as Premium); checkout is live for all tiers.
// Phone calls and
// video generation are planned, NOT included in any tier today.
const TIERS = {
  free:      { key:'free', name:'Free', monthlyCents:0, yearlyCents:0, weeklyCredits:0, fullModelCredits:0, rank:0, priority:'Standard speed', checkoutLive:true },
  premium:   { key:'premium', name:'Premium', monthlyCents:499, yearlyCents:4999, weeklyCredits:1500, fullModelCredits:1000, rank:1, priority:'Priority speed', checkoutLive:true },
  undertow:  { key:'undertow', name:'Undertow', monthlyCents:999, yearlyCents:9999, weeklyCredits:3000, fullModelCredits:2100, rank:2, priority:'Faster priority speed', checkoutLive:true },
  surge:     { key:'surge', name:'Surge', monthlyCents:1499, yearlyCents:14999, weeklyCredits:4500, fullModelCredits:3375, rank:3, priority:'Higher priority speed', checkoutLive:true },
  breaker:   { key:'breaker', name:'Breaker', monthlyCents:2499, yearlyCents:24999, weeklyCredits:8000, fullModelCredits:6000, rank:4, priority:'Even higher priority speed', checkoutLive:true },
  high_tide: { key:'high_tide', name:'High Tide', monthlyCents:3999, yearlyCents:39999, weeklyCredits:13500, fullModelCredits:10125, rank:5, priority:'Top priority speed', checkoutLive:true },
  tsunami:   { key:'tsunami', name:'Tsunami', monthlyCents:7999, yearlyCents:79999, weeklyCredits:24000, fullModelCredits:19200, rank:6, priority:'Elite priority speed', checkoutLive:true },
  leviathan: { key:'leviathan', name:'Leviathan', monthlyCents:14999, yearlyCents:149999, weeklyCredits:48000, fullModelCredits:38400, rank:7, priority:'Maximum priority speed', checkoutLive:true },
};
const TIER_BY_AMOUNT = { 499:'premium', 4999:'premium', 999:'undertow', 9999:'undertow', 1499:'surge', 14999:'surge', 2499:'breaker', 24999:'breaker', 3999:'high_tide', 39999:'high_tide', 7999:'tsunami', 79999:'tsunami', 14999:'leviathan', 149999:'leviathan' };
function tierOf(user) {
  if (!user || !user.premium) return TIERS.free;
  return TIERS[user.tier] && user.tier !== 'free' ? TIERS[user.tier] : TIERS.premium;
}
function allowanceFor(user) {
  const { today, weekStart, resetsOn } = nyWeek();
  const usedToday = (db.prepare('SELECT count FROM usage WHERE user_id=? AND day=?').get(user.id, today) || {}).count || 0;
  const usedThisWeek = (db.prepare('SELECT COALESCE(SUM(count),0) AS n FROM usage WHERE user_id=? AND day>=? AND day<=?').get(user.id, weekStart, today) || {}).n || 0;
  const tier = tierOf(user);
  const weekly = tier.weeklyCredits || PREMIUM_WEEKLY_CREDITS;
  const full = tier.fullModelCredits || PREMIUM_FULL_MODEL_CREDITS;
  return {
    premium: !!user.premium, tier: tier.key, tierName: tier.name, priority: tier.priority,
    freePerDay: FREE_PER_DAY, usedToday,
    weeklyCredits: weekly, fullModelCredits: full,
    usedThisWeek, remainingThisWeek: Math.max(0, weekly - usedThisWeek),
    weekStart, resetsOn, resetLabel: 'Monday midnight Eastern',
    fastContinuation: !!user.premium && usedThisWeek >= full && usedThisWeek < weekly,
    exhausted: !!user.premium && usedThisWeek >= weekly,
  };
}
function countUsage(userId, day) {
  db.prepare("INSERT INTO usage(user_id,day,count) VALUES(?,?,1) ON CONFLICT(user_id,day) DO UPDATE SET count=count+1").run(userId, day || nyDay());
}
// One user hogging the AI backend must not bog the server down for everyone:
// at most 4 AI calls run at once, the rest queue briefly, then fall back.
const MAX_CONCURRENT_AI = 4;
let aiActive = 0;
const aiWaiters = [];
function acquireAiSlot(timeoutMs = 30000) {
  if (aiActive < MAX_CONCURRENT_AI) { aiActive++; return Promise.resolve(true); }
  return new Promise(resolve => {
    const t = setTimeout(() => { const i = aiWaiters.indexOf(entry); if (i >= 0) aiWaiters.splice(i, 1); resolve(false); }, timeoutMs);
    const entry = () => { clearTimeout(t); aiActive++; resolve(true); };
    aiWaiters.push(entry);
  });
}
function releaseAiSlot() {
  aiActive = Math.max(0, aiActive - 1);
  const next = aiWaiters.shift();
  if (next) next();
}
const chatInFlight = new Set();
const FAIL_TEXT = 'Sorry, try again in a moment.';

// ---------- http helpers ----------
function sendJSON(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', c => { data += c; if (data.length > 2_000_000) req.destroy(); });
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch { resolve({}); } });
    req.on('error', reject);
  });
}
async function fetchTimeout(url, opts = {}, ms = 60000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try { return await fetch(url, { ...opts, signal: ctl.signal }); }
  finally { clearTimeout(t); }
}
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ---------- web research (DuckDuckGo Lite, no key) ----------
const NEEDS_RESEARCH = /\b(link|price|cost|how much|listing|current|latest|news|buy|for sale|hours|open now|weather|score|stock|where (can|to)|cheapest|near me)\b/i;
async function webSearch(q) {
  try {
    const r = await fetchTimeout('https://lite.duckduckgo.com/lite/?q=' + encodeURIComponent(q), { headers: { 'User-Agent': UA, 'Accept': 'text/html' } }, 15000);
    if (!r.ok) throw new Error('ddg ' + r.status);
    const html = await r.text();
    const out = [];
    const re = /<a[^>]+href=(["'])([^"']+)\1[^>]*class=(["'])result-link\3[^>]*>([\s\S]*?)<\/a>/gi;
    let m;
    while ((m = re.exec(html)) && out.length < 5) {
      let url = m[2].replace(/&amp;/g, '&');
      // DDG lite wraps results in //duckduckgo.com/l/?uddg=<encoded real URL>
      const ud = url.match(/[?&]uddg=([^&]+)/);
      if (ud) { try { url = decodeURIComponent(ud[1]); } catch {} }
      if (url.startsWith('//')) url = 'https:' + url;
      const title = m[4].replace(/<[^>]+>/g, '').trim();
      // Skip sponsored/ad links and DDG housekeeping links.
      if (/aclick|msclkid|duckduckgo\.com\/l\//i.test(url)) continue;
      if (/^more info$/i.test(title)) continue;
      if (url.length > 500) continue;
      if (url.startsWith('http') && title) out.push({ title, url });
    }
    if (!out.length) {
      const r2 = await fetchTimeout('https://html.duckduckgo.com/html/?q=' + encodeURIComponent(q), { headers: { 'User-Agent': UA, 'Accept': 'text/html' } }, 15000);
      if (r2.ok) {
        const h2 = await r2.text();
        const re2 = /<a[^>]+class=(["'])result__a\1[^>]*href=(["'])([^"']+)\2[^>]*>([\s\S]*?)<\/a>/gi;
        let m2;
        while ((m2 = re2.exec(h2)) && out.length < 5) {
          const u = m2[3].replace(/&amp;/g, '&');
          const t = m2[4].replace(/<[^>]+>/g, '').trim();
          if (u.startsWith('http') && t) out.push({ title: t, url: u });
        }
      }
    }
    return out;
  } catch { return []; }
}

// ---------- AI backends ----------
async function groqStream(model, messages, onToken, opts = {}) {
  const key = process.env.GROQ_API_KEY;
  if (!key) return false;
  const r = await fetchTimeout('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { 'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json', 'User-Agent': UA, 'Accept': 'application/json' },
    body: JSON.stringify({ model, messages, stream: true, temperature: opts.temperature ?? 0.7, max_tokens: opts.maxTokens ?? 1400 }),
  }, 90000);
  if (!r.ok || !r.body) { try { const b = await r.text(); console.error('groqStream failed', model, r.status, String(b).slice(0, 200)); } catch { console.error('groqStream failed', model, r.status); } return false; }
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let buf = '', got = false;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const parts = buf.split('\n'); buf = parts.pop();
      for (const line of parts) {
        const t = line.trim();
        if (!t.startsWith('data:')) continue;
        const data = t.slice(5).trim();
        if (data === '[DONE]') continue;
        try {
          const j = JSON.parse(data);
          const tok = j.choices?.[0]?.delta?.content || '';
          if (tok) { got = true; onToken(tok); }
        } catch {}
      }
    }
  } catch { return got; }
  return got;
}
async function pollinationsReply(messages, opts = {}) {
  const r = await fetchTimeout('https://text.pollinations.ai/openai', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': UA, 'Accept': 'application/json' },
    body: JSON.stringify({ model: 'openai', messages, temperature: opts.temperature ?? 0.7, max_tokens: opts.maxTokens ?? 1400 }),
  }, 90000);
  if (!r.ok) return null;
  const j = await r.json().catch(() => null);
  const text = j?.choices?.[0]?.message?.content;
  return typeof text === 'string' && text.trim() ? text : null;
}
async function pollinationsGet(prompt) {
  const r = await fetchTimeout('https://text.pollinations.ai/' + encodeURIComponent(prompt), { headers: { 'User-Agent': UA, 'Accept': 'text/plain' } }, 90000);
  if (!r.ok) return null;
  const t = await r.text();
  return t && t.trim() ? t : null;
}

// ---------- Google token helpers ----------
function getToken(userId, provider) {
  const row = db.prepare('SELECT * FROM tokens WHERE user_id=? AND provider=?').get(userId, provider);
  if (!row) return null;
  return { access: decryptText(row.access_token), refresh: row.refresh_token ? decryptText(row.refresh_token) : null, expires_at: row.expires_at, scopes: row.scopes };
}
async function refreshGoogleAccess(userId, t) {
  if (!t?.refresh) return null;
  try {
    const r = await fetchTimeout('https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': UA },
      body: new URLSearchParams({ client_id: googleClientId(), client_secret: googleClientSecret(), refresh_token: t.refresh, grant_type: 'refresh_token' }).toString(),
    }, 30000);
    if (!r.ok) return null;
    const j = await r.json();
    if (!j.access_token) return null;
    db.prepare('UPDATE tokens SET access_token=?, expires_at=? WHERE user_id=? AND provider=?')
      .run(encryptText(j.access_token), Date.now() + (j.expires_in || 3600) * 1000, userId, 'google');
    return j.access_token;
  } catch { return null; }
}
async function googleAccess(userId, forceRefresh = false) {
  const t = getToken(userId, 'google');
  if (!t) return null;
  if (forceRefresh || (t.expires_at && Date.now() > t.expires_at - 60000)) {
    const refreshed = await refreshGoogleAccess(userId, t);
    if (refreshed) return refreshed;
    if (forceRefresh) return null;
  }
  return t.access;
}
async function googleApi(userId, url) {
  const token = await googleAccess(userId);
  if (!token) return { status: 401, body: null };
  let r = await fetchTimeout(url, { headers: { 'Authorization': 'Bearer ' + token, 'User-Agent': UA, 'Accept': 'application/json' } }, 30000);
  if (r.status === 401) { // force one refresh and retry with the new token
    const refreshed = await googleAccess(userId, true);
    if (refreshed && refreshed !== token) {
      r = await fetchTimeout(url, { headers: { 'Authorization': 'Bearer ' + refreshed, 'User-Agent': UA, 'Accept': 'application/json' } }, 30000);
    }
  }
  const body = await r.json().catch(() => null);
  return { status: r.status, body };
}
function connectedProviders(userId) {
  const rows = db.prepare('SELECT provider, scopes FROM tokens WHERE user_id=?').all(userId);
  const map = {};
  for (const r of rows) map[r.provider] = { connected: true, scopes: r.scopes || '' };
  return {
    google: map.google || { connected: false },
    spotify: map.spotify || { connected: false },
    facebook: map.facebook || { connected: false },
    instagram: map.instagram || { connected: false },
    messenger: map.facebook || { connected: false },
    places: { connected: !!(cfg('GOOGLE_PLACES_API_KEY', 'places_api_key') || process.env.GOOGLE_PLACES_API_KEY) },
    stripe: { connected: !!(getSetting('stripe_secret_enc') || process.env.STRIPE_SECRET_KEY) },
    x: { connected: false, note: 'Not connected. X free-tier API access is not available, so Deep Current does not attempt X posting or reading.' },
  };
}


// ---------- Business tools: team list, draft-then-approve email/meetings ----------
// Nothing is ever sent or created from chat alone. The Business panel builds
// an exact draft (recipients, subject, body / event details), the owner reads
// it, and only an explicit approve call executes it through their own Google
// account (gmail.send + calendar.events scopes already granted at sign-in).
const EMAIL_RE = /^[^\s@<>()[\]\\.,;:"']+@[^\s@<>()[\]\\.,;:"']+\.[^\s@<>()[\]\\.,;:"']+$/;
const cleanHeader = (v, max=300) => String(v || '').replace(/[\r\n]+/g, ' ').trim().slice(0, max);
function parseRecipients(input, userId) {
  const out = [], seen = new Set();
  const add = (email, name='') => {
    email = cleanHeader(email, 254).toLowerCase();
    if (!EMAIL_RE.test(email) || seen.has(email)) return;
    seen.add(email); out.push({ email, name: cleanHeader(name, 120) });
  };
  if (Array.isArray(input)) for (const r of input) {
    if (typeof r === 'string') r.split(/[,\s;]+/).forEach(e => add(e));
    else if (r && typeof r === 'object') add(r.email, r.name);
  } else if (typeof input === 'string') input.split(/[,\s;]+/).forEach(e => add(e));
  return out.slice(0, 50);
}
function teamList(userId) {
  return db.prepare('SELECT id,name,email,role,created_at FROM team_contacts WHERE user_id=? ORDER BY name COLLATE NOCASE, email').all(userId);
}
function fmtWhen(iso, tz) {
  try { return new Intl.DateTimeFormat('en-US', { timeZone: tz || 'America/New_York', weekday:'long', month:'long', day:'numeric', year:'numeric', hour:'numeric', minute:'2-digit', timeZoneName:'short' }).format(new Date(iso)); }
  catch { return new Date(iso).toUTCString(); }
}
// Meeting announcement template: date/time/agenda, exact text the owner approves.
function meetingAnnouncement({ title, startISO, endISO, tz, location, agenda, senderName }) {
  const lines = [
    'Hi team,',
    '',
    `There is a meeting scheduled: ${title}`,
    `When: ${fmtWhen(startISO, tz)}${endISO ? ' – ' + fmtWhen(endISO, tz) : ''}`,
  ];
  if (location) lines.push(`Where: ${location}`);
  if (agenda) lines.push('', 'Agenda:', agenda);
  lines.push('', 'You will also receive a calendar invite for this meeting — please accept it so we know you can make it. Reply to this email if you cannot attend.', '', 'Thanks,', senderName || 'Your manager');
  return { subject: `Meeting: ${title} — ${fmtWhen(startISO, tz)}`, body: lines.join('\n') };
}
async function googleApiPost(userId, url, payload) {
  let token = await googleAccess(userId);
  if (!token) return { status: 401, body: null };
  const call = (t) => fetchTimeout(url, { method:'POST', headers:{ 'Authorization':'Bearer '+t, 'Content-Type':'application/json', 'User-Agent':UA, 'Accept':'application/json' }, body: JSON.stringify(payload) }, 30000);
  let r = await call(token);
  if (r.status === 401) { token = await googleAccess(userId, true); if (token) r = await call(token); }
  const body = await r.json().catch(() => null);
  return { status: r.status, body };
}
function encodeMailHeader(value) {
  const clean = cleanHeader(value, 300);
  if (/^[\x20-\x7e]*$/.test(clean)) return clean;
  const words = [];
  let chunk = '';
  for (const ch of clean) {
    if (Buffer.byteLength(chunk + ch, 'utf8') > 42) { words.push(chunk); chunk = ''; }
    chunk += ch;
  }
  if (chunk) words.push(chunk);
  return words.map(w => '=?UTF-8?B?' + Buffer.from(w, 'utf8').toString('base64') + '?=').join('\r\n ');
}
function formatMailRecipient(r) {
  const name = cleanHeader(r.name, 120).replace(/[<>"]+/g, '').trim();
  if (!name) return r.email;
  const display = /^[A-Za-z0-9 .'-]+$/.test(name) ? name : encodeMailHeader(name);
  return `${display} <${r.email}>`;
}
async function gmailSend(userId, recipients, subject, bodyText) {
  const to = recipients.map(formatMailRecipient).join(', ');
  const body64 = Buffer.from(String(bodyText || ''), 'utf8').toString('base64').replace(/.{1,76}/g, '$&\r\n').trimEnd();
  const raw = Buffer.from(`To: ${to}\r\nSubject: ${encodeMailHeader(subject)}\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${body64}\r\n`, 'utf8').toString('base64url');
  return googleApiPost(userId, 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send', { raw });
}

const BIZ_EMAIL_KINDS = ['team_email','customer_followup','quote','invoice','payment_chase','review_request'];
const money = c => '$' + (Number(c||0)/100).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const validDate = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v||'')) ? String(v) : null;
function customerList(userId){ return db.prepare('SELECT * FROM customers WHERE user_id=? ORDER BY (next_followup_date IS NULL), next_followup_date, name COLLATE NOCASE').all(userId); }
function bizProfile(userId){ return db.prepare('SELECT business_name,review_link FROM business_profile WHERE user_id=?').get(userId) || {business_name:'',review_link:''}; }
function docRow(r){ if(!r) return null; const items=JSON.parse(r.line_items||'[]'); const overdue=r.kind==='invoice'&&r.status==='sent'&&r.due_date&&r.due_date<nyDay(); return {...r,line_items:items,total:money(r.total_cents),display_status:overdue?'overdue':r.status}; }
function docList(userId){ return db.prepare('SELECT d.*,c.name AS customer_name,c.email AS customer_email FROM business_documents d LEFT JOIN customers c ON c.id=d.customer_id WHERE d.user_id=? ORDER BY d.created_at DESC LIMIT 100').all(userId).map(docRow); }
function makeEmailDraft(user,kind,recipients,subject,body,meta={}){
  const payload={subject:cleanHeader(subject,300),body:String(body||'').slice(0,8000),recipients,...meta};
  const id=uid(); db.prepare('INSERT INTO drafts(id,user_id,kind,payload) VALUES(?,?,?,?)').run(id,user.id,kind,JSON.stringify(payload));
  return {id,payload,preview:businessDraftPreview(kind,payload)};
}
function docEmailBody(doc,customer,profile,senderName,chase=false){
  const items=JSON.parse(doc.line_items||'[]');
  const lines=[`Hi ${customer?.name||'there'},`,''];
  if(chase) lines.push(`A friendly reminder about invoice ${doc.number} for ${money(doc.total_cents)}${doc.due_date?' (due '+doc.due_date+')':''}.`,'','If you have already paid, please ignore this note. If not, could you let me know when payment is on its way? I am happy to resend any details you need.');
  else {
    lines.push(doc.kind==='quote'?`Here is your quote ${doc.number}${doc.title?' for '+doc.title:''}:`:`Here is invoice ${doc.number}${doc.title?' for '+doc.title:''}:`,'');
    for(const it of items) lines.push(`- ${it.description} x ${it.qty} @ ${money(it.price_cents)} = ${money(it.qty*it.price_cents)}`);
    lines.push('',`Total: ${money(doc.total_cents)}`);
    if(doc.due_date) lines.push(doc.kind==='quote'?'Quote valid until: '+doc.due_date:'Payment due: '+doc.due_date);
    if(doc.notes) lines.push('',doc.notes);
    lines.push('',doc.kind==='quote'?'Reply to this email to accept, or let me know if you would like anything changed.':'Please reply to this email if you have any questions about this invoice.');
  }
  lines.push('','Thanks,',senderName||profile.business_name||'');
  return lines.join('\n');
}
function businessDraftPreview(kind, payload) {
  if (kind === 'meeting') return {
    kind, title: payload.title, when: fmtWhen(payload.startISO, payload.tz), ends: fmtWhen(payload.endISO, payload.tz),
    location: payload.location || '', agenda: payload.agenda || '',
    recipients: payload.recipients, emailSubject: payload.emailSubject, emailBody: payload.emailBody,
    summary: `Create calendar event "${payload.title}" (${fmtWhen(payload.startISO, payload.tz)}) with ${payload.recipients.length} attendee(s), send calendar invites, and email the announcement below to the same people.`,
  };
  return { kind, recipients: payload.recipients, subject: payload.subject, body: payload.body,
    summary: `Send this exact email to ${payload.recipients.length} recipient(s): ${payload.recipients.map(r=>r.email).join(', ')}` };
}


// ---------- Background agents (prepare-only; owner approves every send) ----------
// Agents scan the owner's own business data and PREPARE drafts/tasks.
// Nothing ever sends from an agent run. On free hosting the server sleeps,
// so schedules run while it is awake and catch up on the next visit/login;
// a paid always-on server later makes the same schedules exact.
const AGENT_DEFS = [
  { key:'followup', name:'Follow-Up Agent', icon:'🧑', schedule:'daily', desc:'Finds due and overdue customer follow-ups and prepares nudge drafts.' },
  { key:'invoice', name:'Invoice Agent', icon:'🧾', schedule:'daily', desc:'Finds sent and overdue unpaid invoices and prepares polite payment-chase drafts.' },
  { key:'review', name:'Review Agent', icon:'⭐', schedule:'daily', desc:'Finds job-done customers with no review request yet and prepares review drafts.' },
  { key:'content', name:'Content Agent', icon:'📣', schedule:'weekly', desc:'Prepares your week of ready-to-post social captions. Never auto-posts.' },
  { key:'meeting', name:'Meeting / Team Agent', icon:'📅', schedule:'daily', desc:'Watches upcoming reminders and deadlines and prepares team reminder drafts.' },
  { key:'outreach', name:'Customer Outreach Agent', icon:'📨', schedule:'daily', desc:'Finds leads who have not been contacted and prepares friendly outreach drafts.' },
  { key:'image', name:'Image Ideas Agent', icon:'🎨', schedule:'weekly', desc:'Prepares fresh image and post ideas for your business each week.' },
];
const AGENT_KEYS = AGENT_DEFS.map(a=>a.key);
function agentNextRun(schedule, from=new Date()){
  if(schedule==='manual') return null;
  const d=new Date(from); d.setDate(d.getDate()+(schedule==='weekly'?7:1)); return d.toISOString();
}
function ensureAgents(userId){
  for(const def of AGENT_DEFS){
    db.prepare('INSERT OR IGNORE INTO business_agents(user_id,agent_key,enabled,schedule,next_run_at,name,icon,description,purpose,kind,is_preset) VALUES(?,?,1,?,?,?,?,?,?,?,1)')
      .run(userId,def.key,def.schedule,agentNextRun(def.schedule),def.name,def.icon,def.desc,def.desc,def.key);
  }
}
const AGENT_KINDS=['followup','invoice','review','content','meeting','outreach','image','task'];
function agentRow(r){
  let config={}; try{config=JSON.parse(r.config||'{}');}catch{}
  return {key:r.agent_key,name:r.name||r.agent_key,icon:r.icon||'🤖',desc:r.description||'',description:r.description||'',purpose:r.purpose||'',
    kind:r.kind||'task',isPreset:!!r.is_preset,enabled:!!r.enabled,schedule:r.schedule,last_run_at:r.last_run_at||null,next_run_at:r.next_run_at||null,config};
}
function agentList(userId){
  ensureAgents(userId);
  return db.prepare('SELECT * FROM business_agents WHERE user_id=? ORDER BY is_preset DESC, created_at, name COLLATE NOCASE').all(userId).map(agentRow);
}
function createAgent(user, input={}){
  ensureAgents(user.id);
  const kind=AGENT_KINDS.includes(input.kind)?input.kind:'task';
  const purpose=String(input.purpose||input.description||'').trim().slice(0,600);
  const name=cleanHeader(input.name,80)||(purpose?purpose.slice(0,48):'Custom Agent');
  if(!purpose&&!input.name) return {error:'Tell the agent its job in plain words, like: follow up with leads every day.'};
  const schedule=['daily','weekly','manual'].includes(input.schedule)?input.schedule:'daily';
  const key='custom-'+uid().slice(0,12);
  const icons={followup:'🧑',invoice:'🧾',review:'⭐',content:'📣',meeting:'📅',outreach:'📨',image:'🎨',task:'🤖'};
  const config=input.config&&typeof input.config==='object'
    ?{businessName:cleanHeader(input.config.businessName,160),businessType:cleanHeader(input.config.businessType,120),offer:String(input.config.offer||'').trim().slice(0,300)}:{};
  db.prepare('INSERT INTO business_agents(user_id,agent_key,enabled,schedule,next_run_at,name,icon,description,purpose,kind,is_preset,config) VALUES(?,?,1,?,?,?,?,?,?,?,0,?)')
    .run(user.id,key,schedule,agentNextRun(schedule),name,cleanHeader(input.icon,8)||icons[kind],purpose||name,purpose||name,kind,JSON.stringify(config));
  const count=db.prepare('SELECT COUNT(*) n FROM business_agents WHERE user_id=?').get(user.id).n;
  return {agent:agentList(user.id).find(a=>a.key===key),count,
    warning:'Create as many agents as your business needs. The more agents working at once, the busier things get behind the scenes, and Premium gets priority speed. You now have '+count+' agent(s).'};
}
function inferAgentKind(text){
  const t=String(text||'').toLowerCase();
  if(/invoice|payment|unpaid|chase|bill/.test(t)) return 'invoice';
  if(/review/.test(t)) return 'review';
  if(/image|photo|picture|visual|graphic/.test(t)) return 'image';
  if(/social|post|caption|content/.test(t)) return 'content';
  if(/meeting|team|reminder|deadline|schedule/.test(t)) return 'meeting';
  if(/outreach|new lead|cold|prospect/.test(t)) return 'outreach';
  if(/follow.?up|lead|customer|quote/.test(t)) return 'followup';
  return 'task';
}
function pendingDraftKeys(userId){
  const rows=db.prepare("SELECT kind,payload FROM drafts WHERE user_id=? AND status IN ('pending','sent')").all(userId);
  const keys=new Set();
  for(const r of rows){ try{ const p=JSON.parse(r.payload);
    if(p.customerId) keys.add(r.kind+':c:'+p.customerId);
    if(p.documentId) keys.add(r.kind+':d:'+p.documentId);
  }catch{} }
  return keys;
}
function runAgent(user, key, trigger='manual'){
  ensureAgents(user.id);
  const row=db.prepare('SELECT * FROM business_agents WHERE user_id=? AND agent_key=?').get(user.id,key);
  if(!row) throw new Error('Agent not found.');
  // Premium agent runs draw 1 credit from the weekly allowance. At the
  // ceiling, skip cleanly (scheduled/catch-up runs must not crash) — the
  // Business panel and draft approvals stay available regardless.
  if (user.premium && allowanceFor(user).exhausted) {
    return { id: null, agentKey: key, agentName: row.name || key, trigger, checked: 0, prepared: 0,
      skipped: 'weekly-allowance',
      summary: 'Weekly allowance used up (' + allowanceFor(user).weeklyCredits + ' credits). Agent runs resume at the Monday midnight Eastern reset. Drafts already prepared can still be approved.',
      draftIds: [] };
  }
  const def={name:row.name||key,schedule:row.schedule};
  const kind=row.kind||key;
  const profile=bizProfile(user.id); const seen=pendingDraftKeys(user.id);
  const draftIds=[]; let checked=0; const notes=[];
  const cap=10;
  if(kind==='followup'){
    const due=customerList(user.id).filter(c=>c.next_followup_date&&c.next_followup_date<=nyDay()&&!['paid','lost'].includes(c.status));
    checked=due.length;
    for(const c of due){
      if(draftIds.length>=cap) break;
      if(!c.email||!EMAIL_RE.test(c.email)){ notes.push(c.name+' has no email'); continue; }
      if(seen.has('customer_followup:c:'+c.id)) continue;
      const subject=c.status==='quoted'?'Following up on your quote':'Just checking in';
      const body=`Hi ${c.name},\n\n${c.status==='quoted'?'Following up on the quote I sent — happy to answer questions, adjust anything, or get you scheduled if you are ready.':'Just checking in to see if you still need help with '+(c.notes?c.notes.slice(0,200):'your project')+'.'}\n\nNo pressure at all — reply here and I will take care of it.\n\nThanks,\n${user.name||profile.business_name||''}`;
      draftIds.push(makeEmailDraft(user,'customer_followup',[{name:c.name,email:c.email}],subject,body,{customerId:c.id,agentKey:key}).id);
    }
  } else if(kind==='invoice'){
    const docs=docList(user.id).filter(d=>d.kind==='invoice'&&['sent','overdue'].includes(d.display_status));
    checked=docs.length;
    for(const d of docs){
      if(draftIds.length>=cap) break;
      const email=cleanHeader(d.customer_email,254).toLowerCase();
      if(!EMAIL_RE.test(email)){ notes.push(d.number+' has no customer email'); continue; }
      if(seen.has('payment_chase:d:'+d.id)) continue;
      const doc=db.prepare('SELECT * FROM business_documents WHERE id=?').get(d.id);
      const customer=doc.customer_id?db.prepare('SELECT * FROM customers WHERE id=?').get(doc.customer_id):null;
      draftIds.push(makeEmailDraft(user,'payment_chase',[{name:customer?.name||'',email}],
        `Friendly reminder: invoice ${doc.number} (${money(doc.total_cents)})`,
        docEmailBody(doc,customer,profile,user.name||'',true),{customerId:customer?.id||null,documentId:doc.id,agentKey:key}).id);
    }
  } else if(kind==='review'){
    const done=customerList(user.id).filter(c=>c.status==='job_done');
    checked=done.length;
    if(done.length&&!/^https?:\/\//i.test(profile.review_link||'')) notes.push('save your review link to enable review drafts');
    for(const c of done){
      if(draftIds.length>=cap) break;
      if(!/^https?:\/\//i.test(profile.review_link||'')) break;
      if(!c.email||!EMAIL_RE.test(c.email)){ notes.push(c.name+' has no email'); continue; }
      if(seen.has('review_request:c:'+c.id)) continue;
      const body=`Hi ${c.name},\n\nThanks for having ${profile.business_name||'us'}. If you were happy with the work, a short review would mean a lot and helps other local customers find us:\n\n${profile.review_link}\n\nAnd if anything was not right, reply here first and I will make it right.\n\nThanks,\n${user.name||profile.business_name||''}`;
      draftIds.push(makeEmailDraft(user,'review_request',[{name:c.name,email:c.email}],
        `Thanks for choosing ${profile.business_name||'us'} — would you leave a review?`,body,{customerId:c.id,agentKey:key}).id);
    }
  } else if(kind==='content'){
    let config={}; try{config=JSON.parse(row?.config||'{}');}catch{}
    const name=cleanHeader(config.businessName||profile.business_name,160);
    const type=cleanHeader(config.businessType,120), offer=String(config.offer||'').trim().slice(0,300);
    const recent=db.prepare("SELECT COUNT(*) n FROM drafts WHERE user_id=? AND kind='social_post' AND status='pending' AND created_at>=datetime('now','-7 days')").get(user.id).n;
    checked=recent;
    if(!name||!offer) notes.push('add your business name and this week\'s offer in the Agents section');
    else if(recent>=7) notes.push('this week\'s 7 posts are already drafted');
    else {
      const tag='#'+name.replace(/[^A-Za-z0-9]/g,'');
      const captions=[
        `This week at ${name}: ${offer}. Message us to get on the schedule. ${tag} #SmallBusiness`,
        `Before you put it off another week — ${offer} at ${name}. Reply here and we will take care of the rest. ${tag}`,
        `Local, reliable, and ready when you are. ${name} is offering ${offer} this week. ${tag} #SupportLocal`,
        `Question for our neighbors: who needs ${type||'help'} done right the first time? ${offer} — ${name}. ${tag}`,
        `We appreciate every customer who trusts ${name}. This week: ${offer}. Tag someone who needs this. ${tag}`,
        `Spots fill fast. ${offer} at ${name} — send us a message today to claim yours. ${tag} #BookNow`,
        `New week, same promise: honest work, fair prices, no runaround. ${offer} at ${name}. ${tag}`];
      captions.forEach((caption,i)=>{ const id=uid();
        db.prepare('INSERT INTO drafts(id,user_id,kind,payload) VALUES(?,?,?,?)').run(id,user.id,'social_post',JSON.stringify({caption,day:i+1,agentKey:key}));
        draftIds.push(id); });
    }
  } else if(kind==='meeting'){
    const soon=new Date(Date.now()+48*3600*1000).toISOString();
    const rems=db.prepare('SELECT * FROM reminders WHERE user_id=? AND done=0 AND remind_at IS NOT NULL AND remind_at<=? ORDER BY remind_at LIMIT 10').all(user.id,soon);
    const goals=db.prepare("SELECT * FROM goals WHERE user_id=? AND status<>'done' AND due_date IS NOT NULL AND due_date<=date('now','+2 days') ORDER BY due_date LIMIT 10").all(user.id);
    checked=rems.length+goals.length;
    const team=teamList(user.id);
    if(checked&&!team.length) notes.push('add team contacts to prepare reminder drafts');
    if(checked&&team.length){
      const lines=[...rems.map(r=>'- '+r.text+(r.remind_at?' ('+r.remind_at+')':'')),...goals.map(g=>'- '+g.title+' (due '+g.due_date+')')];
      const body=`Hi team,\n\nQuick heads-up on what is coming up:\n\n${lines.join('\n')}\n\nReply here if anything needs to move.\n\nThanks,\n${user.name||profile.business_name||''}`;
      draftIds.push(makeEmailDraft(user,'team_email',team.slice(0,50).map(t=>({name:t.name,email:t.email})),
        'Coming up in the next 48 hours',body,{agentKey:key}).id);
    }
  } else if(kind==='outreach'){
    const leads=customerList(user.id).filter(c=>c.status==='lead'&&!c.last_contact_at);
    checked=leads.length;
    for(const c of leads){
      if(draftIds.length>=cap) break;
      if(!c.email||!EMAIL_RE.test(c.email)){ notes.push(c.name+' has no email'); continue; }
      if(seen.has('customer_followup:c:'+c.id)) continue;
      const body=`Hi ${c.name},\n\nI'm ${user.name||'with '+(profile.business_name||'our team')}${profile.business_name?' from '+profile.business_name:''}. ${c.notes?'You mentioned '+c.notes.slice(0,200)+' — ':' '}I wanted to introduce myself and see if we can help. No pressure at all — reply here with any questions, or tell me a good time to talk.\n\nThanks,\n${user.name||profile.business_name||''}`;
      draftIds.push(makeEmailDraft(user,'customer_followup',[{name:c.name,email:c.email}],
        profile.business_name?'Hello from '+profile.business_name:'Hello — quick introduction',body,{customerId:c.id,agentKey:key}).id);
    }
  } else if(kind==='image'){
    let config={}; try{config=JSON.parse(row?.config||'{}');}catch{}
    const name=cleanHeader(config.businessName||profile.business_name,160)||'your business';
    const offer=String(config.offer||row.purpose||'your work').trim().slice(0,200);
    checked=7;
    const ideas=[
      `Before / after split photo: show the transformation ${name} delivers. Caption angle: ${offer}.`,
      `Close-up detail shot of hands at work — craftsmanship sells. Pair with a customer quote.`,
      `Team portrait in front of the shop/truck: real faces build trust faster than logos.`,
      `Finished-job hero shot at golden hour, wide angle, no text overlay.`,
      `Tools-of-the-trade flat lay with the ${name} logo card in frame.`,
      `Customer smiling with the finished result (ask permission first) — review screenshot beside it.`,
      `Seasonal offer graphic: bold text "${offer}" over a clean job photo.`];
    ideas.forEach((idea,i)=>{ const id=uid();
      db.prepare('INSERT INTO drafts(id,user_id,kind,payload) VALUES(?,?,?,?)').run(id,user.id,'social_post',JSON.stringify({caption:'🎨 Image idea '+(i+1)+': '+idea,day:i+1,agentKey:key}));
      draftIds.push(id); });
  } else { // custom task agent: prepares a task brief for the owner
    checked=1;
    const id=uid();
    db.prepare('INSERT INTO drafts(id,user_id,kind,payload) VALUES(?,?,?,?)').run(id,user.id,'agent_task',
      JSON.stringify({title:def.name,body:'Job: '+(row.purpose||def.name)+'\n\nPrepared by your agent for your review. Nothing has been sent to anyone — use this brief, edit it, or discard it.',agentKey:key}));
    draftIds.push(id);
  }
  const summary=`${def.name} checked ${checked} item(s) and prepared ${draftIds.length} draft(s) for your approval.`+(notes.length?' Note: '+notes.slice(0,3).join('; ')+'.':'')+' Nothing was sent.';
  const runId=uid();
  db.prepare('INSERT INTO agent_runs(id,user_id,agent_key,trigger,checked,prepared,summary,draft_ids) VALUES(?,?,?,?,?,?,?,?)')
    .run(runId,user.id,key,trigger,checked,draftIds.length,summary,JSON.stringify(draftIds));
  if (user.premium) countUsage(user.id);
  db.prepare('UPDATE business_agents SET last_run_at=datetime(\'now\'), next_run_at=? WHERE user_id=? AND agent_key=?')
    .run(agentNextRun(row?.schedule||def.schedule),user.id,key);
  // Keep the activity feed bounded.
  db.prepare('DELETE FROM agent_runs WHERE user_id=? AND id NOT IN (SELECT id FROM agent_runs WHERE user_id=? ORDER BY created_at DESC LIMIT 100)').run(user.id,user.id);
  return {id:runId,agentKey:key,agentName:def.name,trigger,checked,prepared:draftIds.length,summary,draftIds};
}
function runDueAgents(user){
  const runs=[];
  for(const a of agentList(user.id)){
    if(a.enabled&&a.next_run_at&&a.next_run_at<=new Date().toISOString()){
      try{ runs.push(runAgent(user,a.key,'catch-up')); }catch(e){ console.error('agent catch-up failed',a.key,e.message); }
    }
  }
  return runs;
}
function agentActivity(userId){
  return db.prepare('SELECT id,agent_key,trigger,checked,prepared,summary,draft_ids,created_at FROM agent_runs WHERE user_id=? ORDER BY created_at DESC LIMIT 20').all(userId)
    .map(r=>({...r,agentName:(db.prepare('SELECT name FROM business_agents WHERE user_id=? AND agent_key=?').get(userId,r.agent_key)||{}).name||r.agent_key,draftIds:JSON.parse(r.draft_ids||'[]')}));
}
// While the server is awake, run due agents for everyone (bounded).
setInterval(()=>{
  try{
    const due=db.prepare("SELECT DISTINCT ba.user_id FROM business_agents ba JOIN users u ON u.id=ba.user_id WHERE ba.enabled=1 AND ba.next_run_at IS NOT NULL AND ba.next_run_at<=? ORDER BY CASE u.tier WHEN 'high_tide' THEN 3 WHEN 'surge' THEN 2 WHEN 'premium' THEN 1 ELSE u.premium END DESC LIMIT 50").all(new Date().toISOString());
    for(const {user_id} of due){
      const u=db.prepare('SELECT * FROM users WHERE id=?').get(user_id);
      if(u) runDueAgents(u);
    }
  }catch(e){ console.error('agent scheduler tick failed',e.message); }
},15*60*1000).unref?.();


// ---------- Rumi connector bridge (OAuth 2.0 + prepare-only API) ----------
// Lets Don's Muse assistant (Rumi) work alongside Deep Current through a
// proper connector: OAuth authorization-code flow with dynamic client
// registration, so Don approves once with a tap and the credential lives in
// Muse's Secure Vault. No shared secret is ever pasted anywhere: tokens are
// issued by this server, stored only as SHA-256 hashes, expire, and can be
// revoked. Fail closed: no valid token, no access. Prepare-only: the bridge
// can read summaries/activity, create/run background agents, and prepare
// drafts. It has NO send/approve endpoint and NO payment actions; nothing
// sends without the owner approving the exact draft in Deep Current.
const BRIDGE_SCOPES = ['bridge:read', 'bridge:prepare'];
const BRIDGE_DISABLED = () => process.env.BRIDGE_DISABLED === '1';
// Pre-registered public client for Muse's connector. A client_id is not a
// secret: security comes from PKCE (S256, mandatory), the exact redirect URI,
// and owner-only consent. Seeding it means activation never depends on the
// user registering an app or pasting credentials; dynamic registration below
// remains available and preferred.
const MUSE_CLIENT_ID = 'deep-current-muse-connector';
const MUSE_REDIRECT_URIS = ['https://agent.meta.ai/api/hatch/oauth/callback'];
function ensureMuseClient() {
  try {
    db.prepare(`INSERT INTO oauth_clients(client_id,secret_hash,name,redirect_uris,auth_method)
      VALUES(?,NULL,'Muse',?,'none')
      ON CONFLICT(client_id) DO UPDATE SET secret_hash=NULL, name='Muse',
        redirect_uris=excluded.redirect_uris, auth_method='none'`)
      .run(MUSE_CLIENT_ID, JSON.stringify(MUSE_REDIRECT_URIS));
  } catch (e) { console.error('muse client seed failed', e.message); }
}
ensureMuseClient();
function clientIp(req) {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || req.socket.remoteAddress || '';
}
const sha256hex = (v) => crypto.createHash('sha256').update(String(v)).digest('hex');
function timingEq(a, b) {
  const ba = Buffer.from(String(a)), bb = Buffer.from(String(b));
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}
// Simple in-memory rate limits (per key, sliding minute).
const bridgeRate = new Map();
function bridgeRateOk(key, limit) {
  const now = Date.now();
  const arr = (bridgeRate.get(key) || []).filter(t => now - t < 60000);
  if (arr.length >= limit) { bridgeRate.set(key, arr); return false; }
  arr.push(now); bridgeRate.set(key, arr);
  if (bridgeRate.size > 5000) bridgeRate.clear();
  return true;
}
function bridgeAudit(userId, clientId, method, pathName, action, status) {
  try {
    db.prepare('INSERT INTO bridge_audit(id,user_id,client_id,method,path,action,status) VALUES(?,?,?,?,?,?,?)')
      .run(uid(), userId || null, clientId || null, method, String(pathName).slice(0, 200), String(action || '').slice(0, 120), status);
    db.prepare('DELETE FROM bridge_audit WHERE id NOT IN (SELECT id FROM bridge_audit ORDER BY created_at DESC LIMIT 500)').run();
  } catch (e) { console.error('bridge audit failed', e.message); }
}
function readRawBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', c => { data += c; if (data.length > 200000) req.destroy(); });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}
async function readFormOrJson(req) {
  const raw = await readRawBody(req);
  const ct = String(req.headers['content-type'] || '');
  if (ct.includes('application/json')) { try { return JSON.parse(raw || '{}'); } catch { return {}; } }
  const out = {};
  for (const [k, v] of new URLSearchParams(raw)) out[k] = v;
  return out;
}
function validRedirectUri(uri) {
  try {
    const u = new URL(String(uri));
    if (u.hash) return false;
    if (u.protocol === 'https:') return true;
    if (u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname)) return true;
    return false;
  } catch { return false; }
}
function bridgeClientAuth(req, body) {
  let clientId = body.client_id || null, secret = body.client_secret || null;
  const auth = String(req.headers.authorization || '');
  if (auth.startsWith('Basic ')) {
    try {
      const dec = Buffer.from(auth.slice(6), 'base64').toString('utf8');
      const i = dec.indexOf(':');
      if (i > 0) { clientId = decodeURIComponent(dec.slice(0, i)); secret = decodeURIComponent(dec.slice(i + 1)); }
    } catch {}
  }
  if (!clientId) return null;
  const client = db.prepare('SELECT * FROM oauth_clients WHERE client_id=?').get(String(clientId));
  if (!client) return null;
  if (client.auth_method !== 'none') {
    if (!secret || !client.secret_hash || !timingEq(sha256hex(secret), client.secret_hash)) return null;
  }
  return client;
}
function issueBridgeTokens(userId, clientId, scope) {
  const access = 'dcb_' + crypto.randomBytes(32).toString('base64url');
  const refresh = 'dcbr_' + crypto.randomBytes(32).toString('base64url');
  const now = Date.now();
  db.prepare("INSERT INTO bridge_tokens(token_hash,user_id,client_id,kind,scope,expires_at) VALUES(?,?,?,'access',?,?)")
    .run(sha256hex(access), userId, clientId, scope, now + 7 * 86400000);
  db.prepare("INSERT INTO bridge_tokens(token_hash,user_id,client_id,kind,scope,expires_at) VALUES(?,?,?,'refresh',?,?)")
    .run(sha256hex(refresh), userId, clientId, scope, now + 90 * 86400000);
  return { access_token: access, token_type: 'Bearer', expires_in: 7 * 86400, refresh_token: refresh, scope };
}
function bridgeAuth(req) {
  if (BRIDGE_DISABLED()) return null;
  const auth = String(req.headers.authorization || '');
  if (!auth.startsWith('Bearer ')) return null;
  const row = db.prepare("SELECT * FROM bridge_tokens WHERE token_hash=? AND kind='access' AND revoked=0").get(sha256hex(auth.slice(7).trim()));
  if (!row || row.expires_at < Date.now()) return null;
  const user = db.prepare('SELECT * FROM users WHERE id=?').get(row.user_id);
  if (!user) return null;
  db.prepare("UPDATE bridge_tokens SET last_used_at=datetime('now') WHERE token_hash=?").run(row.token_hash);
  return { user, clientId: row.client_id, scope: row.scope };
}
function bridgeSummary(user) {
  const customers = customerList(user.id);
  const due = customers.filter(c => c.next_followup_date && c.next_followup_date <= nyDay() && !['paid', 'lost'].includes(c.status));
  const docs = docList(user.id);
  const openDocs = docs.filter(d => ['sent', 'overdue', 'draft', 'accepted'].includes(d.display_status));
  const unpaid = docs.filter(d => d.kind === 'invoice' && ['sent', 'overdue'].includes(d.display_status));
  const pending = db.prepare("SELECT id,kind,payload,created_at FROM drafts WHERE user_id=? AND status='pending' ORDER BY created_at DESC LIMIT 20").all(user.id);
  const agents = agentList(user.id);
  return {
    account: { email: user.email, name: user.name, premium: !!user.premium, googleLinked: !!user.google_sub },
    profile: bizProfile(user.id),
    team: teamList(user.id),
    customers: { total: customers.length, dueCount: due.length,
      due: due.slice(0, 20).map(c => ({ id: c.id, name: c.name, email: c.email, status: c.status, next_followup_date: c.next_followup_date, notes: String(c.notes || '').slice(0, 300) })) },
    documents: { open: openDocs.slice(0, 20).map(d => ({ id: d.id, kind: d.kind, number: d.number, title: d.title, total: d.total, status: d.display_status, due_date: d.due_date, customer: d.customer_name || '' })),
      unpaidInvoiceCount: unpaid.length, unpaidTotal: money(unpaid.reduce((a, d) => a + d.total_cents, 0)) },
    agents: agents.map(a => ({ key: a.key, name: a.name, kind: a.kind, enabled: a.enabled, schedule: a.schedule, last_run_at: a.last_run_at, next_run_at: a.next_run_at })),
    pendingDrafts: pending.map(r => {
      let preview = null;
      try { const pl = JSON.parse(r.payload); preview = ['team_email', 'meeting', ...BIZ_EMAIL_KINDS].includes(r.kind) ? businessDraftPreview(r.kind, pl) : { kind: r.kind, title: pl.title || '', caption: pl.caption || '', body: String(pl.body || '').slice(0, 1000) }; } catch {}
      return { id: r.id, kind: r.kind, created_at: r.created_at, preview };
    }),
    activity: agentActivity(user.id).slice(0, 10),
    rules: 'Prepare-only bridge: drafts wait for owner approval in Deep Current. Nothing sends from the bridge. No payment actions exist on the bridge.',
  };
}
async function handleOAuth(req, res, u, p, method) {
  if (BRIDGE_DISABLED()) return sendJSON(res, 503, { error: 'temporarily_unavailable', error_description: 'Connector bridge is disabled.' });
  if (method === 'GET' && p === '/.well-known/oauth-authorization-server') {
    return sendJSON(res, 200, {
      issuer: PUBLIC_URL,
      authorization_endpoint: PUBLIC_URL + '/oauth/authorize',
      token_endpoint: PUBLIC_URL + '/oauth/token',
      registration_endpoint: PUBLIC_URL + '/oauth/register',
      revocation_endpoint: PUBLIC_URL + '/oauth/revoke',
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none', 'client_secret_basic', 'client_secret_post'],
      scopes_supported: BRIDGE_SCOPES,
    });
  }
  if (method === 'POST' && p === '/oauth/register') {
    if (!bridgeRateOk('register:' + clientIp(req), 30)) return sendJSON(res, 429, { error: 'rate_limited' });
    const b = await readFormOrJson(req);
    const uris = (Array.isArray(b.redirect_uris) ? b.redirect_uris : [b.redirect_uris].filter(Boolean)).map(String);
    if (!uris.length || uris.length > 5 || !uris.every(validRedirectUri))
      return sendJSON(res, 400, { error: 'invalid_redirect_uri', error_description: 'redirect_uris must be https URLs (http only for localhost).' });
    const reqMethod = Array.isArray(b.token_endpoint_auth_method) ? b.token_endpoint_auth_method[0] : b.token_endpoint_auth_method;
    const authMethod = ['client_secret_basic', 'client_secret_post', 'none'].includes(reqMethod) ? reqMethod : 'none';
    const clientId = 'dc-' + crypto.randomBytes(12).toString('hex');
    const secret = authMethod === 'none' ? null : crypto.randomBytes(32).toString('base64url');
    const regToken = crypto.randomBytes(32).toString('base64url');
    const scope = String(b.scope || BRIDGE_SCOPES.join(' ')).split(/\s+/).filter(s => BRIDGE_SCOPES.includes(s)).join(' ') || BRIDGE_SCOPES.join(' ');
    const clientName = cleanHeader(b.client_name, 120) || 'Connector';
    db.prepare('INSERT INTO oauth_clients(client_id,secret_hash,name,redirect_uris,auth_method,reg_token_hash) VALUES(?,?,?,?,?,?)')
      .run(clientId, secret ? sha256hex(secret) : null, clientName, JSON.stringify(uris), authMethod, sha256hex(regToken));
    bridgeAudit(null, clientId, method, p, 'register', 201);
    // RFC 7591-complete response, echoing registered metadata, so strict
    // dynamic-registration clients accept it without manual fallback.
    const echo = {};
    for (const k of ['client_uri', 'logo_uri', 'tos_uri', 'policy_uri', 'jwks_uri', 'software_id', 'software_version'])
      if (typeof b[k] === 'string' && b[k]) echo[k] = b[k].slice(0, 500);
    if (Array.isArray(b.contacts)) echo.contacts = b.contacts.map(String).slice(0, 5);
    return sendJSON(res, 201, { client_id: clientId, ...(secret ? { client_secret: secret, client_secret_expires_at: 0 } : {}),
      client_id_issued_at: Math.floor(Date.now() / 1000), redirect_uris: uris,
      grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'],
      token_endpoint_auth_method: authMethod, client_name: clientName,
      application_type: 'web', scope,
      registration_access_token: regToken,
      registration_client_uri: PUBLIC_URL + '/oauth/register/' + clientId, ...echo });
  }
  if (method === 'GET' && p.startsWith('/oauth/register/')) {
    const cid = decodeURIComponent(p.slice('/oauth/register/'.length));
    const client = db.prepare('SELECT * FROM oauth_clients WHERE client_id=?').get(cid);
    const bearer = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!client || !client.reg_token_hash || !bearer || !timingEq(sha256hex(bearer), client.reg_token_hash))
      return sendJSON(res, 401, { error: 'invalid_token' });
    return sendJSON(res, 200, { client_id: client.client_id, client_name: client.name,
      redirect_uris: JSON.parse(client.redirect_uris || '[]'),
      grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'],
      token_endpoint_auth_method: client.auth_method, application_type: 'web',
      scope: BRIDGE_SCOPES.join(' '), registration_client_uri: PUBLIC_URL + '/oauth/register/' + client.client_id });
  }
  if (method === 'GET' && p === '/oauth/authorize') {
    const q = u.searchParams;
    const client = db.prepare('SELECT * FROM oauth_clients WHERE client_id=?').get(q.get('client_id') || '');
    const redirectUri = q.get('redirect_uri') || '';
    const page = (title, bodyHtml, code = 200) => {
      const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} — Deep Current</title><style>body{font-family:system-ui,sans-serif;background:#06283f;color:#eaf6ff;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0;padding:20px}.card{background:#0a3552;border:1px solid #1d5a85;border-radius:16px;padding:28px;max-width:440px;width:100%}h1{font-size:22px;margin:0 0 12px}p{line-height:1.55;color:#c7e3f5}button{font-size:16px;padding:12px 22px;border-radius:10px;border:0;cursor:pointer;margin-right:10px}.ok{background:#1db954;color:#fff}.no{background:transparent;color:#c7e3f5;border:1px solid #1d5a85}ul{color:#c7e3f5;line-height:1.6}</style></head><body><div class="card">${bodyHtml}</div></body></html>`;
      res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': Buffer.byteLength(html) });
      return res.end(html);
    };
    if (!client) return page('Connector error', '<h1>Unknown connector</h1><p>This connection request is not recognized. Start again from Muse.</p>', 400);
    const uris = JSON.parse(client.redirect_uris || '[]');
    if (!uris.includes(redirectUri)) return page('Connector error', '<h1>Bad redirect</h1><p>The redirect address does not match the registered connector. Start again from Muse.</p>', 400);
    if (q.get('response_type') !== 'code') return page('Connector error', '<h1>Unsupported request</h1><p>Only authorization-code connections are supported.</p>', 400);
    if (!q.get('code_challenge') || q.get('code_challenge_method') !== 'S256') return page('Connector error', '<h1>Unsupported request</h1><p>PKCE (S256) is required for this connection. Start again from Muse.</p>', 400);
    const user = getOrCreateUser(req, res);
    if (!user.google_sub || !isOwner(user)) {
      const returnTo = '/oauth/authorize?' + q.toString();
      const signInHref = '/auth/google/start?return_to=' + encodeURIComponent(returnTo);
      const who = user.google_sub && user.email
        ? `<p>You are signed in as <b>${esc(user.email)}</b>, which is not a Deep Current owner account. Sign in with the owner Google account to approve this connection.</p>`
        : `<p>Sign in with the Deep Current owner Google account to approve this connection. You will come straight back here to tap Approve — this connection request is preserved.</p>`;
      bridgeAudit(user.id, client.client_id, method, p, 'authorize-signin-required', 200);
      return page('Sign in first', `<h1>Connect ${esc(client.name || 'your assistant')}</h1>${who}<p><a href="${esc(signInHref)}" style="display:inline-block;background:#1db954;color:#fff;font-size:16px;padding:12px 22px;border-radius:10px;text-decoration:none">Sign in with Google</a></p>`);
    }
    const scope = (q.get('scope') || BRIDGE_SCOPES.join(' ')).split(/\s+/).filter(s => BRIDGE_SCOPES.includes(s)).join(' ') || BRIDGE_SCOPES.join(' ');
    const nonce = crypto.randomBytes(24).toString('hex');
    db.prepare('INSERT INTO oauth_states(state,provider,created_at) VALUES(?,?,?)').run(nonce, 'bridge_consent', Date.now());
    const fields = { client_id: client.client_id, redirect_uri: redirectUri, scope, state: q.get('state') || '',
      code_challenge: q.get('code_challenge') || '', code_challenge_method: q.get('code_challenge_method') || '', nonce };
    const hidden = Object.entries(fields).map(([k, v]) => `<input type="hidden" name="${k}" value="${esc(v)}">`).join('');
    return page('Connect your assistant', `<h1>Connect ${esc(client.name || 'your assistant')} to Deep Current?</h1>
      <p>Signed in as <b>${esc(user.email || '')}</b>. This lets your assistant work alongside Deep Current:</p>
      <ul><li>Read your business summary, agents, pending drafts and activity</li>
      <li>Create and run background agents (they only prepare drafts)</li>
      <li>Prepare email/meeting drafts for your approval</li></ul>
      <p><b>It can never send anything or take payments.</b> Every draft still needs your approval in Deep Current. You can disconnect any time.</p>
      <form method="POST" action="/oauth/authorize">${hidden}
      <button class="ok" name="decision" value="approve" type="submit">Approve</button>
      <button class="no" name="decision" value="deny" type="submit">Deny</button></form>`);
  }
  if (method === 'POST' && p === '/oauth/authorize') {
    const b = await readFormOrJson(req);
    const nonceRow = db.prepare("SELECT * FROM oauth_states WHERE state=? AND provider='bridge_consent'").get(String(b.nonce || ''));
    if (nonceRow) db.prepare('DELETE FROM oauth_states WHERE state=?').run(String(b.nonce));
    if (!nonceRow || Date.now() - nonceRow.created_at > 10 * 60000) return sendJSON(res, 400, { error: 'invalid_request', error_description: 'Consent expired. Start again from Muse.' });
    const client = db.prepare('SELECT * FROM oauth_clients WHERE client_id=?').get(String(b.client_id || ''));
    const redirectUri = String(b.redirect_uri || '');
    if (!client || !JSON.parse(client.redirect_uris || '[]').includes(redirectUri)) return sendJSON(res, 400, { error: 'invalid_request' });
    const user = getOrCreateUser(req, res);
    const back = new URL(redirectUri);
    if (b.state) back.searchParams.set('state', String(b.state));
    if (b.decision !== 'approve' || !user.google_sub || !isOwner(user)) {
      back.searchParams.set('error', 'access_denied');
      bridgeAudit(user.id, client.client_id, method, p, 'authorize-denied', 302);
      res.writeHead(302, { Location: back.toString(), 'Cache-Control': 'no-store' }); return res.end();
    }
    const scope = String(b.scope || '').split(/\s+/).filter(s => BRIDGE_SCOPES.includes(s)).join(' ') || BRIDGE_SCOPES.join(' ');
    const code = crypto.randomBytes(32).toString('base64url');
    db.prepare('INSERT INTO oauth_codes(code_hash,client_id,user_id,redirect_uri,scope,code_challenge,code_challenge_method,expires_at) VALUES(?,?,?,?,?,?,?,?)')
      .run(sha256hex(code), client.client_id, user.id, redirectUri, scope,
        b.code_challenge ? String(b.code_challenge) : null,
        b.code_challenge_method ? String(b.code_challenge_method) : null, Date.now() + 5 * 60000);
    bridgeAudit(user.id, client.client_id, method, p, 'authorize-approved', 302);
    back.searchParams.set('code', code);
    res.writeHead(302, { Location: back.toString(), 'Cache-Control': 'no-store' }); return res.end();
  }
  if (method === 'POST' && p === '/oauth/token') {
    if (!bridgeRateOk('token:' + clientIp(req), 60)) return sendJSON(res, 429, { error: 'rate_limited' });
    const b = await readFormOrJson(req);
    const client = bridgeClientAuth(req, b);
    if (!client) { bridgeAudit(null, null, method, p, 'token-client-auth-failed', 401); return sendJSON(res, 401, { error: 'invalid_client' }); }
    if (b.grant_type === 'authorization_code') {
      const row = db.prepare('SELECT * FROM oauth_codes WHERE code_hash=?').get(sha256hex(String(b.code || '')));
      if (row) db.prepare('DELETE FROM oauth_codes WHERE code_hash=?').run(row.code_hash);
      if (!row || row.client_id !== client.client_id || row.expires_at < Date.now() || row.redirect_uri !== String(b.redirect_uri || ''))
        return sendJSON(res, 400, { error: 'invalid_grant' });
      {
        const verifier = String(b.code_verifier || '');
        const calc = crypto.createHash('sha256').update(verifier).digest('base64url');
        if (!row.code_challenge || row.code_challenge_method !== 'S256' || !verifier || !timingEq(calc, row.code_challenge))
          return sendJSON(res, 400, { error: 'invalid_grant', error_description: 'PKCE verification failed.' });
      }
      bridgeAudit(row.user_id, client.client_id, method, p, 'token-issued', 200);
      return sendJSON(res, 200, issueBridgeTokens(row.user_id, client.client_id, row.scope));
    }
    if (b.grant_type === 'refresh_token') {
      const row = db.prepare("SELECT * FROM bridge_tokens WHERE token_hash=? AND kind='refresh' AND revoked=0").get(sha256hex(String(b.refresh_token || '')));
      if (!row || row.client_id !== client.client_id || row.expires_at < Date.now()) return sendJSON(res, 400, { error: 'invalid_grant' });
      db.prepare('UPDATE bridge_tokens SET revoked=1 WHERE token_hash=?').run(row.token_hash);
      bridgeAudit(row.user_id, client.client_id, method, p, 'token-refreshed', 200);
      return sendJSON(res, 200, issueBridgeTokens(row.user_id, client.client_id, row.scope));
    }
    return sendJSON(res, 400, { error: 'unsupported_grant_type' });
  }
  if (method === 'POST' && p === '/oauth/revoke') {
    const b = await readFormOrJson(req);
    const client = bridgeClientAuth(req, b);
    if (!client) return sendJSON(res, 401, { error: 'invalid_client' });
    const row = db.prepare('SELECT * FROM bridge_tokens WHERE token_hash=? AND client_id=?').get(sha256hex(String(b.token || '')), client.client_id);
    if (row) {
      db.prepare('UPDATE bridge_tokens SET revoked=1 WHERE user_id=? AND client_id=?').run(row.user_id, client.client_id);
      bridgeAudit(row.user_id, client.client_id, method, p, 'revoked', 200);
    }
    return sendJSON(res, 200, { ok: true });
  }
  return sendJSON(res, 404, { error: 'not_found' });
}
async function handleBridge(req, res, u, p, method) {
  const seg = p.split('/').filter(Boolean); // ['api','bridge',...]
  const auth = bridgeAuth(req);
  if (!auth) { bridgeAudit(null, null, method, p, 'unauthenticated', 401); return sendJSON(res, 401, { error: 'unauthorized', error_description: 'Connect Deep Current in Muse first, then retry.' }); }
  if (!bridgeRateOk('bridge:' + auth.clientId + ':' + auth.user.id, 120)) {
    bridgeAudit(auth.user.id, auth.clientId, method, p, 'rate-limited', 429);
    return sendJSON(res, 429, { error: 'rate_limited', error_description: 'Bridge limit is 120 calls per minute.' });
  }
  const user = auth.user;
  const done = (code, obj, action) => { bridgeAudit(user.id, auth.clientId, method, p, action, code); return sendJSON(res, code, obj); };
  const needPrepare = () => auth.scope.split(/\s+/).includes('bridge:prepare');
  try {
    if (method === 'GET' && p === '/api/bridge/status') {
      const s = bridgeSummary(user);
      return done(200, { ok: true, service: 'Deep Current', bridge: 'rumi-connector', version: 1,
        models: 'GPT-OSS 120B/20B (honestly labeled)', premium: 'Premium $4.99/mo (1,500 credits/wk); Undertow $9.99 (3,000/wk), Surge $14.99 (4,500/wk), Breaker $24.99 (8,000/wk), High Tide $39.99 (13,500/wk), Tsunami $79.99 (24,000/wk), Leviathan $149.99 (48,000/wk) — checkout live for all tiers', tiers: Object.values(TIERS),
        allowance: allowanceFor(user),
        account: s.account, agents: s.agents.length, pendingDrafts: s.pendingDrafts.length,
        dueFollowups: s.customers.dueCount, unpaidInvoices: s.documents.unpaidInvoiceCount,
        unpaidTotal: s.documents.unpaidTotal, rules: s.rules }, 'status');
    }
    if (method === 'GET' && p === '/api/bridge/business/summary') return done(200, bridgeSummary(user), 'business-summary');
    if (method === 'GET' && p === '/api/bridge/agents') return done(200, { agents: agentList(user.id), activity: agentActivity(user.id) }, 'agents-list');
    if (method === 'POST' && p === '/api/bridge/agents') {
      if (!needPrepare()) return done(403, { error: 'insufficient_scope' }, 'agents-create-denied');
      const b = await readBody(req);
      const out = createAgent(user, { name: b.name, purpose: b.purpose || b.description, kind: b.kind || inferAgentKind(b.purpose || b.description || ''), schedule: b.schedule, config: b.config });
      if (out.error) return done(400, { error: out.error }, 'agents-create-invalid');
      return done(200, { ok: true, agent: out.agent, count: out.count, message: 'Agent created. It only prepares drafts/tasks for owner approval — nothing sends on its own.' }, 'agents-create');
    }
    if (method === 'POST' && p === '/api/bridge/agents/run') {
      if (!needPrepare()) return done(403, { error: 'insufficient_scope' }, 'agents-run-denied');
      const b = await readBody(req);
      const all = agentList(user.id);
      const keys = b.agentKey === 'all' ? all.filter(a => a.enabled).map(a => a.key) : [String(b.agentKey || '')];
      if (!keys.length || keys.some(k => !all.find(a => a.key === k))) return done(400, { error: 'Pick an agent to run (agentKey or "all").' }, 'agents-run-invalid');
      const runs = keys.map(k => runAgent(user, k, 'rumi-bridge'));
      return done(200, { ok: true, runs, message: 'Agents finished. Drafts are waiting for owner approval in Deep Current — nothing was sent.' }, 'agents-run');
    }
    if (method === 'GET' && p === '/api/bridge/drafts') return done(200, { drafts: bridgeSummary(user).pendingDrafts }, 'drafts-list');
    if (method === 'POST' && p === '/api/bridge/drafts') {
      if (!needPrepare()) return done(403, { error: 'insufficient_scope' }, 'drafts-create-denied');
      const b = await readBody(req);
      if (b.kind === 'task') {
        const title = cleanHeader(b.title, 160), bodyText = String(b.body || '').slice(0, 4000);
        if (!title || !bodyText.trim()) return done(400, { error: 'Give the task draft a title and body.' }, 'drafts-create-invalid');
        const id = uid();
        db.prepare('INSERT INTO drafts(id,user_id,kind,payload) VALUES(?,?,?,?)').run(id, user.id, 'agent_task',
          JSON.stringify({ title, body: bodyText + '\n\nPrepared via the Rumi connector for owner review. Nothing has been sent to anyone.', agentKey: 'rumi-bridge' }));
        return done(200, { ok: true, draftId: id, message: 'Task draft prepared for owner review. Nothing was sent.' }, 'drafts-create-task');
      }
      const kind = b.kind === 'meeting' ? 'meeting' : 'team_email';
      let recipients = parseRecipients(b.recipients);
      if (b.toTeam) { const seen = new Set(recipients.map(r => r.email)); for (const t of teamList(user.id)) if (!seen.has(t.email)) recipients.push({ email: t.email, name: t.name }); recipients = recipients.slice(0, 50); }
      if (!recipients.length) return done(400, { error: 'Pick at least one recipient (recipients or toTeam).' }, 'drafts-create-invalid');
      let payload;
      if (kind === 'meeting') {
        const title = cleanHeader(b.title, 200);
        const start = new Date(b.startISO || b.start || '');
        if (!title || isNaN(start)) return done(400, { error: 'Give the meeting a title and a valid startISO.' }, 'drafts-create-invalid');
        const durMin = Math.min(480, Math.max(5, Number(b.durationMin) || 60));
        const end = b.endISO && !isNaN(new Date(b.endISO)) ? new Date(b.endISO) : new Date(start.getTime() + durMin * 60000);
        if (end <= start) return done(400, { error: 'Meeting end must be after the start.' }, 'drafts-create-invalid');
        const tz = cleanHeader(b.tz, 60) || 'America/New_York';
        const location = cleanHeader(b.location, 200), agenda = String(b.agenda || '').slice(0, 4000);
        const ann = meetingAnnouncement({ title, startISO: start.toISOString(), endISO: end.toISOString(), tz, location, agenda, senderName: user.name || '' });
        payload = { title, startISO: start.toISOString(), endISO: end.toISOString(), tz, location, agenda, recipients,
          emailSubject: cleanHeader(b.emailSubject, 300) || ann.subject, emailBody: String(b.emailBody || ann.body).slice(0, 8000), source: 'rumi-bridge' };
      } else {
        const subject = cleanHeader(b.subject, 300), bodyText = String(b.body || '').slice(0, 8000);
        if (!subject || !bodyText.trim()) return done(400, { error: 'Give the email a subject and body.' }, 'drafts-create-invalid');
        payload = { subject, body: bodyText, recipients, template: 'rumi-bridge', source: 'rumi-bridge' };
      }
      const id = uid();
      db.prepare('INSERT INTO drafts(id,user_id,kind,payload) VALUES(?,?,?,?)').run(id, user.id, kind, JSON.stringify(payload));
      return done(200, { ok: true, draftId: id, preview: businessDraftPreview(kind, payload),
        message: 'Draft prepared. Nothing has been sent — the owner approves the exact draft in Deep Current to send.' }, 'drafts-create');
    }
    if (method === 'GET' && p === '/api/bridge/activity') {
      const audit = db.prepare('SELECT method,path,action,status,created_at FROM bridge_audit WHERE user_id=? ORDER BY created_at DESC LIMIT 30').all(user.id);
      return done(200, { agentActivity: agentActivity(user.id), bridgeAudit: audit }, 'activity');
    }
    return done(404, { error: 'not_found', endpoints: ['GET /api/bridge/status', 'GET /api/bridge/business/summary', 'GET /api/bridge/agents', 'POST /api/bridge/agents', 'POST /api/bridge/agents/run', 'GET /api/bridge/drafts', 'POST /api/bridge/drafts', 'GET /api/bridge/activity'] }, 'not-found');
  } catch (e) {
    console.error('bridge error', e);
    return done(500, { error: 'bridge_error' }, 'error');
  }
}

// ---------- static ----------
const PUBLIC_DIR = path.join(__dirname, 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8' };
const GZIP_EXT = new Set(['.html', '.js', '.css', '.txt', '.xml', '.json', '.webmanifest', '.svg']);
const gzipCache = new Map(); // file -> {mtimeMs, size, buf} compressed once, reused
function serveFile(req, res, file, code = 200) {
  let st;
  try { st = fs.statSync(file); } catch { st = null; }
  if (!st || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain', 'Content-Length': 9 }); res.end('Not found'); return; }
  const ext = path.extname(file);
  const versioned = /[?&]v=/.test(req.url || '');
  const cache = (ext === '.html' || ['sw.js', 'robots.txt', 'sitemap.xml', 'llms.txt'].includes(path.basename(file))) ? 'no-cache'
    : versioned ? 'public, max-age=31536000, immutable'
    : 'public, max-age=86400, stale-while-revalidate=604800';
  const etag = '"' + st.size.toString(36) + '-' + Math.floor(st.mtimeMs).toString(36) + '"';
  const headers = { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': cache, ETag: etag, Vary: 'Accept-Encoding' };
  if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers); return res.end(); }
  if (GZIP_EXT.has(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
    let hit = gzipCache.get(file);
    if (!hit || hit.mtimeMs !== st.mtimeMs || hit.size !== st.size) {
      hit = { mtimeMs: st.mtimeMs, size: st.size, buf: zlib.gzipSync(fs.readFileSync(file), { level: 9 }) };
      gzipCache.set(file, hit);
    }
    headers['Content-Encoding'] = 'gzip'; headers['Content-Length'] = hit.buf.length;
    res.writeHead(code, headers); return res.end(hit.buf);
  }
  headers['Content-Length'] = st.size;
  res.writeHead(code, headers);
  fs.createReadStream(file).pipe(res);
}
const ASSETLINKS = { relation: ['delegate_permission/common.handle_all_urls', 'delegate_permission/common.use_as_origin'], target: { namespace: 'android_app', package_name: 'com.deepcurrent.app', sha256_cert_fingerprints: ['REPLACE-WITH-PLAY-APP-SIGNING-SHA256'] } };

// ---------- speech-to-text (Groq Whisper, for dictation when the browser has no SpeechRecognition) ----------
async function handleTranscribe(req, res, user) {
  const body = await readBody(req);
  const dataUrl = String(body.audio || '');
  const m = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!m) return sendJSON(res, 400, { error: 'No audio received.' });
  const key = process.env.GROQ_API_KEY;
  if (!key) return sendJSON(res, 503, { error: 'Transcription is not set up yet.' });
  try {
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length > 5_000_000) return sendJSON(res, 400, { error: 'Recording too long — keep it under 30 seconds.' });
    const fd = new FormData();
    fd.append('file', new Blob([buf], { type: m[1] || 'audio/webm' }), 'audio.webm');
    fd.append('model', 'whisper-large-v3-turbo');
    fd.append('language', 'en');
    const r = await fetchTimeout('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', headers: { 'Authorization': 'Bearer ' + key, 'User-Agent': UA }, body: fd }, 60000);
    if (!r.ok) { const b = await r.text().catch(() => ''); console.error('transcribe failed', r.status, b.slice(0, 200)); return sendJSON(res, 502, { error: 'Transcription failed, try again.' }); }
    const j = await r.json();
    return sendJSON(res, 200, { text: (j.text || '').trim() });
  } catch (e) { console.error('transcribe error', e.message); return sendJSON(res, 502, { error: 'Transcription failed, try again.' }); }
}

// ---------- chat handler (SSE) ----------
async function handleChat(req, res, user) {
  const body = await readBody(req);
  const text = String(body.message || '').trim();
  const personaKey = PERSONAS[body.persona] ? body.persona : 'default';
  const modeKey = MODES[body.mode] ? body.mode : 'personality';
  const mode = MODES[modeKey];
  if (!text) return sendJSON(res, 400, { error: 'Empty message.' });
  if (text.length > 8000) return sendJSON(res, 400, { error: 'Message too long.' });
  const day = nyDay();
  const usage = db.prepare('SELECT count FROM usage WHERE user_id=? AND day=?').get(user.id, day);
  const used = usage ? usage.count : 0;
  const allowance = allowanceFor(user);
  if (!user.premium && used >= FREE_PER_DAY) {
    return sendJSON(res, 429, { error: `Daily free limit reached (${FREE_PER_DAY}/day). Your free messages reset at midnight Eastern. Premium ($4.99/mo) gives 1,500 work credits a week instead of a daily cap; higher tiers give more.`, allowance });
  }
  if (user.premium && allowance.exhausted) {
    return sendJSON(res, 429, { error: `Weekly ${allowance.tierName} allowance used up (${allowance.weeklyCredits.toLocaleString()} credits). Chat and agent runs resume Monday midnight Eastern (${allowance.resetsOn}). Your Business panel, drafts and approvals still work.`, allowance });
  }
  // Premium fair-use: first 1,000 credits/week on any preset, then Fast
  // GPT-OSS 20B continuation for the remaining 500.
  let throttled = false;
  let modelKey = MODELS[body.model] ? body.model : 'auto';
  if (user.premium && allowance.fastContinuation) { modelKey = 'fast'; throttled = true; }
  // One chat at a time per user — a double-send must not eat two slots or
  // queue up behind itself and look like the server hung.
  if (chatInFlight.has(user.id)) return sendJSON(res, 429, { error: 'Already answering your last message — give it a moment.' });
  chatInFlight.add(user.id);
  const convId = body.conversationId || uid();
  let conv = db.prepare('SELECT * FROM conversations WHERE id=? AND user_id=?').get(convId, user.id);
  if (!conv) {
    const title = text.slice(0, 60) || 'New chat';
    db.prepare('INSERT INTO conversations(id,user_id,title) VALUES(?,?,?)').run(convId, user.id, title);
    conv = { id: convId };
  }
  const history = db.prepare('SELECT role, content FROM messages WHERE conversation_id=? ORDER BY created_at DESC LIMIT ?').all(convId, mode.historyLimit).reverse();
  const mems = db.prepare('SELECT fact FROM memories WHERE user_id=?').all(user.id).map(r => r.fact);
  const wantResearch = body.research === true || NEEDS_RESEARCH.test(text);
  let sources = [];
  if (wantResearch) sources = await webSearch(text);
  const sysParts = [PERSONAS[personaKey], mode.instruction];
  if (MODELS[modelKey]?.instruction) sysParts.push(MODELS[modelKey].instruction);
  if (mems.length) sysParts.push('Things to remember about this user:\n- ' + mems.join('\n- '));
  try {
    const openGoals = db.prepare("SELECT title,type,due_date FROM goals WHERE user_id=? AND status<>'done' ORDER BY (due_date IS NULL), due_date ASC LIMIT 8").all(user.id);
    const openRems = db.prepare("SELECT text,remind_at FROM reminders WHERE user_id=? AND done=0 ORDER BY (remind_at IS NULL), remind_at ASC LIMIT 8").all(user.id);
    const wsLines = [];
    for (const g of openGoals) wsLines.push(`- [${g.type}] ${g.title}${g.due_date ? ' (due ' + g.due_date + ')' : ''}`);
    for (const r of openRems) wsLines.push(`- [reminder] ${r.text}${r.remind_at ? ' (at ' + r.remind_at + ')' : ''}`);
    if (wsLines.length) sysParts.push("The user's open goals/tasks and reminders in their Deep Current workspace (use them when relevant, e.g. planning their day; do not invent others, and do not claim you can send push notifications):\n" + wsLines.join('\n'));
  } catch {}
  try {
    const team = teamList(user.id);
    sysParts.push('Business tools: this account ' + (team.length ? `has a team list of ${team.length} employee contact(s): ${team.map(t=>t.name?t.name+' <'+t.email+'>':t.email).join(', ')}.` : 'has no team contacts saved yet (they add employees in the Business panel).') + ' When the user wants to email their team/employees, schedule a meeting/appointment, send an announcement or a follow-up, help them draft the exact subject/body or meeting title/agenda, then tell them to open the Business panel (briefcase button / starters) to pick recipients, review the exact draft, and tap Approve — that is what actually sends the email or creates the calendar event with invites through their Google account. Never claim you sent an email or created an event from chat; chat alone cannot send.');
    const due=customerList(user.id).filter(c=>c.next_followup_date&&c.next_followup_date<=nyDay());
    const docs=docList(user.id).filter(d=>['sent','overdue'].includes(d.display_status));
    const agentDrafts=db.prepare("SELECT COUNT(*) n FROM drafts WHERE user_id=? AND status='pending' AND payload LIKE '%\"agentKey\"%'").get(user.id).n;
    if(agentDrafts) sysParts.push('Background agents have prepared '+agentDrafts+' draft(s) waiting for the owner\'s approval in the Business panel Agents section. Mention them when relevant; never claim an agent sent anything — agents only prepare drafts.');
    if(due.length||docs.length) sysParts.push('Business money tools: '+(due.length?due.length+' customer follow-up(s) due: '+due.slice(0,8).map(c=>c.name+' ('+c.status+')').join(', ')+'. ':'')+(docs.length?'Open quotes/invoices: '+docs.slice(0,8).map(d=>d.number+' '+d.total+' '+d.display_status).join(', ')+'. ':'')+'When asked, draft exact follow-up, quote, invoice, payment-chase, review-request, or social-post wording and direct the user to the Business panel to review and approve. Never claim anything was sent from chat.');
  } catch {}
  if (sources.length) sysParts.push('Web sources (cite them as Sources with real URLs, do not invent links):\n' + sources.map(s => `- ${s.title}: ${s.url}`).join('\n'));
  const messages = [{ role: 'system', content: sysParts.join('\n\n') },
    ...history.map(m => ({ role: m.role, content: m.content })),
    { role: 'user', content: text }];
  db.prepare('INSERT INTO messages(id,conversation_id,role,content,model) VALUES(?,?,?,?,?)').run(uid(), convId, 'user', text, modelKey);
  db.prepare('UPDATE conversations SET updated_at=? WHERE id=?').run(nowISO(), convId);

  // Ripple can create sub-agents on request: "make me an agent that ..."
  const agentAsk=text.match(/\b(?:make|create|add|build|set up)\b[^.?!]{0,40}\b(?:sub[- ]?)?agent\b\s*(?:that|who|to|for)?\s*(.*)/i);
  if(agentAsk){
    const purpose=(agentAsk[1]||'').replace(/^(that|who|to|for)\s+/i,'').trim().slice(0,600);
    const out=purpose?createAgent(user,{purpose,kind:inferAgentKind(purpose),schedule:/weekly|every week/i.test(text)?'weekly':'daily'}):{error:'Tell me the job, like: make me an agent that follows up with leads every day.'};
    const reply=out.error?out.error:('Done — I created your "'+out.agent.name+'" sub-agent ('+out.agent.schedule+'). Its job: '+out.agent.purpose+'\n\nIt only prepares drafts/tasks for your approval in the Business panel — nothing sends on its own. You can run it now, toggle it, or delete it there. You can ask me for as many agents as you need. '+out.warning);
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive' });
    const send2=(ev,data)=>res.write(`event: ${ev}\ndata: ${JSON.stringify(data)}\n\n`);
    send2('token',{token:reply});
    db.prepare('INSERT INTO messages(id,conversation_id,role,content,model) VALUES(?,?,?,?,?)').run(uid(),convId,'assistant',reply,modelKey);
    countUsage(user.id, day);
    chatInFlight.delete(user.id);
    send2('done',{conversationId:convId,model:MODELS[modelKey].label,modelKey,mode:modeKey,modeLabel:mode.label,sources:[],success:true,throttled:false,remaining:user.premium?null:Math.max(0,FREE_PER_DAY-(used+1)),allowance:allowanceFor(user)});
    return res.end();
  }
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive' });
  const send = (ev, data) => res.write(`event: ${ev}\ndata: ${JSON.stringify(data)}\n\n`);
  let full = '', ok = false;
  const model = MODELS[modelKey];
  // Queue for a shared AI slot so a busy moment slows replies instead of
  // overloading the backend and failing everyone at once.
  const hasSlot = await acquireAiSlot(30000);
  if (!hasSlot) console.error('handleChat: no AI slot in 30s, trying fallback anyway');
  try {
  for (const g of model.groq) {
    for (let attempt = 0; attempt < 2 && !ok; attempt++) {
      try {
        if (attempt) await new Promise(r => setTimeout(r, 1200));
        ok = await groqStream(g, messages, tok => { full += tok; send('token', { token: tok }); }, mode);
        if (ok && full.trim()) break;
        full = ''; ok = false;
      } catch { ok = false; full = ''; }
    }
    if (ok && full.trim()) break;
  }
  if ((!ok || !full.trim())) {
    full = '';
    try {
      const p = await pollinationsReply(messages, mode);
      if (p) { full = p; ok = true; send('token', { token: p }); }
      else { const g = await pollinationsGet(text); if (g) { full = modeKey === 'robot' ? g.trim().slice(0, 600) : g; ok = true; send('token', { token: full }); } }
    } catch { ok = false; }
  }
  } finally { if (hasSlot) releaseAiSlot(); chatInFlight.delete(user.id); }
  if (!ok || !full.trim()) {
    // Total failure: only the generic line, never technical details. Not counted.
    send('token', { token: FAIL_TEXT });
    send('done', { conversationId: convId, model: model.label, modelKey, mode: modeKey, modeLabel: mode.label, sources, success: false, throttled, remaining: user.premium ? null : FREE_PER_DAY - used, allowance: allowanceFor(user) });
    db.prepare('INSERT INTO messages(id,conversation_id,role,content,model) VALUES(?,?,?,?,?)').run(uid(), convId, 'assistant', FAIL_TEXT, modelKey);
    return res.end();
  }
  db.prepare('INSERT INTO messages(id,conversation_id,role,content,model,sources) VALUES(?,?,?,?,?,?)')
    .run(uid(), convId, 'assistant', full, modelKey, sources.length ? JSON.stringify(sources) : null);
  countUsage(user.id, day);
  const remaining = user.premium ? null : Math.max(0, FREE_PER_DAY - (used + 1));
  send('done', { conversationId: convId, model: model.label, modelKey, mode: modeKey, modeLabel: mode.label, sources, success: true, throttled, throttledNote: throttled ? 'Past your full-model credits this week — on Fast GPT-OSS 20B until the Monday reset, so you can keep chatting.' : null, remaining, allowance: allowanceFor(user) });
  res.end();
}

// ---------- Google OAuth completion (shared by /auth/google/callback and /api/auth/google/complete) ----------
async function completeGoogleAuth(code, state) {
  const row = db.prepare('SELECT * FROM oauth_states WHERE state=? AND provider=?').get(state, 'google');
  if (!row) return { error: 'Invalid or expired sign-in request. Please try signing in again.' };
  if (Date.now() - row.created_at > 10 * 60 * 1000) return { error: 'Sign-in request expired. Please try again.' };
  db.prepare('DELETE FROM oauth_states WHERE state=?').run(state);
  const clientId = googleClientId(), secret = googleClientSecret();
  if (!clientId || !secret) return { error: 'Google sign-in is not set up yet. The owner needs to add the Google Client ID and secret in Account settings.' };
  console.log('completeGoogleAuth: exchanging code, clientId=' + String(clientId).slice(0, 12) + '…, secretLen=' + String(secret).length + ', redirect_uri=' + googleRedirectUri());
  const tokRes = await fetchTimeout('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': UA },
    body: new URLSearchParams({ code, client_id: clientId, client_secret: secret, redirect_uri: googleRedirectUri(), grant_type: 'authorization_code' }).toString(),
  }, 30000);
  if (!tokRes.ok) {
    let detail = '';
    try { const j = await tokRes.json(); detail = (j.error_description || j.error || ''); console.error('completeGoogleAuth: token exchange failed', tokRes.status, JSON.stringify(j)); } catch { console.error('completeGoogleAuth: token exchange failed', tokRes.status, '(unparseable body)'); }
    return { error: 'Google sign-in failed' + (detail ? ': ' + detail : ' (token exchange ' + tokRes.status + '). Please try again.' ) };
  }
  const tok = await tokRes.json();
  const uiRes = await fetchTimeout('https://openidconnect.googleapis.com/v1/userinfo', { headers: { 'Authorization': 'Bearer ' + tok.access_token, 'User-Agent': UA, 'Accept': 'application/json' } }, 30000);
  if (!uiRes.ok) { console.error('completeGoogleAuth: userinfo failed', uiRes.status); return { error: 'Could not read your Google profile. Please try again.' }; }
  const profile = await uiRes.json();
  return { profile, tok, returnTo: safeReturnTo(row.return_to) };
}
function linkGoogleUser(user, profile, tok) {
  const existing = db.prepare('SELECT * FROM users WHERE google_sub=?').get(profile.sub);
  let target = existing;
  if (existing && existing.id !== user.id) {
    // Merge the anonymous session into the existing Google account.
    db.prepare('UPDATE sessions SET user_id=? WHERE user_id=?').run(existing.id, user.id);
    db.prepare('UPDATE conversations SET user_id=? WHERE user_id=?').run(existing.id, user.id);
    db.prepare('UPDATE memories SET user_id=? WHERE user_id=?').run(existing.id, user.id);
    db.prepare('UPDATE goals SET user_id=? WHERE user_id=?').run(existing.id, user.id);
    db.prepare('UPDATE reminders SET user_id=? WHERE user_id=?').run(existing.id, user.id);
    db.prepare('UPDATE saved_links SET user_id=? WHERE user_id=?').run(existing.id, user.id);
    // Move guest business work into the existing Google account. Updating
    // the owner avoids primary-key collisions that INSERT OR IGNORE caused.
    db.prepare('UPDATE team_contacts SET user_id=? WHERE user_id=? AND email NOT IN (SELECT email FROM team_contacts WHERE user_id=?)').run(existing.id, user.id, existing.id);
    db.prepare('DELETE FROM team_contacts WHERE user_id=?').run(user.id);
    db.prepare('UPDATE drafts SET user_id=? WHERE user_id=?').run(existing.id, user.id);
    db.prepare('UPDATE customers SET user_id=? WHERE user_id=?').run(existing.id, user.id);
    db.prepare('UPDATE business_documents SET user_id=? WHERE user_id=?').run(existing.id, user.id);
    db.prepare('UPDATE business_agents SET user_id=? WHERE user_id=? AND agent_key NOT IN (SELECT agent_key FROM business_agents WHERE user_id=?)').run(existing.id, user.id, existing.id);
    db.prepare('DELETE FROM business_agents WHERE user_id=?').run(user.id);
    if (!db.prepare('SELECT user_id FROM business_profile WHERE user_id=?').get(existing.id)) {
      db.prepare('UPDATE business_profile SET user_id=? WHERE user_id=?').run(existing.id, user.id);
    } else {
      db.prepare('DELETE FROM business_profile WHERE user_id=?').run(user.id);
    }
    db.prepare('UPDATE tokens SET user_id=? WHERE user_id=?').run(existing.id, user.id);
    // Carry first-touch referral attribution into the merged account (unless
    // the Google account already has one, or it would become self-referral).
    const anonRef = db.prepare('SELECT * FROM referrals WHERE referred_user_id=?').get(user.id);
    if (anonRef && anonRef.referrer_user_id !== existing.id && !db.prepare('SELECT referred_user_id FROM referrals WHERE referred_user_id=?').get(existing.id))
      db.prepare('UPDATE referrals SET referred_user_id=? WHERE referred_user_id=?').run(existing.id, user.id);
    else db.prepare('DELETE FROM referrals WHERE referred_user_id=?').run(user.id);
    db.prepare('DELETE FROM referral_codes WHERE user_id=?').run(user.id);
    db.prepare('DELETE FROM users WHERE id=?').run(user.id);
    target = existing;
  } else if (!existing) {
    target = user;
  }
  const owner = isOwnerEmail(profile.email);
  const premium = (owner && getSetting('legacy_owner_premium') === 'true') ? 1 : (target.premium || 0);
  db.prepare('UPDATE users SET google_sub=?, email=?, name=?, picture=?, is_owner=?, premium=? WHERE id=?')
    .run(profile.sub, profile.email || null, profile.name || null, profile.picture || null, owner ? 1 : 0, premium, target.id);
  db.prepare("INSERT INTO tokens(user_id,provider,access_token,refresh_token,expires_at,scopes) VALUES(?,?,?,?,?,?) ON CONFLICT(user_id,provider) DO UPDATE SET access_token=excluded.access_token, refresh_token=COALESCE(excluded.refresh_token, tokens.refresh_token), expires_at=excluded.expires_at, scopes=excluded.scopes")
    .run(target.id, 'google', encryptText(tok.access_token), tok.refresh_token ? encryptText(tok.refresh_token) : null, Date.now() + (tok.expires_in || 3600) * 1000, tok.scope || googleScopes().join(' '));
  const sid = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions(id,user_id) VALUES(?,?)').run(sid, target.id);
  return { user: db.prepare('SELECT * FROM users WHERE id=?').get(target.id), sid };
}

// ---------- main router ----------
const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://localhost');
    const p = u.pathname;
    // HEAD = GET headers only (link-preview crawlers/uptime checks use it;
    // Node suppresses the body). API/auth stay GET-only.
    const method = (req.method === 'HEAD' && !p.startsWith('/api/') && !p.startsWith('/auth/')) ? 'GET' : req.method;

    // PWA / public pages
    if (method === 'GET' && p === '/manifest.webmanifest') {
      return sendJSON(res, 200, { name: 'Deep Current', short_name: 'Deep Current', description: 'AI chat with five honest model presets (GPT-OSS 20B/120B), memory, goals and Google integrations.', start_url: '/', display: 'standalone', background_color: '#06283f', theme_color: '#06283f', icons: [{ src: '/assets/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/assets/icon-512.png', sizes: '512x512', type: 'image/png' }] });
    }
    if (method === 'GET' && p === '/sw.js') return serveFile(req, res, path.join(PUBLIC_DIR, 'sw.js'));
    if (method === 'GET' && p === '/.well-known/assetlinks.json') return sendJSON(res, 200, [ASSETLINKS]);
    if (method === 'GET' && (p === '/privacy' || p === '/terms' || p === '/delete-account')) {
      const f = p === '/privacy' ? 'privacy.html' : p === '/terms' ? 'terms.html' : 'delete-account.html';
      return serveFile(req, res, path.join(PUBLIC_DIR, f));
    }
    if (method === 'GET' && p === '/referral-terms') return serveFile(req, res, path.join(PUBLIC_DIR, 'referral-terms.html'));
    if (method === 'GET' && p.startsWith('/r/')) {
      const code = decodeURIComponent(p.slice(3)).trim().toUpperCase();
      const known = /^DC-[A-F0-9]{8}$/.test(code) && db.prepare('SELECT code FROM referral_codes WHERE code=?').get(code);
      const headers = { Location: '/?ref=' + encodeURIComponent(code) };
      if (known) headers['Set-Cookie'] = `dc_ref=${encodeURIComponent(code)}; Path=/; SameSite=Lax; Max-Age=${30*86400}`;
      res.writeHead(302, headers); return res.end();
    }
    // SEO / comparison landing pages (clean URLs; canonicals use these paths)
    const SEO_PAGES = {
      '/compare-ai-chat-apps': 'compare-ai-chat-apps.html',
      '/affordable-ai-assistant': 'affordable-ai-assistant.html',
      '/ai-assistant-with-memory': 'ai-assistant-with-memory.html',
      '/ai-email-calendar-assistant': 'ai-email-calendar-assistant.html',
      '/pricing': 'pricing.html',
      '/models': 'models.html',
      '/for-business': 'for-business.html',
    };
    if (method === 'GET' && SEO_PAGES[p]) return serveFile(req, res, path.join(PUBLIC_DIR, SEO_PAGES[p]));
    if (method === 'GET' && (p === '/health' || p === '/ping')) { res.writeHead(200, {'Content-Type':'text/plain','Cache-Control':'no-store','Content-Length':2,'X-Deep-Current-Build':'20261218-try2'}); return res.end('ok'); }

    // Start Google sign-in server-side, optionally returning to a preserved
    // connector authorize request (consent page in an in-app browser whose
    // cookie jar differs from the browser where the owner already signed in).
    if (method === 'GET' && p === '/auth/google/start') {
      const clientId = googleClientId();
      if (!clientId) { res.writeHead(302, { Location: '/?auth_error=' + encodeURIComponent('Google sign-in is not set up yet.') }); return res.end(); }
      const state = crypto.randomBytes(24).toString('hex');
      db.prepare('INSERT INTO oauth_states(state,provider,created_at,return_to) VALUES(?,?,?,?)')
        .run(state, 'google', Date.now(), safeReturnTo(u.searchParams.get('return_to')));
      const url = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
        client_id: clientId, redirect_uri: googleRedirectUri(), response_type: 'code',
        scope: googleScopes().join(' '), access_type: 'offline', prompt: 'select_account consent', state,
      }).toString();
      res.writeHead(302, { Location: url, 'Cache-Control': 'no-store' }); return res.end();
    }
    // Google returns to PUBLIC_URL + '/' with ?code&state. When that sign-in
    // was started from connector consent, complete it server-side and go
    // straight back to the preserved authorize request (state/PKCE/client
    // intact) instead of dropping Don on the home page in a loop.
    if (method === 'GET' && p === '/' && u.searchParams.get('code') && u.searchParams.get('state')) {
      const peek = db.prepare("SELECT return_to FROM oauth_states WHERE state=? AND provider='google'").get(u.searchParams.get('state'));
      if (peek && safeReturnTo(peek.return_to)) {
        const user = getOrCreateUser(req, res);
        const out = await completeGoogleAuth(u.searchParams.get('code'), u.searchParams.get('state'));
        if (out.error) { res.writeHead(302, { Location: '/?auth_error=' + encodeURIComponent(out.error) }); return res.end(); }
        const linked = linkGoogleUser(user, out.profile, out.tok);
        setCookie(res, linked.sid);
        res.writeHead(302, { Location: out.returnTo || '/?signed_in=1', 'Cache-Control': 'no-store' }); return res.end();
      }
    }
    // Google OAuth callback (server-side; redirect URI is PUBLIC_URL + '/', so the
    // client also completes sign-in via /api/auth/google/complete when ?code&state land on /)
    if (method === 'GET' && p === '/auth/google/callback') {
      const user = getOrCreateUser(req, res);
      const out = await completeGoogleAuth(u.searchParams.get('code'), u.searchParams.get('state'));
      if (out.error) { res.writeHead(302, { Location: '/?auth_error=' + encodeURIComponent(out.error) }); return res.end(); }
      const linked = linkGoogleUser(user, out.profile, out.tok);
      setCookie(res, linked.sid);
      res.writeHead(302, { Location: out.returnTo || '/?signed_in=1' }); return res.end();
    }
    if (method === 'GET' && (p === '/auth/spotify/callback' || p === '/auth/facebook/callback')) {
      const provider = p.includes('spotify') ? 'spotify' : 'facebook';
      const user = getOrCreateUser(req, res);
      const code = u.searchParams.get('code'), state = u.searchParams.get('state');
      const row = db.prepare('SELECT * FROM oauth_states WHERE state=? AND provider=?').get(state, provider);
      if (!row) { res.writeHead(302, { Location: '/?auth_error=' + encodeURIComponent('Invalid sign-in request.') }); return res.end(); }
      db.prepare('DELETE FROM oauth_states WHERE state=?').run(state);
      try {
        let tok;
        if (provider === 'spotify') {
          const cid = cfg('SPOTIFY_CLIENT_ID', 'spotify_client_id'), sec = getSetting('spotify_client_secret_enc') ? decryptText(getSetting('spotify_client_secret_enc')) : process.env.SPOTIFY_CLIENT_SECRET;
          const r = await fetchTimeout('https://accounts.spotify.com/api/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Authorization': 'Basic ' + Buffer.from(cid + ':' + sec).toString('base64'), 'User-Agent': UA }, body: new URLSearchParams({ code, redirect_uri: PUBLIC_URL + '/auth/spotify/callback', grant_type: 'authorization_code' }).toString() }, 30000);
          if (!r.ok) throw new Error('token');
          tok = await r.json();
        } else {
          const appId = cfg('FACEBOOK_APP_ID', 'facebook_app_id'), sec = getSetting('facebook_app_secret_enc') ? decryptText(getSetting('facebook_app_secret_enc')) : process.env.FACEBOOK_APP_SECRET;
          const r = await fetchTimeout(`https://graph.facebook.com/v21.0/oauth/access_token?client_id=${encodeURIComponent(appId)}&redirect_uri=${encodeURIComponent(PUBLIC_URL + '/auth/facebook/callback')}&client_secret=${encodeURIComponent(sec)}&code=${encodeURIComponent(code)}`, { headers: { 'User-Agent': UA } }, 30000);
          if (!r.ok) throw new Error('token');
          tok = await r.json();
        }
        db.prepare("INSERT INTO tokens(user_id,provider,access_token,refresh_token,expires_at,scopes) VALUES(?,?,?,?,?,?) ON CONFLICT(user_id,provider) DO UPDATE SET access_token=excluded.access_token, refresh_token=excluded.refresh_token, expires_at=excluded.expires_at")
          .run(user.id, provider, encryptText(tok.access_token), tok.refresh_token ? encryptText(tok.refresh_token) : null, tok.expires_in ? Date.now() + tok.expires_in * 1000 : null, provider === 'spotify' ? 'user-read-email user-top-read' : 'email public_profile pages_read_engagement');
      } catch { res.writeHead(302, { Location: '/?auth_error=' + encodeURIComponent(provider + ' sign-in failed.') }); return res.end(); }
      res.writeHead(302, { Location: '/?signed_in=1' }); return res.end();
    }

    // Rumi connector: OAuth + bridge API (bearer-token auth, no guest session)
    if (p.startsWith('/oauth/') || p === '/.well-known/oauth-authorization-server') return handleOAuth(req, res, u, p, method);
    if (p.startsWith('/api/bridge/')) return handleBridge(req, res, u, p, method);

    // ---- API ----
    if (p.startsWith('/api/')) {
      const user = getOrCreateUser(req, res);
      const seg = p.split('/').filter(Boolean); // ['api', ...]

      if (method === 'GET' && p === '/api/account') {
        const day = nyDay();
        const usage = db.prepare('SELECT count FROM usage WHERE user_id=? AND day=?').get(user.id, day);
        return sendJSON(res, 200, { id: user.id, email: user.email, name: user.name, picture: user.picture, premium: !!user.premium, tier: tierOf(user).key, tierName: tierOf(user).name, isOwner: isOwner(user), googleLinked: !!user.google_sub, usedToday: usage ? usage.count : 0, freePerDay: FREE_PER_DAY, allowance: allowanceFor(user), integrations: connectedProviders(user.id) });
      }
      if (method === 'POST' && p === '/api/chat') return handleChat(req, res, user);
      if (method === 'POST' && p === '/api/transcribe') return handleTranscribe(req, res, user);
      if (method === 'GET' && p === '/api/conversations') {
        const rows = db.prepare('SELECT id,title,created_at,updated_at FROM conversations WHERE user_id=? ORDER BY updated_at DESC').all(user.id);
        return sendJSON(res, 200, { conversations: rows });
      }
      if (method === 'POST' && p === '/api/conversations') {
        const b = await readBody(req);
        const id = uid();
        db.prepare('INSERT INTO conversations(id,user_id,title) VALUES(?,?,?)').run(id, user.id, String(b.title || 'New chat').slice(0, 120));
        return sendJSON(res, 200, { id });
      }
      if (method === 'GET' && seg[1] === 'conversations' && seg[3] === 'messages') {
        const rows = db.prepare('SELECT id,role,content,model,sources,created_at FROM messages WHERE conversation_id=? AND conversation_id IN (SELECT id FROM conversations WHERE user_id=?) ORDER BY created_at ASC').all(seg[2], user.id);
        return sendJSON(res, 200, { messages: rows.map(r => ({ ...r, sources: r.sources ? JSON.parse(r.sources) : [] })) });
      }
      if (method === 'DELETE' && seg[1] === 'conversations' && seg[2]) {
        db.prepare('DELETE FROM messages WHERE conversation_id=?').run(seg[2]);
        db.prepare('DELETE FROM conversations WHERE id=? AND user_id=?').run(seg[2], user.id);
        return sendJSON(res, 200, { ok: true });
      }
      if (method === 'GET' && p === '/api/memory') {
        return sendJSON(res, 200, { memories: db.prepare('SELECT id,fact,created_at FROM memories WHERE user_id=? ORDER BY created_at ASC').all(user.id) });
      }
      if (method === 'POST' && p === '/api/memory') {
        const b = await readBody(req);
        const fact = String(b.fact || '').trim();
        if (!fact) return sendJSON(res, 400, { error: 'Empty memory.' });
        const id = uid();
        db.prepare('INSERT INTO memories(id,user_id,fact) VALUES(?,?,?)').run(id, user.id, fact.slice(0, 1000));
        return sendJSON(res, 200, { id });
      }
      if ((method === 'PATCH' || method === 'PUT') && seg[1] === 'memory' && seg[2]) {
        const b = await readBody(req);
        const fact = String(b.fact || '').trim();
        if (!fact) return sendJSON(res, 400, { error: 'Empty memory.' });
        const cur = db.prepare('SELECT id FROM memories WHERE id=? AND user_id=?').get(seg[2], user.id);
        if (!cur) return sendJSON(res, 404, { error: 'Not found.' });
        db.prepare('UPDATE memories SET fact=? WHERE id=? AND user_id=?').run(fact.slice(0, 1000), seg[2], user.id);
        return sendJSON(res, 200, { ok: true });
      }
      if (method === 'DELETE' && seg[1] === 'memory' && seg[2]) {
        db.prepare('DELETE FROM memories WHERE id=? AND user_id=?').run(seg[2], user.id);
        return sendJSON(res, 200, { ok: true });
      }
      if (method === 'GET' && p === '/api/goals') {
        const rows = db.prepare('SELECT * FROM goals WHERE user_id=? ORDER BY created_at DESC').all(user.id);
        return sendJSON(res, 200, { goals: rows.map(r => ({ ...r, facts: JSON.parse(r.facts || '{}') })) });
      }
      if (method === 'POST' && p === '/api/goals') {
        const b = await readBody(req);
        const id = uid();
        db.prepare('INSERT INTO goals(id,user_id,type,title,status,due_date,notes,facts) VALUES(?,?,?,?,?,?,?,?)')
          .run(id, user.id, String(b.type || 'goal'), String(b.title || 'Untitled').slice(0, 200), String(b.status || 'active'), b.due_date || null, String(b.notes || ''), JSON.stringify(b.facts || {}));
        return sendJSON(res, 200, { id });
      }
      if ((method === 'PATCH' || method === 'PUT') && seg[1] === 'goals' && seg[2] && !seg[3]) {
        const b = await readBody(req);
        const cur = db.prepare('SELECT * FROM goals WHERE id=? AND user_id=?').get(seg[2], user.id);
        if (!cur) return sendJSON(res, 404, { error: 'Not found.' });
        db.prepare('UPDATE goals SET type=?,title=?,status=?,due_date=?,notes=?,facts=?,updated_at=? WHERE id=?')
          .run(b.type || cur.type, b.title ?? cur.title, b.status || cur.status, b.due_date !== undefined ? b.due_date : cur.due_date, b.notes ?? cur.notes, JSON.stringify(b.facts ?? JSON.parse(cur.facts || '{}')), nowISO(), seg[2]);
        return sendJSON(res, 200, { ok: true });
      }
      if (method === 'DELETE' && seg[1] === 'goals' && seg[2]) {
        db.prepare('DELETE FROM goals WHERE id=? AND user_id=?').run(seg[2], user.id);
        return sendJSON(res, 200, { ok: true });
      }
      if (method === 'GET' && p === '/api/goals/followups') {
        const rows = db.prepare('SELECT * FROM goals WHERE user_id=?').all(user.id);
        const today = new Date(); today.setHours(0, 0, 0, 0);
        const cards = [];
        for (const g of rows) {
          if (g.status === 'done') continue;
          const created = new Date(g.created_at);
          const due = g.due_date ? new Date(g.due_date + 'T00:00:00') : null;
          if (due && due < today) cards.push({ goalId: g.id, kind: 'overdue', text: `"${g.title}" is overdue (was due ${g.due_date}).` });
          else if (g.type === 'bill' && due && (due - today) / 86400000 <= 3) cards.push({ goalId: g.id, kind: 'bill-due', text: `Bill "${g.title}" is due ${g.due_date} — within 3 days.` });
          if (g.type === 'job' && (today - created) / 86400000 >= 3) cards.push({ goalId: g.id, kind: 'application-waiting', text: `Application "${g.title}" has been waiting ${Math.floor((today - created) / 86400000)} days — follow up?` });
        }
        return sendJSON(res, 200, { cards });
      }
      if (method === 'POST' && seg[1] === 'goals' && seg[2] && seg[3] === 'advocate') {
        const b = await readBody(req);
        const g = db.prepare('SELECT * FROM goals WHERE id=? AND user_id=?').get(seg[2], user.id);
        if (!g) return sendJSON(res, 404, { error: 'Not found.' });
        const facts = JSON.parse(g.facts || '{}');
        const kind = String(b.kind || 'complaint');
        const missing = [];
        for (const k of ['company', 'amount', 'date', 'reference']) if (!facts[k]) missing.push(k);
        const draft = [
          `DRAFT ${kind.toUpperCase()} — NOT SENT. Review and approve before anything is sent.`,
          '',
          `To: ${facts.company || '[MISSING: company]'}`,
          `Re: ${g.title}`,
          `Date of issue: ${facts.date || '[MISSING: date]'}`,
          `Reference / account: ${facts.reference || '[MISSING: reference]'}`,
          `Amount involved: ${facts.amount || '[MISSING: amount]'}`,
          '',
          `I am writing about "${g.title}". ${g.notes || ''}`,
          'Facts I am relying on (only what I have saved):',
          ...Object.entries(facts).map(([k, v]) => `- ${k}: ${v}`),
          ...(missing.length ? ['', `Missing facts to fill in before sending: ${missing.join(', ')}.`] : []),
          '',
          'I am asking for a fair resolution. Please reply in writing.',
          '',
          '[Your name]',
        ].join('\n');
        db.prepare('UPDATE goals SET advocate_draft=?, updated_at=? WHERE id=?').run(draft, nowISO(), seg[2]);
        return sendJSON(res, 200, { draft });
      }
      if (method === 'POST' && seg[1] === 'goals' && seg[2] && seg[3] === 'run-background') {
        const g = db.prepare('SELECT * FROM goals WHERE id=? AND user_id=?').get(seg[2], user.id);
        if (!g) return sendJSON(res, 404, { error: 'Not found.' });
        const results = await webSearch(g.title + ' ' + (g.notes || ''));
        const report = [
          `Background research for "${g.title}" — ${new Date().toISOString().slice(0, 10)}`,
          '',
          results.length ? 'Done: found these sources:' : "Didn't: no web sources found for this goal.",
          ...results.map(s => `- ${s.title}: ${s.url}`),
          '',
          'Next: ' + (results.length ? 'Review the sources above and update the goal status, or ask in chat to draft a follow-up.' : 'Add more detail to the goal (company, dates, reference) and run it again.'),
        ].join('\n');
        db.prepare('UPDATE goals SET background_report=?, updated_at=? WHERE id=?').run(report, nowISO(), seg[2]);
        return sendJSON(res, 200, { report });
      }

      // ---- Agent Workspace: account-synced reminders + saved links ----
      // Stored server-side tied to the account: a Google-linked account
      // follows the sign-in across devices; a guest account lives in this
      // browser's cookie. No push notifications are sent (honest label in UI).
      if (method === 'GET' && p === '/api/reminders') {
        const rows = db.prepare('SELECT id,text,remind_at,done,created_at FROM reminders WHERE user_id=? ORDER BY done ASC, (remind_at IS NULL), remind_at ASC, created_at DESC').all(user.id);
        return sendJSON(res, 200, { reminders: rows.map(r => ({ ...r, done: !!r.done })) });
      }
      if (method === 'POST' && p === '/api/reminders') {
        const b = await readBody(req);
        const text = String(b.text || '').trim().slice(0, 300);
        if (!text) return sendJSON(res, 400, { error: 'Type what to remind you about first.' });
        let when = null;
        if (b.remind_at) { const d = new Date(b.remind_at); if (!isNaN(d)) when = d.toISOString(); }
        const n = db.prepare('SELECT COUNT(*) AS n FROM reminders WHERE user_id=? AND done=0').get(user.id).n;
        if (n >= 100) return sendJSON(res, 400, { error: 'Reminder list is full (100 open) — mark some done first.' });
        const id = uid();
        db.prepare('INSERT INTO reminders(id,user_id,text,remind_at) VALUES(?,?,?,?)').run(id, user.id, text, when);
        return sendJSON(res, 200, { id });
      }
      if ((method === 'PATCH' || method === 'PUT') && seg[1] === 'reminders' && seg[2]) {
        const b = await readBody(req);
        const cur = db.prepare('SELECT * FROM reminders WHERE id=? AND user_id=?').get(seg[2], user.id);
        if (!cur) return sendJSON(res, 404, { error: 'Not found.' });
        let when = cur.remind_at;
        if (b.remind_at !== undefined) { when = null; if (b.remind_at) { const d = new Date(b.remind_at); if (!isNaN(d)) when = d.toISOString(); } }
        db.prepare('UPDATE reminders SET text=?, remind_at=?, done=? WHERE id=? AND user_id=?')
          .run(b.text ? String(b.text).trim().slice(0, 300) : cur.text, when, b.done !== undefined ? (b.done ? 1 : 0) : cur.done, seg[2], user.id);
        return sendJSON(res, 200, { ok: true });
      }
      if (method === 'DELETE' && seg[1] === 'reminders' && seg[2]) {
        db.prepare('DELETE FROM reminders WHERE id=? AND user_id=?').run(seg[2], user.id);
        return sendJSON(res, 200, { ok: true });
      }
      if (method === 'GET' && p === '/api/links') {
        return sendJSON(res, 200, { links: db.prepare('SELECT id,title,url,created_at FROM saved_links WHERE user_id=? ORDER BY created_at DESC').all(user.id) });
      }
      if (method === 'POST' && p === '/api/links') {
        const b = await readBody(req);
        let url = String(b.url || '').trim();
        if (url && !/^https?:\/\//i.test(url)) url = 'https://' + url;
        let parsed; try { parsed = new URL(url); } catch { return sendJSON(res, 400, { error: 'That does not look like a valid link.' }); }
        if (!['http:', 'https:'].includes(parsed.protocol)) return sendJSON(res, 400, { error: 'Only http/https links can be saved.' });
        url = parsed.toString().slice(0, 1000);
        const dupe = db.prepare('SELECT id FROM saved_links WHERE user_id=? AND url=?').get(user.id, url);
        if (dupe) return sendJSON(res, 200, { id: dupe.id, duplicate: true });
        const n = db.prepare('SELECT COUNT(*) AS n FROM saved_links WHERE user_id=?').get(user.id).n;
        if (n >= 100) return sendJSON(res, 400, { error: 'Saved-links list is full (100) — remove some first.' });
        const id = uid();
        db.prepare('INSERT INTO saved_links(id,user_id,title,url) VALUES(?,?,?,?)').run(id, user.id, String(b.title || '').trim().slice(0, 160), url);
        return sendJSON(res, 200, { id });
      }
      if (method === 'DELETE' && seg[1] === 'links' && seg[2]) {
        db.prepare('DELETE FROM saved_links WHERE id=? AND user_id=?').run(seg[2], user.id);
        return sendJSON(res, 200, { ok: true });
      }
      // One-call workspace summary for the Today briefing (fast on mobile).
      if (method === 'GET' && p === '/api/workspace') {
        const day = nyDay();
        const usage = db.prepare('SELECT count FROM usage WHERE user_id=? AND day=?').get(user.id, day);
        const goals = db.prepare('SELECT id,type,title,status,due_date,created_at FROM goals WHERE user_id=?').all(user.id);
        const today = new Date(); today.setHours(0, 0, 0, 0);
        const open = goals.filter(g => g.status !== 'done');
        const overdue = open.filter(g => g.due_date && new Date(g.due_date + 'T00:00:00') < today);
        const dueSoon = open.filter(g => g.due_date && (new Date(g.due_date + 'T00:00:00') - today) / 86400000 >= 0 && (new Date(g.due_date + 'T00:00:00') - today) / 86400000 <= 3);
        const rems = db.prepare('SELECT id,text,remind_at FROM reminders WHERE user_id=? AND done=0 ORDER BY (remind_at IS NULL), remind_at ASC').all(user.id);
        const nowMs = Date.now();
        return sendJSON(res, 200, {
          premium: !!user.premium, googleLinked: !!user.google_sub,
          usedToday: usage ? usage.count : 0, freePerDay: FREE_PER_DAY, allowance: allowanceFor(user),
          counts: {
            chats: db.prepare('SELECT COUNT(*) AS n FROM conversations WHERE user_id=?').get(user.id).n,
            memories: db.prepare('SELECT COUNT(*) AS n FROM memories WHERE user_id=?').get(user.id).n,
            goalsOpen: open.length, goalsOverdue: overdue.length, goalsDueSoon: dueSoon.length,
            remindersOpen: rems.length,
            remindersOverdue: rems.filter(r => r.remind_at && new Date(r.remind_at).getTime() < nowMs).length,
            links: db.prepare('SELECT COUNT(*) AS n FROM saved_links WHERE user_id=?').get(user.id).n,
          },
          nextGoals: open.slice().sort((x, y) => ((x.due_date || '9999') < (y.due_date || '9999') ? -1 : 1)).slice(0, 3),
          nextReminders: rems.slice(0, 3),
          integrations: connectedProviders(user.id),
        });
      }
      // Export everything the user saved (their data, one JSON download).
      if (method === 'GET' && p === '/api/workspace/export') {
        return sendJSON(res, 200, {
          exportedAt: new Date().toISOString(), app: 'Deep Current',
          account: { email: user.email || null, premium: !!user.premium, googleLinked: !!user.google_sub },
          conversations: db.prepare('SELECT id,title,created_at,updated_at FROM conversations WHERE user_id=? ORDER BY updated_at DESC').all(user.id),
          memories: db.prepare('SELECT fact,created_at FROM memories WHERE user_id=? ORDER BY created_at ASC').all(user.id),
          goals: db.prepare('SELECT type,title,status,due_date,notes,created_at FROM goals WHERE user_id=? ORDER BY created_at DESC').all(user.id),
          reminders: db.prepare('SELECT text,remind_at,done,created_at FROM reminders WHERE user_id=? ORDER BY created_at DESC').all(user.id),
          savedLinks: db.prepare('SELECT title,url,created_at FROM saved_links WHERE user_id=? ORDER BY created_at DESC').all(user.id),
          teamContacts: teamList(user.id), customers: customerList(user.id), businessProfile: bizProfile(user.id), businessDocuments: docList(user.id), agents: agentList(user.id), agentActivity: agentActivity(user.id),
        });
      }
      // Honest-feedback poll (3 questions, anonymous, no signup).
      if (method === 'POST' && p === '/api/feedback') {
        const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || 'unknown';
        const nowMs = Date.now();
        global.__fbHits = (global.__fbHits || new Map());
        const hits = (global.__fbHits.get(ip) || []).filter(t => nowMs - t < 3600000);
        if (hits.length >= 5) return sendJSON(res, 429, { error: 'Too much feedback from here — try again in a bit.' });
        hits.push(nowMs); global.__fbHits.set(ip, hits);
        const b = await readBody(req);
        if (b.website) return sendJSON(res, 201, { ok: true }); // honeypot
        const like = ['love','like','meh','no'].includes(b.like) ? b.like : '';
        const worked = String(b.worked || '').trim().slice(0, 600);
        const fix = String(b.fix || '').trim().slice(0, 600);
        if (!like && !worked && !fix) return sendJSON(res, 400, { error: 'Pick a reaction or write a line — anything honest helps.' });
        const audience = ['user','creator','visitor'].includes(b.audience) ? b.audience : 'visitor';
        const page = String(b.page || '/').slice(0, 120).startsWith('/') ? String(b.page || '/').slice(0, 120) : '/';
        db.prepare('INSERT INTO site_feedback(id,user_id,email,like,audience,worked,fix,page) VALUES(?,?,?,?,?,?,?,?)')
          .run(uid(), user.id, user.email || null, like, audience, worked, fix, page);
        return sendJSON(res, 201, { ok: true });
      }
      if (method === 'GET' && p === '/api/owner/feedback') {
        if (!isOwner(user)) return sendJSON(res, 403, { error: 'Owner only.' });
        const rows = db.prepare('SELECT * FROM site_feedback ORDER BY created_at DESC LIMIT 200').all();
        const total = db.prepare('SELECT COUNT(*) AS n FROM site_feedback').get().n;
        const likes = {};
        for (const r of db.prepare("SELECT like, COUNT(*) AS n FROM site_feedback WHERE like<>'' GROUP BY like").all()) likes[r.like] = r.n;
        return sendJSON(res, 200, { ok: true, summary: { total, likes },
          responses: rows.map(r => ({ like: r.like, audience: r.audience, worked: r.worked, fix: r.fix, page: r.page, email: r.email, at: r.created_at })) });
      }
      if (method === 'POST' && p === '/api/report') {
        const b = await readBody(req);
        const id = uid();
        db.prepare('INSERT INTO reports(id,user_id,message_id,reason) VALUES(?,?,?,?)').run(id, user.id, b.messageId || null, String(b.reason || 'Reported').slice(0, 500));
        return sendJSON(res, 200, { ok: true, id, message: 'Thanks — your report was saved and will be reviewed.' });
      }
      if (method === 'GET' && p === '/api/auth/google/url') {
        const clientId = googleClientId();
        if (!clientId) return sendJSON(res, 400, { error: 'Google sign-in is not set up yet.' });
        const state = crypto.randomBytes(24).toString('hex');
        db.prepare('INSERT INTO oauth_states(state,provider,created_at) VALUES(?,?,?)').run(state, 'google', Date.now());
        const url = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
          client_id: clientId, redirect_uri: googleRedirectUri(), response_type: 'code',
          scope: googleScopes().join(' '), access_type: 'offline', prompt: 'consent', state,
        }).toString();
        return sendJSON(res, 200, { url });
      }
      if (method === 'POST' && p === '/api/auth/google/complete') {
        const b = await readBody(req);
        const out = await completeGoogleAuth(b.code, b.state);
        if (out.error) return sendJSON(res, 400, { error: out.error });
        const linked = linkGoogleUser(user, out.profile, out.tok);
        setCookie(res, linked.sid);
        return sendJSON(res, 200, { ok: true, email: out.profile.email, name: out.profile.name });
      }
      if (method === 'GET' && seg[1] === 'auth' && seg[3] === 'url' && (seg[2] === 'spotify' || seg[2] === 'facebook')) {
        const provider = seg[2];
        const state = crypto.randomBytes(24).toString('hex');
        db.prepare('INSERT INTO oauth_states(state,provider,created_at) VALUES(?,?,?)').run(state, provider, Date.now());
        let url;
        if (provider === 'spotify') {
          const cid = cfg('SPOTIFY_CLIENT_ID', 'spotify_client_id');
          if (!cid) return sendJSON(res, 400, { error: 'Spotify is not set up yet — the owner needs to add the Spotify Client ID in Account settings.' });
          url = 'https://accounts.spotify.com/authorize?' + new URLSearchParams({ client_id: cid, response_type: 'code', redirect_uri: PUBLIC_URL + '/auth/spotify/callback', scope: 'user-read-email user-top-read', state }).toString();
        } else {
          const appId = cfg('FACEBOOK_APP_ID', 'facebook_app_id');
          if (!appId) return sendJSON(res, 400, { error: 'Facebook is not set up yet — the owner needs to add the Facebook App ID in Account settings.' });
          url = 'https://facebook.com/v21.0/dialog/oauth?' + new URLSearchParams({ client_id: appId, redirect_uri: PUBLIC_URL + '/auth/facebook/callback', scope: 'email,public_profile,pages_read_engagement', state }).toString();
        }
        return sendJSON(res, 200, { url });
      }
      if (method === 'GET' && p === '/api/integrations') return sendJSON(res, 200, { integrations: connectedProviders(user.id) });
      if (method === 'GET' && p === '/api/google/gmail') {
        const { status, body } = await googleApi(user.id, 'https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=10');
        if (status === 401) return sendJSON(res, 200, { connected: false, messages: [] });
        if (status !== 200) { console.error('gmail read failed', status, JSON.stringify(body)?.slice(0, 500)); return sendJSON(res, 502, { error: 'Could not read Gmail right now (Google returned ' + status + ').' }); }
        const list = (body.messages || []).slice(0, 10);
        const out = [];
        for (const m of list) {
          const { body: full } = await googleApi(user.id, `https://gmail.googleapis.com/gmail/v1/users/me/messages/${m.id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`);
          const h = {}; (full?.payload?.headers || []).forEach(x => h[x.name] = x.value);
          out.push({ id: m.id, from: h.From || '', subject: h.Subject || '(no subject)', date: h.Date || '', snippet: full?.snippet || '' });
        }
        return sendJSON(res, 200, { connected: true, messages: out });
      }
      if (method === 'GET' && p === '/api/google/calendar') {
        const now = new Date(), end = new Date(Date.now() + 7 * 86400000);
        const { status, body } = await googleApi(user.id, `https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=${encodeURIComponent(now.toISOString())}&timeMax=${encodeURIComponent(end.toISOString())}&singleEvents=true&orderBy=startTime&maxResults=25`);
        if (status === 401) return sendJSON(res, 200, { connected: false, events: [] });
        if (status !== 200) return sendJSON(res, 502, { error: 'Could not read Calendar right now.' });
        const fb = await googleApi(user.id, `https://www.googleapis.com/calendar/v3/freeBusy?alt=json`);
        return sendJSON(res, 200, { connected: true, events: (body.items || []).map(e => ({ summary: e.summary, start: e.start?.dateTime || e.start?.date, end: e.end?.dateTime || e.end?.date, location: e.location || '' })), freeBusy: fb.body || null });
      }
      if (method === 'GET' && p === '/api/google/drive') {
        const { status, body } = await googleApi(user.id, 'https://www.googleapis.com/drive/v3/files?pageSize=20&fields=files(id,name,mimeType,modifiedTime)&orderBy=modifiedTime%20desc');
        if (status === 401) return sendJSON(res, 200, { connected: false, files: [] });
        if (status !== 200) return sendJSON(res, 502, { error: 'Could not read Drive right now.' });
        return sendJSON(res, 200, { connected: true, files: body.files || [] });
      }
      if (method === 'GET' && seg[1] === 'google' && seg[2] === 'drive' && seg[3]) {
        const { status, body } = await googleApi(user.id, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(seg[3])}/export?mimeType=text/plain`);
        if (status === 401) return sendJSON(res, 200, { connected: false });
        if (status !== 200) {
          const dl = await googleApi(user.id, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(seg[3])}?alt=media`);
          if (dl.status !== 200) return sendJSON(res, 502, { error: 'Could not read that file.' });
          return sendJSON(res, 200, { connected: true, text: typeof dl.body === 'string' ? dl.body : JSON.stringify(dl.body) });
        }
        return sendJSON(res, 200, { connected: true, text: typeof body === 'string' ? body : JSON.stringify(body) });
      }

      // ---- Business: team contacts + draft-then-approve actions ----
      if (method === 'GET' && p === '/api/business/team') {
        return sendJSON(res, 200, { team: teamList(user.id), googleLinked: !!user.google_sub });
      }
      if (method === 'POST' && p === '/api/business/team') {
        const b = await readBody(req);
        // Accept one contact or a pasted list "Name <email>, email2, ..."
        const items = [];
        if (Array.isArray(b.contacts)) items.push(...b.contacts);
        else if (b.email || b.name) items.push({ name: b.name, email: b.email, role: b.role });
        else if (typeof b.text === 'string') {
          for (const part of b.text.split(/[\n;]+/)) {
            const m = part.match(/^(.*?)[<\s]*([^\s@<>]+@[^\s@<>]+)>?\s*$/);
            if (m) items.push({ name: m[1].replace(/[,<>]/g,'').trim(), email: m[2] });
          }
        }
        let added = 0; const skipped = [];
        for (const it of items.slice(0, 100)) {
          const email = cleanHeader(it?.email, 254).toLowerCase();
          if (!EMAIL_RE.test(email)) { if (email) skipped.push(email); continue; }
          const n = db.prepare('SELECT COUNT(*) AS n FROM team_contacts WHERE user_id=?').get(user.id).n;
          if (n >= 200) return sendJSON(res, 400, { error: 'Team list is full (200 contacts).' });
          const r = db.prepare('INSERT OR IGNORE INTO team_contacts(id,user_id,name,email,role) VALUES(?,?,?,?,?)')
            .run(uid(), user.id, cleanHeader(it?.name,120), email, cleanHeader(it?.role,120));
          if (r.changes) added++; else skipped.push(email + ' (already on list)');
        }
        if (!added && !skipped.length) return sendJSON(res, 400, { error: 'Add a name and a valid email, or paste a list like: Sam <sam@company.com>' });
        return sendJSON(res, 200, { ok: true, added, skipped, team: teamList(user.id) });
      }
      if (method === 'DELETE' && seg[1] === 'business' && seg[2] === 'team' && seg[3]) {
        db.prepare('DELETE FROM team_contacts WHERE id=? AND user_id=?').run(seg[3], user.id);
        return sendJSON(res, 200, { ok: true, team: teamList(user.id) });
      }

      if (method === 'GET' && p === '/api/business/customers') {
        const customers=customerList(user.id);
        return sendJSON(res,200,{customers,due:customers.filter(c=>c.next_followup_date&&c.next_followup_date<=nyDay()),profile:bizProfile(user.id),documents:docList(user.id),googleLinked:!!user.google_sub});
      }
      if (method === 'POST' && p === '/api/business/profile') {
        const b=await readBody(req); const link=String(b.reviewLink||'').trim().slice(0,500);
        if(link&&!/^https?:\/\//i.test(link)) return sendJSON(res,400,{error:'Review link must start with http:// or https://'});
        db.prepare("INSERT INTO business_profile(user_id,business_name,review_link) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET business_name=excluded.business_name,review_link=excluded.review_link,updated_at=datetime('now')").run(user.id,cleanHeader(b.businessName,160),link);
        return sendJSON(res,200,{ok:true,profile:bizProfile(user.id)});
      }
      if (method === 'POST' && p === '/api/business/customers') {
        const b=await readBody(req); const name=cleanHeader(b.name,160), email=cleanHeader(b.email,254).toLowerCase();
        if(!name) return sendJSON(res,400,{error:'Give the customer a name.'});
        if(email&&!EMAIL_RE.test(email)) return sendJSON(res,400,{error:'That customer email does not look valid.'});
        const status=['lead','quoted','active','job_done','paid','lost'].includes(b.status)?b.status:'lead';
        if(db.prepare('SELECT COUNT(*) n FROM customers WHERE user_id=?').get(user.id).n>=1000) return sendJSON(res,400,{error:'Customer list is full (1000).'});
        const id=uid();
        db.prepare('INSERT INTO customers(id,user_id,name,email,phone,status,notes,next_followup_date) VALUES(?,?,?,?,?,?,?,?)').run(id,user.id,name,email,cleanHeader(b.phone,40),status,String(b.notes||'').slice(0,2000),validDate(b.nextFollowupDate));
        return sendJSON(res,200,{ok:true,customer:db.prepare('SELECT * FROM customers WHERE id=?').get(id),customers:customerList(user.id)});
      }
      if (method === 'PATCH' && seg[1]==='business' && seg[2]==='customers' && seg[3] && !seg[4]) {
        const b=await readBody(req); const c=db.prepare('SELECT * FROM customers WHERE id=? AND user_id=?').get(seg[3],user.id);
        if(!c) return sendJSON(res,404,{error:'Customer not found.'});
        const status=['lead','quoted','active','job_done','paid','lost'].includes(b.status)?b.status:c.status;
        db.prepare("UPDATE customers SET status=?,notes=?,next_followup_date=?,updated_at=datetime('now') WHERE id=? AND user_id=?").run(status,b.notes!==undefined?String(b.notes).slice(0,2000):c.notes,b.nextFollowupDate!==undefined?validDate(b.nextFollowupDate):c.next_followup_date,c.id,user.id);
        return sendJSON(res,200,{ok:true,customers:customerList(user.id)});
      }
      if (method === 'DELETE' && seg[1]==='business' && seg[2]==='customers' && seg[3]) {
        db.prepare('UPDATE business_documents SET customer_id=NULL WHERE customer_id=? AND user_id=?').run(seg[3],user.id);
        db.prepare('DELETE FROM customers WHERE id=? AND user_id=?').run(seg[3],user.id);
        return sendJSON(res,200,{ok:true,customers:customerList(user.id)});
      }
      if (method === 'POST' && seg[1]==='business' && seg[2]==='customers' && seg[3] && (seg[4]==='followup-draft'||seg[4]==='review-draft')) {
        const b=await readBody(req); const c=db.prepare('SELECT * FROM customers WHERE id=? AND user_id=?').get(seg[3],user.id);
        if(!c) return sendJSON(res,404,{error:'Customer not found.'});
        if(!c.email||!EMAIL_RE.test(c.email)) return sendJSON(res,400,{error:'Add a valid email for this customer before drafting an email to them.'});
        const profile=bizProfile(user.id); let subject,body,kind;
        if(seg[4]==='review-draft'){
          kind='review_request'; const link=String(b.reviewLink||profile.review_link||'').trim();
          if(!/^https?:\/\//i.test(link)) return sendJSON(res,400,{error:'Save your review link first (Google/Yelp review page), then draft the request.'});
          subject=`Thanks for choosing ${profile.business_name||'us'} — would you leave a review?`;
          body=`Hi ${c.name},\n\nThanks for having ${profile.business_name||'us'}${b.job?' for '+String(b.job).slice(0,200):''}. If you were happy with the work, a short review would mean a lot and helps other local customers find us:\n\n${link}\n\nAnd if anything was not right, reply here first and I will make it right.\n\nThanks,\n${user.name||profile.business_name||''}`;
          db.prepare("UPDATE customers SET status='job_done',updated_at=datetime('now') WHERE id=?").run(c.id);
        } else {
          kind='customer_followup';
          subject=c.status==='quoted'?'Following up on your quote':'Just checking in';
          body=`Hi ${c.name},\n\n${c.status==='quoted'?'Following up on the quote I sent — happy to answer questions, adjust anything, or get you scheduled if you are ready.':'Just checking in to see if you still need help with '+(c.notes?c.notes.slice(0,200):'your project')+'.'}\n\nNo pressure at all — reply here and I will take care of it.\n\nThanks,\n${user.name||profile.business_name||''}`;
        }
        if(b.subject) subject=b.subject; if(b.body) body=b.body;
        const d=makeEmailDraft(user,kind,[{name:c.name,email:c.email}],subject,body,{customerId:c.id,nextFollowupDate:validDate(b.nextFollowupDate)});
        return sendJSON(res,200,{ok:true,draftId:d.id,preview:d.preview,message:'Draft ready. Nothing has been sent — approve the exact draft to send.'});
      }
      if (method === 'POST' && p === '/api/business/documents') {
        const b=await readBody(req); const kind=b.kind==='invoice'?'invoice':'quote';
        const customer=b.customerId?db.prepare('SELECT * FROM customers WHERE id=? AND user_id=?').get(String(b.customerId),user.id):null;
        if(b.customerId&&!customer) return sendJSON(res,404,{error:'Customer not found.'});
        let items=[];
        if(Array.isArray(b.lineItems)) items=b.lineItems;
        else if(typeof b.lineItemsText==='string') items=b.lineItemsText.split(/\n+/).map(line=>{const parts=line.split('|').map(x=>x.trim());return {description:parts[0],qty:Number(parts[1]||1),price:Number(String(parts[2]||'').replace(/[^0-9.]/g,''))};});
        items=items.slice(0,50).map(it=>({description:cleanHeader(it.description,200),qty:Math.min(10000,Math.max(0.01,Number(it.qty)||1)),price_cents:Math.round(Math.max(0,Number(it.price_cents!==undefined?it.price_cents/100:it.price)||0)*100)})).filter(it=>it.description);
        if(!items.length) return sendJSON(res,400,{error:'Add at least one line item like: Labor | 2 | 75'});
        const total=items.reduce((sum,it)=>sum+Math.round(it.qty*it.price_cents),0);
        const count=db.prepare('SELECT COUNT(*) n FROM business_documents WHERE user_id=? AND kind=?').get(user.id,kind).n;
        const number=(kind==='quote'?'Q-':'INV-')+(1001+count); const id=uid();
        db.prepare('INSERT INTO business_documents(id,user_id,customer_id,kind,number,title,line_items,total_cents,due_date,notes) VALUES(?,?,?,?,?,?,?,?,?,?)')
          .run(id,user.id,customer?.id||null,kind,number,cleanHeader(b.title,200),JSON.stringify(items),total,validDate(b.dueDate),String(b.notes||'').slice(0,2000));
        if(customer&&kind==='quote') db.prepare("UPDATE customers SET status='quoted',updated_at=datetime('now') WHERE id=?").run(customer.id);
        return sendJSON(res,200,{ok:true,document:docRow(db.prepare('SELECT * FROM business_documents WHERE id=?').get(id)),documents:docList(user.id)});
      }
      if (method === 'PATCH' && seg[1]==='business' && seg[2]==='documents' && seg[3] && !seg[4]) {
        const b=await readBody(req);
        if(!['draft','sent','accepted','paid','overdue','void'].includes(b.status)) return sendJSON(res,400,{error:'Pick a valid status.'});
        const r=db.prepare("UPDATE business_documents SET status=?,updated_at=datetime('now') WHERE id=? AND user_id=?").run(b.status,seg[3],user.id);
        if(!r.changes) return sendJSON(res,404,{error:'Document not found.'});
        return sendJSON(res,200,{ok:true,documents:docList(user.id)});
      }
      if (method === 'DELETE' && seg[1]==='business' && seg[2]==='documents' && seg[3]) {
        db.prepare('DELETE FROM business_documents WHERE id=? AND user_id=?').run(seg[3],user.id);
        return sendJSON(res,200,{ok:true,documents:docList(user.id)});
      }
      if (method === 'POST' && seg[1]==='business' && seg[2]==='documents' && seg[3] && (seg[4]==='send-draft'||seg[4]==='chase-draft')) {
        const b=await readBody(req); const doc=db.prepare('SELECT * FROM business_documents WHERE id=? AND user_id=?').get(seg[3],user.id);
        if(!doc) return sendJSON(res,404,{error:'Document not found.'});
        const customer=doc.customer_id?db.prepare('SELECT * FROM customers WHERE id=? AND user_id=?').get(doc.customer_id,user.id):null;
        const email=cleanHeader(b.email||customer?.email,254).toLowerCase();
        if(!EMAIL_RE.test(email)) return sendJSON(res,400,{error:'This document needs a customer with a valid email before it can be emailed.'});
        const chase=seg[4]==='chase-draft';
        if(chase&&doc.kind!=='invoice') return sendJSON(res,400,{error:'Payment reminders are for invoices.'});
        const profile=bizProfile(user.id);
        const subject=chase?`Friendly reminder: invoice ${doc.number} (${money(doc.total_cents)})`:`${doc.kind==='quote'?'Your quote':'Invoice'} ${doc.number} — ${money(doc.total_cents)}${profile.business_name?' from '+profile.business_name:''}`;
        const d=makeEmailDraft(user,chase?'payment_chase':doc.kind,[{name:customer?.name||'',email}],subject,docEmailBody(doc,customer,profile,user.name||'',chase),{customerId:customer?.id||null,documentId:doc.id});
        return sendJSON(res,200,{ok:true,draftId:d.id,preview:d.preview,message:'Draft ready. Nothing has been sent — approve the exact draft to send.'});
      }
      // ---- Background agents: prepare-only, owner approves every send ----
      if (method === 'GET' && p === '/api/business/agents') {
        const catchUp = runDueAgents(user);
        const agents=agentList(user.id);
        const tasks=db.prepare("SELECT id,payload,created_at FROM drafts WHERE user_id=? AND status='pending' AND kind='agent_task' ORDER BY created_at DESC LIMIT 20").all(user.id)
          .map(r=>({id:r.id,created_at:r.created_at,...JSON.parse(r.payload)}));
        return sendJSON(res,200,{agents,activity:agentActivity(user.id),catchUp,tasks,count:agents.length,
          warning:agents.length>=8?'You have '+agents.length+' sub-agents working for you. Create as many agents as your business needs. The more agents working at once, the busier things get behind the scenes, and Premium gets priority speed.':null,
          honesty:'Agents only prepare drafts — nothing sends without your approval of the exact draft. On current free hosting the server sleeps when idle, so scheduled agents run while it is awake and catch up on your next visit; they are not guaranteed 24/7 yet.'});
      }
      if (method === 'PATCH' && seg[1]==='business' && seg[2]==='agents' && seg[3]) {
        const key=seg[3]; ensureAgents(user.id); if(!db.prepare('SELECT 1 FROM business_agents WHERE user_id=? AND agent_key=?').get(user.id,key)) return sendJSON(res,404,{error:'Agent not found.'});
        ensureAgents(user.id); const b=await readBody(req);
        const row=db.prepare('SELECT * FROM business_agents WHERE user_id=? AND agent_key=?').get(user.id,key);
        const enabled=b.enabled!==undefined?(b.enabled?1:0):row.enabled;
        const schedule=['daily','weekly','manual'].includes(b.schedule)?b.schedule:row.schedule;
        let config={}; try{config=JSON.parse(row.config||'{}');}catch{}
        if(b.config&&typeof b.config==='object'){
          config={businessName:cleanHeader(b.config.businessName,160),businessType:cleanHeader(b.config.businessType,120),offer:String(b.config.offer||'').trim().slice(0,300)};
        }
        const next=schedule!==row.schedule?agentNextRun(schedule):row.next_run_at;
        db.prepare('UPDATE business_agents SET enabled=?,schedule=?,config=?,next_run_at=? WHERE user_id=? AND agent_key=?')
          .run(enabled,schedule,JSON.stringify(config),next,user.id,key);
        return sendJSON(res,200,{ok:true,agents:agentList(user.id)});
      }
      if (method === 'POST' && p === '/api/business/agents') {
        const b=await readBody(req);
        const out=createAgent(user,b);
        if(out.error) return sendJSON(res,400,{error:out.error});
        return sendJSON(res,200,{ok:true,agent:out.agent,count:out.count,warning:out.warning,agents:agentList(user.id),
          message:'Agent created. It only prepares drafts/tasks for your approval — nothing sends on its own.'});
      }
      if (method === 'DELETE' && seg[1]==='business' && seg[2]==='agents' && seg[3]) {
        db.prepare('DELETE FROM business_agents WHERE user_id=? AND agent_key=?').run(user.id,seg[3]);
        return sendJSON(res,200,{ok:true,agents:agentList(user.id)});
      }
      if (method === 'POST' && p === '/api/business/agents/run') {
        const b=await readBody(req);
        const all=agentList(user.id);
        const keys=b.agentKey==='all'?all.filter(a=>a.enabled).map(a=>a.key):[b.agentKey];
        if(!keys.length||keys.some(k=>!all.find(a=>a.key===k))) return sendJSON(res,400,{error:'Pick an agent to run.'});
        const runs=keys.map(k=>runAgent(user,k,'manual'));
        return sendJSON(res,200,{ok:true,runs,agents:agentList(user.id),activity:agentActivity(user.id),
          message:'Agents finished. Drafts are waiting for your approval below — nothing was sent.'});
      }
      if (method === 'GET' && p === '/api/business/social') {
        const rows=db.prepare("SELECT id,payload,created_at FROM drafts WHERE user_id=? AND status='pending' AND kind='social_post' ORDER BY created_at DESC LIMIT 30").all(user.id);
        return sendJSON(res,200,{posts:rows.map(r=>({id:r.id,created_at:r.created_at,...JSON.parse(r.payload)}))});
      }
      if (method === 'POST' && p === '/api/business/social') {
        const b=await readBody(req); const profile=bizProfile(user.id);
        const name=cleanHeader(b.businessName||profile.business_name,160), type=cleanHeader(b.businessType,120), offer=String(b.offer||'').trim().slice(0,300);
        if(!name||!offer) return sendJSON(res,400,{error:'Add your business name and what you want to promote this week.'});
        const tag='#'+name.replace(/[^A-Za-z0-9]/g,'');
        const captions=[
          `This week at ${name}: ${offer}. Message us to get on the schedule. ${tag} #SmallBusiness`,
          `Before you put it off another week — ${offer} at ${name}. Reply here and we will take care of the rest. ${tag}`,
          `Local, reliable, and ready when you are. ${name} is offering ${offer} this week. ${tag} #SupportLocal`,
          `Question for our neighbors: who needs ${type||'help'} done right the first time? ${offer} — ${name}. ${tag}`,
          `We appreciate every customer who trusts ${name}. This week: ${offer}. Tag someone who needs this. ${tag}`,
          `Spots fill fast. ${offer} at ${name} — send us a message today to claim yours. ${tag} #BookNow`,
          `New week, same promise: honest work, fair prices, no runaround. ${offer} at ${name}. ${tag}`];
        const posts=captions.map((caption,i)=>{const id=uid();db.prepare('INSERT INTO drafts(id,user_id,kind,payload) VALUES(?,?,?,?)').run(id,user.id,'social_post',JSON.stringify({caption,day:i+1}));return {id,caption,day:i+1};});
        return sendJSON(res,200,{ok:true,posts,message:'7 ready-to-post captions drafted. Copy and post them yourself — Deep Current never auto-posts.'});
      }
      if (method === 'GET' && p === '/api/business/drafts') {
        const rows = db.prepare("SELECT id,kind,payload,created_at FROM drafts WHERE user_id=? AND status='pending' AND kind IN ('team_email','meeting','customer_followup','quote','invoice','payment_chase','review_request') ORDER BY created_at DESC LIMIT 20").all(user.id);
        return sendJSON(res, 200, { drafts: rows.map(r => ({ id: r.id, created_at: r.created_at, preview: businessDraftPreview(r.kind, JSON.parse(r.payload)) })) });
      }
      if (method === 'POST' && p === '/api/business/draft') {
        const b = await readBody(req);
        const kind = b.kind === 'meeting' ? 'meeting' : 'team_email';
        let recipients = parseRecipients(b.recipients);
        if (b.toTeam) { const seen = new Set(recipients.map(r=>r.email)); for (const t of teamList(user.id)) if (!seen.has(t.email)) recipients.push({ email: t.email, name: t.name }); recipients = recipients.slice(0,50); }
        if (!recipients.length) return sendJSON(res, 400, { error: 'Pick at least one recipient — add employees to your team list or type an email.' });
        let payload;
        if (kind === 'meeting') {
          const title = cleanHeader(b.title, 200);
          const start = new Date(b.startISO || b.start || '');
          if (!title) return sendJSON(res, 400, { error: 'Give the meeting a title.' });
          if (isNaN(start)) return sendJSON(res, 400, { error: 'Pick a meeting date and time.' });
          const durMin = Math.min(480, Math.max(5, Number(b.durationMin) || 60));
          const end = b.endISO && !isNaN(new Date(b.endISO)) ? new Date(b.endISO) : new Date(start.getTime() + durMin*60000);
          if (end <= start) return sendJSON(res, 400, { error: 'Meeting end must be after the start.' });
          const tz = cleanHeader(b.tz, 60) || 'America/New_York';
          const location = cleanHeader(b.location, 200), agenda = String(b.agenda || '').slice(0, 4000);
          const ann = meetingAnnouncement({ title, startISO: start.toISOString(), endISO: end.toISOString(), tz, location, agenda, senderName: user.name || '' });
          payload = { title, startISO: start.toISOString(), endISO: end.toISOString(), tz, location, agenda, recipients,
            emailSubject: cleanHeader(b.emailSubject,300) || ann.subject,
            emailBody: String(b.emailBody || ann.body).slice(0, 8000) };
        } else {
          const subject = cleanHeader(b.subject, 300);
          const bodyText = String(b.body || '').slice(0, 8000);
          if (!subject) return sendJSON(res, 400, { error: 'Give the email a subject.' });
          if (!bodyText.trim()) return sendJSON(res, 400, { error: 'Write the email body first.' });
          payload = { subject, body: bodyText, recipients, template: cleanHeader(b.template, 40) };
        }
        const id = uid();
        db.prepare('INSERT INTO drafts(id,user_id,kind,payload) VALUES(?,?,?,?)').run(id, user.id, kind, JSON.stringify(payload));
        return sendJSON(res, 200, { ok: true, draftId: id, preview: businessDraftPreview(kind, payload),
          message: 'Draft ready. Nothing has been sent — read the exact draft and approve it to send.' });
      }
      if (method === 'POST' && p === '/api/business/approve') {
        const b = await readBody(req);
        const d = db.prepare('SELECT * FROM drafts WHERE id=? AND user_id=?').get(String(b.draftId || ''), user.id);
        if (!d || d.status !== 'pending' || !['team_email','meeting',...BIZ_EMAIL_KINDS].includes(d.kind)) return sendJSON(res, 404, { error: 'Draft not found or already handled.' });
        if (b.approved !== true) return sendJSON(res, 400, { error: 'Approve the exact draft first — nothing sends without your approval.' });
        if (!user.google_sub) return sendJSON(res, 400, { error: 'Connect Google first (Business panel) so Deep Current can send from your Gmail and create the calendar event.' });
        const claimed = db.prepare("UPDATE drafts SET status='sending' WHERE id=? AND user_id=? AND status='pending'").run(d.id, user.id);
        if (!claimed.changes) return sendJSON(res, 409, { error: 'That draft is already being sent or has already been handled.' });
        const payload = JSON.parse(d.payload);
        if (BIZ_EMAIL_KINDS.includes(d.kind)) {
          const r = await gmailSend(user.id, payload.recipients, payload.subject, payload.body);
          if (r.status < 200 || r.status >= 300) { db.prepare("UPDATE drafts SET status='pending' WHERE id=? AND status='sending'").run(d.id); console.error('business email send failed', r.status, JSON.stringify(r.body)?.slice(0,300)); return sendJSON(res, 502, { error: 'Gmail could not send that email (Google returned ' + r.status + '). Draft kept — check Google connection and try again.' }); }
          db.prepare("UPDATE drafts SET status='sent' WHERE id=?").run(d.id);
          if (payload.customerId) db.prepare("UPDATE customers SET last_contact_at=datetime('now'), next_followup_date=COALESCE(?,next_followup_date), updated_at=datetime('now') WHERE id=? AND user_id=?").run(validDate(payload.nextFollowupDate),payload.customerId,user.id);
          if (payload.documentId && ['quote','invoice'].includes(d.kind)) db.prepare("UPDATE business_documents SET status='sent', sent_at=datetime('now'), updated_at=datetime('now') WHERE id=? AND user_id=?").run(payload.documentId,user.id);
          return sendJSON(res, 200, { ok: true, message: `Email sent to ${payload.recipients.length} recipient(s).`, gmailId: r.body?.id || null });
        }
        // meeting: calendar event with attendees + invites, then announcement email
        const event = {
          summary: payload.title,
          location: payload.location || undefined,
          description: (payload.agenda ? 'Agenda:\n' + payload.agenda + '\n\n' : '') + 'Scheduled with Deep Current.',
          start: { dateTime: payload.startISO, timeZone: payload.tz },
          end: { dateTime: payload.endISO, timeZone: payload.tz },
          attendees: payload.recipients.map(r => ({ email: r.email, displayName: r.name || undefined })),
          reminders: { useDefault: true },
        };
        const ev = await googleApiPost(user.id, 'https://www.googleapis.com/calendar/v3/calendars/primary/events?sendUpdates=all', event);
        if (ev.status < 200 || ev.status >= 300) { db.prepare("UPDATE drafts SET status='pending' WHERE id=? AND status='sending'").run(d.id); console.error('business event create failed', ev.status, JSON.stringify(ev.body)?.slice(0,300)); return sendJSON(res, 502, { error: 'Calendar could not create that meeting (Google returned ' + ev.status + '). Draft kept — nothing was sent.' }); }
        const mail = await gmailSend(user.id, payload.recipients, payload.emailSubject, payload.emailBody);
        db.prepare("UPDATE drafts SET status='sent' WHERE id=?").run(d.id);
        const mailOk = mail.status >= 200 && mail.status < 300;
        return sendJSON(res, 200, { ok: true, eventId: ev.body?.id || null, eventLink: ev.body?.htmlLink || null, emailSent: mailOk,
          message: mailOk ? `Meeting created, calendar invites sent, and announcement emailed to ${payload.recipients.length} attendee(s).`
                           : 'Meeting created and calendar invites sent, but the announcement email failed — attendees still have the calendar invite.' });
      }
      if (method === 'POST' && p === '/api/business/discard') {
        const b = await readBody(req);
        db.prepare("UPDATE drafts SET status='discarded' WHERE id=? AND user_id=? AND status='pending'").run(String(b.draftId || ''), user.id);
        return sendJSON(res, 200, { ok: true });
      }
      if (method === 'POST' && p === '/api/integrations/draft') {
        const b = await readBody(req);
        const id = uid();
        db.prepare('INSERT INTO drafts(id,user_id,kind,payload) VALUES(?,?,?,?)').run(id, user.id, String(b.kind || 'email'), JSON.stringify(b.draft || b));
        return sendJSON(res, 200, { id, draft: b.draft || b, message: 'Draft saved. Nothing has been sent — approve the exact draft to send it.' });
      }
      if (method === 'POST' && p === '/api/integrations/send-draft') {
        const b = await readBody(req);
        const d = db.prepare('SELECT * FROM drafts WHERE id=? AND user_id=?').get(b.draftId, user.id);
        if (!d || d.status !== 'pending') return sendJSON(res, 404, { error: 'Draft not found or already handled.' });
        if (b.approved !== true) return sendJSON(res, 400, { error: 'Approve the exact draft first.' });
        const claimed = db.prepare("UPDATE drafts SET status='sending' WHERE id=? AND user_id=? AND status='pending'").run(d.id, user.id);
        if (!claimed.changes) return sendJSON(res, 409, { error: 'That draft is already being sent or has already been handled.' });
        const payload = JSON.parse(d.payload);
        if (d.kind === 'email') {
          if (!user.google_sub) { db.prepare("UPDATE drafts SET status='pending' WHERE id=? AND status='sending'").run(d.id); return sendJSON(res, 400, { error: 'Gmail is not connected.' }); }
          const recipients = parseRecipients(payload.to);
          if (!recipients.length) { db.prepare("UPDATE drafts SET status='pending' WHERE id=? AND status='sending'").run(d.id); return sendJSON(res, 400, { error: 'That draft has no valid recipient.' }); }
          const r = await gmailSend(user.id, recipients, payload.subject, payload.body);
          if (r.status < 200 || r.status >= 300) { db.prepare("UPDATE drafts SET status='pending' WHERE id=? AND status='sending'").run(d.id); return sendJSON(res, 502, { error: 'Gmail send failed.' }); }
          db.prepare("UPDATE drafts SET status='sent' WHERE id=?").run(d.id);
          return sendJSON(res, 200, { ok: true, message: 'Email sent.' });
        }
        if (d.kind === 'event') {
          if (!user.google_sub) { db.prepare("UPDATE drafts SET status='pending' WHERE id=? AND status='sending'").run(d.id); return sendJSON(res, 400, { error: 'Calendar is not connected.' }); }
          const r = await googleApiPost(user.id, 'https://www.googleapis.com/calendar/v3/calendars/primary/events?sendUpdates=all', payload);
          if (r.status < 200 || r.status >= 300) { db.prepare("UPDATE drafts SET status='pending' WHERE id=? AND status='sending'").run(d.id); return sendJSON(res, 502, { error: 'Calendar event creation failed.' }); }
          db.prepare("UPDATE drafts SET status='sent' WHERE id=?").run(d.id);
          return sendJSON(res, 200, { ok: true, message: 'Event created.' });
        }
        db.prepare("UPDATE drafts SET status='pending' WHERE id=? AND status='sending'").run(d.id);
        return sendJSON(res, 400, { error: 'Unknown draft kind.' });
      }
      if (method === 'GET' && p === '/api/spotify/me') {
        const t = getToken(user.id, 'spotify');
        if (!t) return sendJSON(res, 200, { connected: false });
        const r = await fetchTimeout('https://api.spotify.com/v1/me', { headers: { 'Authorization': 'Bearer ' + t.access, 'User-Agent': UA } }, 30000);
        if (!r.ok) return sendJSON(res, 200, { connected: false });
        return sendJSON(res, 200, { connected: true, profile: await r.json() });
      }
      if (method === 'GET' && p === '/api/facebook/me') {
        const t = getToken(user.id, 'facebook');
        if (!t) return sendJSON(res, 200, { connected: false });
        const r = await fetchTimeout('https://graph.facebook.com/v21.0/me?fields=id,name,email', { headers: { 'Authorization': 'Bearer ' + t.access, 'User-Agent': UA } }, 30000);
        if (!r.ok) return sendJSON(res, 200, { connected: false });
        return sendJSON(res, 200, { connected: true, profile: await r.json() });
      }
      if (method === 'GET' && p === '/api/places/search') {
        const key = cfg('GOOGLE_PLACES_API_KEY', 'places_api_key') || process.env.GOOGLE_PLACES_API_KEY;
        if (!key) return sendJSON(res, 200, { connected: false, results: [] });
        const r = await fetchTimeout('https://places.googleapis.com/v1/places:searchText', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'places.displayName,places.formattedAddress,places.rating,places.id', 'User-Agent': UA }, body: JSON.stringify({ textQuery: u.searchParams.get('query') || '' }) }, 30000);
        if (!r.ok) return sendJSON(res, 502, { error: 'Places search failed.' });
        return sendJSON(res, 200, { connected: true, results: (await r.json()).places || [] });
      }
      if (method === 'GET' && p === '/api/stripe/balance') {
        if (!isOwner(user)) return sendJSON(res, 403, { error: 'Owner only.' });
        const sec = getSetting('stripe_secret_enc') ? decryptText(getSetting('stripe_secret_enc')) : process.env.STRIPE_SECRET_KEY;
        if (!sec) return sendJSON(res, 200, { connected: false });
        const r = await fetchTimeout('https://api.stripe.com/v1/balance', { headers: { 'Authorization': 'Basic ' + Buffer.from(sec + ':').toString('base64'), 'User-Agent': UA } }, 30000);
        if (!r.ok) return sendJSON(res, 502, { error: 'Stripe read failed.' });
        return sendJSON(res, 200, { connected: true, balance: await r.json() });
      }
      // Owner-only setup
      if (method === 'GET' && p === '/api/owner/config') {
        if (!isOwner(user)) return sendJSON(res, 403, { error: 'Owner only.' });
        return sendJSON(res, 200, {
          googleClientId: googleClientId() || '', googleClientIdSet: !!googleClientId(),
          googleClientSecretSet: !!googleClientSecret(), googleRedirectUri: googleRedirectUri(),
          placesApiKeySet: !!(cfg('GOOGLE_PLACES_API_KEY', 'places_api_key') || process.env.GOOGLE_PLACES_API_KEY),
          spotifyClientIdSet: !!cfg('SPOTIFY_CLIENT_ID', 'spotify_client_id'),
          facebookAppIdSet: !!cfg('FACEBOOK_APP_ID', 'facebook_app_id'),
          stripeSecretSet: !!(getSetting('stripe_secret_enc') || process.env.STRIPE_SECRET_KEY),
          tokenKeySet: !!encKeyBytes(), publicUrl: PUBLIC_URL,
        });
      }
      if (method === 'POST' && p === '/api/owner/config') {
        if (!isOwner(user)) return sendJSON(res, 403, { error: 'Owner only.' });
        const b = await readBody(req);
        if (b.googleClientId) setSetting('google_client_id', String(b.googleClientId));
        if (b.googleClientSecret) setSetting('google_client_secret_enc', encryptText(String(b.googleClientSecret)));
        if (b.googleRedirectUri) setSetting('google_redirect_uri', String(b.googleRedirectUri));
        if (b.placesApiKey) setSetting('places_api_key', String(b.placesApiKey));
        if (b.spotifyClientId) setSetting('spotify_client_id', String(b.spotifyClientId));
        if (b.spotifyClientSecret) setSetting('spotify_client_secret_enc', encryptText(String(b.spotifyClientSecret)));
        if (b.facebookAppId) setSetting('facebook_app_id', String(b.facebookAppId));
        if (b.facebookAppSecret) setSetting('facebook_app_secret_enc', encryptText(String(b.facebookAppSecret)));
        if (b.stripeSecret) setSetting('stripe_secret_enc', encryptText(String(b.stripeSecret)));
        return sendJSON(res, 200, { ok: true, message: 'Saved. Secrets are stored encrypted and are never shown back.' });
      }
      if (method === 'POST' && p === '/api/owner/generate-key') {
        if (!isOwner(user)) return sendJSON(res, 403, { error: 'Owner only.' });
        const key = crypto.randomBytes(32).toString('hex');
        setSetting('token_encryption_key', key);
        return sendJSON(res, 200, { ok: true, key, message: 'Copy this key into TOKEN_ENCRYPTION_KEY in your environment now — it is shown only once here.' });
      }

      if (method === 'POST' && p === '/api/referral/attribute') {
        const b = await readBody(req);
        const code = b.code || parseCookies(req).dc_ref;
        return sendJSON(res, 200, attributeReferral(user, code));
      }
      if (method === 'GET' && p === '/api/referral/me') return sendJSON(res, 200, referralSummary(user.id));
      if (method === 'POST' && p === '/api/referral/payout-request') {
        if (!user.email) return sendJSON(res, 400, { error: 'Sign in with Google first so we know who to pay.' });
        const sum = referralSummary(user.id);
        const reserved = db.prepare("SELECT COALESCE(SUM(amount_cents),0) total FROM referral_payouts WHERE user_id=? AND status='requested'").get(user.id).total;
        const available = sum.pendingCents - reserved;
        if (available < sum.minPayoutCents) return sendJSON(res, 400, { error: `Minimum payout is $${(sum.minPayoutCents/100).toFixed(2)} pending. You have $${(Math.max(available,0)/100).toFixed(2)} available.` });
        const id = uid();
        db.prepare('INSERT INTO referral_payouts(id,user_id,amount_cents) VALUES(?,?,?)').run(id, user.id, available);
        return sendJSON(res, 200, { ok:true, id, amountCents: available, status:'requested', message:'Payout requested. Payouts are reviewed and paid manually — never automatically.' });
      }
      if (method === 'GET' && p === '/api/owner/referrals') {
        if (!isOwner(user)) return sendJSON(res, 403, { error: 'Owner only.' });
        return sendJSON(res, 200, {
          commissionPercent: REF_COMMISSION_PERCENT(), minPayoutCents: REF_MIN_PAYOUT_CENTS(),
          payouts: db.prepare("SELECT rp.id,rp.amount_cents,rp.status,rp.created_at,u.email FROM referral_payouts rp JOIN users u ON u.id=rp.user_id WHERE rp.status='requested' ORDER BY rp.created_at ASC").all(),
          pendingByReferrer: db.prepare("SELECT u.email, SUM(e.commission_cents) pending_cents, COUNT(*) sales FROM referral_earnings e JOIN users u ON u.id=e.referrer_user_id WHERE e.status='pending' GROUP BY e.referrer_user_id ORDER BY pending_cents DESC").all(),
        });
      }
      if (method === 'POST' && p === '/api/owner/referral-config') {
        if (!isOwner(user)) return sendJSON(res, 403, { error: 'Owner only.' });
        const b = await readBody(req);
        if (b.commissionPercent !== undefined) { const n = Number(b.commissionPercent); if (!(n>=0 && n<=90)) return sendJSON(res,400,{error:'Commission must be 0-90%.'}); setSetting('referral_commission_percent', n); }
        if (b.minPayoutCents !== undefined) { const n = Math.round(Number(b.minPayoutCents)); if (!(n>0)) return sendJSON(res,400,{error:'Minimum payout must be positive.'}); setSetting('referral_min_payout_cents', n); }
        return sendJSON(res, 200, { ok:true, commissionPercent: REF_COMMISSION_PERCENT(), minPayoutCents: REF_MIN_PAYOUT_CENTS() });
      }
      if (method === 'POST' && p === '/api/owner/referral-payouts/resolve') {
        if (!isOwner(user)) return sendJSON(res, 403, { error: 'Owner only.' });
        const b = await readBody(req);
        const payout = db.prepare('SELECT * FROM referral_payouts WHERE id=?').get(String(b.id || ''));
        if (!payout || payout.status !== 'requested') return sendJSON(res, 404, { error: 'Open payout request not found.' });
        if (b.paid) {
          // Mark oldest pending earnings paid up to the requested amount.
          let remaining = payout.amount_cents;
          for (const e of db.prepare("SELECT * FROM referral_earnings WHERE referrer_user_id=? AND status='pending' ORDER BY created_at ASC").all(payout.user_id)) {
            if (remaining <= 0) break;
            if (e.commission_cents <= remaining) { db.prepare("UPDATE referral_earnings SET status='paid', resolved_at=datetime('now') WHERE id=?").run(e.id); remaining -= e.commission_cents; }
          }
          db.prepare("UPDATE referral_payouts SET status='paid', note=?, resolved_at=datetime('now') WHERE id=?").run(String(b.note||'Paid manually by owner').slice(0,300), payout.id);
        } else {
          db.prepare("UPDATE referral_payouts SET status='rejected', note=?, resolved_at=datetime('now') WHERE id=?").run(String(b.note||'Rejected by owner').slice(0,300), payout.id);
        }
        return sendJSON(res, 200, { ok:true, status: b.paid ? 'paid' : 'rejected' });
      }
      if (method === 'GET' && p === '/api/tiers') {
        return sendJSON(res, 200, { tiers: Object.values(TIERS), freePerDay: FREE_PER_DAY,
          note: '1 credit = 1 chat message or 1 background-agent run. Credits reset Monday midnight Eastern, no rollover. Phone calls and video generation are planned and are not included in any tier today. One-time payments are not lifetime plans.' });
      }
      if (method === 'POST' && p === '/api/premium/claim') {
        const b = await readBody(req);
        const payEmail = String(b.paymentEmail || user.email || '').trim().toLowerCase();
        if (!payEmail.includes('@')) return sendJSON(res, 400, { error: 'Enter the email you used at Stripe checkout.' });
        // Auto-verify ONLY when Stripe session carries this account's
        // client_reference_id (set on the payment link) — email alone is
        // never enough to auto-unlock (anyone could type someone's email).
        const sec = getSetting('stripe_secret_enc') ? decryptText(getSetting('stripe_secret_enc')) : process.env.STRIPE_SECRET_KEY;
        if (sec) {
          try {
            const r = await fetchTimeout('https://api.stripe.com/v1/checkout/sessions?limit=100', { headers: { 'Authorization': 'Basic ' + Buffer.from(sec + ':').toString('base64'), 'User-Agent': UA } }, 30000);
            if (r.ok) {
              const list = (await r.json()).data || [];
              const hit = list.filter(x => x.client_reference_id === user.id && x.payment_status === 'paid' && x.currency === 'usd' && TIER_BY_AMOUNT[x.amount_total]).sort((a,b)=>TIERS[TIER_BY_AMOUNT[b.amount_total]].rank-TIERS[TIER_BY_AMOUNT[a.amount_total]].rank)[0];
              if (hit) {
                const newTier = TIER_BY_AMOUNT[hit.amount_total];
                if (user.premium && TIERS[newTier].rank <= tierOf(user).rank)
                  return sendJSON(res, 200, { ok: true, premium: true, tier: tierOf(user).key, message: tierOf(user).name + ' is already active on this account.' });
                db.prepare('UPDATE users SET premium=1, tier=? WHERE id=?').run(newTier, user.id);
                const claimId = uid();
                const refRow = db.prepare('SELECT * FROM referrals WHERE referred_user_id=?').get(user.id);
                db.prepare("INSERT INTO premium_claims(id,user_id,account_email,payment_email,status,stripe_session,resolved_at,amount_cents,referrer_user_id,referral_code) VALUES(?,?,?,?, 'approved',?,datetime('now'),?,?,?)").run(claimId, user.id, user.email || null, payEmail, hit.id, hit.amount_total, refRow?.referrer_user_id || null, refRow?.code || null);
                recordReferralEarning({ id: claimId, user_id: user.id }, hit.amount_total);
                return sendJSON(res, 200, { ok: true, premium: true, tier: newTier, message: 'Payment confirmed — ' + TIERS[newTier].name + ' is now active. Enjoy!' });
              }
            }
          } catch {}
        }
        const existing = db.prepare("SELECT id FROM premium_claims WHERE user_id=? AND status='pending'").get(user.id);
        if (!existing) { const refRow = db.prepare('SELECT * FROM referrals WHERE referred_user_id=?').get(user.id);
          db.prepare('INSERT INTO premium_claims(id,user_id,account_email,payment_email,referrer_user_id,referral_code) VALUES(?,?,?,?,?,?)').run(uid(), user.id, user.email || null, payEmail, refRow?.referrer_user_id || null, refRow?.code || null); }
        return sendJSON(res, 200, { ok: true, premium: false, pending: true, message: 'Claim received. Premium activates once the payment is confirmed in Stripe (usually within a day). Keep this account signed in with the same Google account.' });
      }
      if (method === 'GET' && p === '/api/owner/premium-claims') {
        if (!isOwner(user)) return sendJSON(res, 403, { error: 'Owner only.' });
        return sendJSON(res, 200, { claims: db.prepare("SELECT id,account_email,payment_email,status,created_at,referral_code FROM premium_claims WHERE status='pending' ORDER BY created_at ASC").all() });
      }
      if (method === 'POST' && p === '/api/owner/premium-claims/resolve') {
        if (!isOwner(user)) return sendJSON(res, 403, { error: 'Owner only.' });
        const b = await readBody(req);
        const claim = db.prepare('SELECT * FROM premium_claims WHERE id=?').get(String(b.id || ''));
        if (!claim) return sendJSON(res, 404, { error: 'Claim not found.' });
        const amount = TIER_BY_AMOUNT[Number(b.amountCents)] ? Number(b.amountCents) : 499;
        if (b.approve) { db.prepare('UPDATE users SET premium=1, tier=? WHERE id=?').run(TIER_BY_AMOUNT[amount], claim.user_id); recordReferralEarning(claim, amount); }
        db.prepare("UPDATE premium_claims SET status=?, amount_cents=?, resolved_at=datetime('now') WHERE id=?").run(b.approve ? 'approved' : 'rejected', b.approve ? amount : claim.amount_cents, claim.id);
        return sendJSON(res, 200, { ok: true, status: b.approve ? 'approved' : 'rejected' });
      }
      if (method === 'POST' && p === '/api/account/set-premium') {
        if (!isOwner(user)) return sendJSON(res, 403, { error: 'Owner only. Premium is set by the owner after a Stripe payment is confirmed in Stripe.' });
        const b = await readBody(req);
        const targetEmail = String(b.email || OWNER_EMAIL).toLowerCase();
        const row = db.prepare('SELECT * FROM users WHERE lower(email)=?').get(targetEmail);
        if (!row) return sendJSON(res, 404, { error: 'No account with that email yet — they need to sign in first.' });
        const setTier = b.premium ? (TIERS[b.tier] && b.tier !== 'free' ? b.tier : 'premium') : 'free';
        db.prepare('UPDATE users SET premium=?, tier=? WHERE id=?').run(b.premium ? 1 : 0, setTier, row.id);
        return sendJSON(res, 200, { ok: true, email: row.email, premium: !!b.premium, tier: setTier });
      }
      if (method === 'POST' && p === '/api/account/delete') {
        const id = user.id;
        db.prepare('DELETE FROM messages WHERE conversation_id IN (SELECT id FROM conversations WHERE user_id=?)').run(id);
        db.prepare('DELETE FROM conversations WHERE user_id=?').run(id);
        db.prepare('DELETE FROM memories WHERE user_id=?').run(id);
        db.prepare('DELETE FROM goals WHERE user_id=?').run(id);
        db.prepare('DELETE FROM reminders WHERE user_id=?').run(id);
        db.prepare('DELETE FROM saved_links WHERE user_id=?').run(id);
        db.prepare('DELETE FROM team_contacts WHERE user_id=?').run(id); db.prepare('DELETE FROM customers WHERE user_id=?').run(id); db.prepare('DELETE FROM business_documents WHERE user_id=?').run(id); db.prepare('DELETE FROM business_profile WHERE user_id=?').run(id); db.prepare('DELETE FROM business_agents WHERE user_id=?').run(id); db.prepare('DELETE FROM agent_runs WHERE user_id=?').run(id);
        db.prepare('DELETE FROM tokens WHERE user_id=?').run(id);
        db.prepare('DELETE FROM reports WHERE user_id=?').run(id);
        db.prepare('DELETE FROM drafts WHERE user_id=?').run(id);
        db.prepare('DELETE FROM usage WHERE user_id=?').run(id);
        db.prepare('DELETE FROM premium_claims WHERE user_id=?').run(id);
        db.prepare('DELETE FROM referral_earnings WHERE referrer_user_id=? OR referred_user_id=?').run(id, id);
        db.prepare('DELETE FROM referral_payouts WHERE user_id=?').run(id);
        db.prepare('DELETE FROM referrals WHERE referred_user_id=? OR referrer_user_id=?').run(id, id);
        db.prepare('DELETE FROM referral_codes WHERE user_id=?').run(id);
        db.prepare('DELETE FROM sessions WHERE user_id=?').run(id);
        db.prepare('DELETE FROM bridge_tokens WHERE user_id=?').run(id); db.prepare('DELETE FROM oauth_codes WHERE user_id=?').run(id); db.prepare('DELETE FROM users WHERE id=?').run(id);
        res.setHeader('Set-Cookie', 'dc_session=; HttpOnly; Path=/; Max-Age=0');
        return sendJSON(res, 200, { ok: true, message: 'Your account and its chats, memories, goals, reminders, saved links and connected tokens were deleted. Premium billing is cancelled separately in Google Play or Stripe.' });
      }
      if (method === 'POST' && p === '/api/delete-request') {
        const b = await readBody(req);
        const email = String(b.email || '').trim();
        if (!email.includes('@')) return sendJSON(res, 400, { error: 'A valid email is required.' });
        const id = uid();
        db.prepare('INSERT INTO deletion_requests(id,email,reason) VALUES(?,?,?)').run(id, email, String(b.reason || '').slice(0, 1000));
        return sendJSON(res, 200, { ok: true, id, mailto: 'mailto:deepcurrentaiofficial@gmail.com?subject=' + encodeURIComponent('Deep Current account deletion request') + '&body=' + encodeURIComponent(`Please delete my Deep Current account.\nEmail: ${email}\nRequest ID: ${id}\nReason: ${b.reason || ''}`) });
      }
      return sendJSON(res, 404, { error: 'Unknown API route.' });
    }

    // Static files / SPA fallback
    if (method === 'GET') {
      let fp = path.join(PUBLIC_DIR, decodeURIComponent(p));
      if (p === '/') fp = path.join(PUBLIC_DIR, 'index.html');
      if (fs.existsSync(fp) && fs.statSync(fp).isFile()) return serveFile(req, res, fp);
      if (!p.startsWith('/api/')) return serveFile(req, res, path.join(PUBLIC_DIR, 'index.html'));
    }
    res.writeHead(404, { 'Content-Type': 'text/plain', 'Content-Length': 9 });
    res.end('Not found');
  } catch (e) {
    console.error(e);
    if (!res.headersSent) sendJSON(res, 500, { error: 'Something went wrong.' });
    else res.end();
  }
});

// Keep idle sockets open longer than the Render/Cloudflare proxy expects to
// reuse them. Node's 5s default races proxy connection reuse and shows up as
// intermittent "connection closed without response" on otherwise healthy pages.
server.keepAliveTimeout = 65000;
server.headersTimeout = 66000;
server.listen(PORT, () => console.log(`Deep Current listening on :${PORT} (public URL ${PUBLIC_URL})`));
