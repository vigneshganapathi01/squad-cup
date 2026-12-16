// UI only (from the ui-work branch). A file instead of an inline script so the site's Content-Security-Policy allows it.
// Loaded in <head>, before app.js. The theme switcher was removed on 15 Nov 2026: the site always uses the Violet theme.
(function () {
  // On desktop the content scrolls inside the frame (#app), so mirror the app's window.scrollTo resets onto it.
  var st = window.scrollTo.bind(window);
  window.scrollTo = function (x, y) {
    st.apply(null, arguments);
    var m = document.getElementById('app');
    if (m) { var top = typeof x === 'object' && x ? x.top : y; if (typeof top === 'number') m.scrollTop = top; }
  };
  // Admin sidebar height = the frame's inner height (greeting top to frame bottom), kept in --side-h for app.css.
  function sideH() {
    var m = document.getElementById('app');
    if (!m) return;
    var cs = getComputedStyle(m);
    var h = m.clientHeight - parseFloat(cs.paddingTop) - Math.min(parseFloat(cs.paddingBottom), 18);
    if (h > 200) document.documentElement.style.setProperty('--side-h', h + 'px');
  }
  window.addEventListener('resize', sideH);
  document.addEventListener('DOMContentLoaded', sideH);
})();

// UI only: show the registration form (#/register) as a pop-up over the page.
// The form markup and its submit handling stay exactly as app.js renders them; this only adds a backdrop and a close button.
(function () {
  var CLOSE_TO = '#/overview';
  function isReg() { return location.hash === '#/register'; }
  function close() { if (isReg()) location.hash = CLOSE_TO; }
  function decorate() {
    // before the tournament starts (registration phase, no stages yet) hide the empty match/performer sections
    try { document.documentElement.classList.toggle('pre-start', typeof S !== 'undefined' && S && S.stages && S.stages.length === 0); } catch (e) {}
    var on = isReg();
    document.documentElement.classList.toggle('reg-popup', on);
    if (!on) return;
    var reg = document.querySelector('#app .reg'), card = reg && reg.querySelector('.card');
    if (!card) return;
    if (!reg.querySelector('.reg-backdrop')) {
      var bd = document.createElement('div');
      bd.className = 'reg-backdrop'; bd.setAttribute('aria-hidden', 'true');
      bd.addEventListener('click', close);
      reg.insertBefore(bd, reg.firstChild);
    }
    if (!card.querySelector('.reg-close')) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'reg-close'; b.setAttribute('aria-label', 'Close registration'); b.innerHTML = '&times;';
      b.addEventListener('click', close);
      card.insertBefore(b, card.firstChild);
      card.setAttribute('role', 'dialog'); card.setAttribute('aria-modal', 'true'); card.setAttribute('aria-label', 'Squad registration');
    }
  }
  // ---- Countdown: tick every second (adds a Secs box) and flip each number when it changes ----
  // Uses the same start time as app.js countdownCard(): the start date at 18:00 IST.
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function tick() {
    var cd = document.querySelector('#app .cd[data-cd]');
    if (!cd) return;
    if (cd.children.length === 3) {
      var s = document.createElement('div'); s.innerHTML = '<b>00</b><span>Secs</span>'; cd.appendChild(s);
    }
    var t = new Date(cd.getAttribute('data-cd') + 'T18:00:00+05:30') - Date.now();
    if (!(t > 0)) return;
    var vals = [Math.floor(t / 864e5), pad(Math.floor(t / 36e5) % 24), pad(Math.floor(t / 6e4) % 60), pad(Math.floor(t / 1e3) % 60)];
    var boxes = cd.querySelectorAll(':scope > div > b');
    for (var i = 0; i < boxes.length && i < 4; i++) {
      var v = String(vals[i]);
      if (boxes[i].textContent !== v) {
        boxes[i].textContent = v;
        boxes[i].classList.remove('flip'); void boxes[i].offsetWidth; boxes[i].classList.add('flip');
      }
    }
  }
  setInterval(tick, 1000);

  // ---- Promo slot under the countdown (placeholder ad: official Free Fire trailer from YouTube) ----
  // ---- Hero countdown: move the countdown into the hero stats row (Prize | Slots | Starts in) ----
  // Matches played / Total kills are always 0 before the start, so the countdown takes their place.
  function heroCd() {
    var stats = document.querySelector('#app .th-stats');
    var cd = document.querySelector('#app .grid.ov .cd[data-cd]');
    var has = !!document.querySelector('#app .th-cd');
    if (stats && cd && !has) {
      var card = cd.closest('.card');
      var date = card && card.querySelector('.small.muted');
      var box = document.createElement('div');
      box.className = 'th-cd';
      box.innerHTML = '<div class="th-cd-l"><b>Starts in</b><span>' + (date ? date.textContent : '') + '</span></div>';
      box.appendChild(cd);
      stats.appendChild(box);
      stats.classList.add('has-cd');
      if (card) card.remove();
      has = true;
    }
    document.documentElement.classList.toggle('hero-cd', has);
  }
  // ---- Before the start: overview layout under the tabs (from the owner's sketch) ----
  //   [ Tournament overview        ][ Organiser & sponsors ]
  //   [ About the organiser (full width)                   ]
  //   [ Ad banner (wide, 8:3)                              ]
  // Placeholder copy below is UI-only until the logic side adds real fields (sponsors, about text) to Settings.
  var ABOUT = 'A community esports organiser running Free Fire tournaments for Indian squads: fair rooms, '
    + 'published points tables and quick payouts. Room IDs and passwords go out on WhatsApp before each match.';
  var SPONSOR_SLOTS = 3;
  var RULEBOOK = 'docs/rulebook.html'; // generated from Don_Justice_General_Rules_GFF_Latin_W05.docx
  var AD = {
    eyebrow: 'Garena Free Fire',
    title: 'New season is live',
    sub: 'Watch the latest official Free Fire trailer.',
    cta: 'Watch trailer',
    href: 'https://www.youtube.com/watch?v=Jq2aIyjWWlQ' // "Booyah Pass S47 - Stellar Scorpions | Free Fire Official" (Garena Free Fire Global)
  };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  // Sponsors from Admin → Ads & sponsors (S.settings.sponsors); with none showing, the empty "Sponsor slot" boxes.
  function sponsorsHtml(st) {
    var sp = (Array.isArray(st.sponsors) ? st.sponsors : []).filter(function (s) {
      return s && s.active && s.name && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+\/=]+$/.test(s.logo || '');
    });
    if (!sp.length) return Array(SPONSOR_SLOTS + 1).join('<div class="ov-slot">Sponsor slot</div>');
    return sp.map(function (s) {
      var inner = '<img src="' + esc(s.logo) + '" alt=""><b>' + esc(s.name) + '</b>';
      return /^https:\/\/[^\s"'<>]+$/.test(s.link || '')
        ? '<a class="ov-slot ov-spon" href="' + esc(s.link) + '" target="_blank" rel="noopener noreferrer sponsored" title="' + esc(s.name) + ' (opens their website)">' + inner + '</a>'
        : '<div class="ov-slot ov-spon">' + inner + '</div>';
    }).join('');
  }
  function day(d) { return d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'; }
  function promo() {
    var col = document.querySelector('#app .th-cd') && document.querySelector('#app .grid.ov>div:first-child');
    if (!col || (col.firstElementChild && col.firstElementChild.classList.contains('ov-pre'))) return;
    var st = (typeof S !== 'undefined' && S && S.settings) || {};
    var org = st.organiser || 'Organiser';
    var facts = [
      ['Game', 'Free Fire · Squad (4 players)'],
      ['Teams', (st.slots || '—') + ' slots'],
      ['Entry', 'Free'],
      ['Prize pool', st.prize || 'Free entry'],
      ['Registration closes', day(st.regCloses)],
      ['Starts', day(st.startDate) + ' · 6:00 PM IST']
    ];
    var box = document.createElement('div');
    box.className = 'ov-pre';
    box.innerHTML =
      '<div class="ov-row">' +
        '<div class="ov-left">' +
        '<section class="card ov-card"><h3 class="ov-h">Tournament overview</h3>' +
          '<p class="ov-lead">' + esc(st.name || '') + ' is a free-to-enter Free Fire squad tournament. Register your team of four, '
            + 'play the group stages and fight through to the final.</p>' +
          '<dl class="ov-facts">' + facts.map(function (f) { return '<div><dt>' + f[0] + '</dt><dd>' + esc(f[1]) + '</dd></div>'; }).join('') + '</dl>' +
        '</section>' +
        '<section class="card ov-rules"><div class="ov-rules-h"><span class="ov-rules-t"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zm4 18H6V4h7v5h5zM8 12h8v2H8zm0 4h8v2H8zm0-8h3v2H8z"/></svg>Rules &amp; Regulations</span><span class="ov-rules-k">Standard regulations</span></div>' +
          '<div class="ov-rules-b"><p>The official rulebook has been published for this tournament. Review the code of conduct, tiebreakers, device and fair-play rules, and the point system:</p>' +
          '<a class="btn ghost ov-rules-btn" href="' + RULEBOOK + '" target="_blank" rel="noopener">Access official rulebook <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3h7v7h-2V6.4l-9.3 9.3-1.4-1.4L17.6 5H14zM5 5h6v2H5v12h12v-6h2v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/></svg></a></div>' +
        '</section>' +
        '</div>' +
        '<section class="card ov-card ov-org"><h3 class="ov-h">Organiser &amp; sponsors</h3>' +
          '<div class="ov-org-main"><img src="art/dj-esports.webp" alt=""><div><span>Organised by</span><b>' + esc(org) + '</b></div></div>' +
          '<div class="ov-sub">Sponsors</div>' +
          '<div class="ov-sponsors">' + sponsorsHtml(st) + '</div>' +
          '<p class="ov-note">Sponsor this tournament: contact the organiser.</p>' +
        '</section>' +
      '</div>' +
      '<section class="card ov-card ov-about"><h3 class="ov-h">About ' + esc(org) + '</h3>' +
        '<div class="ov-about-in"><img src="art/dj-esports.webp" alt=""><p>' + esc(ABOUT) + '</p></div>' +
        '<div class="ov-tags"><span>Free Fire</span><span>India</span><span>Squad tournaments</span><span>Community</span></div>' +
      '</section>' +
      '';
    // The ad spot: the admin's ads (Admin → Ads, drawn by app.js under the header) move here; with no ads, the placeholder.
    var mine = document.querySelector('#app > .ads');
    if (mine) { mine.classList.add('in-ov'); box.appendChild(mine); }
    else { var ph = document.createElement('div'); ph.innerHTML = '<a class="ov-ad" href="' + AD.href + '" target="_blank" rel="noopener noreferrer" aria-label="' + esc(AD.title + ': ' + AD.cta) + ' (opens YouTube)">' +
  '<span class="ov-ad-tag">Ad</span>' +
        '<span class="ov-ad-in"><span class="ov-ad-eb">' + esc(AD.eyebrow) + '</span><span class="ov-ad-t">' + esc(AD.title) + '</span>' +
        '<span class="ov-ad-s">' + esc(AD.sub) + '</span><span class="btn small ov-ad-cta">' + esc(AD.cta) + ' ↗</span></span>' +
      '</a>'; box.appendChild(ph.firstChild); }
    col.insertBefore(box, col.firstChild);
  }
  var _decorate = decorate;
  decorate = function () { _decorate(); heroCd(); tick(); promo(); };

  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && isReg()) close(); });
  window.addEventListener('hashchange', function () { setTimeout(decorate, 0); });
  document.addEventListener('DOMContentLoaded', function () {
    var app = document.getElementById('app');
    if (app) new MutationObserver(decorate).observe(app, { childList: true });
    decorate();
  });
})();

