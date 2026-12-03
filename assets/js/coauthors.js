/* HABITS Lab — publications: co-author ego network + ranked list.
   Built from the publication list already on the page, so it updates
   whenever the publications do. Clicking a person filters the list. */
(function () {
  'use strict';
  var box = document.getElementById('coauthors');
  var list = document.getElementById('pub-list');
  if (!box || !list) return;

  var EGO = box.dataset.ego;
  var SVGNS = 'http://www.w3.org/2000/svg';
  var S = 720, C = S / 2, R_MIN = 98, R_MAX = 318, EGO_R = 26;
  var LIST_START = 12;

  var aliases = {};
  try { aliases = JSON.parse(document.getElementById('coauthor-aliases').textContent) || {}; } catch (e) { /* no aliases */ }
  var members = (list.dataset.members || '').split('|').map(function (s) { return s.trim(); })
    .filter(function (s) { return s && s !== EGO; });

  function canon(n) { n = n.replace(/\s+/g, ' ').trim(); return aliases[n] || n; }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function short(n) { var p = n.split(' '); return p.length > 2 ? p[0] + ' ' + p[p.length - 1] : n; }
  function initials(n) { var p = n.split(' '); return (p[0][0] + p[p.length - 1][0]).toUpperCase(); }
  function isMember(n) {
    var p = n.split(' ');
    return members.some(function (m) { var q = m.split(' '); return q[0] === p[0] && q[q.length - 1] === p[p.length - 1]; });
  }

  /* ---------- collect co-authors from the page ---------- */
  var people = {}, pairs = {}, papers = 0;
  list.querySelectorAll('.pub').forEach(function (li) {
    var el = li.querySelector('.pub-authors');
    if (!el) return;
    var seen = {}, names = [];
    el.textContent.split(/,\s*|\s+and\s+/).forEach(function (raw) {
      var n = canon(raw);
      if (!n || /^(…|\.\.\.|et al\.?)$/.test(n) || seen[n]) return;
      seen[n] = true; names.push(n);
    });
    if (!seen[EGO]) return;
    papers++;
    names = names.filter(function (n) { return n !== EGO; });
    li.dataset.coauthors = '|' + names.join('|') + '|';
    var year = parseInt(li.dataset.year, 10);
    names.forEach(function (n, i) {
      var p = people[n] || (people[n] = { name: n, n: 0, first: Infinity, last: -Infinity });
      p.n++;
      if (year) { p.first = Math.min(p.first, year); p.last = Math.max(p.last, year); }
      for (var j = i + 1; j < names.length; j++) {
        var k = n < names[j] ? n + '\u0000' + names[j] : names[j] + '\u0000' + n;
        pairs[k] = (pairs[k] || 0) + 1;
      }
    });
  });

  var alters = Object.keys(people).map(function (k) { return people[k]; })
    .sort(function (a, b) { return b.n - a.n || a.name.localeCompare(b.name); });
  if (!alters.length) return;
  var maxN = alters[0].n;

  var nb = {};
  alters.forEach(function (p) { nb[p.name] = {}; p.member = isMember(p.name); });
  var edges = Object.keys(pairs).map(function (k) {
    var ab = k.split('\u0000');
    nb[ab[0]][ab[1]] = pairs[k]; nb[ab[1]][ab[0]] = pairs[k];
    return { a: ab[0], b: ab[1], w: pairs[k] };
  });

  /* ---------- sectors: each frequent collaborator anchors a slice of the circle,
     everyone else sits next to the frequent collaborator they share most papers with ---------- */
  var HUB_MIN = 5;
  var hubs = alters.filter(function (p) { return p.n >= HUB_MIN; });
  if (!hubs.length) hubs = alters.slice(0, 1);
  var sectors = {}, solo = [];
  hubs.forEach(function (h) { sectors[h.name] = [h]; });
  alters.forEach(function (p) {
    if (sectors[p.name] && sectors[p.name][0] === p) return;
    var best = null, bw = 0;
    hubs.forEach(function (h) {
      var w = nb[p.name][h.name] || 0;
      if (w > bw) { bw = w; best = h; }
    });
    if (best) sectors[best.name].push(p); else solo.push(p);
  });
  // chain hubs so that collaborators who publish together sit side by side
  var order = [hubs[0]], left = hubs.slice(1);
  while (left.length) {
    var cur = order[order.length - 1], bi = 0, bv = -1;
    left.forEach(function (h, i) {
      var v = (nb[cur.name][h.name] || 0) * 100 + h.n;
      if (v > bv) { bv = v; bi = i; }
    });
    order.push(left.splice(bi, 1)[0]);
  }
  var clusters = order.map(function (h) { return sectors[h.name]; });
  if (solo.length) clusters.push(solo);

  /* ---------- radial layout: more papers = closer and bigger ---------- */
  alters.forEach(function (p) {
    var t = maxN > 1 ? Math.log(p.n) / Math.log(maxN) : 0;
    p.r0 = R_MAX - (R_MAX - R_MIN) * t;
    p.s = 3.5 + 2.2 * Math.sqrt(p.n);
    p.need = (2 * p.s + 7) / p.r0;
  });
  var GAP = 0.07, seq = [];
  clusters.forEach(function (c) {
    // strongest collaborators in the middle of their group's sector
    var mid = [];
    c.slice().sort(function (a, b) { return b.n - a.n; })
      .forEach(function (p, i) { if (i % 2) mid.unshift(p); else mid.push(p); });
    seq.push(mid);
  });
  // every sector gets at least MIN_SECTOR radians so neighbouring labels have room
  var MIN_SECTOR = 0.34;
  var widths = seq.map(function (c) { return c.reduce(function (t, p) { return t + p.need; }, 0); });
  var total = widths.reduce(function (s, w) { return s + GAP + Math.max(w, MIN_SECTOR); }, 0);
  var k = 2 * Math.PI / total;
  var ang = -Math.PI / 2 - Math.max(widths[0], MIN_SECTOR) * k / 2;
  seq.forEach(function (c, ci) {
    var pad = Math.max(0, MIN_SECTOR - widths[ci]) / 2;
    ang += pad * k;
    c.forEach(function (p) {
      var a = ang + p.need * k / 2;
      p.x = C + p.r0 * Math.cos(a); p.y = C + p.r0 * Math.sin(a);
      ang += p.need * k;
    });
    ang += (pad + GAP) * k;
  });
  // nudge apart any nodes that still overlap
  for (var r = 0; r < 160; r++) {
    for (var i = 0; i < alters.length; i++) {
      var p = alters[i];
      for (var j = i + 1; j < alters.length; j++) {
        var q = alters[j], dx = q.x - p.x, dy = q.y - p.y, d = Math.sqrt(dx * dx + dy * dy) || 0.01, min = p.s + q.s + 3;
        if (d < min) { var m = (min - d) / d / 2; p.x -= dx * m; p.y -= dy * m; q.x += dx * m; q.y += dy * m; }
      }
      var ex = p.x - C, ey = p.y - C, er = Math.sqrt(ex * ex + ey * ey) || 1;
      var target = Math.max(er + (p.r0 - er) * 0.15, EGO_R + p.s + 6);
      p.x = C + ex / er * target; p.y = C + ey / er * target;
    }
  }

  /* ---------- draw ---------- */
  function el(tag, attrs, parent) {
    var e = document.createElementNS(SVGNS, tag);
    Object.keys(attrs).forEach(function (a) { e.setAttribute(a, attrs[a]); });
    if (parent) parent.appendChild(e);
    return e;
  }
  var svg = document.getElementById('coauthor-svg');
  svg.setAttribute('viewBox', '0 0 ' + S + ' ' + S);
  var gAlt = el('g', { 'class': 'net-ties' }, svg);
  var gEgo = el('g', { 'class': 'net-spokes' }, svg);
  var gNodes = el('g', {}, svg);
  var byName = {};
  alters.forEach(function (p) { byName[p.name] = p; });

  edges.forEach(function (e) {
    var a = byName[e.a], b = byName[e.b];
    e.el = el('line', { x1: a.x.toFixed(1), y1: a.y.toFixed(1), x2: b.x.toFixed(1), y2: b.y.toFixed(1),
      'class': 'net-edge net-edge--tie', 'stroke-width': (0.6 + 0.5 * Math.sqrt(e.w)).toFixed(2) }, gAlt);
  });
  alters.forEach(function (p) {
    p.spoke = el('line', { x1: C, y1: C, x2: p.x.toFixed(1), y2: p.y.toFixed(1),
      'class': 'net-edge net-edge--spoke', 'stroke-width': (0.7 + 0.7 * Math.sqrt(p.n)).toFixed(2) }, gEgo);
  });

  var egoG = el('g', { 'class': 'net-node net-node--ego' }, gNodes);
  el('circle', { cx: C, cy: C, r: EGO_R }, egoG);
  el('text', { x: C, y: C, dy: '.35em', 'text-anchor': 'middle', 'class': 'net-ego-initials' }, egoG).textContent = initials(EGO);
  el('text', { x: C, y: C + EGO_R + 16, 'text-anchor': 'middle', 'class': 'net-label net-label--ego' }, egoG).textContent = EGO;

  alters.forEach(function (p) {
    var g = el('g', { 'class': 'net-node' + (p.member ? ' net-node--member' : ''), tabindex: '0', role: 'button',
      'aria-label': p.name + ', ' + p.n + ' paper' + (p.n === 1 ? '' : 's') + ' together' }, gNodes);
    el('circle', { cx: p.x.toFixed(1), cy: p.y.toFixed(1), r: p.s.toFixed(1) }, g);
    if (p.n >= 7) el('text', { x: p.x.toFixed(1), y: p.y.toFixed(1), dy: '.35em', 'text-anchor': 'middle', 'class': 'net-count' }, g).textContent = p.n;
    if (p.n >= 3) {
      var dx = p.x - C, dy = p.y - C, d = Math.sqrt(dx * dx + dy * dy) || 1, ux = dx / d, uy = dy / d;
      var t = el('text', { x: (p.x + ux * (p.s + 5)).toFixed(1), y: (p.y + uy * (p.s + 5)).toFixed(1),
        dy: uy > 0.6 ? '.8em' : uy < -0.6 ? '-.2em' : '.35em',
        'text-anchor': ux > 0.25 ? 'start' : ux < -0.25 ? 'end' : 'middle',
        'class': 'net-label' + (p.n >= 8 ? '' : ' net-label--minor') }, g);
      t.textContent = short(p.name);
    }
    p.g = g;
    g.addEventListener('mouseenter', function () { focus(p.name); });
    g.addEventListener('mouseleave', function () { focus(null); });
    g.addEventListener('focus', function () { focus(p.name); });
    g.addEventListener('blur', function () { focus(null); });
    g.addEventListener('click', function () { select(p.name); });
    g.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(p.name); } });
  });

  /* ---------- ranked list ---------- */
  var ol = document.getElementById('coauthor-list');
  var moreBtn = document.getElementById('coauthor-more');
  alters.forEach(function (p, i) {
    var li = document.createElement('li');
    if (i >= LIST_START) li.hidden = true;
    li.innerHTML = '<button type="button" class="coauthor-row' + (p.member ? ' is-member' : '') + '" aria-pressed="false">' +
      '<span class="coauthor-name">' + esc(p.name) + '</span>' +
      '<span class="coauthor-bar"><span style="width:' + (100 * p.n / maxN).toFixed(1) + '%"></span></span>' +
      '<span class="coauthor-n">' + p.n + '</span></button>';
    var b = li.firstChild;
    b.addEventListener('mouseenter', function () { focus(p.name, true); });
    b.addEventListener('mouseleave', function () { focus(null); });
    b.addEventListener('click', function () { select(p.name); });
    p.row = b;
    ol.appendChild(li);
  });
  if (alters.length > LIST_START) {
    moreBtn.hidden = false;
    moreBtn.textContent = 'Show all ' + alters.length + ' co-authors';
    moreBtn.addEventListener('click', function () {
      var open = moreBtn.getAttribute('aria-expanded') === 'true';
      ol.querySelectorAll('li').forEach(function (li, i) { if (i >= LIST_START) li.hidden = open; });
      moreBtn.setAttribute('aria-expanded', String(!open));
      moreBtn.textContent = open ? 'Show all ' + alters.length + ' co-authors' : 'Show fewer';
    });
  }

  document.getElementById('coauthor-summary').textContent =
    alters.length + ' co-authors across ' + papers + ' papers · ' + edges.length + ' ties between co-authors';

  /* ---------- highlight, tooltip, filter ---------- */
  var tip = document.getElementById('coauthor-tip');
  var selected = null;

  function focus(name, noTip) {
    var show = name || selected;
    svg.classList.toggle('has-focus', !!show);
    alters.forEach(function (p) {
      var on = !!show && (p.name === show || !!nb[show][p.name]);
      p.g.classList.toggle('is-on', on);
      p.g.classList.toggle('is-current', p.name === show);
      p.spoke.classList.toggle('is-on', p.name === show);
    });
    edges.forEach(function (e) { e.el.classList.toggle('is-on', !!show && (e.a === show || e.b === show)); });
    if (name && !noTip) {
      var p = byName[name], sr = svg.getBoundingClientRect(), fr = svg.parentNode.getBoundingClientRect(), scale = sr.width / S;
      var years = p.first === Infinity ? '' : ' · ' + (p.first === p.last ? p.first : p.first + '–' + p.last);
      var shared = Object.keys(nb[name]).length;
      tip.innerHTML = '<strong>' + esc(p.name) + '</strong>' +
        '<span>' + p.n + ' paper' + (p.n === 1 ? '' : 's') + ' together' + years + '</span>' +
        (shared ? '<span>' + shared + ' shared co-author' + (shared === 1 ? '' : 's') + '</span>' : '') +
        (p.member ? '<span class="coauthor-tip-tag">Lab member</span>' : '');
      tip.style.left = Math.min(Math.max(sr.left - fr.left + p.x * scale, 90), fr.width - 90) + 'px';
      tip.style.top = (sr.top - fr.top + (p.y - p.s) * scale) + 'px';
      tip.hidden = false;
    } else {
      tip.hidden = true;
    }
  }

  var status = document.getElementById('coauthor-status');
  function select(name) {
    selected = selected === name ? null : name;
    alters.forEach(function (p) {
      p.row.setAttribute('aria-pressed', String(p.name === selected));
      p.g.classList.toggle('is-selected', p.name === selected);
    });
    if (selected) {
      var p = byName[selected];
      status.innerHTML = 'Showing the ' + (p.n === 1 ? 'paper' : p.n + ' papers') + ' with <strong>' + esc(selected) +
        '</strong> <button type="button" class="chip">Clear ✕</button>';
      status.querySelector('button').addEventListener('click', function () { select(selected); });
      status.hidden = false;
    } else {
      status.hidden = true;
    }
    focus(null);
    document.dispatchEvent(new CustomEvent('pubs:coauthor', { detail: selected }));
  }

  box.hidden = false;

  // hide labels that would collide with a label of a stronger collaborator (they still show on hover)
  var kept = [];
  alters.forEach(function (p) {
    var t = p.g.querySelector('.net-label');
    if (!t) return;
    var b = t.getBBox();
    var hit = kept.some(function (o) { return b.x < o.x + o.width + 2 && o.x < b.x + b.width + 2 && b.y < o.y + o.height && o.y < b.y + b.height; });
    if (hit) t.classList.add('net-label--off'); else kept.push(b);
  });
})();
