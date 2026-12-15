// Honest-feedback poll — 3 questions, no signup, dismissible.
// Q1 like it? Q2 what worked? Q3 what's confusing / what should we fix?
(function () {
  var CFG = {"site": "deep-current", "name": "Deep Current", "endpoint": "/api/feedback", "adminEndpoint": "/api/owner/feedback", "accent": "#0e7c9c", "panel": "#0a2233", "text": "#eaf6fb", "border": "#24506b", "audiences": [["visitor", "Just trying it"], ["user", "Regular user"], ["creator", "Creator / builder"]], "workedHint": "e.g. Ripple, memory, Gmail/Calendar, price\u2026"};
  var KEY = 'honest-feedback-' + CFG.site;
  try {
    var prev = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (prev && prev.until > Date.now()) { /* snoozed/done: still allow admin view below */ }
    else build();
  } catch (e) { build(); }
  adminView();

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function snooze(days) { try { localStorage.setItem(KEY, JSON.stringify({ until: Date.now() + days * 864e5 })); } catch (e) {} }

  function build() {
    var style = document.createElement('style');
    style.textContent =
      '.hfb-btn{position:fixed;right:14px;bottom:76px;z-index:9998;background:' + CFG.accent + ';color:#fff;border:0;border-radius:999px;padding:10px 16px;font:600 14px system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.35);cursor:pointer}' +
      '.hfb-panel{position:fixed;right:14px;bottom:76px;z-index:9999;width:min(340px,calc(100vw - 28px));background:' + CFG.panel + ';color:' + CFG.text + ';border:1px solid ' + CFG.border + ';border-radius:16px;padding:16px;font:14px/1.45 system-ui,sans-serif;box-shadow:0 12px 40px rgba(0,0,0,.45)}' +
      '.hfb-panel h3{margin:0 24px 4px 0;font-size:16px}.hfb-panel p{margin:0 0 10px;opacity:.85}' +
      '.hfb-x{position:absolute;top:8px;right:12px;background:none;border:0;color:inherit;font-size:18px;cursor:pointer}' +
      '.hfb-likes{display:flex;gap:6px;flex-wrap:wrap;margin:6px 0 10px}' +
      '.hfb-likes button{background:transparent;color:inherit;border:1px solid ' + CFG.border + ';border-radius:999px;padding:6px 10px;cursor:pointer;font:inherit}' +
      '.hfb-likes button[aria-pressed="true"]{background:' + CFG.accent + ';color:#fff;border-color:' + CFG.accent + '}' +
      '.hfb-panel label{display:block;margin:8px 0 4px;font-weight:600}' +
      '.hfb-panel textarea,.hfb-panel select{width:100%;box-sizing:border-box;background:rgba(127,127,127,.12);color:inherit;border:1px solid ' + CFG.border + ';border-radius:10px;padding:8px;font:inherit}' +
      '.hfb-send{margin-top:12px;width:100%;background:' + CFG.accent + ';color:#fff;border:0;border-radius:999px;padding:10px;font:600 14px system-ui,sans-serif;cursor:pointer}' +
      '.hfb-note{font-size:12px;opacity:.7;margin-top:8px}';
    document.head.appendChild(style);

    var btn = document.createElement('button');
    btn.className = 'hfb-btn'; btn.type = 'button'; btn.textContent = '💬 Honest feedback?';
    btn.setAttribute('aria-label', 'Give honest feedback about ' + CFG.name);
    document.body.appendChild(btn);

    btn.onclick = function () {
      btn.remove();
      var like = '';
      var panel = document.createElement('div');
      panel.className = 'hfb-panel'; panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-label', 'Honest feedback poll');
      panel.innerHTML =
        '<button class="hfb-x" type="button" aria-label="Close feedback poll">×</button>' +
        '<h3>Honest feedback?</h3><p>30 seconds, no signup. Tell us straight — good or bad, it helps us fix the right things.</p>' +
        '<label>1. Do you like ' + esc(CFG.name) + ' so far?</label>' +
        '<div class="hfb-likes">' +
        [['love', '😍 Love it'], ['like', '👍 Like it'], ['meh', '😐 Meh'], ['no', '👎 Not for me']].map(function (o) {
          return '<button type="button" data-like="' + o[0] + '" aria-pressed="false">' + o[1] + '</button>';
        }).join('') + '</div>' +
        '<label for="hfb-aud">I am a…</label><select id="hfb-aud">' +
        CFG.audiences.map(function (a) { return '<option value="' + a[0] + '">' + a[1] + '</option>'; }).join('') + '</select>' +
        '<label for="hfb-worked">2. What worked for you?</label>' +
        '<textarea id="hfb-worked" rows="2" maxlength="600" placeholder="' + esc(CFG.workedHint) + '"></textarea>' +
        '<label for="hfb-fix">3. What was confusing, or what should we fix?</label>' +
        '<textarea id="hfb-fix" rows="2" maxlength="600" placeholder="Be blunt — what nearly made you leave?"></textarea>' +
        '<input id="hfb-website" type="text" tabindex="-1" autocomplete="off" style="position:absolute;left:-9999px" aria-hidden="true">' +
        '<button class="hfb-send" type="button">Send honest feedback</button>' +
        '<div class="hfb-note">Anonymous unless you are signed in. We read every response.</div>';
      document.body.appendChild(panel);
      panel.querySelector('.hfb-x').onclick = function () { snooze(14); panel.remove(); };
      panel.querySelectorAll('[data-like]').forEach(function (b) {
        b.onclick = function () {
          like = b.getAttribute('data-like');
          panel.querySelectorAll('[data-like]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
        };
      });
      panel.querySelector('.hfb-send').onclick = function () {
        var send = panel.querySelector('.hfb-send');
        send.disabled = true; send.textContent = 'Sending…';
        fetch(CFG.endpoint, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            like: like, audience: panel.querySelector('#hfb-aud').value,
            worked: panel.querySelector('#hfb-worked').value,
            fix: panel.querySelector('#hfb-fix').value,
            website: panel.querySelector('#hfb-website').value,
            page: location.pathname
          })
        }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
          .then(function (r) {
            if (!r.ok) throw new Error(r.j.error || 'Could not send');
            snooze(90);
            panel.innerHTML = '<button class="hfb-x" type="button" aria-label="Close">×</button><h3>Thank you 🙏</h3><p>Got it — honest feedback like yours is exactly how ' + esc(CFG.name) + ' gets better.</p>';
            panel.querySelector('.hfb-x').onclick = function () { panel.remove(); };
          })
          .catch(function (e) { send.disabled = false; send.textContent = 'Send honest feedback'; alert(e.message); });
      };
    };
  }

  // Admin/owner-only view: silently does nothing for everyone else.
  function adminView() {
    fetch(CFG.adminEndpoint).then(function (r) { return r.ok ? r.json() : null; }).then(function (data) {
      if (!data || !data.summary) return;
      var b = document.createElement('button');
      b.type = 'button'; b.textContent = '📋 Feedback (' + data.summary.total + ')';
      b.style.cssText = 'position:fixed;left:14px;bottom:76px;z-index:9998;background:#222;color:#fff;border:1px solid #555;border-radius:999px;padding:9px 14px;font:600 13px system-ui,sans-serif;cursor:pointer';
      document.body.appendChild(b);
      b.onclick = function () {
        var old = document.getElementById('hfb-admin'); if (old) { old.remove(); return; }
        var s = data.summary, box = document.createElement('div');
        box.id = 'hfb-admin';
        box.style.cssText = 'position:fixed;left:14px;bottom:124px;z-index:9999;width:min(420px,calc(100vw - 28px));max-height:65vh;overflow:auto;background:#14141c;color:#f2f2f5;border:1px solid #444;border-radius:16px;padding:16px;font:13px/1.5 system-ui,sans-serif;box-shadow:0 12px 40px rgba(0,0,0,.5)';
        box.innerHTML = '<h3 style="margin:0 0 6px">Honest feedback — ' + esc(CFG.name) + '</h3>' +
          '<p style="margin:0 0 10px;opacity:.85">Total ' + s.total + ' · 😍 ' + (s.likes.love || 0) + ' · 👍 ' + (s.likes.like || 0) + ' · 😐 ' + (s.likes.meh || 0) + ' · 👎 ' + (s.likes.no || 0) + '</p>' +
          (data.responses.length ? data.responses.map(function (r) {
            return '<div style="border-top:1px solid #333;padding:8px 0"><b>' + esc(r.like || '—') + '</b> · ' + esc(r.audience || '') + ' · ' + esc(r.page || '') + ' · ' + esc(new Date(r.at).toLocaleString()) +
              (r.worked ? '<br>✅ ' + esc(r.worked) : '') + (r.fix ? '<br>🔧 ' + esc(r.fix) : '') + '</div>';
          }).join('') : '<p>No responses yet.</p>');
        document.body.appendChild(box);
      };
    }).catch(function () {});
  }
})();
