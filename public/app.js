// Deep Current client — vanilla JS, no build step.
const $ = (s) => document.querySelector(s);
const state = { convId: null, account: null, platform: 'web' };
const STRIPE_LINKS = {
  monthly: 'https://buy.stripe.com/8x2aEXfrS97h7k5c5S4Vy08',
  yearly: 'https://buy.stripe.com/cNi4gz2F6erB7k5c5S4Vy09',
  once499: 'https://buy.stripe.com/bJe28r5Ri97h9sdc5S4Vy0a',
  once4999: 'https://buy.stripe.com/8x214ncfG3MXgUF1re4Vy0b',
  undertow_monthly: 'https://buy.stripe.com/8x2fZh0wY2ITawh9XK4Vy0g',
  undertow_yearly: 'https://buy.stripe.com/bJeeVdgvW97h5bXc5S4Vy0h',
  surge_monthly: 'https://buy.stripe.com/28EdR96Vm3MX6g17PC4Vy0i',
  surge_yearly: 'https://buy.stripe.com/bJe00j7Zq6Z9gUF9XK4Vy0j',
  breaker_monthly: 'https://buy.stripe.com/9B6eVda7y0AL9sd1re4Vy0k',
  breaker_yearly: 'https://buy.stripe.com/7sY5kD7ZqfvF1ZL0na4Vy0l',
  high_tide_monthly: 'https://buy.stripe.com/28E7sLfrS83dgUF4Dq4Vy0m',
  high_tide_yearly: 'https://buy.stripe.com/4gM14n6VmgzJfQBgm84Vy0n',
  tsunami_monthly: 'https://buy.stripe.com/9B600jcfGgzJcEp0na4Vy0o',
  tsunami_yearly: 'https://buy.stripe.com/00wfZh7Zq0AL1ZL7PC4Vy0p',
  leviathan_monthly: 'https://buy.stripe.com/aFacN56VmgzJ8o99XK4Vy0q',
  leviathan_yearly: 'https://buy.stripe.com/eVq28r0wY0ALawh1re4Vy0r',
};
function detectPlatform() {
  const q = new URLSearchParams(location.search);
  if (q.get('platform') === 'play') return 'play';
  if (document.referrer.startsWith('android-app://')) return 'play';
  if (/Android/i.test(navigator.userAgent) && window.digitalGoods) return 'play';
  return 'web';
}
function esc(s) { return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
// Premium weekly allowance: 1,500 work credits/week (chat message or agent
// run = 1), first 1,000 on any preset then Fast continuation, resets Monday
// midnight Eastern. Server is the source of truth via account.allowance.
function allowanceOf(a) { return (a && a.allowance) || { weeklyCredits: 1500, fullModelCredits: 1000, usedThisWeek: 0, remainingThisWeek: 1500, resetsOn: '', fastContinuation: false, exhausted: false }; }
function premiumUsageText(a) { const al = allowanceOf(a); return `Premium: ${al.usedThisWeek.toLocaleString()}/${al.weeklyCredits.toLocaleString()} credits this week · ${al.remainingThisWeek.toLocaleString()} left · resets Monday midnight Eastern`; }
async function api(path, opts = {}) {
  const r = await fetch(path, { headers: { 'Content-Type': 'application/json' }, ...opts });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || ('Request failed (' + r.status + ')'));
  return j;
}
async function refreshAccount() {
  state.account = await api('/api/account');
  const a = state.account;
  $('#usageLine').textContent = a.premium ? premiumUsageText(a) : `Free: ${a.usedToday}/${a.freePerDay} messages today`;
  const ws = $('#welcomeSignin'); if (ws) ws.hidden = !!a.googleLinked;
  const mp = $('#mobilePremiumBtn'); if (mp) mp.innerHTML = a.premium ? '⭐<span>Premium ✓</span>' : '⭐<span>Premium</span>';
  const du = $('#drawerUsage');
  if (du) { const left = Math.max(0, (a.freePerDay || 15) - (a.usedToday || 0)); du.textContent = a.premium ? premiumUsageText(a) : `Free: ${a.usedToday}/${a.freePerDay} today · ${left} left` + (left <= 3 ? ' — Premium $4.99/mo: 1,500 credits/week, no daily cap' : ''); }
  const dp = $('#drawerPremiumBtn'); if (dp) dp.hidden = !!a.premium;
}
// Ripple — living water avatar states. Idle always moves like water.
// thinking = AI replying, searching = web research / Gmail / Calendar / Drive,
// listening = typing, happy = reply landed, sleeping = 90s no activity,
// waking = first touch after sleep. Tap Ripple to wake / say hi.
const RIPPLE_LABELS = { idle: 'Ripple is awake and ready', listening: 'Ripple is listening…', thinking: 'Ripple is thinking…', searching: 'Ripple is searching…', happy: 'Ripple got it!', speaking: 'Ripple is speaking…', waking: 'Ripple is waking up…', sleeping: 'Ripple is sleeping… tap to wake' };
let rippleState = 'idle', rippleSleepTimer = null, rippleHappyTimer = null;
function setRipple(s) {
  const el = $('#ripple'); if (!el) return;
  if (rippleState === 'sleeping' && s !== 'sleeping' && s !== 'waking') setRipple('waking');
  rippleState = s; el.dataset.state = s;
  if (window.ripple3D) window.ripple3D.state = s;
  const st = $('#rippleStatus'); if (st) st.textContent = RIPPLE_LABELS[s] || RIPPLE_LABELS.idle;
  clearTimeout(rippleSleepTimer);
  if (s !== 'sleeping') rippleSleepTimer = setTimeout(() => setRipple('sleeping'), 90000);
  if (s === 'waking') setTimeout(() => { if (rippleState === 'waking') setRipple('idle'); }, 1300);
  if (s === 'happy') { clearTimeout(rippleHappyTimer); rippleHappyTimer = setTimeout(() => { if (rippleState === 'happy') setRipple('idle'); }, 1800); }
}
function rippleActivity() { if (rippleState === 'sleeping') setRipple('waking'); else if (rippleState === 'idle') { /* stay idle, reset sleep timer */ clearTimeout(rippleSleepTimer); rippleSleepTimer = setTimeout(() => setRipple('sleeping'), 90000); } }
['click', 'keydown', 'touchstart'].forEach(ev => document.addEventListener(ev, rippleActivity, { passive: true }));
// ---------- Ripple mode: Personality (deep conversation) vs Robot (quick, low-token) ----------
function getMode() { return localStorage.getItem('dc_mode') === 'robot' ? 'robot' : 'personality'; }
function applyMode() {
  const mode = getMode();
  document.body.dataset.mode = mode;
  document.querySelectorAll('#modeToggle [data-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
  const st = $('#rippleStatus');
  if (st && rippleState === 'idle') st.textContent = mode === 'robot' ? 'Robot mode — quick, short answers' : 'Ripple is awake and ready — Personality mode';
  const inp = $('#input'); if (inp) inp.placeholder = mode === 'robot' ? 'Ask — quick answer…' : 'Message Deep Current…';
}
function setMode(mode) {
  localStorage.setItem('dc_mode', mode === 'robot' ? 'robot' : 'personality');
  applyMode();
  setRipple(mode === 'robot' ? 'idle' : 'happy');
  const st = $('#rippleStatus');
  if (st) st.textContent = mode === 'robot' ? 'Robot mode — quick, short, low-token answers' : 'Personality mode — let\'s actually talk 💧';
}
document.querySelectorAll('#modeToggle [data-mode]').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));
// Simple UI: keep the collapsed Options label honest about current choices.
function syncOptionsSummary() {
  const el = $('#optionsSummary'); if (!el) return;
  const model = $('#model'); const persona = $('#persona'); const research = $('#research');
  const modelLabel = model && model.selectedOptions[0] ? model.selectedOptions[0].textContent : 'Current Auto';
  const personaLabel = persona && persona.value !== 'default' && persona.selectedOptions[0] ? ' · ' + persona.selectedOptions[0].textContent : '';
  el.textContent = modelLabel + personaLabel + ' · ' + (getMode() === 'robot' ? 'Robot' : 'Personality') + (research && research.checked ? ' · Web research' : '');
}
['model','persona','research'].forEach(id => { const el = document.getElementById(id); if (el) el.addEventListener('change', syncOptionsSummary); });
document.querySelectorAll('#modeToggle [data-mode]').forEach(b => b.addEventListener('click', syncOptionsSummary));
// ---------- Reply formatting (mdcopy1): GPT-OSS answers in markdown, but
// replies used to render as raw text — literal **asterisks**, # headings,
// - lists and ``` fences — which reads as broken next to every other AI
// chat and buries the useful part (an email/plan you cannot cleanly copy).
// Escape-first renderer: model/user text can never inject HTML; only the
// tags built here exist. Links are http(s) only.
function mdInline(t) {
  // t is already HTML-escaped.
  const codes = [];
  t = t.replace(/`([^`\n]+)`/g, (m, c) => { codes.push(c); return '\u0001' + (codes.length - 1) + '\u0002'; });
  t = t.replace(/\[([^\]\n]{1,200})\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  t = t.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  t = t.replace(/(^|[^*\w])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  t = t.replace(/(^|[\s(])(https?:\/\/[^\s<]+)/g, (m, pre, url) => {
    const trail = url.match(/[.,;:!?]+$/);
    const clean = trail ? url.slice(0, -trail[0].length) : url;
    return pre + '<a href="' + clean + '" target="_blank" rel="noopener">' + clean + '</a>' + (trail ? trail[0] : '');
  });
  t = t.replace(/\u0001(\d+)\u0002/g, (m, i) => '<code>' + codes[Number(i)] + '</code>');
  return t;
}
function renderMd(raw) {
  const src = String(raw ?? '');
  const out = [];
  // Split out fenced code first (an unclosed fence mid-stream still renders).
  const parts = src.split(/```[^\n`]*\n?/);
  parts.forEach((part, idx) => {
    if (idx % 2 === 1) { out.push('<pre><code>' + esc(part.replace(/\n$/, '')) + '</code></pre>'); return; }
    const lines = part.split('\n');
    let list = null, para = [], table = null;
    const flushPara = () => { if (para.length) { out.push('<p>' + para.map(l => mdInline(esc(l))).join('<br>') + '</p>'); para = []; } };
    const flushList = () => { if (list) { out.push('<' + list.tag + '>' + list.items.map(i => '<li>' + mdInline(esc(i)) + '</li>').join('') + '</' + list.tag + '>'); list = null; } };
    const flushTable = () => {
      if (!table || !table.length) { table = null; return; }
      const head = table[0], rows = table.slice(1);
      out.push('<div class="md-table"><table><thead><tr>' + head.map(c => '<th>' + mdInline(esc(c)) + '</th>').join('') + '</tr></thead>' +
        (rows.length ? '<tbody>' + rows.map(r => '<tr>' + r.map(c => '<td>' + mdInline(esc(c)) + '</td>').join('') + '</tr>').join('') + '</tbody>' : '') + '</table></div>');
      table = null;
    };
    const flushAll = () => { flushPara(); flushList(); flushTable(); };
    const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i], t = line.trim();
      if (!t) { flushAll(); continue; }
      if (/^([-*_])(\s*\1){2,}$/.test(t)) { flushAll(); out.push('<hr>'); continue; }
      const h = t.match(/^(#{1,4})\s+(.*)$/);
      if (h) { flushAll(); const lvl = Math.min(4, h[1].length + 2); out.push('<h' + lvl + '>' + mdInline(esc(h[2])) + '</h' + lvl + '>'); continue; }
      // Table: header row followed by a |---| separator row.
      if (t.includes('|') && i + 1 < lines.length && /^\|?[\s:|-]+\|?$/.test(lines[i + 1].trim()) && lines[i + 1].includes('-')) {
        flushPara(); flushList(); flushTable();
        table = [cells(t)]; i++; continue;
      }
      if (table && t.includes('|')) { table.push(cells(t)); continue; }
      if (table) flushTable();
      const ul = t.match(/^[-*•]\s+(.*)$/);
      const ol = t.match(/^\d{1,3}[.)]\s+(.*)$/);
      if (ul || ol) {
        flushPara();
        const tag = ul ? 'ul' : 'ol';
        if (!list || list.tag !== tag) { flushList(); list = { tag, items: [] }; }
        list.items.push((ul || ol)[1]); continue;
      }
      flushList();
      const q = t.match(/^>\s?(.*)$/);
      if (q) { flushPara(); out.push('<blockquote>' + mdInline(esc(q[1])) + '</blockquote>'); continue; }
      para.push(line);
    }
    flushAll();
  });
  return out.join('');
}
function setMsgBody(bodyEl, role, content) {
  bodyEl._raw = String(content ?? '');
  if (role === 'assistant') { bodyEl.className = 'md'; bodyEl.innerHTML = renderMd(content); }
  else bodyEl.textContent = content;
}
function addMsg(role, content, meta) {
  const d = document.createElement('div');
  d.className = 'msg ' + role;
  d.innerHTML = '<div></div>';
  setMsgBody(d.firstElementChild, role, content);
  if (meta) {
    const m = document.createElement('div');
    m.className = 'meta';
    m.innerHTML = meta;
    d.appendChild(m);
  }
  $('#messages').appendChild(d);
  $('#messages').scrollTop = $('#messages').scrollHeight;
  return d;
}
// Chat history lives in the desktop sidebar AND the mobile History drawer
// (the sidebar is hidden on phones, so without the drawer past chats and the
// free-message count were unreachable on mobile).
function renderConvList(list, conversations) {
  if (!list) return;
  list.innerHTML = '';
  if (!conversations.length) { const e = document.createElement('p'); e.className = 'muted'; e.textContent = 'No chats yet — send your first message and it will show up here.'; list.appendChild(e); return; }
  conversations.forEach(c => {
    const d = document.createElement('div');
    d.className = 'conv' + (c.id === state.convId ? ' active' : '');
    d.innerHTML = '<span>' + esc(c.title) + '</span>';
    const del = document.createElement('button');
    del.className = 'del'; del.textContent = '×'; del.title = 'Delete chat'; del.setAttribute('aria-label', 'Delete chat: ' + (c.title || ''));
    del.onclick = async (e) => { e.stopPropagation(); if (confirm('Delete this chat?')) { await api('/api/conversations/' + c.id, { method: 'DELETE' }); if (state.convId === c.id) { state.convId = null; $('#messages').innerHTML = ''; } loadConvs(); } };
    d.appendChild(del);
    d.onclick = () => openConv(c.id);
    list.appendChild(d);
  });
}
async function loadConvs() {
  const { conversations } = await api('/api/conversations');
  renderConvList($('#convList'), conversations);
  renderConvList($('#mobileConvList'), conversations);
}
function closeHistory() {
  const dr = $('#historyDrawer'); if (dr) dr.hidden = true;
  const b = $('#mobileHistoryBtn'); if (b) b.setAttribute('aria-expanded', 'false');
}
async function openHistory() {
  const dr = $('#historyDrawer'); if (!dr) return;
  dr.hidden = false;
  const b = $('#mobileHistoryBtn'); if (b) b.setAttribute('aria-expanded', 'true');
  const c = $('#historyClose'); if (c) c.focus();
  try { await Promise.allSettled([loadConvs(), refreshAccount()]); } catch {}
}
async function openConv(id) {
  closeHistory(); showView('chat');
  state.convId = id;
  $('#messages').innerHTML = '';
  const { messages } = await api('/api/conversations/' + id + '/messages');
  messages.forEach(m => {
    const meta = m.role === 'assistant' ? `Generated by AI · ${esc(m.model || 'Current Auto')} <button data-copy="1">⧉ Copy</button> <button data-speak="1">🔊 Hear it</button> <button data-report="${m.id}">Report</button>` + (m.sources?.length ? '<div class="sources">Sources:<br>' + m.sources.map(s => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title)}</a>`).join('<br>') + '</div>' : '') : '';
    addMsg(m.role, m.content, meta || null);
  });
  loadConvs();
}
// Composer helpers (composer1): auto-grow the multi-line box and keep an
// unsent draft on this device, so a refresh, a mis-tap or a cold-start wait
// never eats the words someone was about to send.
function syncComposer() {
  const inp = $('#input'); if (!inp) return;
  inp.style.height = 'auto';
  inp.style.height = Math.min(inp.scrollHeight, 140) + 'px';
  try {
    if (inp.value) localStorage.setItem('dc_draft', inp.value.slice(0, 4000));
    else localStorage.removeItem('dc_draft');
  } catch {}
}
// One reply at a time: a double-tap (or Enter spam) must not fire parallel
// chats that burn two of the 15 free messages and race the conversation id.
let chatBusy = false;
function setChatBusy(v) {
  chatBusy = v;
  const b = $('#send');
  if (b) { b.disabled = v; b.textContent = v ? 'Sending…' : 'Send'; }
}
async function send(retryText, retried, keepBubble) {
  if (chatBusy && !retried) return '';
  const input = $('#input');
  // A click handler passes a PointerEvent as the first arg — ignore non-strings.
  if (retryText && typeof retryText !== 'string') retryText = undefined;
  const text = retryText || input.value.trim();
  if (!text) return '';
  if (!retried) setChatBusy(true);
  if (!retryText) { input.value = ''; syncComposer(); }
  const wel = $('#welcome'); if (wel) wel.remove();
  const hint = $('#tryHint'); if (hint) hint.hidden = true;
  setRipple($('#research').checked ? 'searching' : 'thinking');
  if (!retried && !keepBubble) addMsg('user', text);
  let full = '';
  const box = addMsg('assistant', '');
  const bodyEl = box.firstElementChild;
  // Never an empty bubble: say what is happening, and if the free server is
  // waking from sleep, say that too instead of looking broken.
  bodyEl.className = 'pending';
  bodyEl.textContent = 'Ripple is thinking…';
  let gotToken = false, lastRender = 0;
  const slow1 = setTimeout(() => { if (!gotToken) bodyEl.textContent = 'Still working — the first reply after a quiet spell can take a little while to wake up. Hang tight.'; }, 6000);
  const slow2 = setTimeout(() => { if (!gotToken) bodyEl.textContent = 'Still waking up — this can take up to a minute after the server has been asleep. No need to resend; that would not speed it up and would use another free message.'; }, 25000);
  const clearSlow = () => { clearTimeout(slow1); clearTimeout(slow2); };
  try {
    const r = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: text, conversationId: state.convId, model: $('#model').value, persona: $('#persona').value, mode: getMode(), research: $('#research').checked }) });
    if (r.status === 429) {
      clearSlow();
      const j = await r.json().catch(() => ({}));
      bodyEl.className = '';
      bodyEl.textContent = j.error || 'Daily free limit reached.';
      const m = document.createElement('div'); m.className = 'meta'; m.innerHTML = state.account?.premium ? '' : '<button data-upgrade="1">Upgrade to Premium — $4.99/mo, 1,500 credits/week</button>'; box.appendChild(m);
      // Put the unsent prompt back in the box (unless a new draft is there)
      // so upgrading — or coming back tomorrow — does not mean retyping it.
      if (!callMode && !input.value) { input.value = text; syncComposer(); }
      setRipple('idle'); setChatBusy(false); refreshAccount().catch(() => {}); return full;
    }
    if (!r.ok) throw new Error('chat request failed (' + r.status + ')');
    const reader = r.body.getReader();
    const dec = new TextDecoder();
    let buf = '', done = null;
    for (;;) {
      const { done: d, value } = await reader.read();
      if (d) break;
      buf += dec.decode(value, { stream: true });
      const parts = buf.split('\n\n'); buf = parts.pop();
      for (const p of parts) {
        const lines = p.split('\n');
        const ev = (lines.find(l => l.startsWith('event:')) || '').slice(6).trim();
        const data = (lines.find(l => l.startsWith('data:')) || '').slice(5).trim();
        if (!data) continue;
        const j = JSON.parse(data);
        if (ev === 'token') { if (!gotToken) { gotToken = true; clearSlow(); } full += j.token; const now = Date.now(); if (now - lastRender > 120) { lastRender = now; setMsgBody(bodyEl, 'assistant', full); } $('#messages').scrollTop = $('#messages').scrollHeight; }
        if (ev === 'done') done = j;
      }
    }
    clearSlow();
    if (done) {
      state.convId = done.conversationId;
      setRipple(done.success === false ? 'idle' : 'happy');
      if (!full) { bodyEl.className = ''; bodyEl.textContent = done.success === false ? 'Sorry, that reply did not come through.' : ''; }
      else setMsgBody(bodyEl, 'assistant', full);
      const meta = document.createElement('div');
      meta.className = 'meta';
      meta.innerHTML = `Generated by AI · ${esc(done.model)}${done.modeLabel ? ' · ' + esc(done.modeLabel) + ' mode' : ''} <button data-copy="1">⧉ Copy</button> <button data-speak="last">🔊 Hear it</button> <button data-report="last">Report</button>` + (done.remaining != null && done.remaining <= 3 ? ` · ${done.remaining} free left today <button data-upgrade="1">Go Premium $4.99/mo</button>` : '') + (done.sources?.length ? '<div class="sources">Sources:<br>' + done.sources.map(s => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title)}</a>`).join('<br>') + '</div>' : '');
      box.appendChild(meta);
      if (callMode) speakCallReply(full);
      else if (localStorage.getItem('dc_voice_auto') === '1') speakText(full);
      // A failed account refresh must never overwrite a good reply above.
      await refreshAccount().catch(() => {}); loadConvs().catch(() => {}); loadFollowups();
    } else if (!full) {
      throw new Error('empty chat stream');
    }
  } catch { clearSlow(); full = 'Sorry, try again in a moment.'; bodyEl.className = ''; bodyEl.textContent = full; setRipple('idle'); }
  // Auto-retry once if the AI backend failed instead of making the user retype.
  if (full === 'Sorry, try again in a moment.' && !retried) {
    bodyEl.className = 'pending';
    bodyEl.textContent = 'That reply failed — retrying…';
    await new Promise(r => setTimeout(r, 1500));
    box.remove();
    return send(text, true, true);
  }
  setChatBusy(false);
  if (full === 'Sorry, try again in a moment.') {
    // Final failure keeps the prompt one tap away — no retyping, and the
    // retry does not add a duplicate user bubble or skip its auto-retry.
    bodyEl.textContent = 'Sorry, that reply did not come through. Your message is still above — tap Retry and Ripple will try again.';
    const m = document.createElement('div'); m.className = 'meta';
    const rb = document.createElement('button'); rb.textContent = '↻ Retry this message';
    rb.onclick = () => { box.remove(); send(text, false, true); };
    m.appendChild(rb); box.appendChild(m);
  }
  return full;
}
// ---------- Voice call (like Muse: talk, Ripple answers out loud, keep going) ----------
let callMode = false, callRecog = null, callMuted = false, callBusy = false, callEmptyTurns = 0, callSpeaking = false, recogActive = false, callWatchdog = null;
function setCallStatus(t) { const el = $('#callStatus'); if (el) el.textContent = t; }
function setCallTranscript(t) { const el = $('#callTranscript'); if (el) el.textContent = t; }
function speakCallReply(text) {
  if (!text) return;
  callSpeaking = true;
  const panel = $('#callPanel'); if (panel) panel.dataset.speaking = '1';
  setCallStatus('Ripple is speaking…'); setRipple('speaking');
  let restarted = false;
  const restart = () => {
    if (restarted) return; restarted = true; callSpeaking = false;
    if (panel) panel.dataset.speaking = '0';
    if (callMode) { setCallStatus('Listening… speak now'); setRipple('listening'); startCallListening(); }
    else setRipple('idle');
  };
  speakText(text, restart);
  // Safety net: some browsers never report that the voice finished, which
  // used to leave the call stuck and deaf after the first reply. Restart
  // listening anyway once the reply should have finished playing.
  const estMs = Math.min(45000, Math.max(6000, text.length * 140));
  setTimeout(() => { if (!restarted && callSpeaking) restart(); }, estMs);
}
function startListening() {
  if (!callMode || callMuted || callBusy) return;
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { setCallStatus('Voice listening is not available in this browser — try Chrome on Android.'); return; }
  try { if (callRecog) callRecog.stop(); } catch {}
  const rec = new SR(); callRecog = rec;
  rec.lang = 'en-US'; rec.interimResults = true; rec.continuous = false;
  rec.onresult = async (e) => {
    if (callRecog !== rec) return; // stale session — a newer one is listening
    callEmptyTurns = 0;
    let interim = '', final = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      if (e.results[i].isFinal) final += e.results[i][0].transcript;
      else interim += e.results[i][0].transcript;
    }
    if (interim) setCallTranscript('Hearing: ' + interim);
    if (final && final.trim()) {
      callBusy = true; setCallTranscript('You: ' + final.trim()); setCallStatus('Ripple is thinking…'); setRipple('thinking');
      $('#input').value = final.trim();
      try { await send(); } finally { callBusy = false; }
    }
  };
  rec.onerror = (e) => {
    if (callRecog !== rec) return; // stale session
    const err = (e && e.error) || '';
    if (!callMode || callBusy) return;
    if (err === 'not-allowed' || err === 'service-not-allowed' || err === 'audio-capture' || err === 'network') {
      setCallStatus('Built-in listening failed here — switching to recording…');
      setTimeout(() => { if (callMode) startCallRecorder(); }, 500);
      return;
    }
    // 'no-speech' is normal silence — just listen again.
    setTimeout(startListening, 800);
  };
  rec.onend = () => {
    if (callRecog === rec) recogActive = false;
    if (callRecog !== rec) return; // stale session — do not kill the new one
    if (!callMode || callBusy) return;
    if (callSpeaking || ('speechSynthesis' in window && speechSynthesis.speaking)) { setTimeout(startListening, 2000); return; }
    callEmptyTurns++;
    // Built-in listening kept ending with nothing heard — it is not picking
    // up the mic in this browser. Switch to the recording path instead.
    if (callEmptyTurns >= 3) { callEmptyTurns = 0; setCallStatus('Built-in listening is not hearing you — switching to recording…'); setTimeout(() => { if (callMode) startCallRecorder(); }, 500); return; }
    setTimeout(startListening, 400);
  };
  rec.onstart = () => { recogActive = true; };
  try { rec.start(); recogActive = true; setCallStatus('Listening… speak now'); setRipple('listening'); } catch { setCallStatus('Listening did not start — tap Start talking to try again.'); setTimeout(() => { if (callMode && !callBusy && !callMuted) startListening(); }, 1200); }
}
// Call listening via recording + Whisper, for browsers whose built-in speech
// recognition fails or does not exist (in-app browsers, WebViews).
let callRecorder = null, callChunks = [];
async function startCallRecorder() {
  if (!callMode || callMuted || callBusy) return;
  setCallStatus('Listening… speak now'); setRipple('listening'); setCallTranscript('');
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch { setCallStatus('Microphone is blocked — allow mic access, or open Deep Current in Chrome on Android.'); setRipple('idle'); return; }
  const rec = new MediaRecorder(stream); callRecorder = rec; callChunks = [];
  rec.ondataavailable = (e) => { if (e.data.size) callChunks.push(e.data); };
  let ctx = null, iv = null;
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    const src = ctx.createMediaStreamSource(stream);
    const an = ctx.createAnalyser(); an.fftSize = 512; src.connect(an);
    const buf = new Uint8Array(an.fftSize);
    let heard = false, silentMs = 0, elapsed = 0;
    iv = setInterval(() => {
      if (!callMode || !callRecorder) { clearInterval(iv); return; }
      an.getByteTimeDomainData(buf);
      let sum = 0; for (let i = 0; i < buf.length; i++) { const v = (buf[i] - 128) / 128; sum += v * v; }
      const rms = Math.sqrt(sum / buf.length);
      elapsed += 100;
      if (rms > 0.02) { heard = true; silentMs = 0; setCallTranscript('Hearing you…'); }
      else silentMs += 100;
      if ((heard && silentMs > 1200) || elapsed > 9000) { clearInterval(iv); try { rec.stop(); } catch {} }
    }, 100);
  } catch {}
  rec.onstop = async () => {
    if (iv) clearInterval(iv);
    try { stream.getTracks().forEach(t => t.stop()); } catch {}
    try { if (ctx) ctx.close(); } catch {}
    callRecorder = null;
    if (!callMode) return;
    if (!callChunks.length) { setTimeout(startCallListening, 500); return; }
    setCallStatus('Heard you — turning it into words…');
    try {
      const blob = new Blob(callChunks, { type: rec.mimeType || 'audio/webm' });
      const b64 = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
      const out = await api('/api/transcribe', { method: 'POST', body: JSON.stringify({ audio: b64 }) });
      const text = (out.text || '').trim();
      if (text) {
        callBusy = true; setCallTranscript('You: ' + text); setCallStatus('Ripple is thinking…'); setRipple('thinking');
        $('#input').value = text;
        try { await send(); } finally { callBusy = false; }
      } else { setCallStatus('Did not catch that — listening again…'); }
    } catch { setCallStatus('Could not hear that — listening again…'); }
    if (callMode && !callBusy) setTimeout(startCallListening, 600);
  };
  try { rec.start(); } catch { setCallStatus('Recording did not start — try Chrome on Android.'); }
}
function startCallListening() {
  if (!callMode || callMuted || callBusy) return;
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (SR) startListening(); else startCallRecorder();
}
function startCall() {
  callMode = true; callBusy = false; callMuted = false;
  const rw = document.getElementById('rippleWrap'); if (rw) rw.classList.add('call-mode');
  $('#callPanel').hidden = false; $('#callBtn').textContent = '🎙️ In call…';
  setCallStatus('Voice call started — tap Start talking, then speak');
  setRipple('waking');
  if (callWatchdog) clearInterval(callWatchdog);
  // Watchdog: if a listening session silently dies (the second-turn deaf
  // bug), restart it. Never while Ripple is speaking/thinking/muted.
  callWatchdog = setInterval(() => {
    if (callMode && !callBusy && !callMuted && !callSpeaking && !recogActive && !callRecorder) startCallListening();
  }, 2500);
}
function endCall() {
  callMode = false; callSpeaking = false; recogActive = false;
  if (callWatchdog) { clearInterval(callWatchdog); callWatchdog = null; }
  try { const cp = $('#callPanel'); if (cp) cp.hidden = true; } catch {}
  try { const cb = $('#callBtn'); if (cb) cb.textContent = '🎙️'; } catch {}
  try { if (callRecog) callRecog.stop(); } catch {}
  try { callRecog = null; } catch {}
  try { if (callRecorder) callRecorder.stop(); } catch {}
  try { callRecorder = null; } catch {}
  try { stopRealistic(); } catch {}
  try { if ('speechSynthesis' in window) speechSynthesis.cancel(); } catch {}
  try { const rw = document.getElementById('rippleWrap'); if (rw) rw.classList.remove('call-mode'); } catch {}
  try { setRipple('idle'); setCallStatus('Voice call — tap Start to talk'); } catch {}
}
async function loadFollowups() {
  try {
    const { cards } = await api('/api/goals/followups');
    const el = $('#followups');
    el.innerHTML = '';
    cards.forEach(c => { const d = document.createElement('div'); d.className = 'followup'; d.textContent = c.text; el.appendChild(d); });
  } catch {}
}
function showView(name) {
  document.querySelectorAll('[data-nav]').forEach(b => { if (b.dataset.nav === name) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  if (name === 'chat') { $('#view-chat').classList.remove('hidden'); $('#view').classList.remove('active'); return; }
  $('#view-chat').classList.add('hidden');
  const v = $('#view'); v.classList.add('active');
  ({ workspace: renderWorkspace, business: renderBusiness, goals: renderGoals, memory: renderMemory, integrations: renderIntegrations, upgrade: renderUpgrade, avatar: renderAvatar, account: renderAccount }[name] || (() => {}))(v);
}
// ---------- Avatars & voices (like Muse: pick one, customize it, pick a voice) ----------
const AVATARS = [
  { id: 'ripple', name: 'Ripple', c1: '#5eead4', c2: '#14b8a6', c3: '#0e7490' },
  { id: 'aqua', name: 'Aqua', c1: '#7dd3fc', c2: '#0284c7', c3: '#0c4a6e' },
  { id: 'coral', name: 'Coral', c1: '#fda4af', c2: '#f43f5e', c3: '#9f1239' },
  { id: 'sunset', name: 'Sunset', c1: '#fde68a', c2: '#f97316', c3: '#9a3412' },
  { id: 'lime', name: 'Lime', c1: '#bef264', c2: '#65a30d', c3: '#365314' },
  { id: 'violet', name: 'Violet', c1: '#c4b5fd', c2: '#8b5cf6', c3: '#4c1d95' },
  { id: 'midnight', name: 'Midnight', c1: '#93c5fd', c2: '#4f46e5', c3: '#1e1b4b' },
  { id: 'pearl', name: 'Pearl', c1: '#ffffff', c2: '#cbd5e1', c3: '#64748b' },
];
const ACCESSORIES = { none: '', crown: '👑', shades: '🕶️', headphones: '🎧', cap: '🧢', bow: '🎀', bubbles: '🫧', star: '⭐' };
function loadAvatar() { try { return JSON.parse(localStorage.getItem('dc_avatar') || '{}'); } catch { return {}; } }
function saveAvatar(a) { localStorage.setItem('dc_avatar', JSON.stringify(a)); }
function currentAvatar() { const s = loadAvatar(); const p = AVATARS.find(a => a.id === s.preset) || AVATARS[0]; return { preset: p.id, name: s.name || p.name, c1: s.c1 || p.c1, c2: s.c2 || p.c2, c3: s.c3 || p.c3, eyes: s.eyes || 'calm', accessory: s.accessory || 'none', size: s.size || 76, speed: s.speed || 1 }; }
// Droplet itself moves inside the still circle, driven by JS every frame so it
// cannot be paused by the browser like a CSS animation can.
let rippleT = 0;
// Mouth schedule: one gentle open/close per spoken word, with a pause
// between words — like a real mouth talking, not a metronome. Built from
// the reply text when speech starts (Don, Dec 12: Rumi's mouth moves
// naturally, Ripple's big forced oval looked weird).
let mouthSchedule = null, mouthT0 = 0;
function buildMouthSchedule(text) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const out = []; let t = 0.15;
  for (const w of words) {
    const dur = 0.12 + Math.min(0.22, w.length * 0.018);
    out.push({ start: t, end: t + dur });
    t += dur + 0.07;
  }
  return out;
}
function animateRipple() {
  const wrap = document.getElementById('rippleImgWrap');
  const mouth = document.getElementById('rippleMouth');
  if (wrap) {
    rippleT += 0.016;
    const speed = rippleState === 'thinking' ? 1.6 : rippleState === 'searching' ? 1.8 : rippleState === 'sleeping' ? 0.3 : 1;
    const t = rippleT * speed;
    let dx = Math.sin(t * 0.9) * 3, dy = Math.sin(t * 1.3) * 3 - 1;
    let rot = Math.sin(t * 0.7) * 1.5;
    let sx = 1 + Math.sin(t * 1.1) * 0.02, sy = 1 + Math.cos(t * 0.9) * 0.025;
    if (rippleState === 'speaking') {
      // Talking: the MOUTH does the talking — small and natural, one soft
      // open per word from the schedule, closed in the pauses. The body
      // only bobs very gently. Still inside this one animator: nothing
      // else may write the wrap transform, or the avatar seizes again.
      const tt = rippleT * 6;
      dy += Math.sin(tt * 0.9) * 1;
      rot = Math.sin(tt * 0.4) * 0.8;
      let open = 0.1;
      if (mouthSchedule) {
        const now = (Date.now() - mouthT0) / 1000;
        for (const w of mouthSchedule) {
          if (now >= w.start && now <= w.end) { const p = (now - w.start) / (w.end - w.start); open = 0.1 + 0.7 * Math.sin(Math.PI * p); break; }
        }
      }
      if (mouth) { mouth.style.opacity = '1'; mouth.style.transform = `scale(${(0.92 + open * 0.12).toFixed(2)}, ${(0.3 + open * 0.55).toFixed(2)})`; }
    } else if (mouth) { mouth.style.opacity = '0'; }
    wrap.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) rotate(${rot.toFixed(1)}deg) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;
  }
  requestAnimationFrame(animateRipple);
}
requestAnimationFrame(animateRipple);
function applyAvatar() {
  const a = currentAvatar();
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.setAttribute('stop-color', v); };
  set('gradStop1', a.c1); set('gradStop2', a.c2); set('gradStop3', a.c3);
  const rip = $('#ripple'); if (rip) { rip.style.width = a.size + 'px'; rip.style.height = a.size + 'px'; rip.style.setProperty('--av-speed', a.speed); rip.dataset.eyes = a.eyes; }
  const acc = $('#avatarAcc'); if (acc) acc.textContent = ACCESSORIES[a.accessory] || '';
  const nm = $('#avatarName'); if (nm) nm.textContent = a.name;
  if (window.ripple3D) window.ripple3D.setColor(a.c2);
}
// ---------- Real 3D Ripple (Three.js): glossy water droplet, wobbles like water,
// spins when thinking, droops when sleeping. Falls back to the 2D SVG if WebGL/CDN fails.
function initRipple3D() {
  try {
    if (typeof THREE === 'undefined') return false;
    const canvas = document.getElementById('rippleCanvas'); if (!canvas) return false;
    const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100); camera.position.set(0, 0, 5.2);
    scene.add(new THREE.AmbientLight(0xffffff, 0.75));
    const key = new THREE.DirectionalLight(0xffffff, 1.1); key.position.set(2, 3, 4); scene.add(key);
    const rim = new THREE.DirectionalLight(0x2dd4bf, 0.9); rim.position.set(-3, 1, -2); scene.add(rim);
    // Teardrop via lathe
    const pts = [];
    for (let i = 0; i <= 24; i++) { const t = i / 24; const a = Math.PI * t; const r = Math.sin(a) * (1 - t * 0.55) * 1.05; pts.push(new THREE.Vector2(Math.max(r, 0.001), 1.55 - t * 2.6)); }
    const geo = new THREE.LatheGeometry(pts, 48);
    const mat = new THREE.MeshPhysicalMaterial({ color: 0x14b8a6, roughness: 0.12, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.1, transmission: 0.25, transparent: true, opacity: 0.96 });
    const drop = new THREE.Mesh(geo, mat); scene.add(drop);
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x042f3a });
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 16), eyeMat); eyeL.position.set(-0.38, 0.25, 0.92); scene.add(eyeL);
    const eyeR = eyeL.clone(); eyeR.position.x = 0.38; scene.add(eyeR);
    const smile = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.05, 8, 24, Math.PI), new THREE.MeshBasicMaterial({ color: 0x042f3a }));
    smile.position.set(0, 0.05, 0.92); smile.rotation.z = Math.PI; scene.add(smile);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.04, 8, 64), new THREE.MeshBasicMaterial({ color: 0x2dd4bf, transparent: true, opacity: 0 }));
    ring.rotation.x = Math.PI / 2.4; scene.add(ring);
    // Bubbles inside
    const bubbles = [];
    for (let i = 0; i < 6; i++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.07 + Math.random() * 0.05, 10, 10), new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.75 })); b.position.set((Math.random() - 0.5) * 0.9, -0.8 + Math.random() * 1.4, 0.5); b.userData.speed = 0.3 + Math.random() * 0.4; scene.add(b); bubbles.push(b); }
    const group = new THREE.Group(); group.add(drop); group.add(eyeL); group.add(eyeR); group.add(smile); scene.add(group);
    // Note: eyes/smile/ring were added to scene, not group — move them into group for wobble
    scene.remove(eyeL); scene.remove(eyeR); scene.remove(smile); group.add(eyeL); group.add(eyeR); group.add(smile);
    let t = 0;
    window.ripple3D = {
      setColor(hex) { try { mat.color.set(hex); } catch {} },
      state: 'idle',
    };
    const clock = () => {
      t += 0.016;
      const s = window.ripple3D.state || rippleState || 'idle';
      const speed = s === 'thinking' ? 2.2 : s === 'searching' ? 2.8 : s === 'sleeping' ? 0.35 : 1;
      group.rotation.y += 0.008 * speed;
      group.rotation.z = Math.sin(t * 0.7) * 0.04;
      const wob = 1 + Math.sin(t * 2.2 * speed) * 0.035;
      group.scale.set(wob, s === 'sleeping' ? 0.88 : 1 + Math.sin(t * 1.8 * speed) * 0.04, wob);
      eyeL.scale.y = eyeR.scale.y = s === 'sleeping' ? 0.12 : 1;
      ring.material.opacity = (s === 'thinking' || s === 'searching') ? 0.85 : 0;
      ring.rotation.z += 0.03 * speed;
      key.intensity = s === 'sleeping' ? 0.45 : 1.1;
      bubbles.forEach(b => { b.position.y += 0.008 * b.userData.speed * speed; if (b.position.y > 0.9) b.position.y = -0.9; });
      renderer.render(scene, camera);
      requestAnimationFrame(clock);
    };
    document.getElementById('ripple').classList.add('has-3d');
    clock();
    return true;
  } catch { return false; }
}
function renderAvatar(v) {
  const a = currentAvatar();
  v.innerHTML = `<div class="panel"><h2>Avatar &amp; Voice</h2>
    <p class="muted">Pick an avatar, make it yours, and pick a voice that reads replies out loud. Saved on this device.</p>
    <h3>Choose an avatar</h3><div class="row" id="avGrid"></div>
    <h3>Customize <span id="avatarName">${esc(a.name)}</span></h3>
    <label>Avatar name</label><input id="avName" value="${esc(a.name)}" maxlength="24">
    <div class="row"><label>Colour 1 <input type="color" id="avC1" value="${esc(a.c1)}"></label><label>Colour 2 <input type="color" id="avC2" value="${esc(a.c2)}"></label><label>Colour 3 <input type="color" id="avC3" value="${esc(a.c3)}"></label></div>
    <div class="row"><label>Eyes <select id="avEyes"><option value="calm">Calm</option><option value="happy">Happy</option><option value="sleepy">Sleepy</option></select></label>
    <label>Accessory <select id="avAcc">${Object.keys(ACCESSORIES).map(k => `<option value="${k}">${k === 'none' ? 'None' : ACCESSORIES[k] + ' ' + k}</option>`).join('')}</select></label>
    <label>Size <input type="range" id="avSize" min="56" max="120" value="${a.size}"></label>
    <label>Animation speed <input type="range" id="avSpeed" min="0.5" max="2" step="0.25" value="${a.speed}"></label></div>
    <div class="row"><button id="avSave">Save my avatar</button><button id="avReset" class="ghost">Reset to Ripple</button></div>
    <p class="muted" id="avMsg"></p>
    <h3>Ripple mode</h3>
    <p class="muted">Personality = deep conversation, Ripple talks like a friend. Robot = quick, short, low-token answers. Works in chat and on voice calls, saved on this device.</p>
    <div class="row"><button id="avModePersonality" class="${getMode() === 'personality' ? '' : 'ghost'}">💧 Personality</button><button id="avModeRobot" class="${getMode() === 'robot' ? '' : 'ghost'}">🤖 Robot</button></div>
    <h3>Voice</h3>
    <div class="row"><label>Voice engine <select id="voiceEngine"><option value="ripple">Ripple voice — cute &amp; bubbly, matches the droplet</option><option value="realistic">Realistic human voice (online, free)</option><option value="device">Device voice</option></select></label><label>Voice <select id="voiceSel"></select></label><label>Speed <input type="range" id="voiceRate" min="0.7" max="1.4" step="0.1" value="1"></label><label>Pitch <input type="range" id="voicePitch" min="0.7" max="1.3" step="0.1" value="1"></label></div>
    <div class="row"><button id="voiceTest">Hear my voice</button><label><input type="checkbox" id="voiceAuto" style="width:auto"> Read replies out loud automatically</label></div>
    <p class="muted" id="voiceStatus"></p>
    <p class="muted">Ripple voice is a cute, bubbly character voice — a natural voice played higher and faster, like the water droplet himself. Not a robot, not a grown-up human voice. Realistic is a natural human voice, Device is your phone's own voice. Tap the speaker button on any reply to hear just that one.</p></div>`;
  const grid = $('#avGrid');
  AVATARS.forEach(p => {
    const b = document.createElement('button'); b.className = 'ghost'; b.style.background = `linear-gradient(135deg, ${p.c1}, ${p.c2}, ${p.c3})`; b.style.color = '#fff'; b.textContent = p.name + (p.id === a.preset ? ' ✓' : '');
    b.onclick = () => { const s = loadAvatar(); saveAvatar({ ...s, preset: p.id, c1: p.c1, c2: p.c2, c3: p.c3, name: p.name }); applyAvatar(); renderAvatar(v); };
    grid.appendChild(b);
  });
  $('#avEyes').value = a.eyes; $('#avAcc').value = a.accessory;
  $('#avSave').onclick = () => { saveAvatar({ ...loadAvatar(), preset: a.preset, name: $('#avName').value.trim() || 'Ripple', c1: $('#avC1').value, c2: $('#avC2').value, c3: $('#avC3').value, eyes: $('#avEyes').value, accessory: $('#avAcc').value, size: Number($('#avSize').value), speed: Number($('#avSpeed').value) }); applyAvatar(); $('#avMsg').textContent = 'Saved — that is your avatar now.'; };
  $('#avReset').onclick = () => { localStorage.removeItem('dc_avatar'); applyAvatar(); renderAvatar(v); };
  $('#avModePersonality').onclick = () => { setMode('personality'); renderAvatar(v); };
  $('#avModeRobot').onclick = () => { setMode('robot'); renderAvatar(v); };
  // Voice
  const eng = $('#voiceEngine'); eng.value = localStorage.getItem('dc_voice_engine') || 'ripple';
  eng.onchange = () => localStorage.setItem('dc_voice_engine', eng.value);
  const sel = $('#voiceSel');
  const score = (vo) => (/google us english|natural|neural|aria|jenny|guy|samantha/i.test(vo.name) ? 0 : 1) + (/en-US/i.test(vo.lang) ? 0 : 2);
  const fillVoices = () => { if (!('speechSynthesis' in window)) { sel.innerHTML = '<option value="">No voices on this device</option>'; return; } const vs = speechSynthesis.getVoices().slice().sort((a, b) => score(a) - score(b)); sel.innerHTML = vs.map((vo, i) => `<option value="${speechSynthesis.getVoices().indexOf(vo)}">${esc(vo.name)} (${esc(vo.lang)})</option>`).join('') || '<option value="">No voices on this device</option>'; const saved = localStorage.getItem('dc_voice'); if (saved !== null && speechSynthesis.getVoices()[Number(saved)]) sel.value = saved; else if (vs[0]) sel.value = speechSynthesis.getVoices().indexOf(vs[0]); };
  fillVoices(); if ('speechSynthesis' in window) speechSynthesis.onvoiceschanged = fillVoices;
  sel.onchange = () => localStorage.setItem('dc_voice', sel.value);
  $('#voiceRate').onchange = (e) => localStorage.setItem('dc_voice_rate', e.target.value);
  $('#voicePitch').onchange = (e) => localStorage.setItem('dc_voice_pitch', e.target.value);
  const savedRate = localStorage.getItem('dc_voice_rate'); if (savedRate) $('#voiceRate').value = savedRate;
  const savedPitch = localStorage.getItem('dc_voice_pitch'); if (savedPitch) $('#voicePitch').value = savedPitch;
  $('#voiceAuto').checked = localStorage.getItem('dc_voice_auto') === '1';
  $('#voiceAuto').onchange = (e) => localStorage.setItem('dc_voice_auto', e.target.checked ? '1' : '0');
  $('#voiceTest').onclick = () => { const b = $('#voiceTest'); b.textContent = '🔊 Playing…'; setVoiceStatus('Playing…'); const t0 = Date.now(); let done = false; const restore = () => { if (done) return; const left = 3000 - (Date.now() - t0); if (left > 0) { setTimeout(restore, left); return; } done = true; b.textContent = 'Hear my voice'; }; speakText('Hi hi! I\'m ' + currentAvatar().name + '! I\'m your little water droplet friend! What shall we do today?', () => { restore(); setVoiceStatus(''); }); setTimeout(restore, 12000); };
}
let realisticAudio = null;
function stopRealistic() { if (realisticAudio) { try { realisticAudio.pause(); } catch {} realisticAudio = null; } }
async function playRealistic(text, onend, cute) {
  // Natural human-like voice via Google's free TTS, chunked so long replies play in full.
  const clean = String(text || '').replace(/[*#`_>]/g, '').replace(/https?:\/\/\S+/g, '').trim();
  if (!clean) { if (onend) onend(); return; }
  const chunks = [];
  let rest = clean.slice(0, 1200);
  while (rest) { let cut = rest.slice(0, 180); const last = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf(', '), cut.lastIndexOf(' ')); if (rest.length > 180 && last > 60) cut = cut.slice(0, last + 1); chunks.push(cut.trim()); rest = rest.slice(cut.length).trim(); }
  for (const c of chunks) {
    try {
      const url = 'https://translate.google.com/translate_tts?ie=UTF-8&tl=en-US&client=tw-ob&q=' + encodeURIComponent(c);
      const ok = await new Promise(res => { const a = new Audio(url); realisticAudio = a; if (cute) a.playbackRate = 1.25; a.onended = () => res(true); a.onerror = () => res(false); a.play().catch(() => res(false)); });
      if (!ok) throw new Error('tts failed');
    } catch { // fall back to the device voice for the rest
      if (!('speechSynthesis' in window) || !speechSynthesis.getVoices().length) { setVoiceStatus('Voice could not play in this browser — try Chrome on Android.'); if (onend) onend(); return; }
      const u = new SpeechSynthesisUtterance(chunks.slice(chunks.indexOf(c)).join(' ').slice(0, 1000));
      const vs = speechSynthesis.getVoices();
      if (cute) {
        const cv = vs.find(v => /samantha|zira|aria|jenny|google us english|google uk english female/i.test(v.name)) || vs.find(v => /female|google/i.test(v.name)) || vs[0];
        if (cv) u.voice = cv;
        u.pitch = 1.45; u.rate = 1.2;
      } else {
        const idx = Number(localStorage.getItem('dc_voice') || 0);
        if (vs[idx]) u.voice = vs[idx]; u.rate = Number(localStorage.getItem('dc_voice_rate') || 1); u.pitch = Number(localStorage.getItem('dc_voice_pitch') || 1);
      }
      u.onend = onend; speechSynthesis.speak(u); return;
    }
  }
  if (onend) onend();
}
function setVoiceStatus(msg) { const el = document.getElementById('voiceStatus'); if (el) el.textContent = msg; }
let speakToken = 0;
// Strip everything that is not the words themselves before Ripple speaks:
// markdown, links, URLs, code fences, dashes, emoji and stray symbols.
// The speech engine used to read those out loud ("dash", "asterisk"…).
function cleanForSpeech(text) {
  let t = String(text || '');
  t = t.replace(/```[a-z]*\n?/gi, ' ');
  t = t.replace(/`+/g, ' ');
  t = t.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');
  t = t.replace(/!\[([^\]]*)\]/g, '$1');
  t = t.replace(/https?:\/\/\S+/g, ' ');
  t = t.replace(/[*_~#>|]+/g, ' ');
  t = t.replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}]/gu, ' ');
  t = t.replace(/[\u2014\u2013-]+/g, ' ');
  t = t.replace(/[^A-Za-z0-9\s.,?!:;'"()%$]/g, ' ');
  return t.replace(/\s+/g, ' ').trim();
}

function speakText(text, onend) {
  text = cleanForSpeech(text);
  if (!text) { if (onend) onend(); return; }
  stopRealistic();
  try { if ('speechSynthesis' in window) speechSynthesis.cancel(); } catch {}
  // The avatar visibly talks while it speaks: 'speaking' drives the talking
  // squash-and-stretch in the single avatar animator.
  const myToken = ++speakToken;
  let doneFired = false;
  const doneOnce = () => { if (doneFired) return; doneFired = true; mouthSchedule = null; if (myToken === speakToken && !callMode && rippleState === 'speaking') setRipple('idle'); if (onend) onend(); };
  mouthSchedule = buildMouthSchedule(text); mouthT0 = Date.now();
  setRipple('speaking');
  // Safety net: if the browser never reports the voice finished, stop the
  // talking animation once the reply should have finished playing.
  setTimeout(() => { if (myToken === speakToken && !callMode && rippleState === 'speaking') setRipple('idle'); }, Math.min(30000, Math.max(4000, text.length * 90)) + 1000);
  const engine = localStorage.getItem('dc_voice_engine') || 'ripple';
  if (engine === 'realistic') { playRealistic(text, doneOnce); return; }
  if (!('speechSynthesis' in window)) { alert('Voice is not available in this browser.'); doneOnce(); return; }
  const u = new SpeechSynthesisUtterance(text.slice(0, 1000));
  const vs = speechSynthesis.getVoices();
  if (!vs.length && engine !== 'realistic') {
    // This browser has no device voices at all (headless/test browsers): fall
    // back to the online voice so "Hear my voice" still plays real audio.
    setVoiceStatus('No device voices in this browser — playing the online voice instead.');
    playRealistic(text, doneOnce); return;
  }
  if (engine === 'ripple') {
    // Voice that matches the droplet's looks: cute, bubbly, high — and NOT
    // robotic. The phone's built-in voice sounded like a robot even pitched
    // up (Don, Dec 12), so Ripple now uses the natural online voice played
    // a little faster/higher: a cheerful little water character, not a
    // grown-up human voice, not Rumi's voice. Falls back to the device
    // voice (pitch 1.45) if the online voice can't play.
    playRealistic(text, doneOnce, true); return;
  } else {
    const idx = Number(localStorage.getItem('dc_voice') || 0);
    if (vs[idx]) u.voice = vs[idx];
    u.rate = Number(localStorage.getItem('dc_voice_rate') || 1); u.pitch = Number(localStorage.getItem('dc_voice_pitch') || 1);
  }
  u.onend = doneOnce; u.onerror = doneOnce;
  speechSynthesis.speak(u);
}

// ---------- Agent Workspace: personal-agent home (original Deep Current) ----------
// Honest storage labels: chats/memory/goals/reminders/saved links live on
// the server tied to this account (they follow a Google sign-in; a guest
// account lives in this browser's cookie). Avatar/mode/voice stay
// device-local. No background push notifications yet.
function dcLocal(key){ try{return JSON.parse(localStorage.getItem(key)||'[]')}catch{return[]} }
function dcSaveLocal(key,val){ localStorage.setItem(key,JSON.stringify(val.slice(0,50))) }
function dcSyncTag(a){ return a&&a.googleLinked?'<span class="tag tag-sync">☁ Account-synced</span>':'<span class="tag tag-local">This browser</span>'; }
function dcSyncLine(a){
  return a&&a.googleLinked
    ? '☁ <b>Account-synced:</b> your chats, memory notes, goals, reminders and saved links are saved to your Google-linked Deep Current account, so they are here when you sign in on another device. Avatar, voice and Personality/Robot mode stay on this device.'
    : '⚠ <b>This browser only right now:</b> your chats, memory notes, goals, reminders and saved links are saved to a guest account in this browser. Sign in with Google and they become account-synced, so you can pick them up on your phone or another computer.';
}
function dcDueLabel(due){
  if(!due) return '';
  const today=new Date(); today.setHours(0,0,0,0);
  const d=new Date(due+'T00:00:00'); const days=Math.round((d-today)/86400000);
  if(days<0) return '⚠ overdue by '+(-days)+' day'+(days===-1?'':'s');
  if(days===0) return 'due today'; if(days===1) return 'due tomorrow';
  return 'due in '+days+' days ('+due+')';
}
async function renderWorkspace(v){
  const a=state.account||{premium:false,usedToday:0,freePerDay:15};
  const left=Math.max(0,(a.freePerDay||15)-(a.usedToday||0));
  const al=allowanceOf(a);
  const pct=a.premium?Math.min(100,Math.round((al.usedThisWeek/al.weeklyCredits)*100)):Math.min(100,Math.round(((a.usedToday||0)/(a.freePerDay||15))*100));
  v.innerHTML=`<div class="panel workspace-hero"><h2>🌊 Agent Workspace</h2>
  <p>Your Deep Current home base: chats, memory, goals, reminders, saved links, tools and Ripple voice in one place. Models are honestly labeled GPT-OSS 120B / 20B presets — see <a href="/models">Models</a>. Personality mode is the default.</p>
  <div class="sync-banner">${dcSyncLine(a)} ${a.googleLinked?'':'<div class="row" style="margin-top:8px"><button id="wsSignin">Sign in with Google to sync</button></div>'}</div>
  <div class="row"><button id="wsChat">💬 Open chat</button><button class="ghost" id="wsCall">🎙️ Talk to Ripple</button><button class="ghost" id="wsGoals">🎯 Goals & tasks</button><button class="ghost" id="wsMemory">🧠 Memory notes</button><button class="ghost" data-ws-nav="avatar">💧 Avatar &amp; Voice</button><button class="ghost" data-ws-nav="account">👤 Account</button></div>
  <div class="usage-meter" role="progressbar" aria-label="${a.premium?'Premium weekly allowance used':'Daily free messages used'}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><div class="usage-fill" style="width:${pct}%"></div></div>
  <p class="muted">${a.premium?'<span class="tag">Premium active</span> <b>'+al.usedThisWeek.toLocaleString()+'/'+al.weeklyCredits.toLocaleString()+' credits this week</b> · '+al.remainingThisWeek.toLocaleString()+' left · resets Monday midnight Eastern'+(al.resetsOn?' ('+al.resetsOn+')':'')+'. First '+al.fullModelCredits.toLocaleString()+' credits run on any preset, then Fast GPT-OSS 20B. 1 credit = 1 chat message or 1 agent run.':'Free: '+a.usedToday+'/'+a.freePerDay+' messages today · <b>'+left+' left</b> · Premium $4.99/mo or $49.99/yr: 1,500 credits/week, no daily cap.'}</p>
  ${(!a.premium&&left<=3)?'<div class="sync-banner">⏳ <b>Almost out for today:</b> '+left+' free message'+(left===1?'':'s')+' left. Premium ($4.99/mo, $49.99/yr) gives 1,500 work credits a week with no daily cap, so Ripple does not stop mid-plan. <div class="row" style="margin-top:8px"><button data-ws-nav="upgrade">Upgrade — $4.99/mo</button></div></div>':''}
  <h3>☀️ Today</h3><div id="wsToday"><p class="muted">Loading your briefing…</p></div>
  <div class="row"><button class="ghost" id="wsPlanDay">🗓️ Ask Ripple to plan my day</button><button class="ghost" id="wsExport">⬇ Export my workspace data</button></div>
  <p class="muted" id="wsExportMsg">Export downloads a JSON file of your chats list, memory, goals, reminders and saved links — your data, take it anywhere.</p>
  <h3>⚡ Quick capture</h3>
  <div class="row qc-row"><select id="wsQcType" style="width:auto" aria-label="Capture type"><option value="goal">🎯 Task / goal</option><option value="memory">🧠 Memory note</option><option value="reminder">⏰ Reminder</option></select><input id="wsQcText" placeholder="Type it, Ripple keeps it…" aria-label="Quick capture text"><button id="wsQcAdd">Save</button></div>
  <p class="muted" id="wsQcMsg">Everything here saves to your ${a.googleLinked?'account (synced across devices)':'guest account in this browser — sign in with Google to sync it'}.</p></div>
  <div class="workspace-grid">
    <section class="panel ws-card"><h3>💬 Chats ${dcSyncTag(a)}</h3><div id="wsChats"><p class="muted">Loading…</p></div><button class="ghost" data-ws-nav="chat">Continue chatting</button></section>
    <section class="panel ws-card"><h3>🧠 Memory notes ${dcSyncTag(a)}</h3><div id="wsMem"><p class="muted">Loading…</p></div><button class="ghost" data-ws-nav="memory">Review memory</button></section>
    <section class="panel ws-card"><h3>🎯 Goals & tasks ${dcSyncTag(a)}</h3><div id="wsGoal"><p class="muted">Loading…</p></div><button class="ghost" data-ws-nav="goals">Open goals</button></section>
    <section class="panel ws-card"><h3>🔌 Tools & integrations</h3><div id="wsTools"><p class="muted">Loading…</p></div><button class="ghost" data-ws-nav="integrations">Manage tools</button></section>
    <section class="panel ws-card"><h3>⏰ Reminders ${dcSyncTag(a)}</h3><div id="wsRemList"></div><div class="row"><input id="wsRemText" placeholder="Remind me to…"><input id="wsRemWhen" type="datetime-local" style="width:auto" aria-label="Reminder time"></div><div class="row" style="margin-top:6px"><button class="ghost" data-rem-quick="hour">In 1 hour</button><button class="ghost" data-rem-quick="tomorrow">Tomorrow 9am</button><button id="wsRemAdd">Add reminder</button></div><p class="muted">Saved to your account${a.googleLinked?' and synced across devices':''}. No background push notification yet — overdue ones are flagged here and in Today, and Ripple can see them in chat when planning with you.</p></section>
    <section class="panel ws-card"><h3>🔗 Files & links ${dcSyncTag(a)}</h3><div id="wsLinkList"></div><div class="row"><input id="wsLinkTitle" placeholder="Title (optional)"><input id="wsLinkUrl" placeholder="https://…"></div><div class="row" style="margin-top:6px"><button id="wsLinkAdd">Save link</button></div><p class="muted">Saved links live on your account${a.googleLinked?' and sync across devices':''}. Google Drive files are in Integrations when Google is connected — those come from your Google account. File uploads are not built yet.</p></section>
    <section class="panel ws-card"><h3>⭐ Premium</h3>${a.premium?'<p class="muted">Premium is active: <b>'+al.usedThisWeek.toLocaleString()+'/'+al.weeklyCredits.toLocaleString()+' credits used this week</b>, '+al.remainingThisWeek.toLocaleString()+' left, resets Monday midnight Eastern.</p>':'<ul class="ws-list"><li>Free: 15 messages/day, all five GPT-OSS presets, memory, goals, Google tools</li><li>Premium: same everything, <b>1,500 work credits/week, no daily cap</b> (first 1,000 on any preset, then Fast; resets Monday midnight Eastern)</li><li>$4.99/month, or $49.99/year — yearly saves $9.89 vs paying monthly for a year</li><li>'+left+' free message'+(left===1?'':'s')+' left today</li></ul>'}<div class="row"><button data-ws-nav="upgrade">${a.premium?'View Premium':'Upgrade — $4.99/mo'}</button><button class="ghost" data-share="1">🔗 Invite a friend</button></div><p class="muted">Friends get 15 free messages a day. If they buy Premium through your link, you earn 20% (paid manually, $20 minimum).</p></section>
    <section class="panel ws-card"><h3>🗺️ Agent roadmap — honest status</h3><ul class="ws-list"><li>✅ Chat, memory, goals, follow-ups, Today briefing</li><li>✅ Account-synced reminders & saved links (Ripple sees them in chat)</li><li>✅ Gmail / Calendar / Drive when you connect Google</li><li>✅ Ripple voice call & dictation (device mic), data export</li><li>🛠️ Next: file uploads, scheduled agent jobs, push notifications</li><li>🚫 Not yet: controlling your browser, phone or computer</li></ul><p class="muted">Deep Current will never claim a tool works until it actually does.</p></section>
  </div>`;
  v.querySelectorAll('[data-ws-nav]').forEach(b=>b.onclick=()=>showView(b.dataset.wsNav));
  $('#wsChat').onclick=()=>showView('chat'); $('#wsGoals').onclick=()=>showView('goals'); $('#wsMemory').onclick=()=>showView('memory');
  $('#wsCall').onclick=()=>{showView('chat'); const b=$('#callBtn'); if(b)b.click();};
  const wsSi=$('#wsSignin'); if(wsSi) wsSi.onclick=signInGoogle;
  // One-time migration: reminders/links saved on this device by the older
  // workspace move onto the account, then the device copies are cleared.
  const migrateLocal=async()=>{
    if(localStorage.getItem('dc_ws_migrated')==='1') return;
    const rems=dcLocal('dc_reminders'), links=dcLocal('dc_links');
    try{
      for(const r of rems) if(r&&r.text) await api('/api/reminders',{method:'POST',body:JSON.stringify({text:r.text,remind_at:r.when||null})});
      for(const l of links) if(l&&l.url) await api('/api/links',{method:'POST',body:JSON.stringify({title:l.title||'',url:l.url})});
      localStorage.removeItem('dc_reminders'); localStorage.removeItem('dc_links');
      localStorage.setItem('dc_ws_migrated','1');
      if(rems.length||links.length){ const m=$('#wsQcMsg'); if(m)m.textContent='☁ Moved '+(rems.length+links.length)+' item(s) from this device onto your account — they sync now.'; }
    }catch{ /* keep device copies; retry next visit */ }
  };
  const qcSave=async()=>{
    const t=$('#wsQcText').value.trim(); const kind=$('#wsQcType').value; const msg=$('#wsQcMsg');
    if(!t){msg.textContent='Type something first, then tap Save.'; return;}
    try{
      if(kind==='goal'){ await api('/api/goals',{method:'POST',body:JSON.stringify({title:t,type:'goal'})}); msg.textContent='🎯 Saved as a task — see Goals & tasks.'; }
      else if(kind==='memory'){ await api('/api/memory',{method:'POST',body:JSON.stringify({fact:t})}); msg.textContent='🧠 Saved to memory — Ripple can use it in chat.'; }
      else { await api('/api/reminders',{method:'POST',body:JSON.stringify({text:t})}); msg.textContent='⏰ Reminder saved to your account (add a time in the Reminders card).'; drawRem(); }
      $('#wsQcText').value='';
    }catch(e){ msg.textContent='Could not save: '+(e.message||'try again in a moment.'); }
  };
  $('#wsQcAdd').onclick=qcSave;
  $('#wsQcText').addEventListener('keydown',e=>{if(e.key==='Enter')qcSave();});
  const remWhenLabel=(r)=>{
    if(!r.remind_at) return 'no time set';
    const d=new Date(r.remind_at); const now=new Date();
    const sameDay=d.toDateString()===now.toDateString();
    const base=sameDay?('today '+d.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})):d.toLocaleString([],{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
    return (d<now?'⚠ overdue · ':'')+base;
  };
  const drawRem=async()=>{
    const box=$('#wsRemList'); if(!box)return;
    try{
      const {reminders}=await api('/api/reminders');
      const items=(reminders||[]).filter(r=>!r.done);
      box.innerHTML=items.length?items.map(r=>`<div class="row ws-item"><span>${esc(r.text)}<br><span class="muted">${esc(remWhenLabel(r))}</span></span><span class="row"><button class="ghost" data-rem-snooze="${esc(r.id)}" data-rem-when="${esc(r.remind_at||'')}" title="Push to tomorrow">+1 day</button><button class="ghost" data-rem-del="${esc(r.id)}">Done</button></span></div>`).join(''):'<p class="muted">No reminders yet — add one below, or use Quick capture.</p>';
      v.querySelectorAll('[data-rem-del]').forEach(b=>b.onclick=async()=>{await api('/api/reminders/'+b.dataset.remDel,{method:'PATCH',body:JSON.stringify({done:true})});drawRem();drawToday();});
      v.querySelectorAll('[data-rem-snooze]').forEach(b=>b.onclick=async()=>{const d=b.dataset.remWhen?new Date(b.dataset.remWhen):new Date();d.setDate(d.getDate()+1);await api('/api/reminders/'+b.dataset.remSnooze,{method:'PATCH',body:JSON.stringify({remind_at:d.toISOString()})});drawRem();drawToday();});
    }catch{ box.innerHTML='<p class="muted">Reminders unavailable right now.</p>'; }
  };
  const drawLinks=async()=>{
    const box=$('#wsLinkList'); if(!box)return;
    try{
      const {links}=await api('/api/links');
      const items=links||[];
      box.innerHTML=items.length?items.map(r=>{let host='';try{host=new URL(r.url).hostname;}catch{}return `<div class="row ws-item"><span><a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.title||host||r.url)}</a>${host&&r.title?'<br><span class="muted">'+esc(host)+'</span>':''}</span><button class="ghost" data-link-del="${esc(r.id)}">Remove</button></div>`;}).join(''):'<p class="muted">No saved links yet.</p>';
      v.querySelectorAll('[data-link-del]').forEach(b=>b.onclick=async()=>{await api('/api/links/'+b.dataset.linkDel,{method:'DELETE'});drawLinks();});
    }catch{ box.innerHTML='<p class="muted">Saved links unavailable right now.</p>'; }
  };
  const drawToday=async()=>{
    const box=$('#wsToday'); if(!box)return null;
    try{
      const w=await api('/api/workspace'); const c=w.counts||{};
      const bits=[];
      if(c.goalsOverdue) bits.push('⚠ '+c.goalsOverdue+' overdue goal'+(c.goalsOverdue===1?'':'s'));
      if(c.goalsDueSoon) bits.push('📅 '+c.goalsDueSoon+' due within 3 days');
      if(c.remindersOverdue) bits.push('⏰ '+c.remindersOverdue+' overdue reminder'+(c.remindersOverdue===1?'':'s'));
      if(!bits.length) bits.push(c.goalsOpen||c.remindersOpen?'✅ Nothing overdue — you are on top of it.':'🌱 Nothing scheduled yet — quick-capture your first task or reminder below.');
      const next=[...(w.nextReminders||[]).map(r=>'⏰ '+r.text+' ('+remWhenLabel(r)+')'),...(w.nextGoals||[]).map(g=>'🎯 '+g.title+(g.due_date?' — '+dcDueLabel(g.due_date):''))].slice(0,4);
      box.innerHTML='<p>'+bits.map(esc).join(' · ')+'</p>'+(next.length?'<ul class="ws-list">'+next.map(n=>'<li>'+esc(n)+'</li>').join('')+'</ul>':'')+'<p class="muted">'+c.chats+' chats · '+c.memories+' memory notes · '+c.goalsOpen+' open goals · '+c.remindersOpen+' reminders · '+c.links+' saved links</p>';
      return w;
    }catch{ box.innerHTML='<p class="muted">Briefing unavailable right now.</p>'; return null; }
  };
  await migrateLocal();
  drawRem(); drawLinks(); drawToday();
  const addRem=async()=>{const t=$('#wsRemText').value.trim(); if(!t){$('#wsRemText').focus();return;} try{await api('/api/reminders',{method:'POST',body:JSON.stringify({text:t,remind_at:$('#wsRemWhen').value?new Date($('#wsRemWhen').value).toISOString():null})});}catch(e){alert(e.message||'Could not save reminder.');return;} $('#wsRemText').value=''; $('#wsRemWhen').value=''; drawRem(); drawToday();};
  $('#wsRemAdd').onclick=addRem;
  $('#wsRemText').addEventListener('keydown',e=>{if(e.key==='Enter')addRem();});
  v.querySelectorAll('[data-rem-quick]').forEach(b=>b.onclick=()=>{
    const d=new Date();
    if(b.dataset.remQuick==='hour') d.setHours(d.getHours()+1);
    else { d.setDate(d.getDate()+1); d.setHours(9,0,0,0); }
    const pad=n=>String(n).padStart(2,'0');
    $('#wsRemWhen').value=d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+'T'+pad(d.getHours())+':'+pad(d.getMinutes());
    $('#wsRemText').focus();
  });
  const addLink=async()=>{const u=$('#wsLinkUrl').value.trim(); if(!u){$('#wsLinkUrl').focus();return;} try{await api('/api/links',{method:'POST',body:JSON.stringify({title:$('#wsLinkTitle').value.trim(),url:u})});}catch(e){alert(e.message||'Could not save link.');return;} $('#wsLinkTitle').value=''; $('#wsLinkUrl').value=''; drawLinks(); drawToday();};
  $('#wsLinkAdd').onclick=addLink;
  $('#wsLinkUrl').addEventListener('keydown',e=>{if(e.key==='Enter')addLink();});
  const planBtn=$('#wsPlanDay');
  if(planBtn) planBtn.onclick=async()=>{
    const w=await drawToday();
    const items=[];
    if(w){ for(const r of (w.nextReminders||[])) items.push('reminder: '+r.text+(r.remind_at?' at '+new Date(r.remind_at).toLocaleString():''));
           for(const g of (w.nextGoals||[])) items.push('goal: '+g.title+(g.due_date?' due '+g.due_date:'')); }
    showView('chat');
    const inp=$('#input');
    if(inp){ inp.value=items.length?('Plan my day around these from my workspace: '+items.join('; ')+'. Give me a simple order to do them in.'):'Help me plan my day. Ask me what I have on, then give me a simple order to do things in.'; syncComposer(); inp.focus(); }
  };
  const expBtn=$('#wsExport');
  if(expBtn) expBtn.onclick=async()=>{
    const msg=$('#wsExportMsg');
    try{
      const data=await api('/api/workspace/export');
      const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
      const url=URL.createObjectURL(blob); const aEl=document.createElement('a');
      aEl.href=url; aEl.download='deep-current-workspace.json'; document.body.appendChild(aEl); aEl.click(); aEl.remove();
      setTimeout(()=>URL.revokeObjectURL(url),4000);
      if(msg)msg.textContent='⬇ Exported — check your downloads for deep-current-workspace.json.';
    }catch(e){ if(msg)msg.textContent='Export failed: '+(e.message||'try again in a moment.'); }
  };
  const setHtml=(id,h)=>{const e=$(id); if(e)e.innerHTML=h;};
  // Cards load in parallel (was 4 sequential round-trips on a cold server).
  await Promise.all([(async()=>{
  try{const r=await api('/api/conversations'); const cs=r.conversations||[];
    setHtml('#wsChats',cs.length?'<p class="muted">'+cs.length+' saved chat'+(cs.length===1?'':'s')+' — tap one to reopen:</p>'+cs.slice(0,3).map(c=>'<div class="row ws-item"><button class="ghost ws-chat-link" data-ws-conv="'+esc(c.id)+'">💬 '+esc(c.title||'Chat')+'</button></div>').join(''):'<p class="muted">No saved chats yet — start one.</p>');
    v.querySelectorAll('[data-ws-conv]').forEach(b=>b.onclick=async()=>{showView('chat'); await openConv(b.dataset.wsConv);});
  }catch{setHtml('#wsChats','<p class="muted">Chats unavailable right now.</p>');}
  })(),(async()=>{
  try{const r=await api('/api/memory'); const ms=r.memories||[];
    setHtml('#wsMem',ms.length?'<p class="muted">'+ms.length+' memory note'+(ms.length===1?'':'s')+' Ripple can use in chat. Latest:</p><ul class="ws-list">'+ms.slice(-2).reverse().map(m=>'<li>'+esc(m.fact)+'</li>').join('')+'</ul>':'<p class="muted">No memory notes yet — save a fact Ripple should remember.</p>');
  }catch{setHtml('#wsMem','<p class="muted">Memory unavailable right now.</p>');}
  })(),(async()=>{
  try{const r=await api('/api/goals'); const g=r.goals||[]; const open=g.filter(x=>x.status!=='done').sort((x,y)=>(x.due_date||'9999')<(y.due_date||'9999')?-1:1);
    setHtml('#wsGoal',g.length?'<p class="muted">'+open.length+' open of '+g.length+' goals/tasks.</p>'+(open.length?'<ul class="ws-list">'+open.slice(0,3).map(x=>'<li>'+esc(x.title)+(x.due_date?' — '+esc(dcDueLabel(x.due_date)):'')+'</li>').join('')+'</ul>':'<p class="muted">All done 🎉</p>'):'<p class="muted">No goals yet — add your first with Quick capture.</p>');
  }catch{setHtml('#wsGoal','<p class="muted">Goals unavailable right now.</p>');}
  })(),(async()=>{
  try{const r=await api('/api/integrations'); const i=r.integrations||{};
    const pill=(name,on)=>'<span class="tool-pill '+(on?'on':'off')+'">'+(on?'●':'○')+' '+name+(on?' connected':' not connected')+'</span>';
    const g=!!(i.google&&i.google.connected);
    setHtml('#wsTools','<div class="tool-pills">'+pill('Gmail',g)+pill('Calendar',g)+pill('Drive',g)+pill('Spotify',!!(i.spotify&&i.spotify.connected))+pill('Facebook',!!(i.facebook&&i.facebook.connected))+pill('Places/Maps',!!(i.places&&i.places.connected))+'</div><p class="muted">'+(g?'Google tools read only what you ask for; nothing is sent or created without your approval of the exact draft.':'Connect Google to let Ripple check Gmail, Calendar and Drive for you.')+'</p>');
  }catch{setHtml('#wsTools','<p class="muted">Tool status unavailable right now.</p>');}
  })()]);
}

async function renderGoals(v) {
  const a=state.account||{};
  const { goals } = await api('/api/goals');
  let filter='open';
  v.innerHTML = `<div class="panel"><h2>Goals &amp; follow-ups ${dcSyncTag(a)}</h2>
    <p class="muted">${a.googleLinked?'Saved to your Google-linked account — they follow your sign-in across devices.':'Saved to a guest account in this browser — sign in with Google to sync them across devices.'} Deep Current surfaces follow-up cards in chat when something is overdue, a bill is due within 3 days, or an application has waited 3+ days.</p>
    <div class="row"><input id="gTitle" placeholder="Title, e.g. RoMac application"><select id="gType" style="width:auto"><option value="goal">Goal</option><option value="job">Job application</option><option value="bill">Bill</option><option value="dispute">Dispute</option></select><input id="gDue" type="date" style="width:auto" aria-label="Due date"><button id="gAdd">Add</button></div>
    <div class="row" style="margin-top:6px"><input id="gNotes" placeholder="Notes (optional) — facts Ripple should keep with this"></div>
    <div class="row" style="margin-top:10px" role="group" aria-label="Filter goals">${['open','all','overdue','done'].map(f=>'<button class="ghost" data-gfilter="'+f+'">'+({open:'Open',all:'All',overdue:'⚠ Overdue',done:'Done'})[f]+'</button>').join('')}<span class="muted" id="gCount"></span></div></div>
    <div id="gList"></div>`;
  const draw=()=>{
    const today=new Date(); today.setHours(0,0,0,0);
    const isOverdue=g=>g.status!=='done'&&g.due_date&&new Date(g.due_date+'T00:00:00')<today;
    const sorted=[...goals].sort((x,y)=>((x.status==='done')-(y.status==='done'))||(((x.due_date||'9999')<(y.due_date||'9999'))?-1:1));
    const shown=sorted.filter(g=>filter==='all'||(filter==='open'&&g.status!=='done')||(filter==='done'&&g.status==='done')||(filter==='overdue'&&isOverdue(g)));
    $('#gCount').textContent=shown.length+' shown · '+goals.filter(g=>g.status!=='done').length+' open · '+goals.filter(isOverdue).length+' overdue';
    v.querySelectorAll('[data-gfilter]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.gfilter===filter)));
    const list=$('#gList'); list.innerHTML=shown.length?'':'<div class="panel"><p class="muted">'+(goals.length?'Nothing in this filter.':'No goals yet — add your first above. Try a goal, a job application, a bill or a dispute.')+'</p></div>';
    shown.forEach(g=>{
      const d=document.createElement('div'); d.className='panel';
      d.innerHTML=`<b>${esc(g.title)}</b> <span class="tag">${esc(g.type)}</span> <span class="muted">${esc(g.status)}${g.due_date?' · '+esc(dcDueLabel(g.due_date)):''}</span>
        ${g.notes?'<p class="muted">'+esc(g.notes)+'</p>':''}
        ${g.background_report?'<pre class="ws-pre">'+esc(g.background_report)+'</pre>':''}
        ${g.advocate_draft?'<pre class="ws-pre">'+esc(g.advocate_draft)+'</pre>':''}
        <div class="row"><button data-act="toggle">${g.status==='done'?'Reopen':'Mark done'}</button><button data-act="edit" class="ghost">Edit</button><button data-act="bg" class="ghost">Run background research</button><button data-act="adv" class="ghost">Draft complaint / appeal</button><button data-act="del" class="danger">Delete</button></div>
        <div class="g-edit" hidden><div class="row" style="margin-top:8px"><input data-e="title" value="${esc(g.title)}"><input data-e="due" type="date" style="width:auto" value="${esc(g.due_date||'')}"></div><div class="row" style="margin-top:6px"><input data-e="notes" placeholder="Notes" value="${esc(g.notes||'')}"><button data-act="save">Save</button></div></div>`;
      d.querySelector('[data-act="toggle"]').onclick=async()=>{await api('/api/goals/'+g.id,{method:'PATCH',body:JSON.stringify({status:g.status==='done'?'active':'done'})});renderGoals(v);};
      d.querySelector('[data-act="edit"]').onclick=()=>{const e=d.querySelector('.g-edit');e.hidden=!e.hidden;};
      d.querySelector('[data-act="save"]').onclick=async()=>{await api('/api/goals/'+g.id,{method:'PATCH',body:JSON.stringify({title:d.querySelector('[data-e="title"]').value.trim()||g.title,due_date:d.querySelector('[data-e="due"]').value||null,notes:d.querySelector('[data-e="notes"]').value})});renderGoals(v);};
      d.querySelector('[data-act="del"]').onclick=async()=>{if(confirm('Delete this item?')){await api('/api/goals/'+g.id,{method:'DELETE'});renderGoals(v);}};
      d.querySelector('[data-act="bg"]').onclick=async(e)=>{e.target.textContent='Working…';e.target.disabled=true;try{await api('/api/goals/'+g.id+'/run-background',{method:'POST',body:'{}'});}finally{renderGoals(v);}};
      d.querySelector('[data-act="adv"]').onclick=async()=>{const kind=prompt('Draft kind: complaint, refund, negotiation, or ban appeal?','complaint')||'complaint';await api('/api/goals/'+g.id+'/advocate',{method:'POST',body:JSON.stringify({kind})});renderGoals(v);};
      list.appendChild(d);
    });
  };
  v.querySelectorAll('[data-gfilter]').forEach(b=>b.onclick=()=>{filter=b.dataset.gfilter;draw();});
  const add=async()=>{const title=$('#gTitle').value.trim();if(!title){$('#gTitle').focus();return;}await api('/api/goals',{method:'POST',body:JSON.stringify({title,type:$('#gType').value,due_date:$('#gDue').value||null,notes:$('#gNotes').value.trim()})});renderGoals(v);};
  $('#gAdd').onclick=add;
  $('#gTitle').addEventListener('keydown',e=>{if(e.key==='Enter')add();});
  draw();
}
async function renderMemory(v) {
  const a=state.account||{};
  const { memories } = await api('/api/memory');
  v.innerHTML = `<div class="panel"><h2>Memory ${dcSyncTag(a)}</h2>
    <p class="muted">Facts you save here are included in chat context so Ripple remembers them. ${a.googleLinked?'Saved to your Google-linked account — they follow your sign-in across devices.':'Saved to a guest account in this browser — sign in with Google to sync them across devices.'} Only save what you are happy for Ripple to use; delete anything anytime.</p>
    <div class="row"><input id="mFact" placeholder="A fact to remember, e.g. My dog is called Milo"><button id="mAdd">Save memory</button></div>
    <div class="row" style="margin-top:8px">${['My name is…','I live in…','I am working on…','Remind me about…'].map(s=>'<button class="ghost" data-m-example="'+esc(s)+'">'+esc(s)+'</button>').join('')}</div>
    <div class="row" style="margin-top:10px"><input id="mSearch" placeholder="Search your memory notes…" aria-label="Search memory notes"><span class="muted" id="mCount"></span></div>
    <div id="mList"></div></div>`;
  const draw=()=>{
    const q=($('#mSearch').value||'').toLowerCase();
    const shown=memories.filter(m=>!q||m.fact.toLowerCase().includes(q));
    $('#mCount').textContent=memories.length+' note'+(memories.length===1?'':'s')+(q?' · '+shown.length+' matching':'');
    const list=$('#mList');
    list.innerHTML=shown.length?'':'<p class="muted" style="margin-top:10px">'+(memories.length?'No notes match that search.':'No memory notes yet — save your first fact above.')+'</p>';
    shown.forEach(m=>{
      const d=document.createElement('div'); d.className='row ws-item'; d.style.marginTop='8px';
      d.innerHTML='<span>'+esc(m.fact)+'</span><span class="row"><button class="ghost" data-m-edit>Edit</button><button class="ghost" data-m-del>Delete</button></span>';
      d.querySelector('[data-m-del]').onclick=async()=>{if(confirm('Delete this memory note?')){await api('/api/memory/'+m.id,{method:'DELETE'});renderMemory(v);}};
      d.querySelector('[data-m-edit]').onclick=()=>{
        d.innerHTML='<input data-m-input value="'+esc(m.fact)+'"><span class="row"><button data-m-save>Save</button><button class="ghost" data-m-cancel>Cancel</button></span>';
        const inp=d.querySelector('[data-m-input]'); inp.focus();
        const save=async()=>{const f=inp.value.trim();if(!f)return;await api('/api/memory/'+m.id,{method:'PATCH',body:JSON.stringify({fact:f})});renderMemory(v);};
        d.querySelector('[data-m-save]').onclick=save;
        inp.addEventListener('keydown',e=>{if(e.key==='Enter')save();});
        d.querySelector('[data-m-cancel]').onclick=()=>renderMemory(v);
      };
      list.appendChild(d);
    });
  };
  $('#mSearch').addEventListener('input',draw);
  v.querySelectorAll('[data-m-example]').forEach(b=>b.onclick=()=>{$('#mFact').value=b.dataset.mExample.replace('…',' ');$('#mFact').focus();});
  const add=async()=>{const f=$('#mFact').value.trim();if(!f){$('#mFact').focus();return;}await api('/api/memory',{method:'POST',body:JSON.stringify({fact:f})});renderMemory(v);};
  $('#mAdd').onclick=add;
  $('#mFact').addEventListener('keydown',e=>{if(e.key==='Enter')add();});
  draw();
}
async function renderIntegrations(v) {
  const { integrations } = await api('/api/integrations');
  const pill=on=>on?'<span class="tag tag-sync">● Connected</span>':'<span class="tag tag-local">○ Not connected</span>';
  const row=(name,st,what,action)=>`<div class="panel"><b>${name}</b> ${pill(!!st.connected)}<p class="muted">${what}${st.note?' '+esc(st.note):''}</p>${action||''}</div>`;
  const g=!!integrations.google.connected;
  v.innerHTML = `<div class="panel"><h2>Integrations</h2><p class="muted">Connections are honest: anything not signed in shows “Not connected”, and Deep Current never claims a tool works until it does. Reading is on your request; nothing is sent or created without you approving the exact draft in chat first.</p></div>`
    + row('Google — Gmail, Calendar, Drive',integrations.google,
        g?'Ripple can check your latest Gmail, your next 7 days of Calendar, and your Drive files when you ask. Drafts are shown to you first — sending or creating anything needs your approval of the exact draft.'
         :'One Google sign-in connects Gmail (read + send after your approval), Calendar (read + create after your approval) and Drive (read). It also makes your chats, memory and goals account-synced.',
        (g?'<div class="tool-pills"><span class="tool-pill on">● Gmail</span><span class="tool-pill on">● Calendar</span><span class="tool-pill on">● Drive</span></div>':'<button id="gSignin">Sign in with Google</button>'))
    + '<div id="gData"></div>'
    + row('Spotify',integrations.spotify,'Connect your Spotify account so Ripple can work with your music.',integrations.spotify.connected?'':'<button class="ghost" data-oauth="spotify">Connect Spotify</button>')
    + row('Facebook / Instagram / Messenger',integrations.facebook,'Connect Facebook for Page/profile features. Deep Current does not post anything without you.',integrations.facebook.connected?'':'<button class="ghost" data-oauth="facebook">Connect Facebook</button>')
    + row('Places / Maps',integrations.places,'Place lookups powered by a Google Places key the owner adds in Account settings — this is not a sign-in for you, and there is nothing for you to connect here.','')
    + row('Stripe (read-only balance)',integrations.stripe,'Owner-only, read-only balance check set up in Account settings. Your Premium payments are handled by Stripe checkout — Deep Current never sees your card number.','')
    + row('X',integrations.x,'','');
  const gBtn = $('#gSignin');
  if (gBtn) gBtn.onclick = signInGoogle;
  v.querySelectorAll('[data-oauth]').forEach(b => b.onclick = async () => {
    try { const { url } = await api('/api/auth/' + b.dataset.oauth + '/url'); location.href = url; }
    catch (e) { alert(e.message); }
  });
  if (integrations.google.connected) {
    const gd = $('#gData');
    gd.innerHTML = '<div class="panel"><h3>Your Google data</h3><p class="muted">Read-only lookups, only when you tap:</p><div class="row"><button class="ghost" id="gmailBtn">Gmail — latest 10</button><button class="ghost" id="calBtn">Calendar — next 7 days</button><button class="ghost" id="driveBtn">Drive files</button></div><pre id="gOut" class="ws-pre"></pre></div>';
    const show = (x) => { $('#gOut').textContent = JSON.stringify(x, null, 2); };
    const showErr = (e) => { $('#gOut').textContent = 'Could not load that: ' + (e && e.message ? e.message : e); };
    const load = async (path) => { $('#gOut').textContent = 'Loading…'; setRipple('searching'); try { show(await api(path)); setRipple('happy'); } catch (e) { showErr(e); setRipple('idle'); } };
    $('#gmailBtn').onclick = async () => load('/api/google/gmail');
    $('#calBtn').onclick = async () => load('/api/google/calendar');
    $('#driveBtn').onclick = async () => load('/api/google/drive');
  }
}
function renderUpgrade(v) {
  const a = state.account || { premium: false, usedToday: 0, freePerDay: 15 };
  if (state.platform === 'play') {
    // Play build: ONLY Google Play Billing, zero Stripe links / steering text.
    v.innerHTML = `<div class="panel"><h2>Deep Current Premium</h2>
      <p>Premium replaces the daily cap with a big weekly allowance: <b>1,500 work credits a week</b> — about 214 messages a day, every day, or a whole week of heavy work in a few big days. 1 credit = 1 chat message or 1 background-agent run. The first 1,000 credits run on any preset; the next 500 continue on Fast GPT-OSS 20B. Credits reset Monday midnight Eastern.</p>
      <ul class="ws-list"><li><b>Free:</b> 15 messages/day, all five honest GPT-OSS 120B/20B presets, memory, goals, Google tools, Ripple voice</li><li><b>Premium:</b> the same everything with <b>1,500 credits/week and no daily cap</b> — weeks of work, resetting every Monday</li><li>Yearly ($49.99) saves $9.89 compared with paying $4.99 monthly for a year. No countdowns, no fake scarcity — the price is the price.</li></ul>
      <div class="paywall">
        <div class="plan"><b>$4.99 / month</b><p class="muted">deep_current_premium_monthly — auto-renews monthly until cancelled.</p><button id="playMonthly">Subscribe — $4.99/mo</button></div>
        <div class="plan"><b>$49.99 / year</b><p class="muted">deep_current_premium_yearly — auto-renews yearly until cancelled.</p><button id="playYearly">Subscribe — $49.99/yr</button></div>
      </div>
      <p class="muted">Subscriptions are billed through Google Play. Cancel anytime in Google Play &gt; Payments &amp; subscriptions. If you cancel, Premium stays active until the end of the paid period. Refunds follow Google Play's refund policy. Prices may vary by country/tax.</p>
      <div class="row"><button class="ghost" id="restoreBtn">Restore Purchases</button></div>
      <p class="muted" id="playNote">${a.premium ? 'Premium is active on this account.' : 'Free plan: 15 messages/day.'}</p></div>`;
    const buy = async (sku) => {
      if (!window.digitalGoods) { $('#playNote').textContent = 'Google Play Billing is not available in this browser view. Open the app installed from Google Play to subscribe.'; return; }
      try {
        const svc = await window.digitalGoods.getDigitalGoodsService('https://play.google.com/billing');
        await svc.purchase({ sku });
        $('#playNote').textContent = 'Purchase started — Premium activates once Google Play confirms it.';
      } catch (e) { $('#playNote').textContent = 'Purchase could not be started: ' + e.message; }
    };
    $('#playMonthly').onclick = () => buy('deep_current_premium_monthly');
    $('#playYearly').onclick = () => buy('deep_current_premium_yearly');
    $('#restoreBtn').onclick = async () => {
      if (!window.digitalGoods) { $('#playNote').textContent = 'Restore is not available in this browser view. Open the app installed from Google Play.'; return; }
      try {
        const svc = await window.digitalGoods.getDigitalGoodsService('https://play.google.com/billing');
        const purchases = await svc.listPurchases();
        $('#playNote').textContent = purchases.length ? 'Found ' + purchases.length + ' purchase(s). Premium will be restored once verified.' : 'No previous purchases found on this Google Play account.';
      } catch (e) { $('#playNote').textContent = 'Restore failed: ' + e.message; }
    };
    return;
  }
  // Web: the four Stripe links, bound to this account via
  // client_reference_id so a payment can be matched back to the payer.
  const link = (u) => u + '?client_reference_id=' + encodeURIComponent(a.id || '') + (a.email ? '&prefilled_email=' + encodeURIComponent(a.email) : '');
  v.innerHTML = `<div class="panel"><h2>Deep Current Premium</h2>
    <p>Premium replaces the daily cap with a big weekly allowance: <b>1,500 work credits a week</b> — about 214 messages a day, every day, or a whole week of heavy work in a few big days. 1 credit = 1 chat message or 1 background-agent run. The first 1,000 credits run on any preset; the next 500 continue on Fast GPT-OSS 20B. Credits reset Monday midnight Eastern. ${a.premium ? '<span class="tag">Premium active</span> ' + premiumUsageText(a) + '.' : 'Free plan: 15 messages/day.'}</p>
    <ul class="ws-list"><li><b>Free:</b> 15 messages/day, all five honest GPT-OSS 120B/20B presets, memory, goals, Google tools, Ripple voice</li><li><b>Premium:</b> the same everything with <b>1,500 credits/week and no daily cap</b> — weeks of work, resetting every Monday</li><li>Yearly ($49.99) saves $9.89 compared with paying $4.99 monthly for a year. No countdowns, no fake scarcity — the price is the price.</li></ul>
    ${a.googleLinked ? '' : '<p class="muted"><b>Sign in with Google first</b> so Premium stays tied to your account (not just this browser), then pay below with the same email.</p><div class="row"><button id="upgradeSignin">Sign in with Google</button></div>' }
    <h3>Choose your current</h3>
    <p class="muted">Get even more weekly work credits to keep handing off everyday tasks, from sorting emails to running your business follow-ups. 1 credit = 1 chat message or 1 background-agent run. Credits reset Monday midnight Eastern.</p>
    <div class="paywall">
      <div class="plan"><b>Free</b><p class="muted">$0/month<br>15 messages/day<br>Standard speed<br>All five GPT-OSS presets</p></div>
      <div class="plan featured"><span class="tag">Start here</span><br><b>Premium</b><p class="muted">$4.99/month · $49.99/year<br><b>1,500 weekly work credits</b><br>First 1,000 on any preset, then Fast GPT-OSS 20B<br>Priority speed</p></div>
      <div class="plan"><b>Undertow</b><p class="muted">$9.99/month · $99.99/year<br><b>3,000 weekly work credits</b><br>First 2,100 on any preset, then Fast GPT-OSS 20B<br>Faster priority speed</p><a href="${link(STRIPE_LINKS.undertow_monthly)}" target="_blank" rel="noopener">Subscribe — $9.99/mo</a> <a href="${link(STRIPE_LINKS.undertow_yearly)}" target="_blank" rel="noopener">$99.99/yr</a></div>
      <div class="plan"><b>Surge</b><p class="muted">$14.99/month · $149.99/year<br><b>4,500 weekly work credits</b><br>First 3,375 on any preset, then Fast GPT-OSS 20B<br>Higher priority speed</p><a href="${link(STRIPE_LINKS.surge_monthly)}" target="_blank" rel="noopener">Subscribe — $14.99/mo</a> <a href="${link(STRIPE_LINKS.surge_yearly)}" target="_blank" rel="noopener">$149.99/yr</a></div>
      <div class="plan"><b>Breaker</b><p class="muted">$24.99/month · $249.99/year<br><b>8,000 weekly work credits</b><br>First 6,000 on any preset, then Fast GPT-OSS 20B<br>Even higher priority speed</p><a href="${link(STRIPE_LINKS.breaker_monthly)}" target="_blank" rel="noopener">Subscribe — $24.99/mo</a> <a href="${link(STRIPE_LINKS.breaker_yearly)}" target="_blank" rel="noopener">$249.99/yr</a></div>
      <div class="plan"><b>High Tide</b><p class="muted">$39.99/month · $399.99/year<br><b>13,500 weekly work credits</b><br>First 10,125 on any preset, then Fast GPT-OSS 20B<br>Top priority speed</p><a href="${link(STRIPE_LINKS.high_tide_monthly)}" target="_blank" rel="noopener">Subscribe — $39.99/mo</a> <a href="${link(STRIPE_LINKS.high_tide_yearly)}" target="_blank" rel="noopener">$399.99/yr</a></div>
      <div class="plan"><b>Tsunami</b><p class="muted">$79.99/month · $799.99/year<br><b>24,000 weekly work credits</b><br>First 19,200 on any preset, then Fast GPT-OSS 20B<br>Elite priority speed</p><a href="${link(STRIPE_LINKS.tsunami_monthly)}" target="_blank" rel="noopener">Subscribe — $79.99/mo</a> <a href="${link(STRIPE_LINKS.tsunami_yearly)}" target="_blank" rel="noopener">$799.99/yr</a></div>
      <div class="plan"><b>Leviathan</b><p class="muted">$149.99/month · $1,499.99/year<br><b>48,000 weekly work credits</b><br>First 38,400 on any preset, then Fast GPT-OSS 20B<br>Maximum priority speed</p><a href="${link(STRIPE_LINKS.leviathan_monthly)}" target="_blank" rel="noopener">Subscribe — $149.99/mo</a> <a href="${link(STRIPE_LINKS.leviathan_yearly)}" target="_blank" rel="noopener">$1,499.99/yr</a></div>
    </div>
    <p class="muted">Phone calls and video generation are planned for Deep Current and are <b>not included in any tier today</b> — when they launch, higher tiers will get the larger allowances. Subscriptions renew until cancelled. One-time payments are not lifetime plans.</p>
    <h3>Choose how to pay for Premium — same Premium either way</h3>
    <p class="muted">Every option below replaces the 15/day limit with the 1,500-credit weekly allowance. The only difference is how you pay: a subscription renews until you cancel; a one-time payment never auto-renews, so there is nothing to cancel. Not sure? Start with $4.99 — monthly if you want it to continue on its own, once if you do not.</p>
    <div class="paywall">
      <div class="plan featured"><span class="tag">Start here</span><br><b>$4.99 / month</b><p class="muted">About 16¢ a day. Monthly subscription — renews monthly until cancelled. Cancel anytime in Stripe; Premium stays on until the end of the paid month.</p><a href="${link(STRIPE_LINKS.monthly)}" target="_blank" rel="noopener">Subscribe — $4.99/mo</a></div>
      <div class="plan"><span class="tag">Best value</span><br><b>$49.99 / year</b><p class="muted">About $4.17/month — saves $9.89 vs paying monthly for a year. Yearly subscription — renews yearly until cancelled.</p><a href="${link(STRIPE_LINKS.yearly)}" target="_blank" rel="noopener">Subscribe — $49.99/yr</a></div>
      <div class="plan"><span class="tag">No renewal</span><br><b>$4.99 once</b><p class="muted">One-time payment — Premium unlocked, no auto-renewal and nothing to cancel.</p><a href="${link(STRIPE_LINKS.once499)}" target="_blank" rel="noopener">Pay $4.99 once</a></div>
      <div class="plan"><span class="tag">No renewal</span><br><b>$49.99 once</b><p class="muted">One-time payment — Premium unlocked, no auto-renewal and nothing to cancel.</p><a href="${link(STRIPE_LINKS.once4999)}" target="_blank" rel="noopener">Pay $49.99 once</a></div>
    </div>
    <p class="muted"><b>How it works:</b> 1) Sign in with Google above. 2) Pay on Stripe's secure checkout with the same email — we never see or store your card number. 3) Come back here and tap <b>Activate Premium</b> below; Premium turns on once the payment is confirmed in Stripe. Keep your Stripe receipt until activation shows. Taxes or currency conversion may apply at checkout depending on your location.</p>
    <h3>Already paid?</h3><p class="muted">Enter the email you used at Stripe checkout, then activate.</p>
    <div class="row"><input id="claimEmail" placeholder="email used at checkout" value="${a.email ? esc(a.email) : ''}" style="max-width:280px"><button id="claimBtn">Activate Premium</button></div>
    <p class="muted" id="claimMsg"></p></div>`;
  const us = $('#upgradeSignin'); if (us) us.onclick = signInGoogle;
  const cb = $('#claimBtn'); if (cb) cb.onclick = async () => { $('#claimMsg').textContent = 'Checking…'; try { const r = await api('/api/premium/claim', { method: 'POST', body: JSON.stringify({ paymentEmail: $('#claimEmail').value }) }); $('#claimMsg').textContent = r.message || 'Done.'; if (r.premium) setTimeout(() => renderUpgrade(v), 1200); } catch (e) { $('#claimMsg').textContent = e.message || 'Could not check — try again.'; } };
}
async function renderAccount(v) {
  const a = state.account || { premium: false, usedToday: 0, freePerDay: 15 };
  v.innerHTML = `<div class="panel"><h2>Account</h2>
    <p>${a.name ? esc(a.name) + '<br>' : ''}${a.email ? esc(a.email) + '<br>' : 'Not signed in with Google yet.'}<span class="muted">${a.premium ? premiumUsageText(a) : 'Free · ' + a.usedToday + '/' + a.freePerDay + ' messages today'}</span></p>
    <div class="row">${a.googleLinked ? '<span class="tag">Google connected</span>' : '<button id="accSignin">Sign in with Google</button>'}<a href="/privacy" target="_blank">Privacy Policy</a><a href="/terms" target="_blank">Terms</a><a href="/delete-account">Delete my account</a></div></div>
    <div id="referralPanel"></div>
    <div id="ownerPanel"></div>
    <div class="panel"><h3>Delete my account</h3><p class="muted">Deleting your account removes your chats, memories, goals and connected-app tokens. Premium billing is cancelled separately (Google Play or Stripe) — deletion does not cancel it by itself.</p><button class="danger" id="delBtn">Delete my account</button></div>`;
  const s = $('#accSignin');
  if (s) s.onclick = signInGoogle;
  (async () => { try {
    const r = await api('/api/referral/me'); const box = $('#referralPanel'); if (!box) return;
    const money = c => '$' + (c/100).toFixed(2);
    box.innerHTML = `<div class="panel"><h3>Refer &amp; earn</h3>
      <p class="muted">Share your link. When someone you referred buys Premium and the payment is confirmed, you earn ${r.commissionPercent}% as pending earnings. Payouts are reviewed and paid manually (minimum ${money(r.minPayoutCents)}) — never automatically. <a href="/referral-terms" target="_blank">Referral terms (draft)</a></p>
      <div class="row"><input id="refLink" readonly value="${esc(r.link)}" style="max-width:340px"><button id="refCopy">Copy link</button><button class="ghost" data-share="1">🔗 Share…</button></div>
      <p>Code <b>${esc(r.code)}</b> · Signups: <b>${r.signups}</b> · Premium sales: <b>${r.premiumSales}</b><br>
      Pending earnings: <b>${money(r.pendingCents)}</b> · Paid: <b>${money(r.paidCents)}</b></p>
      ${r.events.length ? '<p class="muted">' + r.events.map(e => `${esc(e.created_at)} — sale ${money(e.sale_cents)}, you earn ${money(e.commission_cents)} (${e.commission_percent}%) · ${esc(e.status)}`).join('<br>') + '</p>' : '<p class="muted">No referred Premium sales yet.</p>'}
      <div class="row"><button id="refPayout">Request payout</button></div><p class="muted" id="refMsg"></p></div>`;
    $('#refCopy').onclick = async () => { try { await navigator.clipboard.writeText(r.link); $('#refMsg').textContent = 'Link copied.'; } catch { $('#refLink').select(); } };
    $('#refPayout').onclick = async () => { try { const out = await api('/api/referral/payout-request', { method: 'POST', body: '{}' }); $('#refMsg').textContent = out.message; } catch (e) { $('#refMsg').textContent = e.message; } };
  } catch {} })();
  $('#delBtn').onclick = async () => {
    if (!confirm('Delete your Deep Current account and all its chats, memories, goals and tokens? This cannot be undone. Premium billing must be cancelled separately.')) return;
    await api('/api/account/delete', { method: 'POST', body: '{}' });
    location.href = '/delete-account?deleted=1';
  };
  if (a.isOwner) {
    const cfg = await api('/api/owner/config');
    const op = $('#ownerPanel');
    op.innerHTML = `<div class="panel"><h3>Owner setup (only you can see this)</h3>
      <p class="muted">Secrets are stored encrypted and are never shown back. Redirect URI: <code>${esc(cfg.googleRedirectUri)}</code> — add this exact URL in Google Cloud as an authorized redirect URI. Public URL: <code>${esc(cfg.publicUrl)}</code></p>
      <label>Google Client ID</label><input id="ocId" placeholder="813739802156-….apps.googleusercontent.com" value="${esc(cfg.googleClientId)}">
      <label>Google Client Secret</label><input id="ocSecret" type="password" placeholder="${cfg.googleClientSecretSet ? '•••••• (saved)' : 'Paste secret — never shown back'}">
      <label>Google Redirect URI</label><input id="ocRedirect" value="${esc(cfg.googleRedirectUri)}">
      <label>Google Places API key</label><input id="ocPlaces" type="password" placeholder="${cfg.placesApiKeySet ? '•••••• (saved)' : ''}">
      <label>Spotify Client ID</label><input id="ocSpId" placeholder="Spotify Client ID">
      <label>Spotify Client Secret</label><input id="ocSpSec" type="password" placeholder="Spotify secret">
      <label>Facebook App ID</label><input id="ocFbId" placeholder="Facebook App ID">
      <label>Facebook App Secret</label><input id="ocFbSec" type="password" placeholder="Facebook secret">
      <label>Stripe secret key (read-only balance)</label><input id="ocStripe" type="password" placeholder="${cfg.stripeSecretSet ? '•••••• (saved)' : ''}">
      <div class="row" style="margin-top:8px"><button id="ocSave">Save settings</button><button id="ocKey" class="ghost">Generate token encryption key</button></div>
      <p class="muted" id="ocMsg">Token key set: ${cfg.tokenKeySet ? 'yes' : 'no'}</p>
      <h4>Set Premium for an account</h4><p class="muted">Use only after a Stripe payment is confirmed in Stripe.</p>
      <div class="row"><input id="premEmail" placeholder="email@example.com" style="max-width:260px"><button id="premOn">Set Premium ON</button><button id="premOff" class="ghost">Set Premium OFF</button></div>
      <p class="muted" id="premMsg"></p><div id="claimsBox"></div><div id="ownerReferrals"></div></div>`;
    $('#ocSave').onclick = async () => {
      const body = { googleClientId: $('#ocId').value, googleRedirectUri: $('#ocRedirect').value };
      if ($('#ocSecret').value) body.googleClientSecret = $('#ocSecret').value;
      if ($('#ocPlaces').value) body.placesApiKey = $('#ocPlaces').value;
      if ($('#ocSpId').value) body.spotifyClientId = $('#ocSpId').value;
      if ($('#ocSpSec').value) body.spotifyClientSecret = $('#ocSpSec').value;
      if ($('#ocFbId').value) body.facebookAppId = $('#ocFbId').value;
      if ($('#ocFbSec').value) body.facebookAppSecret = $('#ocFbSec').value;
      if ($('#ocStripe').value) body.stripeSecret = $('#ocStripe').value;
      await api('/api/owner/config', { method: 'POST', body: JSON.stringify(body) });
      $('#ocMsg').textContent = 'Saved.';
    };
    $('#ocKey').onclick = async () => {
      const r = await api('/api/owner/generate-key', { method: 'POST', body: '{}' });
      $('#ocMsg').textContent = 'New token key (shown once — copy it into TOKEN_ENCRYPTION_KEY now): ' + r.key;
    };
    $('#premOn').onclick = async () => { const r = await api('/api/account/set-premium', { method: 'POST', body: JSON.stringify({ email: $('#premEmail').value, premium: true }) }); $('#premMsg').textContent = 'Premium ON for ' + r.email; };
    $('#premOff').onclick = async () => { const r = await api('/api/account/set-premium', { method: 'POST', body: JSON.stringify({ email: $('#premEmail').value, premium: false }) }); $('#premMsg').textContent = 'Premium OFF for ' + r.email; };
    (async () => { try { const { claims } = await api('/api/owner/premium-claims'); const box = $('#claimsBox'); if (!box) return; box.innerHTML = claims.length ? '<h4>Pending Premium claims — check Stripe, then approve</h4>' + claims.map(c => `<div class="row"><span>${esc(c.payment_email)} → account ${esc(c.account_email || '(no email)')}${c.referral_code ? ' · referred ' + esc(c.referral_code) : ''} · ${esc(c.created_at)}</span><select data-amt="${c.id}"><option value="499">$4.99</option><option value="4999">$49.99</option></select><button data-claim="${c.id}">Approve</button></div>`).join('') : '<p class="muted">No pending Premium claims.</p>'; box.querySelectorAll('[data-claim]').forEach(btn => btn.onclick = async () => { const amt = box.querySelector(`[data-amt="${btn.dataset.claim}"]`); await api('/api/owner/premium-claims/resolve', { method: 'POST', body: JSON.stringify({ id: btn.dataset.claim, approve: true, amountCents: Number(amt && amt.value) }) }); btn.textContent = 'Approved ✓'; btn.disabled = true; }); } catch {} })();
    (async () => { try { const r = await api('/api/owner/referrals'); const box = $('#ownerReferrals'); if (!box) return;
      box.innerHTML = `<h4>Referral payouts (manual only — no auto-pay)</h4><p class="muted">Commission ${r.commissionPercent}% · minimum $${(r.minPayoutCents/100).toFixed(2)}. Pending by referrer: ${r.pendingByReferrer.length ? r.pendingByReferrer.map(x => esc(x.email || '(no email)') + ' $' + (x.pending_cents/100).toFixed(2) + ' (' + x.sales + ' sales)').join(', ') : 'none'}.</p>` +
        (r.payouts.length ? r.payouts.map(x => `<div class="row"><span>${esc(x.email || '(no email)')} requests $${(x.amount_cents/100).toFixed(2)} · ${esc(x.created_at)}</span><button data-pay="${x.id}">Mark paid (after paying manually)</button><button class="ghost" data-reject="${x.id}">Reject</button></div>`).join('') : '<p class="muted">No payout requests.</p>');
      box.querySelectorAll('[data-pay]').forEach(b => b.onclick = async () => { if (!confirm('Only mark paid after you have actually paid them manually. Continue?')) return; await api('/api/owner/referral-payouts/resolve', { method: 'POST', body: JSON.stringify({ id: b.dataset.pay, paid: true }) }); b.textContent = 'Paid ✓'; b.disabled = true; });
      box.querySelectorAll('[data-reject]').forEach(b => b.onclick = async () => { await api('/api/owner/referral-payouts/resolve', { method: 'POST', body: JSON.stringify({ id: b.dataset.reject, paid: false }) }); b.textContent = 'Rejected'; b.disabled = true; });
    } catch {} })();
  }
}


// ---------- Business: team email + meetings (draft-then-approve) ----------
// Ripple drafts; the owner approves the EXACT email/event before anything
// sends. Sending runs through the owner's own Google account (Gmail +
// Calendar). No approval = nothing sent, ever.
let bizPreset = null;
function openBusiness(preset){ bizPreset = preset || null; showView('business'); }
const BIZ_TEMPLATES = {
  announcement: { subject:'Team announcement: ', body:'Hi team,\n\n[What is happening, and when]\n\n[What you need from everyone, and by when]\n\nReply to this email with any questions.\n\nThanks,' },
  reminder: { subject:'Reminder: appointment on [date] at [time]', body:'Hi,\n\nA quick reminder about our appointment on [date] at [time] at [place / call link].\n\nPlease reply to confirm you can still make it, or let me know if we need to reschedule.\n\nThanks,' },
  followup: { subject:'Following up: ', body:'Hi,\n\nFollowing up on [topic] from [date]. [One-line recap.]\n\nNext step: [what happens next, and by when].\n\nLet me know if you need anything from me.\n\nThanks,' },
};
async function renderBusiness(v){
  const a = state.account || {};
  const preset = bizPreset; bizPreset = null;
  v.innerHTML = `<div class="panel"><h2>💼 Business — customers, quotes, invoices, reviews</h2>
  <p>Never lose a lead, a quote, or a payment again. Deep Current drafts it, <b>you approve the exact email or meeting before anything sends</b>. Sending runs through your own Google account (Gmail + Calendar). Premium is $4.99/mo — about $5 a month for an employee who never sleeps.</p>
  <div id="bizGoogle" class="sync-banner">${a.googleLinked
    ? '✅ <b>Google connected.</b> Approved emails send from your Gmail; approved meetings land on your Calendar with invites to attendees.'
    : '⚠ <b>Connect Google to send.</b> You can build your team list and drafts now, but sending needs your Gmail + Calendar. <div class="row" style="margin-top:8px"><button id="bizSignin">Sign in with Google</button></div>'}</div>

  <div class="panel" style="margin:10px 0"><h3>💰 Money first — due today</h3><div id="bizDue"><p class="muted">Loading customers, quotes and invoices…</p></div></div>
  <div class="panel" style="margin:10px 0"><h3>🤖 Background agents — work prepared while you work</h3>
  <p class="muted">Ripple is your main agent — ask it in chat to <b>create as many sub-agents as your business needs</b> ("make me an agent that chases unpaid invoices"), or build them here. There is <b>no cap</b> on how many you can make. Agents check your business on a schedule and <b>prepare drafts/tasks for your approval</b>; nothing ever sends without you approving the exact draft. <b>Create as many agents as your business needs. The more agents working at once, the busier things get behind the scenes, and Premium gets priority speed.</b> Agents run while the server is awake and catch up on your next visit, so your workforce is ready when you are.</p>
  <div class="row"><input id="agName" placeholder="New agent name (e.g. Weekend Outreach)"><input id="agPurpose" placeholder="Its job in plain words (e.g. follow up with new leads)"></div>
  <div class="row" style="margin-top:6px"><select id="agKind" style="width:auto"><option value="task">Prepares: tasks/ideas</option><option value="followup">Prepares: follow-up drafts</option><option value="outreach">Prepares: outreach drafts</option><option value="invoice">Prepares: payment-chase drafts</option><option value="review">Prepares: review drafts</option><option value="content">Prepares: social posts</option><option value="image">Prepares: image ideas</option><option value="meeting">Prepares: team reminders</option></select>
  <select id="agSched" style="width:auto"><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="manual">Manual only</option></select>
  <button id="agCreate">Create agent</button></div>
  <p class="muted">Create as many agents as your business needs. The more agents working at once, the busier things get behind the scenes, and Premium gets priority speed.</p>
  <div class="row"><input id="agType" placeholder="Business type for Content Agent (e.g. auto detailing)"><input id="agOffer" placeholder="This week's offer for Content Agent"><button id="agRunAll">▶ Run all agents</button></div>
  <p class="muted" id="agMsg"></p><div id="bizAgents"><p class="muted">Loading agents…</p></div>
  <h4>Agent activity</h4><div id="bizAgentFeed"><p class="muted">Loading…</p></div></div>
  <h3>🧑‍🤝‍🧑 Customers &amp; leads — follow-up that never forgets</h3>
  <div id="bizCustomers"><p class="muted">Loading…</p></div>
  <div class="row"><input id="cuName" placeholder="Customer name"><input id="cuEmail" placeholder="customer@email.com" inputmode="email"><input id="cuPhone" placeholder="Phone (optional)"></div>
  <div class="row" style="margin-top:6px"><select id="cuStatus" style="width:auto"><option value="lead">Lead</option><option value="quoted">Quoted</option><option value="active">Active job</option><option value="job_done">Job done</option><option value="paid">Paid</option></select>
  <label class="muted">Follow up <input id="cuWhen" type="date" style="width:auto"></label><input id="cuNotes" placeholder="Job / notes (e.g. roof repair quote)"><button id="cuAdd">Add customer</button></div>
  <p class="muted" id="cuMsg">Due follow-ups surface here. Draft a nudge, approve the exact email, send from your Gmail.</p>
  <h3>🧾 Quotes &amp; invoices</h3>
  <div id="bizDocs"><p class="muted">Loading…</p></div>
  <div class="row"><select id="docKind" style="width:auto"><option value="quote">Quote</option><option value="invoice">Invoice</option></select><select id="docCustomer" style="width:auto"><option value="">Pick customer</option></select><input id="docTitle" placeholder="Job title (e.g. Brake job)"><label class="muted">Due <input id="docDue" type="date" style="width:auto"></label></div>
  <div class="row" style="margin-top:6px"><textarea id="docItems" rows="3" placeholder="One line per item: Description | qty | price&#10;Labor | 2 | 75&#10;Parts | 1 | 120"></textarea><button id="docAdd">Create draft</button></div>
  <p class="muted" id="docMsg">Totals are calculated for you. Email it only after approving the exact draft below; chase unpaid invoices with a polite reminder draft.</p>
  <h3>⭐ Reviews &amp; social posts</h3>
  <div class="row"><input id="profName" placeholder="Business name"><input id="profReview" placeholder="Your Google/Yelp review link"><button id="profSave" class="ghost">Save</button></div>
  <p class="muted">Mark a customer “Job done” then tap Review request on their row. <span id="profMsg"></span></p>
  <div class="row"><input id="socType" placeholder="Business type (e.g. auto detailing)"><input id="socOffer" placeholder="This week's offer (e.g. 20% off full details)"><button id="socGen">Draft 7 posts</button></div>
  <div id="bizSocial"><p class="muted">Ready-to-post captions appear here with copy buttons. Deep Current never auto-posts.</p></div>
  <h3>👥 Your team / employees</h3>
  <div id="bizTeam"><p class="muted">Loading…</p></div>
  <div class="row"><input id="bizName" placeholder="Name (e.g. Sam Carter)"><input id="bizEmail" placeholder="sam@company.com" inputmode="email"><input id="bizRole" placeholder="Role (optional)"><button id="bizAdd">Add employee</button></div>
  <div class="row" style="margin-top:6px"><textarea id="bizPaste" rows="2" placeholder="…or paste a list, one per line: Sam Carter <sam@company.com>"></textarea><button class="ghost" id="bizPasteAdd">Add list</button></div>
  <p class="muted" id="bizTeamMsg">Saved to your account${a.googleLinked?' and synced across devices':' (guest account in this browser — sign in with Google to sync)'}. Only people you add ever get emailed.</p></div>
  <div class="panel"><h3>📅 Schedule a meeting / appointment</h3>
  <div class="row"><input id="mtTitle" placeholder="Meeting title (e.g. Weekly team meeting)"></div>
  <div class="row" style="margin-top:6px"><label class="muted">Date <input id="mtDate" type="date" style="width:auto" aria-label="Meeting date"></label><label class="muted">Time <input id="mtTime" type="time" style="width:auto" aria-label="Meeting time"></label>
  <select id="mtDur" style="width:auto" aria-label="Duration"><option value="15">15 min</option><option value="30">30 min</option><option value="60" selected>1 hour</option><option value="90">90 min</option><option value="120">2 hours</option></select>
  <input id="mtWhere" placeholder="Where (office, address, or call link)"></div>
  <div class="row" style="margin-top:6px"><textarea id="mtAgenda" rows="3" placeholder="Agenda — what you will cover, one item per line"></textarea></div>
  <div id="mtAttendees" class="muted">Attendees: loading team…</div>
  <div class="row" style="margin-top:6px"><input id="mtExtra" placeholder="Extra attendee emails (comma separated, optional)"></div>
  <div class="row" style="margin-top:8px"><button id="mtDraft">Draft meeting + announcement email</button></div>
  <p class="muted">You will see the exact calendar event and the exact announcement email (date, time, agenda) before approving. Approving creates the event, sends calendar invites, and emails every attendee.</p></div>
  <div class="panel"><h3>✉️ Email your team</h3>
  <div class="row"><button class="ghost" data-biz-tpl="announcement">📣 Announcement</button><button class="ghost" data-biz-tpl="reminder">⏰ Appointment reminder</button><button class="ghost" data-biz-tpl="followup">↩️ Follow-up</button></div>
  <div class="row" style="margin-top:6px"><input id="emSubject" placeholder="Subject"></div>
  <div class="row" style="margin-top:6px"><textarea id="emBody" rows="6" placeholder="Write the email, or tap a template above. Ask Ripple in chat to draft it, then paste it here."></textarea></div>
  <div id="emAttendees" class="muted">Recipients: loading team…</div>
  <div class="row" style="margin-top:6px"><input id="emExtra" placeholder="Extra recipient emails (comma separated, optional)"></div>
  <div class="row" style="margin-top:8px"><button id="emDraft">Draft email for approval</button><button class="ghost" id="emAskRipple">Ask Ripple to draft it in chat</button></div></div>
  <div class="panel"><h3>📝 Drafts waiting for your approval</h3><div id="bizDrafts"><p class="muted">Loading…</p></div>
  <p class="muted">Nothing here has been sent. Read the exact draft, then Approve &amp; send — or Discard it.</p></div>`;
  const si = $('#bizSignin'); if (si) si.onclick = signInGoogle;
  let team = [];
  const attendeeBox = (id, cls) => {
    const box = document.getElementById(id); if (!box) return;
    box.innerHTML = team.length
      ? team.map(t=>`<label style="display:block;margin:4px 0"><input type="checkbox" class="${cls}" value="${esc(t.email)}" checked style="width:auto"> ${esc(t.name||t.email)} <span class="muted">&lt;${esc(t.email)}&gt;${t.role?' · '+esc(t.role):''}</span></label>`).join('')
      : 'No team contacts yet — add employees above, or type extra emails below.';
  };
  const drawTeam = async () => {
    try {
      const r = await api('/api/business/team'); team = r.team || [];
      $('#bizTeam').innerHTML = team.length
        ? team.map(t=>`<div class="row ws-item"><span>👤 ${esc(t.name||'(no name)')} <span class="muted">&lt;${esc(t.email)}&gt;${t.role?' · '+esc(t.role):''}</span></span><button class="ghost" data-biz-del="${esc(t.id)}">Remove</button></div>`).join('')
        : '<p class="muted">No employees yet — add your first one below.</p>';
      v.querySelectorAll('[data-biz-del]').forEach(b=>b.onclick=async()=>{ await api('/api/business/team/'+b.dataset.bizDel,{method:'DELETE'}); drawTeam(); });
    } catch { $('#bizTeam').innerHTML = '<p class="muted">Team list unavailable right now.</p>'; }
    attendeeBox('mtAttendees','mt-att'); attendeeBox('emAttendees','em-att');
  };
  const picked = (cls, extraId) => {
    const out = [...v.querySelectorAll('.'+cls+':checked')].map(c=>c.value);
    const extra = document.getElementById(extraId).value.trim();
    if (extra) out.push(...extra.split(/[,\s;]+/).filter(Boolean));
    return out;
  };
  const drawDrafts = async () => {
    const box = $('#bizDrafts'); if (!box) return;
    try {
      const { drafts } = await api('/api/business/drafts');
      if (!drafts.length) { box.innerHTML = '<p class="muted">No drafts waiting. Draft a meeting or email above.</p>'; return; }
      box.innerHTML = drafts.map(d=>{
        const p = d.preview;
        const head = p.kind==='meeting'
          ? `<b>📅 ${esc(p.title)}</b><br><span class="muted">${esc(p.when)}${p.location?' · '+esc(p.location):''}</span><br><span class="muted">Attendees: ${esc(p.recipients.map(r=>r.email).join(', '))}</span>`
          : `<b>✉️ ${esc(p.subject)}</b><br><span class="muted">To: ${esc(p.recipients.map(r=>r.email).join(', '))}</span>`;
        const body = p.kind==='meeting' ? ('Subject: '+p.emailSubject+'\n\n'+p.emailBody) : p.body;
        return `<div class="panel" style="margin:8px 0">${head}<p class="muted">${esc(p.summary)}</p><pre class="ws-pre">${esc(body)}</pre>
        <div class="row"><button data-biz-approve="${esc(d.id)}">✅ Approve &amp; send</button><button class="ghost" data-biz-discard="${esc(d.id)}">Discard</button></div>
        <p class="muted" data-biz-msg="${esc(d.id)}"></p></div>`;
      }).join('');
      box.querySelectorAll('[data-biz-approve]').forEach(b=>b.onclick=async()=>{
        const msg = box.querySelector(`[data-biz-msg="${b.dataset.bizApprove}"]`);
        if (b.dataset.confirming !== '1') {
          b.dataset.confirming = '1'; b.textContent = 'Confirm — send exactly this';
          if (msg) msg.textContent = 'This sends from your Gmail to the people shown above. Tap Confirm to send.';
          setTimeout(()=>{ if (b.dataset.confirming==='1') { delete b.dataset.confirming; b.textContent='✅ Approve & send'; if (msg) msg.textContent=''; } }, 15000);
          return;
        }
        delete b.dataset.confirming;
        b.disabled = true; if (msg) msg.textContent = 'Sending…';
        try { const r = await api('/api/business/approve',{method:'POST',body:JSON.stringify({draftId:b.dataset.bizApprove,approved:true})});
          if (msg) msg.textContent = '✅ ' + r.message; setTimeout(()=>{drawDrafts(); if(typeof drawMoney==='function') drawMoney();}, 2500);
        } catch(e){ b.disabled=false; if (msg) msg.textContent = '⚠ ' + e.message; }
      });
      box.querySelectorAll('[data-biz-discard]').forEach(b=>b.onclick=async()=>{
        await api('/api/business/discard',{method:'POST',body:JSON.stringify({draftId:b.dataset.bizDiscard})}); drawDrafts();
      });
    } catch { box.innerHTML = '<p class="muted">Drafts unavailable right now.</p>'; }
  };
  $('#bizAdd').onclick = async () => {
    const msg = $('#bizTeamMsg');
    try { const r = await api('/api/business/team',{method:'POST',body:JSON.stringify({name:$('#bizName').value,email:$('#bizEmail').value,role:$('#bizRole').value})});
      msg.textContent = r.added ? '✅ Employee added.' : 'Already on your team list.';
      $('#bizName').value=''; $('#bizEmail').value=''; $('#bizRole').value=''; drawTeam();
    } catch(e){ msg.textContent = '⚠ ' + e.message; }
  };
  $('#bizPasteAdd').onclick = async () => {
    const msg = $('#bizTeamMsg');
    try { const r = await api('/api/business/team',{method:'POST',body:JSON.stringify({text:$('#bizPaste').value})});
      msg.textContent = `✅ Added ${r.added} contact(s)` + (r.skipped?.length ? ` · skipped: ${r.skipped.join(', ')}` : '') + '.';
      $('#bizPaste').value=''; drawTeam();
    } catch(e){ msg.textContent = '⚠ ' + e.message; }
  };
  v.querySelectorAll('[data-biz-tpl]').forEach(b=>b.onclick=()=>{
    const t = BIZ_TEMPLATES[b.dataset.bizTpl]; if (!t) return;
    $('#emSubject').value = t.subject; $('#emBody').value = t.body; $('#emSubject').focus();
  });
  $('#emAskRipple').onclick = () => { showView('chat'); const inp=$('#input');
    if (inp){ inp.value='Draft a professional email to my team — ask me what it needs to say, then give me the exact subject and body to paste into the Business panel for approval.'; syncComposer(); inp.focus(); } };
  $('#mtDraft').onclick = async () => {
    const when = ($('#mtDate').value && $('#mtTime').value) ? $('#mtDate').value + 'T' + $('#mtTime').value : '';
    if (!when) { alert('Pick a meeting date and time first.'); return; }
    try {
      await api('/api/business/draft',{method:'POST',body:JSON.stringify({
        kind:'meeting', title:$('#mtTitle').value, startISO:new Date(when).toISOString(),
        durationMin:Number($('#mtDur').value), tz:(Intl.DateTimeFormat().resolvedOptions().timeZone||'America/New_York'),
        location:$('#mtWhere').value, agenda:$('#mtAgenda').value, recipients:picked('mt-att','mtExtra') })});
      drawDrafts(); $('#bizDrafts').scrollIntoView({behavior:'smooth',block:'start'});
    } catch(e){ alert(e.message); }
  };
  $('#emDraft').onclick = async () => {
    try {
      await api('/api/business/draft',{method:'POST',body:JSON.stringify({
        kind:'team_email', subject:$('#emSubject').value, body:$('#emBody').value, recipients:picked('em-att','emExtra') })});
      drawDrafts(); $('#bizDrafts').scrollIntoView({behavior:'smooth',block:'start'});
    } catch(e){ alert(e.message); }
  };

  const moneyFmt = c => '$'+(Number(c||0)/100).toFixed(2);
  let customers=[], documents=[];
  const drawMoney = async () => {
    try{
      const r=await api('/api/business/customers'); customers=r.customers||[]; documents=r.documents||[];
      if(r.profile){ $('#profName').value=r.profile.business_name||''; $('#profReview').value=r.profile.review_link||''; }
      const open=documents.filter(d=>['sent','overdue','accepted'].includes(d.display_status));
      $('#bizDue').innerHTML = `<b>${(r.due||[]).length}</b> follow-up(s) due · <b>${open.length}</b> open quote/invoice(s) · <b>${moneyFmt(open.filter(d=>d.kind==='invoice').reduce((a,d)=>a+d.total_cents,0))}</b> invoiced and unpaid` + ((r.due||[]).length?`<br><span class="muted">Due: ${esc(r.due.map(c=>c.name).join(', '))}</span>`:'');
      $('#bizCustomers').innerHTML = customers.length ? customers.map(c=>`<div class="row ws-item"><span>🧑 ${esc(c.name)} <span class="muted">${esc(c.email||c.phone||'')} · ${esc(c.status.replace('_',' '))}${c.next_followup_date?' · follow up '+esc(c.next_followup_date):''}${c.notes?' · '+esc(c.notes):''}</span></span><span class="row"><button class="ghost" data-cu-follow="${esc(c.id)}">Follow-up draft</button><button class="ghost" data-cu-review="${esc(c.id)}">Review request</button><button class="ghost" data-cu-done="${esc(c.id)}">Job done</button><button class="ghost" data-cu-del="${esc(c.id)}">Remove</button></span></div>`).join('') : '<p class="muted">No customers yet — add your first lead below and never forget to follow up again.</p>';
      $('#docCustomer').innerHTML='<option value="">Pick customer</option>'+customers.map(c=>`<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('');
      $('#bizDocs').innerHTML = documents.length ? documents.map(d=>`<div class="row ws-item"><span>🧾 <b>${esc(d.number)}</b> ${esc(d.title||'')} <span class="muted">${esc(d.customer_name||'')} · ${moneyFmt(d.total_cents)} · ${esc(d.display_status)}${d.due_date?' · due '+esc(d.due_date):''}</span></span><span class="row"><button class="ghost" data-doc-send="${esc(d.id)}">Email draft</button>${d.kind==='invoice'?`<button class="ghost" data-doc-chase="${esc(d.id)}">Chase payment</button>`:''}<select data-doc-status="${esc(d.id)}" style="width:auto">${['draft','sent','accepted','paid','void'].map(x=>`<option value="${x}" ${d.status===x?'selected':''}>${x}</option>`).join('')}</select><button class="ghost" data-doc-del="${esc(d.id)}">Delete</button></span></div>`).join('') : '<p class="muted">No quotes or invoices yet.</p>';
      const draftAndShow=async(url,body={})=>{ await api(url,{method:'POST',body:JSON.stringify(body)}); await drawDrafts(); $('#bizDrafts').scrollIntoView({behavior:'smooth',block:'start'}); };
      v.querySelectorAll('[data-cu-follow]').forEach(b=>b.onclick=async()=>{try{await draftAndShow('/api/business/customers/'+b.dataset.cuFollow+'/followup-draft');}catch(e){alert(e.message);}});
      v.querySelectorAll('[data-cu-review]').forEach(b=>b.onclick=async()=>{try{await draftAndShow('/api/business/customers/'+b.dataset.cuReview+'/review-draft'); drawMoney();}catch(e){alert(e.message);}});
      v.querySelectorAll('[data-cu-done]').forEach(b=>b.onclick=async()=>{await api('/api/business/customers/'+b.dataset.cuDone,{method:'PATCH',body:JSON.stringify({status:'job_done'})}); drawMoney();});
      v.querySelectorAll('[data-cu-del]').forEach(b=>b.onclick=async()=>{if(confirm('Remove this customer?')){await api('/api/business/customers/'+b.dataset.cuDel,{method:'DELETE'}); drawMoney();}});
      v.querySelectorAll('[data-doc-send]').forEach(b=>b.onclick=async()=>{try{await draftAndShow('/api/business/documents/'+b.dataset.docSend+'/send-draft');}catch(e){alert(e.message);}});
      v.querySelectorAll('[data-doc-chase]').forEach(b=>b.onclick=async()=>{try{await draftAndShow('/api/business/documents/'+b.dataset.docChase+'/chase-draft');}catch(e){alert(e.message);}});
      v.querySelectorAll('[data-doc-status]').forEach(sel=>sel.onchange=async()=>{await api('/api/business/documents/'+sel.dataset.docStatus,{method:'PATCH',body:JSON.stringify({status:sel.value})}); drawMoney();});
      v.querySelectorAll('[data-doc-del]').forEach(b=>b.onclick=async()=>{if(confirm('Delete this document?')){await api('/api/business/documents/'+b.dataset.docDel,{method:'DELETE'}); drawMoney();}});
    }catch{ $('#bizDue').innerHTML='<p class="muted">Business money tools unavailable right now.</p>'; }
  };
  const drawSocial=async()=>{ try{ const r=await api('/api/business/social'); if(r.posts?.length) $('#bizSocial').innerHTML=r.posts.map(post=>`<div class="panel" style="margin:6px 0"><span class="muted">Day ${esc(post.day)}</span><p>${esc(post.caption)}</p><button class="ghost" data-soc-copy="${esc(post.id)}">Copy post</button> <button class="ghost" data-soc-del="${esc(post.id)}">Discard</button></div>`).join('');
    v.querySelectorAll('[data-soc-copy]').forEach(b=>b.onclick=async()=>{const post=r.posts.find(x=>x.id===b.dataset.socCopy); try{await navigator.clipboard.writeText(post.caption); b.textContent='Copied ✓';}catch{prompt('Copy this post:',post.caption);}});
    v.querySelectorAll('[data-soc-del]').forEach(b=>b.onclick=async()=>{await api('/api/business/discard',{method:'POST',body:JSON.stringify({draftId:b.dataset.socDel})}); drawSocial();});
  }catch{} };
  $('#cuAdd').onclick=async()=>{const m=$('#cuMsg');try{await api('/api/business/customers',{method:'POST',body:JSON.stringify({name:$('#cuName').value,email:$('#cuEmail').value,phone:$('#cuPhone').value,status:$('#cuStatus').value,nextFollowupDate:$('#cuWhen').value,notes:$('#cuNotes').value})});m.textContent='✅ Customer saved.';$('#cuName').value='';$('#cuEmail').value='';$('#cuPhone').value='';$('#cuNotes').value='';drawMoney();}catch(e){m.textContent='⚠ '+e.message;}};
  $('#docAdd').onclick=async()=>{const m=$('#docMsg');try{const r=await api('/api/business/documents',{method:'POST',body:JSON.stringify({kind:$('#docKind').value,customerId:$('#docCustomer').value||null,title:$('#docTitle').value,dueDate:$('#docDue').value,lineItemsText:$('#docItems').value})});m.textContent=`✅ ${r.document.number} created — ${moneyFmt(r.document.total_cents)}. Tap Email draft on its row when ready.`;drawMoney();}catch(e){m.textContent='⚠ '+e.message;}};
  $('#profSave').onclick=async()=>{try{await api('/api/business/profile',{method:'POST',body:JSON.stringify({businessName:$('#profName').value,reviewLink:$('#profReview').value})});$('#profMsg').textContent='Saved ✓';}catch(e){$('#profMsg').textContent=e.message;}};
  $('#socGen').onclick=async()=>{try{await api('/api/business/profile',{method:'POST',body:JSON.stringify({businessName:$('#profName').value,reviewLink:$('#profReview').value})});await api('/api/business/social',{method:'POST',body:JSON.stringify({businessName:$('#profName').value,businessType:$('#socType').value,offer:$('#socOffer').value})});drawSocial();}catch(e){alert(e.message);}};
    const drawAgents = async () => {
    const box=$('#bizAgents'); if(!box) return;
    try{
      const r=await api('/api/business/agents');
      const content=(r.agents||[]).find(a=>a.key==='content');
      if(content?.config){ $('#agType').value=content.config.businessType||''; $('#agOffer').value=content.config.offer||''; }
      box.innerHTML=(r.warning?`<p class="muted"><b>${esc(r.warning)}</b></p>`:'')+`<p class="muted">You have <b>${r.count||(r.agents||[]).length}</b> sub-agent(s). No cap — create as many as your business needs; Premium gets priority speed.</p>`+(r.catchUp?.length?`<p class="muted">⏰ Catch-up: ${r.catchUp.length} scheduled agent(s) ran on this visit and prepared ${r.catchUp.reduce((a,x)=>a+x.prepared,0)} draft(s).</p>`:'')
        +(r.agents||[]).map(a=>`<div class="panel" style="margin:6px 0"><div class="row ws-item"><span>${a.icon} <b>${esc(a.name)}</b> <span class="muted">${esc(a.desc)}</span><br><span class="muted">${a.enabled?'On':'Off'} · ${esc(a.schedule)}${a.last_run_at?' · last ran '+esc(a.last_run_at)+' UTC':''}${a.next_run_at&&a.schedule!=='manual'?' · next '+esc(a.next_run_at.slice(0,16).replace('T',' '))+' UTC':''}</span></span>
        <span class="row"><label class="muted"><input type="checkbox" data-ag-toggle="${esc(a.key)}" ${a.enabled?'checked':''} style="width:auto"> On</label>
        <select data-ag-sched="${esc(a.key)}" style="width:auto">${['daily','weekly','manual'].map(x=>`<option value="${x}" ${a.schedule===x?'selected':''}>${x}</option>`).join('')}</select>
        <button class="ghost" data-ag-run="${esc(a.key)}">Run now</button><button class="ghost" data-ag-del="${esc(a.key)}">Delete</button></span></div></div>`).join('')
        +`<p class="muted">${esc(r.honesty||'')}</p>`;
      $('#bizAgentFeed').innerHTML=(r.activity||[]).length
        ? r.activity.map(x=>`<div class="row ws-item"><span>🤖 ${esc(x.summary)}<br><span class="muted">${esc(x.created_at)} UTC · ${esc(x.trigger)} · checked ${x.checked} · prepared ${x.prepared}</span></span></div>`).join('')
        : '<p class="muted">No agent runs yet. Tap Run all agents and your first prepared drafts will appear below.</p>';
      box.querySelectorAll('[data-ag-del]').forEach(el=>el.onclick=async()=>{if(confirm('Delete this agent? Its prepared drafts stay.')){await api('/api/business/agents/'+el.dataset.agDel,{method:'DELETE'});drawAgents();}});
      box.querySelectorAll('[data-ag-toggle]').forEach(el=>el.onchange=async()=>{await api('/api/business/agents/'+el.dataset.agToggle,{method:'PATCH',body:JSON.stringify({enabled:el.checked})});drawAgents();});
      box.querySelectorAll('[data-ag-sched]').forEach(el=>el.onchange=async()=>{await api('/api/business/agents/'+el.dataset.agSched,{method:'PATCH',body:JSON.stringify({schedule:el.value})});drawAgents();});
      box.querySelectorAll('[data-ag-run]').forEach(el=>el.onclick=async()=>{el.disabled=true;el.textContent='Running…';
        try{await saveContentConfig(); const rr=await api('/api/business/agents/run',{method:'POST',body:JSON.stringify({agentKey:el.dataset.agRun})});
          $('#agMsg').textContent='✅ '+rr.runs.map(x=>x.summary).join(' ');
        }catch(e){$('#agMsg').textContent='⚠ '+e.message;}
        drawAgents(); drawDrafts(); drawSocial();});
    }catch{ box.innerHTML='<p class="muted">Agents unavailable right now.</p>'; }
  };
  const saveContentConfig=async()=>{
    const offer=$('#agOffer')?.value?.trim(); if(!offer) return;
    await api('/api/business/agents/content',{method:'PATCH',body:JSON.stringify({config:{businessName:$('#profName').value,businessType:$('#agType').value,offer}})});
  };
  $('#agCreate').onclick=async()=>{try{const rr=await api('/api/business/agents',{method:'POST',body:JSON.stringify({name:$('#agName').value,purpose:$('#agPurpose').value,kind:$('#agKind').value,schedule:$('#agSched').value,config:{businessName:$('#profName').value,businessType:$('#agType').value,offer:$('#agOffer').value}})});
      $('#agMsg').textContent='✅ '+rr.message+' '+rr.warning; $('#agName').value=''; $('#agPurpose').value='';
    }catch(e){$('#agMsg').textContent='⚠ '+e.message;} drawAgents();};
  $('#agRunAll').onclick=async()=>{const b=$('#agRunAll');b.disabled=true;b.textContent='Agents running…';
    try{await saveContentConfig(); const rr=await api('/api/business/agents/run',{method:'POST',body:JSON.stringify({agentKey:'all'})});
      $('#agMsg').textContent='✅ '+rr.message+' Prepared '+rr.runs.reduce((a,x)=>a+x.prepared,0)+' draft(s).';
    }catch(e){$('#agMsg').textContent='⚠ '+e.message;}
    b.disabled=false;b.textContent='▶ Run all agents'; drawAgents(); drawDrafts(); drawSocial();};
  await drawTeam(); drawDrafts(); drawMoney(); drawSocial(); drawAgents();
  if (preset === 'meeting') { const el=$('#mtTitle'); if(el){el.focus(); el.scrollIntoView({block:'center'});} }
  if (preset && BIZ_TEMPLATES[preset]) { const t=BIZ_TEMPLATES[preset]; $('#emSubject').value=t.subject; $('#emBody').value=t.body; $('#emSubject').scrollIntoView({block:'center'}); }
  if (preset === 'team') { const el=$('#emSubject'); if(el) el.scrollIntoView({block:'center'}); }
}

// ---------- Share loop (share1): native share sheet, referral link when
// available so a friend's Premium purchase credits the sharer (20%, manual
// payout — see Account > Refer & earn). Falls back to copying the link.
let dcRefLink = null;
async function shareDeepCurrent(btn) {
  if (!dcRefLink) { try { const r = await api('/api/referral/me'); if (r && r.link) dcRefLink = r.link; } catch {} }
  const url = dcRefLink || 'https://deep-current.onrender.com/?utm_source=share&utm_medium=app&utm_campaign=friend';
  const text = 'Deep Current — personal AI agent with memory, goals and Google tools. Free 15 messages a day, no card. Premium is $4.99/month.';
  if (navigator.share) { try { await navigator.share({ title: 'Deep Current — Personal AI Agent', text, url }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(text + ' ' + url); if (btn) { const o = btn.textContent; btn.textContent = 'Link copied ✓'; setTimeout(() => { btn.textContent = o; }, 2500); } }
  catch { prompt('Copy your Deep Current share link:', url); }
}
async function signInGoogle() {
  try { const { url } = await api('/api/auth/google/url'); location.href = url; }
  catch (e) { alert(e.message); }
}
document.addEventListener('click', async (e) => {
  if (e.target.closest('[data-upgrade]')) { closeHistory(); showView('upgrade'); return; }
  const bizBtn = e.target.closest('[data-biz]');
  if (bizBtn) { openBusiness(bizBtn.dataset.biz); return; }
  const starter = e.target.closest('[data-starter]');
  if (starter) { $('#input').value = starter.dataset.starter; syncComposer(); send(); return; }
  if (e.target.closest('#welcomeSignin')) { signInGoogle(); return; }
  const shareBtn = e.target.closest('[data-share]');
  if (shareBtn) { shareDeepCurrent(shareBtn); return; }
  const cp = e.target.closest('[data-copy]');
  if (cp) {
    const msg = cp.closest('.msg');
    const raw = msg && msg.firstElementChild ? (msg.firstElementChild._raw ?? msg.firstElementChild.textContent) : '';
    const label = cp.textContent;
    try { await navigator.clipboard.writeText(raw); cp.textContent = 'Copied ✓'; }
    catch { prompt('Copy this reply:', raw); }
    setTimeout(() => { cp.textContent = label; }, 2000);
    return;
  }
  const sp = e.target.closest('[data-speak]');
  if (sp) { const msg = sp.closest('.msg'); const label = sp.textContent; sp.textContent = '🔊 Playing…'; const t0 = Date.now(); let done = false; const restore = () => { if (done) return; const left = 3000 - (Date.now() - t0); if (left > 0) { setTimeout(restore, left); return; } done = true; sp.textContent = label; }; speakText(msg ? (msg.firstElementChild._raw ?? msg.firstElementChild.textContent) : '', restore); setTimeout(restore, 12000); return; }
  const b = e.target.closest('[data-report]');
  if (!b) return;
  const reason = prompt('Report this reply — what is wrong with it? (optional)', '') || 'Reported';
  const r = await api('/api/report', { method: 'POST', body: JSON.stringify({ messageId: b.dataset.report === 'last' ? null : b.dataset.report, reason }) });
  alert(r.message || 'Report saved.');
  b.textContent = 'Reported ✓';
});
$('#send').onclick = () => send();
// ---------- Voice to text (dictation, like Muse voice input) ----------
let dictRecog = null, dictBase = '';
function stopDictation() { try { if (dictRecog) dictRecog.stop(); } catch {} dictRecog = null; const b = $('#dictateBtn'); if (b) { b.classList.remove('listening'); b.textContent = '🎤'; b.title = 'Voice to text — tap, speak, it types for you'; } const inp = $('#input'); if (inp) inp.placeholder = 'Message Deep Current…'; }
let dictRecorder = null, dictChunks = [];
async function dictateWithRecorder(btn) {
  // Fallback when the browser has no built-in speech recognition: record audio
  // and transcribe it on the server with Whisper.
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const rec = new MediaRecorder(stream); dictRecorder = rec; dictChunks = [];
    rec.ondataavailable = (e) => { if (e.data.size) dictChunks.push(e.data); };
    rec.onstop = async () => {
      stream.getTracks().forEach(t => t.stop());
      btn.classList.remove('listening'); btn.textContent = '🎤';
      const inp = $('#input'); inp.placeholder = 'Transcribing…';
      try {
        const blob = new Blob(dictChunks, { type: rec.mimeType || 'audio/webm' });
        const b64 = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
        const out = await api('/api/transcribe', { method: 'POST', body: JSON.stringify({ audio: b64 }) });
        if (out.text) { inp.value = (inp.value ? inp.value + ' ' : '') + out.text; syncComposer(); }
        inp.placeholder = 'Message Deep Current…';
      } catch { inp.placeholder = 'Transcription failed — try again.'; }
      dictRecorder = null;
    };
    btn.classList.add('listening'); btn.textContent = '🔴'; btn.title = 'Recording… tap to stop and transcribe';
    $('#input').placeholder = 'Recording… speak now, tap 🎤 to stop';
    rec.start();
  } catch { const inp = $('#input'); if (inp) inp.placeholder = 'Microphone blocked — allow mic access and try again.'; }
}
$('#dictateBtn').onclick = () => {
  if (dictRecorder) { try { dictRecorder.stop(); } catch {} return; }
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const btn = $('#dictateBtn');
  if (!SR) { dictateWithRecorder(btn); return; }
  if (dictRecog) { stopDictation(); return; }
  const rec = new SR(); dictRecog = rec;
  rec.lang = 'en-US'; rec.interimResults = true; rec.continuous = true;
  dictBase = $('#input').value ? $('#input').value + ' ' : '';
  btn.classList.add('listening'); btn.textContent = '🔴'; btn.title = 'Listening… tap to stop';
  $('#input').placeholder = 'Listening… speak now, tap 🎤 to stop';
  rec.onresult = (e) => {
    let interim = '', final = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      if (e.results[i].isFinal) final += e.results[i][0].transcript;
      else interim += e.results[i][0].transcript;
    }
    if (final) dictBase += final;
    $('#input').value = (dictBase + interim).trim(); syncComposer();
  };
  rec.onerror = (e) => { const wasListening = !!dictRecog; stopDictation(); if (wasListening && e && (e.error === 'not-allowed' || e.error === 'service-not-allowed' || e.error === 'audio-capture')) { dictateWithRecorder(btn); } else { const inp = $('#input'); if (inp) inp.placeholder = 'Voice to text did not start here — try again or use the recorder.'; } };
  rec.onend = () => { if (dictRecog) { try { rec.start(); } catch { stopDictation(); } } };
  try { rec.start(); } catch { stopDictation(); }
};
$('#callBtn').onclick = () => { if (callMode) endCall(); else startCall(); };
$('#callStart').onclick = () => { if (!callMode) startCall(); callMuted = false; $('#callMute').textContent = 'Mute mic'; startCallListening(); };
$('#callMute').onclick = () => { callMuted = !callMuted; $('#callMute').textContent = callMuted ? 'Unmute mic' : 'Mute mic'; if (!callMuted && callMode) startCallListening(); else if (callRecog) { try { callRecog.stop(); } catch {} } };
$('#callEnd').onclick = endCall;
$('#input').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } });
$('#input').addEventListener('input', () => { syncComposer(); if ($('#input').value.trim()) setRipple('listening'); });
$('#ripple').addEventListener('click', () => { if (rippleState === 'sleeping') setRipple('waking'); else setRipple('happy'); });
const cab = $('#customizeAvatarBtn'); if (cab) cab.onclick = () => showView('avatar');
document.querySelectorAll('#newChat, #mobileNewChat, #drawerNewChat').forEach(b => b.onclick = () => { closeHistory(); state.convId = null; $('#messages').innerHTML = ''; showView('chat'); loadConvs(); const inp = $('#input'); if (inp) inp.focus(); });
const mhb = $('#mobileHistoryBtn'); if (mhb) mhb.onclick = openHistory;
const hc = $('#historyClose'); if (hc) hc.onclick = closeHistory;
const hb = $('#historyBackdrop'); if (hb) hb.onclick = closeHistory;
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeHistory(); });
document.querySelectorAll('[data-nav]').forEach(b => b.onclick = () => showView(b.dataset.nav));
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
(async () => {
  state.platform = detectPlatform();
  $('#platformNote').textContent = state.platform === 'play' ? 'Google Play build' : '';
  // Google OAuth returns to PUBLIC_URL + '/' with ?code&state — complete sign-in here.
  const q = new URLSearchParams(location.search);
  if (q.get('code') && q.get('state')) {
    try {
      const r = await api('/api/auth/google/complete', { method: 'POST', body: JSON.stringify({ code: q.get('code'), state: q.get('state') }) });
      history.replaceState({}, '', '/');
      alert('Signed in as ' + (r.email || 'Google user') + '.');
    } catch (e) { history.replaceState({}, '', '/'); alert('Google sign-in failed: ' + e.message); }
  }
  if (q.get('ref')) { try { await api('/api/referral/attribute', { method: 'POST', body: JSON.stringify({ code: q.get('ref') }) }); } catch {} history.replaceState({}, '', '/'); }
  if (q.get('signed_in')) { history.replaceState({}, '', '/'); }
  if (q.get('auth_error')) { alert(q.get('auth_error')); history.replaceState({}, '', '/'); }
  try { await refreshAccount(); } catch { $('#usageLine').textContent = 'Waking up… if this stays, refresh the page.'; }
  try { const draft = localStorage.getItem('dc_draft'); const inp0 = $('#input'); if (draft && inp0 && !inp0.value) { inp0.value = draft; syncComposer(); } } catch {}
  applyAvatar();
  applyMode();
  syncOptionsSummary();
  initRipple3D();
  setRipple('idle');
  await Promise.allSettled([loadConvs(), loadFollowups()]);
  if (q.get('view') === 'upgrade') { history.replaceState({}, '', '/'); showView('upgrade'); }
  if (q.get('view') === 'business') { history.replaceState({}, '', '/'); openBusiness(q.get('preset') || null); }
  // Distribution deep links (?try=plan etc.): allowlisted starter prompts
  // prefilled for review — never auto-sent, so a shared/directory link can
  // never burn a visitor's free message or put words in their mouth.
  const TRY_STARTERS = {
    plan: 'Plan my day: ask me my top 3 priorities first, then turn my answers into a simple schedule',
    email: 'Write a short, friendly email I can copy and send — ask me who it is to and what I need to say first',
    groceries: 'Give me a simple 7-day plan to save money on groceries, with a short shopping list',
    explain: 'Explain how AI chatbots work in simple terms, with one everyday example',
    study: 'Quiz me on a topic I choose — ask me the topic and my level first, then ask one question at a time',
    meeting: 'Help me set up a team meeting — ask me the title, date, time and agenda, then I will schedule it in the Business panel',
    team: 'Draft a professional email to my team — ask me what it needs to say first',
    write: 'Help me write something — ask me what it is, who it is for, and the tone I want, then draft it',
  };
  // Own-property + string check: ?try=constructor / ?try=__proto__ must be
  // ignored like any unknown value, not resolved via the prototype chain.
  const tryKey = String(q.get('try') || '').trim().toLowerCase();
  const tryStarter = Object.prototype.hasOwnProperty.call(TRY_STARTERS, tryKey) ? TRY_STARTERS[tryKey] : null;
  if (typeof tryStarter === 'string' && tryStarter) {
    history.replaceState({}, '', '/');
    showView('chat');
    const inp = $('#input');
    if (inp) {
      inp.value = tryStarter; syncComposer();
      const st = $('#rippleStatus'); if (st) st.textContent = 'Starter ready below — edit it if you like, then tap Send. Free: 15 messages a day.';
      const hint = $('#tryHint');
      if (hint) {
        hint.hidden = false;
        const sendBtn = $('#send');
        if (sendBtn) sendBtn.addEventListener('click', () => { hint.hidden = true; }, { once: true });
      }
      // Desktop: focus so Enter sends. Touch: don't pop the keyboard or
      // jump-scroll on landing — just bring the composer into view.
      if (window.matchMedia && window.matchMedia('(pointer: fine)').matches) inp.focus();
      else inp.scrollIntoView({ block: 'nearest' });
    }
  }
})();
