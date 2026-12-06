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
          '<div class="ov-sponsors">' + Array(SPONSOR_SLOTS + 1).join('<div class="ov-slot">Sponsor slot</div>') + '</div>' +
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