// UI only: phone app layout (≤700px, styled in app.css "Phone app layout").
// Reads the page that app.js already drew; never changes data or actions.
//  - html[data-mr] = current section, so the phone CSS can style each page
//  - .m-bar in the header: logo, tournament name and its state (copied from the hero)
//  - bottom bar "More" button + sheet with the sections that don't fit (copies of the rail links)
//  - schedule: a day heading over the first match of each day; standings: compact rows
(function () {
  var MORE = ['bracket', 'info', 'my-team', 'register', 'staff'];
  var DOTS = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="2.2"/><circle cx="12" cy="12" r="2.2"/><circle cx="19" cy="12" r="2.2"/></svg>';
  function route() { var h = location.hash.replace(/^#\/?/, ''); return h.split(/[/?]/)[0] || 'overview'; }
  function setMore(on) { document.documentElement.classList.toggle('m-more', !!on); var b = document.querySelector('.rail-more'); if (b) b.setAttribute('aria-expanded', on ? 'true' : 'false'); }
  function bar() {
    var top = document.querySelector('.frame>.top'); if (!top) return;
    var mb = top.querySelector('.m-bar');
    if (!mb) { mb = document.createElement('a'); mb.className = 'm-bar'; mb.href = '#/overview'; mb.innerHTML = '<span class="m-logo"></span><span class="m-t"><b></b><span></span></span>'; top.insertBefore(mb, top.firstChild); }
    var img = document.querySelector('#app .th-logo img'), lg = mb.querySelector('.m-logo');
    if (!img) img = document.querySelector('.frame>.top .brand img'); /* screens without the hero: use the header logo */
    var want = img ? img.getAttribute('src') : '';
    if (lg.getAttribute('data-src') !== want) {
      lg.setAttribute('data-src', want); lg.innerHTML = '';
      if (img) { var i = document.createElement('img'); i.src = want; i.alt = ''; lg.appendChild(i); }
      else { var m = document.querySelector('.top .sc-mark'); if (m) lg.appendChild(m.cloneNode(true)); }
    }
    var nm = (typeof S !== 'undefined' && S && S.settings && S.settings.name) || (document.getElementById('brandName') || {}).textContent || '';
    mb.querySelector('b').textContent = nm; mb.setAttribute('aria-label', nm + ' · overview');
    var bd = document.querySelector('#app .th-meta .badge'), st = mb.querySelector('.m-t>span');
    if (bd) { st.textContent = bd.textContent.replace(/^[\s●•]+/, ''); st.className = bd.classList.contains('b-bad') ? 'live' : bd.classList.contains('b-ok') ? 'ok' : ''; }
    var sf = top.querySelector('.staff'); if (sf) sf.setAttribute('aria-label', 'Staff login');
  }
  function more(k) {
    var rail = document.querySelector('.frame>.rail'); if (!rail) return;
    var btn = rail.querySelector('.rail-more');
    if (!btn) {
      btn = document.createElement('button'); btn.type = 'button'; btn.className = 'rail-more';
      btn.setAttribute('aria-haspopup', 'true'); btn.setAttribute('aria-expanded', 'false');
      btn.innerHTML = DOTS + '<span class="rail-lbl">More</span>';
      btn.addEventListener('click', function () { setMore(!document.documentElement.classList.contains('m-more')); });
      rail.appendChild(btn);
      var dim = document.createElement('div'); dim.className = 'm-dim'; dim.addEventListener('click', function () { setMore(false); });
      var sh = document.createElement('nav'); sh.className = 'm-sheet'; sh.setAttribute('aria-label', 'More sections');
      document.body.appendChild(dim); document.body.appendChild(sh);
    }
    var sheet = document.querySelector('.m-sheet'); sheet.innerHTML = '<h4>More</h4>';
    MORE.forEach(function (r) {
      var a = rail.querySelector('a[data-r="' + r + '"]'); if (!a || a.hidden) return;
      var c = a.cloneNode(true); c.removeAttribute('class'); c.classList.toggle('on', r === k); sheet.appendChild(c);
    });
    btn.classList.toggle('on', MORE.indexOf(k) > -1 && !(k === 'register' && !rail.querySelector('.rail-reg[hidden]')));
  }
  function pages(k) {
    if (k === 'schedule') {
      var prev = null;
      document.querySelectorAll('#app .page-body .tw tbody tr').forEach(function (tr) {
        var td = tr.children; if (td.length < 6) return;
        var d = td[0].textContent.trim(), g = td[2].textContent.trim(), key = d + '|' + g;
        tr.classList.toggle('m-newday', key !== prev);
        if (key !== prev) tr.setAttribute('data-day', d + (g ? '  ·  ' + (/^[A-Z] vs [A-Z]$/i.test(g) ? 'Groups ' : '') + g : ''));
        tr.classList.toggle('m-live', !!tr.querySelector('.badge.b-bad'));
        prev = key;
      });
    }
    document.querySelectorAll('#app .card.lb table').forEach(function (t) {
      var r = t.querySelector('tbody tr'); t.classList.toggle('m-std', !!r && r.children.length === 6 && !!r.querySelector('td.rk'));
    });
  }
  function run() {
    var k = route();
    document.documentElement.setAttribute('data-mr', k);
    try { bar(); more(k); pages(k); } catch (e) {}
  }
  window.addEventListener('hashchange', function () { setMore(false); setTimeout(run, 0); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') setMore(false); });
  document.addEventListener('DOMContentLoaded', function () {
    var app = document.getElementById('app'), t;
    if (app) new MutationObserver(function () { clearTimeout(t); t = setTimeout(run, 0); }).observe(app, { childList: true, subtree: true });
    run();
  });
})();

/* UI only: team logo stack moves from beside the title down to the info line (Free Fire · date · status). */
(function () {
  function place() {
    var avs = document.querySelector('#app .th-title .th-avs'), meta = document.querySelector('#app .th-meta');
    if (avs && meta) meta.appendChild(avs);
  }
  document.addEventListener('DOMContentLoaded', function () {
    var app = document.getElementById('app');
    if (app) new MutationObserver(place).observe(app, { childList: true, subtree: true });
    place();
  });
})();

/* V2 theme lab (public site only, temporary): recolour the whole site live.
   Three colour roles (accent, action, win) + the surface tone, presets, native colour pickers, hue sliders,
   a live preview and "Copy CSS" to make a choice permanent. Saved in this browser only. */
(function () {
  var KEY = 'sc-theme-v3';
  var DEF = { acc: '#00d9ff', act: '#2dff2d', win: '#2dff2d', prz: '#ffd600', sh: 205, ss: 14, dk: 0 }; /* Justice Arena colour system */
  var PRESETS = [
    ['Arena', DEF],
    ['Behance', { acc: '#3fc8f4', act: '#ff6a13', win: '#b6ff1a', prz: '#ff6a13', sh: 222, ss: 14, dk: 0 }],
    ['Violet', { acc: '#8a7bff', act: '#ff6a13', win: '#2fd67b', prz: '#f5b81c', sh: 234, ss: 22, dk: 2 }],
    ['Crimson', { acc: '#ff4655', act: '#ffb000', win: '#b6ff1a', prz: '#ffb000', sh: 350, ss: 10, dk: 0 }],
    ['Emerald', { acc: '#2fe39a', act: '#ff6a13', win: '#d4ff3a', prz: '#ff6a13', sh: 168, ss: 14, dk: 0 }],
    ['Gold', { acc: '#f5b81c', act: '#ff5a2a', win: '#b6ff1a', prz: '#f5b81c', sh: 36, ss: 8, dk: 0 }],
    ['Ice', { acc: '#9ad8ff', act: '#4e7dff', win: '#6dffb0', prz: '#eaf6ff', sh: 212, ss: 22, dk: 3 }],
    ['Mono', { acc: '#e6eaf0', act: '#ff6a13', win: '#b6ff1a', prz: '#ffffff', sh: 220, ss: 3, dk: 0 }]
  ];
  var ROLES = [['acc', 'Accent', 'menus, glows, tabs, links'], ['act', 'Action', 'buttons, prize pool'], ['win', 'Win', 'results, top score'], ['prz', 'Prize', 'prize pool tile']];

  function rgb(h) { h = h.replace('#', ''); return [0, 2, 4].map(function (i) { return parseInt(h.substr(i, 2), 16); }); }
  function hex(c) { return '#' + c.map(function (v) { return ('0' + Math.round(v).toString(16)).slice(-2); }).join(''); }
  function toHsl(c) {
    var r = c[0] / 255, g = c[1] / 255, b = c[2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, h = 0, s = 0, d = mx - mn;
    if (d) { s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; }
    return [h, s * 100, l * 100];
  }
  function fromHsl(h, s, l) {
    s /= 100; l /= 100; var a = s * Math.min(l, 1 - l);
    var f = function (n) { var k = (n + h / 30) % 12; return 255 * (l - a * Math.max(-1, Math.min(k - 3, Math.min(9 - k, 1)))); };
    return [f(0), f(8), f(4)];
  }
  function lum(c) { var v = c.map(function (x) { x /= 255; return x <= .03928 ? x / 12.92 : Math.pow((x + .055) / 1.055, 2.4); }); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; }
  function ink(h) { return lum(rgb(h)) > .42 ? '#0b0d12' : '#ffffff'; }
  function vars(t) {
    var o = {};
    ROLES.forEach(function (r) { var k = r[0]; o['--v2-' + k] = t[k]; o['--v2-' + k + '-rgb'] = rgb(t[k]).join(','); o['--v2-' + k + '-ink'] = ink(t[k]); });
    o['--v2-sh'] = String(t.sh); o['--v2-ss'] = t.ss + '%'; o['--v2-dk'] = t.dk + '%';
    return o;
  }
  function apply(t) {
    var st = document.documentElement.style, o = vars(DEF);
    Object.keys(o).forEach(function (k) { st.removeProperty(k); });
    if (!t || same(t, DEF)) { document.documentElement.setAttribute('data-pal', 'arena'); return; } /* exact palette lives in app-v2.css */
    document.documentElement.removeAttribute('data-pal');
    o = vars(t); Object.keys(o).forEach(function (k) { st.setProperty(k, o[k]); });
  }
  function load() { try { var t = JSON.parse(localStorage.getItem(KEY)); return t && t.acc ? Object.assign({}, DEF, t) : null; } catch (e) { return null; } }
  function same(a, b) { return ['acc', 'act', 'win', 'prz', 'sh', 'ss', 'dk'].every(function (k) { return String(a[k]).toLowerCase() === String(b[k]).toLowerCase(); }); }

  var saved = load(); apply(saved);

  document.addEventListener('DOMContentLoaded', function () {
    var cur = Object.assign({}, saved || DEF);
    var btn = document.createElement('button'); btn.type = 'button'; btn.className = 'tl-btn'; btn.setAttribute('aria-expanded', 'false'); btn.setAttribute('aria-controls', 'tl-pan');
    btn.innerHTML = '<i></i><span>Theme</span>';
    var pan = document.createElement('div'); pan.className = 'tl-pan v2'; pan.id = 'tl-pan'; pan.hidden = true; pan.setAttribute('role', 'dialog'); pan.setAttribute('aria-label', 'Theme');
    var h = '<div class="tl-h"><div><b>Theme</b><span>Preview only · saved in this browser</span></div><button type="button" class="tl-x" data-a="close" aria-label="Close">×</button></div>';
    h += '<div class="tl-lbl">Presets</div><div class="tl-pre"></div>';
    h += '<div class="tl-lbl">Colours</div>';
    ROLES.forEach(function (r) {
      h += '<div class="tl-role" data-role="' + r[0] + '"><label class="tl-pick" title="Pick ' + r[1] + ' colour"><input type="color" data-c="' + r[0] + '" aria-label="' + r[1] + ' colour"><i></i></label>' +
        '<div class="tl-rm"><div class="tl-rt"><b>' + r[1] + '</b><code data-x="' + r[0] + '"></code></div><small>' + r[2] + '</small>' +
        '<input type="range" min="0" max="360" class="tl-hue" data-hue="' + r[0] + '" aria-label="' + r[1] + ' hue"></div></div>';
    });
    h += '<div class="tl-lbl">Background</div>';
    h += '<label class="tl-sl">Tint <output data-o="sh"></output><input type="range" min="0" max="360" data-k="sh" class="tl-hue" aria-label="Background tint hue"></label>';
    h += '<label class="tl-sl">Tint strength <output data-o="ss"></output><input type="range" min="0" max="40" data-k="ss" aria-label="Background tint strength"></label>';
    h += '<label class="tl-sl">Brightness <output data-o="dk"></output><input type="range" min="-3" max="8" step="0.5" data-k="dk" aria-label="Background brightness"></label>';
    h += '<div class="tl-lbl">Preview</div><div class="tl-prev"><span class="tl-pv-btn">Join now</span><span class="tl-pv-win">Result published</span><span class="tl-pv-acc">Group A</span><span class="tl-pv-live">Live</span></div>';
    h += '<div class="tl-act"><button type="button" data-a="reset">Reset</button><button type="button" data-a="copy" class="tl-pri">Copy CSS</button></div>';
    pan.innerHTML = h;

    var pre = pan.querySelector('.tl-pre');
    PRESETS.forEach(function (p) {
      var t = p[1], b = document.createElement('button'); b.type = 'button'; b.dataset.p = p[0]; b.title = p[0];
      b.style.setProperty('--pbg', 'hsl(' + t.sh + ' ' + t.ss + '% ' + (10 + t.dk) + '%)');
      b.innerHTML = '<span class="tl-ps"><i style="background:' + t.acc + '"></i><i style="background:' + t.act + '"></i><i style="background:' + t.win + '"></i></span><em>' + p[0] + '</em>';
      pre.appendChild(b);
    });

    function sync() {
      ROLES.forEach(function (r) {
        var k = r[0], c = cur[k];
        pan.querySelector('[data-c="' + k + '"]').value = c;
        pan.querySelector('[data-c="' + k + '"] + i').style.background = c;
        pan.querySelector('[data-x="' + k + '"]').textContent = c.toUpperCase();
        var hs = toHsl(rgb(c)), hue = pan.querySelector('[data-hue="' + k + '"]');
        if (document.activeElement !== hue) hue.value = Math.round(hs[0]);
        hue.style.setProperty('--trk', 'linear-gradient(90deg,' + [0, 60, 120, 180, 240, 300, 360].map(function (x) { return hex(fromHsl(x, Math.max(hs[1], 35), Math.min(Math.max(hs[2], 35), 70))); }).join(',') + ')');
      });
      ['sh', 'ss', 'dk'].forEach(function (k) {
        var inp = pan.querySelector('[data-k="' + k + '"]'); inp.value = cur[k];
        pan.querySelector('[data-o="' + k + '"]').textContent = k === 'sh' ? Math.round(cur.sh) + '°' : k === 'ss' ? cur.ss + '%' : (cur.dk > 0 ? '+' : '') + cur.dk;
      });
      pan.querySelector('[data-k="sh"]').style.setProperty('--trk', 'linear-gradient(90deg,' + [0, 60, 120, 180, 240, 300, 360].map(function (x) { return 'hsl(' + x + ' 45% 30%)'; }).join(',') + ')');
      pan.querySelector('[data-k="ss"]').style.setProperty('--trk', 'linear-gradient(90deg,hsl(' + cur.sh + ' 0% 16%),hsl(' + cur.sh + ' 40% 22%))');
      pan.querySelector('[data-k="dk"]').style.setProperty('--trk', 'linear-gradient(90deg,hsl(' + cur.sh + ' ' + cur.ss + '% 3%),hsl(' + cur.sh + ' ' + cur.ss + '% 22%))');
      [].forEach.call(pre.children, function (b) { var on = same(PRESETS.filter(function (p) { return p[0] === b.dataset.p; })[0][1], cur); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    }
    var raf;
    function set() { cancelAnimationFrame(raf); raf = requestAnimationFrame(function () { apply(cur); sync(); }); try { localStorage.setItem(KEY, JSON.stringify(cur)); } catch (e) {} }

    pan.addEventListener('input', function (e) {
      var el = e.target, d = el.dataset;
      if (d.c) cur[d.c] = el.value;
      else if (d.hue) { var hs = toHsl(rgb(cur[d.hue])); cur[d.hue] = hex(fromHsl(+el.value, Math.max(hs[1], 35), Math.min(Math.max(hs[2], 35), 75))); }
      else if (d.k) cur[d.k] = +el.value;
      else return;
      set();
    });
    pan.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.dataset.p) { cur = Object.assign({}, PRESETS.filter(function (p) { return p[0] === b.dataset.p; })[0][1]); set(); }
      else if (b.dataset.a === 'reset') { cur = Object.assign({}, DEF); try { localStorage.removeItem(KEY); } catch (e) {} apply(null); sync(); }
      else if (b.dataset.a === 'close') toggle(false);
      else if (b.dataset.a === 'copy') {
        var o = vars(cur), css = ':root{' + Object.keys(o).map(function (k) { return k + ':' + o[k]; }).join(';') + '}';
        var done = function () { b.textContent = 'Copied'; setTimeout(function () { b.textContent = 'Copy CSS'; }, 1400); };
        if (navigator.clipboard) navigator.clipboard.writeText(css).then(done, function () { window.prompt('Copy this CSS', css); });
        else window.prompt('Copy this CSS', css);
      }
    });
    function toggle(open) { pan.hidden = !open; btn.setAttribute('aria-expanded', String(open)); if (open) { sync(); pan.querySelector('.tl-pre button').focus(); } else btn.focus(); }
    btn.addEventListener('click', function () { toggle(pan.hidden); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !pan.hidden) toggle(false); });
    document.addEventListener('pointerdown', function (e) { if (!pan.hidden && !pan.contains(e.target) && !btn.contains(e.target)) toggle(false); });
    document.body.appendChild(btn); document.body.appendChild(pan); sync();
  });
})();

/* UI only: match cards show 4 team logos and a correct "+N" for the rest. */
(function () {
  var KEEP = 4;
  function trim() {
    document.querySelectorAll('#app .mcard .avs:not([data-trim])').forEach(function (box) {
      var avs = box.querySelectorAll(':scope > .av'), more = box.querySelector(':scope > .small, :scope > em');
      var extra = more ? parseInt(more.textContent.replace(/\D/g, ''), 10) || 0 : 0, total = avs.length + extra;
      box.setAttribute('data-trim', '');
      if (avs.length <= KEEP) return;
      for (var i = KEEP; i < avs.length; i++) avs[i].hidden = true;
      if (!more) { more = document.createElement('span'); more.className = 'small muted'; box.appendChild(more); }
      more.textContent = '+' + (total - KEEP);
      box.setAttribute('aria-label', total + ' teams');
    });
  }
  document.addEventListener('DOMContentLoaded', function () {
    var app = document.getElementById('app');
    if (app) new MutationObserver(trim).observe(app, { childList: true, subtree: true });
    trim();
  });
})();

/* UI only (V2): section titles get a small context note on the right, counted from what is already on the page. */
(function () {
  function count(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
  function note(h) {
    var box = h.nextElementSibling, n; if (!box) return '';
    if ((n = box.querySelectorAll('.mcard').length)) return count(n, 'match', 'matches');
    if (box.matches('.card.lb') && (n = box.querySelectorAll('tbody tr').length)) return count(n, 'team', 'teams');
    if (box.querySelector('.prow')) return 'Whole tournament';
    return '';
  }
  function titles() {
    document.querySelectorAll('#app .page-body h2:not([data-ctx])').forEach(function (h) {
      var t = note(h); h.setAttribute('data-ctx', t); if (!t) return;
      var s = document.createElement('span'); s.className = 'h2-ctx'; s.textContent = t; h.appendChild(s);
    });
  }

  /* Match result page: title, date and map become one strip, with the top three teams on a panel below.
     Everything is read from the heading and the result table the page already shows. */
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function matchHead() {
    if (!/^#\/match\//.test(location.hash)) return;
    var app = document.getElementById('app'), h1 = app.querySelector(':scope > h1'), sub = app.querySelector(':scope > h1 + .sub'), card = app.querySelector(':scope > .card.lb');
    if (!h1 || !sub || !card) return;
    var name = h1.textContent.split(' · '), info = sub.textContent.split(' · '), when = info.slice(1).join(' · ').split(', ');
    var match = name.pop(), time = when.pop(), wrap = el('section', 'mh'), strip = el('div', 'mh-strip');
    h1.textContent = ''; h1.appendChild(el('span', 'mh-where', name.join(' · '))); h1.appendChild(document.createTextNode(' ')); h1.appendChild(el('span', 'mh-no', match));
    sub.textContent = ''; sub.appendChild(el('b', 'mh-time', time)); sub.appendChild(el('span', 'mh-date', when.join(', ')));
    var tags = el('div', 'mh-tags'); if (info[0]) tags.appendChild(el('span', 'mh-map', info[0])); tags.appendChild(el('span', 'badge b-ok', 'Completed'));
    app.insertBefore(wrap, h1); strip.appendChild(h1); strip.appendChild(sub); strip.appendChild(tags); wrap.appendChild(strip);

    var table = card.querySelector('table.res-table'), heads = table ? table.querySelectorAll('thead th') : [];
    if (!table || !/team kills/i.test(heads[heads.length - 3] ? heads[heads.length - 3].textContent : '')) return;
    var pod = el('ol', 'mh-pod');
    table.querySelectorAll('tbody.res-grp').forEach(function (g) {
      var td = g.querySelector('tr').children, place = td[0].textContent.trim(), tn = td[1].querySelector('.tn'), n = td.length;
      if (!/^[123]$/.test(place) || !tn) return;
      var li = el('li', 'p' + place), av = tn.querySelector('.av, img'), nm = tn.querySelector('.av + span, img + span');
      li.appendChild(el('span', 'mh-place', place === '1' ? 'Booyah' : place === '2' ? '2nd' : '3rd'));
      if (av) { av = av.cloneNode(true); av.classList.add('mh-av'); li.appendChild(av); }
      li.appendChild(el('b', 'mh-team', (nm || tn).textContent.trim()));
      var st = el('span', 'mh-stats');
      [[td[n - 3], 'Kills'], [td[n - 2], 'Pos pts'], [td[n - 1], 'Total']].forEach(function (x) { var i = el('span'); i.appendChild(el('b', '', x[0].textContent.trim())); i.appendChild(document.createTextNode(x[1])); st.appendChild(i); });
      li.appendChild(st); pod.appendChild(li);
    });
    if (pod.children.length) wrap.appendChild(pod);
  }
  function run() { try { titles(); matchHead(); } catch (e) {} }
  document.addEventListener('DOMContentLoaded', function () {
    var app = document.getElementById('app');
    if (app) new MutationObserver(run).observe(app, { childList: true, subtree: true });
    run();
  });
})();

/* UI only (V2, Overview): the live match reads as one strip. Time and date are split from the text already there,
   and the tournament logo is repeated, faded, on the right. */
(function () {
  function strip() {
    if (document.documentElement.getAttribute('data-mr') !== 'overview') return;
    document.querySelectorAll('#app .mcard.is-live:not([data-strip])').forEach(function (c) {
      c.setAttribute('data-strip', '');
      var w = c.querySelector(':scope > .mtitle + .small'), p = w ? w.textContent.trim().split(' \u00b7 ') : [];
      if (w && p.length === 2) {
        w.textContent = ''; w.classList.add('lv-when');
        var t = document.createElement('b'), d = document.createElement('span');
        t.className = 'lv-time'; t.textContent = p[1]; d.className = 'lv-date'; d.textContent = p[0];
        w.appendChild(t); w.appendChild(document.createTextNode(' ')); w.appendChild(d);
      }
      var logo = document.querySelector('#app .th-logo img');
      if (logo) { var m = logo.cloneNode(); m.removeAttribute('id'); m.removeAttribute('style'); m.className = 'lv-mark'; m.alt = ''; m.setAttribute('aria-hidden', 'true'); c.appendChild(m); }
    });
    document.querySelectorAll('#app .card').forEach(function (c) { var r = c.querySelector(':scope > .prow .rk'); if (r) r.classList.add('lead'); });
  }
  function run() { try { strip(); } catch (e) {} }
  document.addEventListener('DOMContentLoaded', function () {
    var app = document.getElementById('app');
    if (app) new MutationObserver(run).observe(app, { childList: true, subtree: true });
    new MutationObserver(run).observe(document.documentElement, { attributes: true, attributeFilter: ['data-mr'] });
    run();
  });
})();

/* UI only (V2, every screen): tag LIVE badges and the login card so the stylesheet can reach them. */
(function () {
  function run() {
    try {
      document.querySelectorAll('#app .badge.b-bad:not(.b-live)').forEach(function (b) { if (/^\W*live\b/i.test(b.textContent)) b.classList.add('b-live'); });
      document.querySelectorAll('#app .card:not(.lit)>form[data-form$="login"]').forEach(function (f) { f.parentNode.classList.add('lit'); });
    } catch (e) {}
  }
  document.addEventListener('DOMContentLoaded', function () {
    var app = document.getElementById('app');
    if (app) new MutationObserver(run).observe(app, { childList: true, subtree: true });
    run();
  });
})();

/* UI only: one green button per screen. The main action gets .btn-main; every other button takes the cyan gradient in the stylesheet.
   A page's own action comes first (Sign in, Save settings), then the header button. Small symbol and delete buttons stay quiet. */
(function () {
  function pick() {
    var app = document.getElementById('app'); if (!app) return;
    var all = [].slice.call(app.querySelectorAll('.btn')).filter(function (b) { return b.offsetParent && !b.closest('.tl-pan'); });
    var fill = all.filter(function (b) { return !b.matches('.ghost,.red') && !b.closest('td'); });
    var big = fill.filter(function (b) { return !b.matches('.small') && !b.closest('.th'); });
    var main = big[0] || fill.filter(function (b) { return b.closest('.th'); })[0] || fill.filter(function (b) { return b.matches('button') && !b.matches('.ov-ad-cta'); })[0];
    app.querySelectorAll('.btn-main').forEach(function (b) { if (b !== main) b.classList.remove('btn-main'); });
    if (main) main.classList.add('btn-main');
    all.forEach(function (b) { var t = b.textContent.trim(); b.classList.toggle('btn-quiet', t.length < 2 || /^(delete|remove|reject|reset)\b/i.test(t)); });
  }
  function run() { try { pick(); } catch (e) {} }
  document.addEventListener('DOMContentLoaded', function () {
    var app = document.getElementById('app');
    if (app) new MutationObserver(run).observe(app, { childList: true, subtree: true });
    new MutationObserver(run).observe(document.documentElement, { attributes: true, attributeFilter: ['data-mr'] });
    run();
  });
})();
