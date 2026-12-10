/* County Lines: the page. Draws the board, takes the player's clicks, runs the computer players.
   All rules are in engine.js. All map data is in boards/<id>.js. */
(function () {
  'use strict';

  var E = window.CountyLinesEngine;
  var G = window.CountyLinesGeo;
  var BOARDS = window.COUNTY_LINES_BOARDS = window.COUNTY_LINES_BOARDS || {};
  // The list of boards that can load. Each board file loads when a game needs it.
  var INDEX = window.COUNTY_LINES_INDEX || Object.keys(BOARDS).map(function (id) {
    return { id: id, name: BOARDS[id].name, count: BOARDS[id].territories.length, file: 'boards/' + id + '.js' };
  });
  var NS = 'http://www.w3.org/2000/svg';
  var SAVE_KEY = 'county-lines-v1';
  var PAD = 46;
  var ROSTER = [
    // No name here is the name of a county on a board, so a log line stays clear.
    { name: 'Tangerine', shape: 'circle' },
    { name: 'Flamingo', shape: 'square' },
    { name: 'Marlin', shape: 'diamond' },
    { name: 'Mangrove', shape: 'triangle' },
    { name: 'Dusk', shape: 'hex' }
  ];
  var DELAY = { place: 320, attack: 300, move: 140, endAttack: 160, fortify: 380, endTurn: 260 };

  var ui = {
    board: null, state: null,
    sel: null, tgt: null,
    amount: 1, moveN: 0, fortN: 1,
    view: 'owners', fast: false,
    base: 'sat',          // the map style: 'sat' (satellite image) or 'drawn'
    lastRoll: null, flash: null,
    log: [], msg: '',
    hoverRegion: null, timer: null,
    vb: null, home: null,
    paths: [], badges: [], shown: [], rims: []
  };

  function $(id) { return document.getElementById(id); }
  var svg = $('map');
  var sheet = $('sheet');
  var tip = $('tip');

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function svgEl(tag, attrs, parent) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function f1(v) { return String(Math.round(v * 10) / 10); }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function plural(n, one, many) { return n === 1 ? one : many; }
  function armiesText(n) { return n + ' ' + plural(n, 'army', 'armies'); }
  function pname(p) { return ui.state.players[p].name; }
  function slotOf(p) { return ui.state.players[p].slot; }
  function tname(i) { return ui.board.territories[i].name; }
  // The realistic game: the real county data changes the game. All other games are classic games.
  function isReal() { return !!ui.state && ui.state.mode === 'realistic'; }
  function whole(n) { return Math.round(n).toLocaleString('en-US'); }
  function dollars(n) { return '$' + whole(n); }
  // An amount that the data gives in thousands of dollars.
  function bigDollars(thousands) {
    var v = thousands * 1000;
    if (v >= 1e9) return '$' + f1(v / 1e9) + ' billion';
    if (v >= 1e6) return '$' + whole(v / 1e6) + ' million';
    return dollars(v);
  }

  function shapePath(shape, r) {
    var a, k, pts;
    if (shape === 'square') { a = r * 0.92; return 'M' + f1(-a) + ',' + f1(-a) + 'H' + f1(a) + 'V' + f1(a) + 'H' + f1(-a) + 'Z'; }
    if (shape === 'diamond') { a = r * 1.3; return 'M0,' + f1(-a) + 'L' + f1(a) + ',0L0,' + f1(a) + 'L' + f1(-a) + ',0Z'; }
    if (shape === 'triangle') { a = r * 1.38; return 'M0,' + f1(-a) + 'L' + f1(a) + ',' + f1(a * 0.74) + 'L' + f1(-a) + ',' + f1(a * 0.74) + 'Z'; }
    if (shape === 'hex') {
      a = r * 1.14; pts = [];
      for (k = 0; k < 6; k++) pts.push(f1(a * Math.cos(Math.PI / 3 * k)) + ',' + f1(a * Math.sin(Math.PI / 3 * k)));
      return 'M' + pts.join('L') + 'Z';
    }
    return 'M' + f1(-r) + ',0A' + f1(r) + ',' + f1(r) + ' 0 1,0 ' + f1(r) + ',0A' + f1(r) + ',' + f1(r) + ' 0 1,0 ' + f1(-r) + ',0Z';
  }
  function swatch(slot) {
    return '<svg class="swatch c' + slot + '" viewBox="-9 -9 18 18" aria-hidden="true"><path d="' + shapePath(ROSTER[slot].shape, 6.2) + '"/></svg>';
  }

  // ------------------------------------------------------------------ board

  // The satellite map is in use when the player selected it and the board has an image.
  function useSat() { return ui.base === 'sat' && !!ui.board && !!ui.board.sat && !!ui.board.proj && !ui.board.satFailed; }

  /* The satellite image of a board, drawn in the projection of the board. The work is done
     one time for each board. ready(url) gets the address of the finished picture. */
  var satReady = {};
  var SAT_SCALE = 2;   // picture pixels for each board unit
  function loadSatellite(board, ready, failed) {
    if (satReady[board.id]) return ready(satReady[board.id]);
    var img = new Image();
    img.onload = function () {
      try {
        var c = document.createElement('canvas');
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        var ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0);
        var src = ctx.getImageData(0, 0, c.width, c.height);
        var out = { x: -PAD, y: -PAD, scale: SAT_SCALE, w: Math.round((board.width + 2 * PAD) * SAT_SCALE), h: Math.round((board.height + 2 * PAD) * SAT_SCALE) };
        var pixels = G.warp({ data: src.data, w: c.width, h: c.height }, board.sat, board.proj, out);
        c.width = out.w;
        c.height = out.h;
        ctx = c.getContext('2d');
        ctx.putImageData(new ImageData(pixels, out.w, out.h), 0, 0);
        c.toBlob(function (blob) {
          if (!blob) return failed();
          satReady[board.id] = URL.createObjectURL(blob);
          ready(satReady[board.id]);
        }, 'image/webp', 0.92);
      } catch (err) {
        failed();
      }
    };
    img.onerror = failed;
    img.src = board.sat.file;
  }

  function buildMap(board, keepView) {
    var oldView = keepView && ui.vb ? ui.vb : null;
    svg.textContent = '';
    ui.home = { x: -PAD, y: -PAD, w: board.width + 2 * PAD, h: board.height + 2 * PAD };
    ui.vb = oldView || { x: ui.home.x, y: ui.home.y, w: ui.home.w, h: ui.home.h };
    ui.paths = [];
    ui.badges = [];
    ui.shown = [];
    ui.rims = [];

    var gGrat = svgEl('g', { 'aria-hidden': 'true' }, svg);
    board.graticule.forEach(function (g) {
      svgEl('path', { 'class': 'grat', d: g.d }, gGrat);
      var tx = svgEl('text', { 'class': 'grat-label', x: g.x + 5, y: g.y }, gGrat);
      tx.textContent = g.label;
    });
    ['s1', 's2', 's3'].forEach(function (c) { svgEl('path', { 'class': 'shelf ' + c, d: board.outline, 'aria-hidden': 'true' }, svg); });

    var sat = useSat();
    sheet.classList.toggle('sat', sat);
    $('baseSeg').hidden = !(board.sat && board.proj) || !!board.satFailed;
    $('baseSat').setAttribute('aria-pressed', sat);
    $('baseDrawn').setAttribute('aria-pressed', !sat);
    if (sat) {
      // Below the counties: a plain land color, then the image, then a shade on all that is not the state.
      var allLand = board.territories.map(function (t) { return t.d; }).join('');
      var h = ui.home;
      svgEl('path', { 'class': 'sat-land', d: allLand, 'aria-hidden': 'true' }, svg);
      var picture = svgEl('image', { 'class': 'sat-image', x: h.x, y: h.y, width: h.w, height: h.h, preserveAspectRatio: 'none', 'aria-hidden': 'true' }, svg);
      svgEl('path', { 'class': 'sat-dim', 'aria-hidden': 'true',
        d: 'M' + (h.x - 400) + ',' + (h.y - 400) + 'H' + (h.x + h.w + 400) + 'V' + (h.y + h.h + 400) + 'H' + (h.x - 400) + 'Z' + allLand }, svg);
      loadSatellite(board, function (url) {
        if (picture.isConnected) picture.setAttribute('href', url);
      }, function () {
        // The image did not load: go back to the drawn map for this board.
        board.satFailed = true;
        if (ui.board === board) { buildMap(board, true); render(); }
      });
    }
    var gLand = svgEl('g', {}, svg);
    board.territories.forEach(function (t, i) {
      ui.paths.push(svgEl('path', { d: t.d, 'data-i': i, tabindex: '0', role: 'button' }, gLand));
    });
    if (sat) {
      // The owner color of each county: a band along the inner side of the county line.
      var clips = svgEl('defs', {}, svg);
      var gRims = svgEl('g', { 'aria-hidden': 'true' }, svg);
      board.territories.forEach(function (t, i) {
        svgEl('path', { d: t.d, 'clip-rule': 'evenodd' }, svgEl('clipPath', { id: 'clip' + i }, clips));
        ui.rims.push(svgEl('path', { d: t.d, 'clip-path': 'url(#clip' + i + ')' }, gRims));
      });
    }
    var real = isReal();
    if (real) {
      // Line texture on each large county and on rough terrain: an attack on it uses fewer dice.
      var S = E.stats(board);
      var defs = svgEl('defs', {}, svg);
      var pat = svgEl('pattern', { id: 'hatchFill', width: '9', height: '9', patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, defs);
      svgEl('line', { 'class': 'hatch-line', x1: '0', y1: '0', x2: '0', y2: '9' }, pat);
      var gHatch = svgEl('g', { 'aria-hidden': 'true' }, svg);
      board.territories.forEach(function (t, i) { if (S.hard[i]) svgEl('path', { 'class': 'hatch', d: t.d }, gHatch); });
    }
    svgEl('path', { 'class': 'coast', d: board.outline }, svg);
    svgEl('path', { 'class': 'region-lines', d: board.regionLines }, svg);
    board.links.forEach(function (l) {
      if (l[2] === 'land') return;
      var a = board.territories[l[0]];
      var b = board.territories[l[1]];
      svgEl('line', { 'class': 'sea-link', x1: a.x, y1: a.y, x2: b.x, y2: b.y }, svg);
    });

    ui.arrow = svgEl('path', { 'class': 'arrow', visibility: 'hidden' }, svg);
    ui.arrowHead = svgEl('path', { 'class': 'arrow-head', visibility: 'hidden' }, svg);

    var gBadges = svgEl('g', {}, svg);
    board.territories.forEach(function (t) {
      var g = svgEl('g', { transform: 'translate(' + t.x + ',' + t.y + ')' }, gBadges);
      var inner = svgEl('g', { 'class': 'inner' }, g);
      var shape = svgEl('path', {}, inner);
      var text = svgEl('text', {}, inner);
      ui.badges.push({ g: g, inner: inner, shape: shape, text: text, r: clamp(t.r * 0.8, 3.2, 13) });
      ui.shown.push({ owner: -1, armies: -1 });
    });

    $('edition').innerHTML = '<b>' + esc(board.name) + '</b> &middot; ' + board.territories.length + ' counties &middot; ' +
      board.regions.length + ' regions &middot; ' + board.links.length + ' borders' + (real ? ' &middot; realistic rules' : '');
    // The map shows a short image credit. README.md has the full credit (board.sat.source).
    $('sourceText').textContent = 'Counties: ' + board.source + '.' + (sat ? ' Image: USDA, USGS The National Map.' : '');
    $('viewValue').hidden = !real;
    $('viewLand').hidden = !real;
    $('largeKey').hidden = !real;
    $('largeText').textContent = 'Large county or rough terrain: an attack on it uses ' + E.REAL.hardDice + ' dice at most';
    $('rulesList').innerHTML = real ? realRulesHtml() : classicRules;
    applyViewBox();
  }

  function applyViewBox() {
    var v = ui.vb;
    svg.setAttribute('viewBox', f1(v.x) + ' ' + f1(v.y) + ' ' + f1(v.w) + ' ' + f1(v.h));
    updateScale();
  }
  function clampView() {
    var v = ui.vb, h = ui.home;
    v.x = clamp(v.x, h.x, h.x + h.w - v.w);
    v.y = clamp(v.y, h.y, h.y + h.h - v.h);
  }
  function toSvg(cx, cy) {
    var pt = svg.createSVGPoint();
    pt.x = cx; pt.y = cy;
    return pt.matrixTransform(svg.getScreenCTM().inverse());
  }
  function zoomAt(cx, cy, factor) {
    var p = toSvg(cx, cy), v = ui.vb, h = ui.home;
    var w = clamp(v.w / factor, h.w / 8, h.w);
    var k = w / v.w;
    v.x = p.x - (p.x - v.x) * k;
    v.y = p.y - (p.y - v.y) * k;
    v.w = w;
    v.h = v.h * k;
    clampView();
    applyViewBox();
  }
  function zoomCenter(factor) {
    var r = svg.getBoundingClientRect();
    zoomAt(r.left + r.width / 2, r.top + r.height / 2, factor);
  }
  function updateScale() {
    var ctm = svg.getScreenCTM();
    if (!ctm || !ui.board) return;
    var pxPerMile = ctm.a / ui.board.milesPerUnit;
    var steps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500];
    var miles = steps[0];
    for (var i = 0; i < steps.length; i++) if (steps[i] * pxPerMile <= 150) miles = steps[i];
    $('scaleBar').style.width = Math.round(miles * pxPerMile) + 'px';
    $('scaleText').textContent = miles + ' mi';
  }

  // ----------------------------------------------------------------- render

  function humanTurn() {
    var s = ui.state;
    return s.phase !== 'over' && !s.players[s.turn].ai;
  }

  function renderMap() {
    var s = ui.state, b = ui.board;
    var human = humanTurn();
    var opt = {}, can = {}, i;
    if (human) {
      for (i = 0; i < s.owner.length; i++) {
        if (s.owner[i] !== s.turn) continue;
        if (s.phase === 'reinforce') can[i] = true;
        else if (s.phase === 'attack' && E.attackTargets(s, b, i).length) can[i] = true;
        else if (s.phase === 'fortify' && !s.fortified && E.fortifyTargets(s, b, i).length) can[i] = true;
      }
      if (ui.sel != null && s.phase === 'attack') E.attackTargets(s, b, ui.sel).forEach(function (u) { opt[u] = true; });
      if (ui.sel != null && s.phase === 'fortify') E.fortifyTargets(s, b, ui.sel).forEach(function (u) { opt[u] = true; });
    }
    var real = isReal();
    var S = real ? E.stats(b) : null;
    svg.setAttribute('class', (ui.view === 'regions' ? 'view-regions' : ui.view === 'value' && real ? 'view-value' : ui.view === 'land' && real ? 'view-land' : 'view-owners') + (svg.classList.contains('panning') ? ' panning' : ''));
    b.territories.forEach(function (t, k) {
      var slot = slotOf(s.owner[k]);
      var dim = ui.hoverRegion != null ? t.region !== ui.hoverRegion
        : (human && ui.sel != null && s.phase !== 'reinforce' && k !== ui.sel && !opt[k]);
      var cls = 't o' + slot + ' r' + t.region;
      if (k === ui.sel) cls += ' sel';
      if (opt[k]) cls += ' opt';
      if (k === ui.tgt) cls += ' tgt';
      if (can[k]) cls += ' can';
      if (dim) cls += ' dim';
      if (real) cls += ' v' + S.value[k] + (S.land[k] >= 0 ? ' l' + S.land[k] : '');
      ui.paths[k].setAttribute('class', cls);
      if (ui.rims[k]) ui.rims[k].setAttribute('class', 'rim o' + slot + (dim ? ' dim' : ''));
      ui.paths[k].setAttribute('aria-label', t.full + ', ' + pname(s.owner[k]) + ', ' + armiesText(s.armies[k]) +
        (real ? ', value ' + S.value[k] + (S.large[k] ? ', large county' : '') + (S.rough[k] ? ', rough terrain' : '') : ''));

      var bd = ui.badges[k], shown = ui.shown[k];
      bd.g.setAttribute('class', 'badge o' + slot + (dim ? ' dim' : ''));
      if (shown.owner !== s.owner[k]) {
        bd.shape.setAttribute('d', shapePath(ROSTER[slot].shape, bd.r));
        bd.text.setAttribute('y', ROSTER[slot].shape === 'triangle' ? f1(bd.r * 0.2) : '0');
      }
      if (shown.armies !== s.armies[k]) {
        var digits = String(s.armies[k]).length;
        bd.text.textContent = s.armies[k];
        bd.text.setAttribute('font-size', f1(bd.r * (digits <= 2 ? 1.3 : digits === 3 ? 1.0 : 0.8)));
        if (shown.armies >= 0 && !ui.fast) {
          bd.inner.classList.remove('pop');
          void bd.inner.getBoundingClientRect();
          bd.inner.classList.add('pop');
        }
      }
      shown.owner = s.owner[k];
      shown.armies = s.armies[k];
    });

    var pair = ui.flash || (human && ui.sel != null && ui.tgt != null ? { from: ui.sel, to: ui.tgt } : null);
    if (pair) {
      var A = b.territories[pair.from], B = b.territories[pair.to];
      var dx = B.x - A.x, dy = B.y - A.y, len = Math.hypot(dx, dy) || 1;
      var ux = dx / len, uy = dy / len;
      var ra = ui.badges[pair.from].r + 4, rb = ui.badges[pair.to].r + 5, head = 11;
      var x1 = A.x + ux * ra, y1 = A.y + uy * ra;
      var x2 = B.x - ux * rb, y2 = B.y - uy * rb;
      var bx = x2 - ux * head, by = y2 - uy * head;
      ui.arrow.setAttribute('d', 'M' + f1(x1) + ',' + f1(y1) + 'L' + f1(bx) + ',' + f1(by));
      ui.arrowHead.setAttribute('d', 'M' + f1(x2) + ',' + f1(y2) + 'L' + f1(bx - uy * head * 0.55) + ',' + f1(by + ux * head * 0.55) +
        'L' + f1(bx + uy * head * 0.55) + ',' + f1(by - ux * head * 0.55) + 'Z');
      ui.arrow.setAttribute('visibility', len > ra + rb + head ? 'visible' : 'hidden');
      ui.arrowHead.setAttribute('visibility', 'visible');
    } else {
      ui.arrow.setAttribute('visibility', 'hidden');
      ui.arrowHead.setAttribute('visibility', 'hidden');
    }
  }

  function dieHtml(value, cls) {
    var on = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] }[value];
    var h = '<span class="die ' + cls + '" role="img" aria-label="' + value + '">';
    for (var i = 0; i < 9; i++) h += '<i' + (on.indexOf(i) >= 0 ? ' class="on"' : '') + '></i>';
    return h + '</span>';
  }

  function battleHtml(ev) {
    var pairs = Math.min(ev.a.length, ev.d.length);
    var aDice = ev.a.map(function (v, i) { return dieHtml(v, i < pairs && v <= ev.d[i] ? 'lose' : ''); }).join('');
    var dDice = ev.d.map(function (v, i) { return dieHtml(v, i < pairs && ev.a[i] > v ? 'lose' : ''); }).join('');
    var atk = pname(ev.player), def = pname(ev.defender), text;
    if (ev.summary && ev.summary.rolls > 1) {
      text = ev.summary.rolls + ' rolls. ' + atk + ' lost ' + ev.summary.aLoss + '. ' + def + ' lost ' + ev.summary.dLoss + '.';
    } else {
      text = atk + ' loses ' + ev.aLoss + '. ' + def + ' loses ' + ev.dLoss + '.';
    }
    if (ev.conquered) text += ' ' + atk + ' takes ' + tname(ev.to) + '.';
    return '<div class="battle">' +
      '<div class="side c' + slotOf(ev.player) + '"><span class="name">' + swatch(slotOf(ev.player)) + '<span>' + esc(tname(ev.from)) + ' attacks</span></span><span class="dice">' + aDice + '</span></div>' +
      '<div class="side c' + slotOf(ev.defender) + '"><span class="name">' + swatch(slotOf(ev.defender)) + '<span>' + esc(tname(ev.to)) + ' defends</span></span><span class="dice">' + dDice + '</span></div>' +
      '<p class="fine">' + esc(text) + '</p></div>';
  }

  function renderTurn() {
    var s = ui.state, b = ui.board, p = s.players[s.turn], h = [];
    var humans = s.players.filter(function (x) { return !x.ai; }).length;
    h.push('<div class="turn-head"><span class="who">' + swatch(p.slot) + esc(p.name) + '</span><span class="round">' +
      (p.ai ? 'computer' : humans === 1 ? 'your turn' : 'person') + ' &middot; round ' + s.round + '</span></div>');
    h.push('<ol class="steps">' + ['reinforce', 'attack', 'fortify'].map(function (ph) {
      return '<li' + (s.phase === ph ? ' aria-current="step"' : '') + '>' + ph + '</li>';
    }).join('') + '</ol>');
    if (ui.msg) h.push('<p class="warn">' + esc(ui.msg) + '</p>');

    if (s.phase === 'over') {
      var own = E.counts(s)[s.winner].territories;
      h.push('<p class="say"><b>' + esc(pname(s.winner)) + '</b> wins in round ' + s.round + ' with ' + own + ' of ' + s.owner.length + ' counties.</p>');
      h.push('<div class="actions"><button type="button" class="btn primary" id="againBtn" data-act="new">New game</button></div>');
    } else if (p.ai) {
      h.push('<p class="say">' + esc(p.name) + ' is a computer player. It moves now.</p>');
      if (ui.lastRoll) h.push(battleHtml(ui.lastRoll));
    } else if (s.phase === 'reinforce') {
      var inc = E.income(s, b, s.turn);
      h.push('<p class="say">Place <b>' + armiesText(s.toPlace) + '</b>. Click one of your counties on the map.</p>');
      h.push('<div class="actions"><span class="fine">Armies for each click</span><div class="seg" role="group" aria-label="Armies for each click">' +
        [1, 5, 'all'].map(function (n) {
          return '<button type="button" id="amt' + n + '" data-act="amount" data-n="' + n + '" aria-pressed="' + (ui.amount === n) + '">' + (n === 'all' ? 'All' : n) + '</button>';
        }).join('') + '</div></div>');
      h.push('<p class="fine">Income this turn: ' + inc.base + ' for ' +
        (isReal() ? inc.value + ' value points in ' + inc.owned + ' counties' : inc.owned + ' counties') +
        (inc.bonus ? ', plus ' + inc.bonus + ' for ' + inc.regions.map(function (r) { return esc(b.regions[r].name); }).join(', ') : '') + '.</p>');
    } else if (s.phase === 'attack') {
      var showRoll = ui.lastRoll && (s.pending || (ui.lastRoll.from === ui.sel && ui.lastRoll.to === ui.tgt));
      if (s.pending) {
        h.push(battleHtml(ui.lastRoll));
        h.push('<p class="say">You took <b>' + esc(tname(s.pending.to)) + '</b>. ' + armiesText(ui.lastRoll.moved) + ' moved in. Move more from <b>' + esc(tname(s.pending.from)) + '</b>?</p>');
        h.push('<div class="slider"><input type="range" id="moveRange" aria-label="More armies to move" min="0" max="' + s.pending.max + '" value="' + ui.moveN + '"><output id="moveOut" for="moveRange">' + ui.moveN + '</output></div>');
        h.push('<div class="actions"><button type="button" class="btn primary" id="moveBtn" data-act="move">Move the armies</button></div>');
      } else if (ui.sel == null) {
        h.push('<p class="say">Select one of your counties that has 2 or more armies. Then click a rival county next to it to roll the dice.</p>');
      } else if (ui.tgt == null) {
        h.push('<p class="say"><b>' + esc(tname(ui.sel)) + '</b> has ' + armiesText(s.armies[ui.sel]) + '. Click a marked rival county to attack it.</p>');
      } else {
        if (showRoll) h.push(battleHtml(ui.lastRoll));
        h.push('<p class="say"><b>' + esc(tname(ui.sel)) + '</b> (' + s.armies[ui.sel] + ') attacks <b>' + esc(tname(ui.tgt)) + '</b> (' + s.armies[ui.tgt] + ').</p>');
        if (E.attackDice(s, b, ui.tgt) < 3) h.push('<p class="fine">' + esc(tname(ui.tgt)) + ' ' + hardText(ui.tgt) + '. The attacker rolls ' + E.attackDice(s, b, ui.tgt) + ' dice at most.</p>');
        h.push('<div class="actions"><button type="button" class="btn primary" id="rollBtn" data-act="roll">Roll again</button>' +
          '<button type="button" class="btn" id="blitzBtn" data-act="blitz">Roll to the end</button></div>');
      }
      h.push('<div class="actions"><button type="button" class="btn" id="endAttackBtn" data-act="endAttack">End attacks</button></div>');
    } else if (s.phase === 'fortify') {
      if (ui.sel == null) {
        h.push('<p class="say">Move armies one time between two of your connected counties, or end your turn. Click the county that the armies leave.</p>');
      } else if (ui.tgt == null) {
        h.push('<p class="say"><b>' + esc(tname(ui.sel)) + '</b> has ' + armiesText(s.armies[ui.sel]) + '. Click a marked county to receive armies.</p>');
      } else {
        h.push('<p class="say">Move armies from <b>' + esc(tname(ui.sel)) + '</b> to <b>' + esc(tname(ui.tgt)) + '</b>.</p>');
        h.push('<div class="slider"><input type="range" id="fortRange" aria-label="Armies to move" min="1" max="' + (s.armies[ui.sel] - 1) + '" value="' + ui.fortN + '"><output id="fortOut" for="fortRange">' + ui.fortN + '</output></div>');
        h.push('<div class="actions"><button type="button" class="btn primary" id="fortifyBtn" data-act="fortify">Move and end turn</button></div>');
      }
      h.push('<div class="actions"><button type="button" class="btn" id="endTurnBtn" data-act="endTurn">End turn</button></div>');
    }
    $('turn').innerHTML = h.join('');
  }

  function renderPlayers() {
    var s = ui.state, b = ui.board;
    var c = E.counts(s);
    var n = s.owner.length;
    var humans = s.players.filter(function (x) { return !x.ai; }).length;
    $('players').innerHTML = s.players.map(function (p, k) {
      var tag = !p.alive ? 'out' : p.ai ? 'computer' : humans === 1 ? 'you' : 'person';
      var inc = p.alive ? E.income(s, b, k).total : 0;
      return '<li class="prow c' + p.slot + (k === s.turn && s.phase !== 'over' ? ' now' : '') + (p.alive ? '' : ' out') + '">' +
        swatch(p.slot) +
        '<span class="pname">' + esc(p.name) + ' <small>' + tag + '</small></span>' +
        '<span class="pnum"><b>' + c[k].territories + '</b> counties &middot; <b>' + c[k].armies + '</b> armies &middot; +' + inc + '</span>' +
        '<span class="bar" title="The line shows the game goal: ' + s.goal + ' counties"><i style="width:' + f1(100 * c[k].territories / n) + '%"></i><u style="left:' + f1(100 * s.goal / n) + '%"></u></span>' +
        '</li>';
    }).join('');
  }

  function renderRegions() {
    var s = ui.state, b = ui.board, T = E.topo(b);
    $('regions').innerHTML = b.regions.map(function (reg, r) {
      var by = {};
      T.members[r].forEach(function (i) { by[s.owner[i]] = (by[s.owner[i]] || 0) + 1; });
      var owners = Object.keys(by).map(Number);
      var holder = owners.length === 1 ? ' &middot; ' + esc(pname(owners[0])) + ' holds it' : '';
      return '<li class="rrow" data-r="' + r + '" tabindex="0">' +
        '<span class="rname">' + esc(reg.name) + ' <small>' + T.members[r].length + ' counties' + holder + '</small></span>' +
        '<span class="rbonus">+' + reg.bonus + '</span>' +
        '<span class="stack">' + owners.map(function (o) { return '<i class="c' + slotOf(o) + '" style="flex:' + by[o] + '"></i>'; }).join('') + '</span>' +
        '</li>';
    }).join('');
  }

  function renderLog() {
    $('log').innerHTML = ui.log.slice(0, 40).map(function (line) { return '<li>' + esc(line) + '</li>'; }).join('');
  }

  function renderBanner() {
    var s = ui.state, el = $('banner');
    if (s.phase !== 'over') { el.hidden = true; return; }
    if (!el.hidden) return;
    var own = E.counts(s)[s.winner].territories;
    el.innerHTML = '<h2>' + esc(pname(s.winner)) + ' wins</h2><p>' + own + ' of ' + s.owner.length + ' counties in ' + s.round + ' ' + plural(s.round, 'round', 'rounds') +
      '.</p><div class="actions"><button type="button" class="btn primary" id="bannerNew">New game</button><button type="button" class="btn" id="bannerHide">Look at the map</button></div>';
    el.hidden = false;
    ui.bannerSeen = true;
  }

  function render() {
    var active = document.activeElement && document.activeElement.id;
    renderMap();
    renderTurn();
    renderPlayers();
    renderRegions();
    renderLog();
    if (!(ui.state.phase === 'over' && ui.bannerClosed)) renderBanner();
    $('viewOwners').setAttribute('aria-pressed', ui.view === 'owners');
    $('viewRegions').setAttribute('aria-pressed', ui.view === 'regions');
    $('viewValue').setAttribute('aria-pressed', ui.view === 'value');
    $('viewLand').setAttribute('aria-pressed', ui.view === 'land');
    $('valueKey').hidden = !(ui.view === 'value' && isReal());
    $('landKey').hidden = !(ui.view === 'land' && isReal());
    if (active && $(active) && $(active) !== document.activeElement) $(active).focus();
  }

  // ----------------------------------------------------------------- events

  function log(line) {
    ui.log.unshift(line);
    if (ui.log.length > 80) ui.log.length = 80;
  }

  // Record what an engine event means for the log and the battle card.
  function note(ev) {
    var s = ui.state, b = ui.board;
    if (ev.type === 'attack') {
      ui.lastRoll = ev;
      ui.flash = s.players[ev.player].ai ? { from: ev.from, to: ev.to } : null;
      if (ev.conquered) {
        log(pname(ev.player) + ' took ' + tname(ev.to) + ' from ' + pname(ev.defender) + '.');
        var r = b.territories[ev.to].region;
        if (E.topo(b).members[r].every(function (i) { return s.owner[i] === ev.player; })) {
          log(pname(ev.player) + ' holds all of the ' + b.regions[r].name + ' region (+' + b.regions[r].bonus + ').');
        }
        if (ev.eliminated != null) log(pname(ev.eliminated) + ' is out of the game.');
        if (ev.won) log(pname(ev.player) + ' wins the game.');
      }
      return;
    }
    ui.flash = null;
    if (ev.type === 'place' && s.players[ev.player].ai) log(pname(ev.player) + ' placed ' + armiesText(ev.n) + ' on ' + tname(ev.t) + '.');
    if (ev.type === 'fortify') log(pname(ev.player) + ' moved ' + armiesText(ev.n) + ' from ' + tname(ev.from) + ' to ' + tname(ev.to) + '.');
    if (ev.type === 'endTurn') {
      ui.lastRoll = null;
      log('Round ' + s.round + '. ' + pname(ev.next) + ' gets ' + armiesText(ev.income) + '.');
    }
  }

  function act(action) {
    try {
      var ev = E.apply(ui.state, ui.board, action);
      note(ev);
      return ev;
    } catch (err) {
      ui.msg = err.message;
      return null;
    }
  }

  function snapshot() {
    return { v: 1, state: ui.state, log: ui.log.slice(0, 60), view: ui.view, fast: ui.fast, amount: ui.amount, base: ui.base };
  }
  function save() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(snapshot())); } catch (e) { /* storage is not available */ }
  }

  function done() {
    save();
    render();
    scheduleAI(ui.fast ? 0 : 500);
  }

  function scheduleAI(delay) {
    clearTimeout(ui.timer);
    var s = ui.state;
    if (s.phase === 'over' || !s.players[s.turn].ai) return;
    ui.timer = setTimeout(stepAI, delay);
  }
  function stepAI() {
    var s = ui.state, ev = null, guard = 0;
    while (s.phase !== 'over' && s.players[s.turn].ai) {
      ev = E.apply(s, ui.board, E.ai(s, ui.board));
      note(ev);
      if (!ui.fast || ++guard >= 4000) break;
    }
    save();
    render();
    if (ev) scheduleAI(ui.fast ? 0 : (DELAY[ev.type] || 200));
  }

  function advanceSelection(from, to) {
    var s = ui.state, b = ui.board;
    var okTo = s.armies[to] >= 2 && E.attackTargets(s, b, to).length > 0;
    var okFrom = s.armies[from] >= 2 && E.attackTargets(s, b, from).length > 0;
    ui.tgt = null;
    if (okTo && (!okFrom || s.armies[to] >= s.armies[from])) ui.sel = to;
    else if (okFrom) ui.sel = from;
    else ui.sel = null;
  }
  function resolvePending() {
    var s = ui.state;
    if (!s.pending) return;
    var pm = s.pending;
    act({ type: 'move', n: clamp(ui.moveN, 0, pm.max) });
    advanceSelection(pm.from, pm.to);
  }
  function afterBattle(ev) {
    var s = ui.state;
    if (s.phase === 'over') { ui.sel = null; ui.tgt = null; return; }
    if (ev.conquered) {
      if (s.pending) ui.moveN = s.pending.max;
      else advanceSelection(ev.from, ev.to);
    } else if (s.armies[ev.from] < 2) {
      ui.sel = null;
      ui.tgt = null;
    }
  }
  function rollOnce() {
    resolvePending();
    if (ui.sel == null || ui.tgt == null) return done();
    var ev = act({ type: 'attack', from: ui.sel, to: ui.tgt });
    if (ev) afterBattle(ev);
    done();
  }
  function blitz() {
    var s = ui.state;
    resolvePending();
    var from = ui.sel, to = ui.tgt;
    if (from == null || to == null) return done();
    var ev = null, last = null, rolls = 0, aLoss = 0, dLoss = 0;
    while (s.phase === 'attack' && s.owner[to] !== s.turn && s.armies[from] >= 2) {
      ev = act({ type: 'attack', from: from, to: to });
      if (!ev) break;
      last = ev;
      rolls++; aLoss += ev.aLoss; dLoss += ev.dLoss;
      if (ev.conquered) break;
    }
    if (last) {
      last.summary = { rolls: rolls, aLoss: aLoss, dLoss: dLoss };
      afterBattle(last);
    }
    done();
  }

  function clickTerritory(i) {
    var s = ui.state, b = ui.board;
    if (!humanTurn()) return;
    var me = s.turn;
    ui.msg = '';
    if (s.phase === 'reinforce') {
      if (s.owner[i] !== me) ui.msg = tname(i) + ' is not your county. Place armies on your counties.';
      else {
        act({ type: 'place', t: i, n: ui.amount === 'all' ? s.toPlace : Math.min(ui.amount, s.toPlace) });
        if (s.phase !== 'reinforce') { ui.sel = null; ui.tgt = null; }
      }
      return done();
    }
    if (s.phase === 'attack') {
      resolvePending();
      if (ui.sel != null && s.owner[i] !== me && E.attackTargets(s, b, ui.sel).indexOf(i) >= 0) {
        ui.tgt = i;
        return rollOnce();
      }
      if (s.owner[i] === me) {
        ui.tgt = null;
        if (s.armies[i] < 2) { ui.sel = null; ui.msg = tname(i) + ' has 1 army. An attack needs 2 or more.'; }
        else if (!E.attackTargets(s, b, i).length) { ui.sel = null; ui.msg = tname(i) + ' has no rival neighbor.'; }
        else { ui.sel = i; ui.lastRoll = null; }
      } else {
        ui.msg = ui.sel == null ? 'First select one of your counties.' : tname(i) + ' does not touch ' + tname(ui.sel) + '.';
      }
      return done();
    }
    if (s.phase === 'fortify') {
      if (s.owner[i] !== me) ui.msg = tname(i) + ' is not your county.';
      else if (ui.sel != null && i !== ui.sel && E.fortifyTargets(s, b, ui.sel).indexOf(i) >= 0) {
        ui.tgt = i;
        ui.fortN = s.armies[ui.sel] - 1;
      } else {
        ui.tgt = null;
        if (s.armies[i] < 2) { ui.sel = null; ui.msg = tname(i) + ' has 1 army. It cannot give armies.'; }
        else if (!E.fortifyTargets(s, b, i).length) { ui.sel = null; ui.msg = tname(i) + ' does not connect to a county of yours.'; }
        else ui.sel = i;
      }
      return done();
    }
  }

  $('turn').addEventListener('click', function (e) {
    var btn = e.target.closest('[data-act]');
    if (!btn) return;
    var a = btn.getAttribute('data-act');
    var s = ui.state;
    ui.msg = '';
    if (a === 'new') return openSetup();
    if (!humanTurn()) return;
    if (a === 'amount') {
      var n = btn.getAttribute('data-n');
      ui.amount = n === 'all' ? 'all' : Number(n);
      return done();
    }
    if (a === 'roll') return rollOnce();
    if (a === 'blitz') return blitz();
    if (a === 'move') { resolvePending(); return done(); }
    if (a === 'endAttack') {
      resolvePending();
      act({ type: 'endAttack' });
      ui.sel = null; ui.tgt = null; ui.lastRoll = null;
      return done();
    }
    if (a === 'fortify') {
      if (ui.sel != null && ui.tgt != null && act({ type: 'fortify', from: ui.sel, to: ui.tgt, n: clamp(ui.fortN, 1, s.armies[ui.sel] - 1) })) {
        act({ type: 'endTurn' });
        ui.sel = null; ui.tgt = null;
      }
      return done();
    }
    if (a === 'endTurn') {
      act({ type: 'endTurn' });
      ui.sel = null; ui.tgt = null;
      return done();
    }
  });
  $('turn').addEventListener('input', function (e) {
    if (e.target.id === 'moveRange') { ui.moveN = Number(e.target.value); $('moveOut').textContent = ui.moveN; }
    if (e.target.id === 'fortRange') { ui.fortN = Number(e.target.value); $('fortOut').textContent = ui.fortN; }
  });

  // Region rows mark their counties on the map.
  function regionHover(r) {
    if (ui.hoverRegion === r) return;
    ui.hoverRegion = r;
    renderMap();
  }
  $('regions').addEventListener('mouseover', function (e) {
    var row = e.target.closest('[data-r]');
    regionHover(row ? Number(row.getAttribute('data-r')) : null);
  });
  $('regions').addEventListener('mouseleave', function () { regionHover(null); });
  $('regions').addEventListener('focusin', function (e) {
    var row = e.target.closest('[data-r]');
    if (row) regionHover(Number(row.getAttribute('data-r')));
  });
  $('regions').addEventListener('focusout', function () { regionHover(null); });

  $('viewOwners').addEventListener('click', function () { ui.view = 'owners'; save(); render(); });
  $('viewRegions').addEventListener('click', function () { ui.view = 'regions'; save(); render(); });
  $('viewValue').addEventListener('click', function () { if (isReal()) ui.view = 'value'; save(); render(); });
  $('viewLand').addEventListener('click', function () { if (isReal()) ui.view = 'land'; save(); render(); });
  function setBase(base) {
    if (ui.base === base) return;
    ui.base = base;
    save();
    buildMap(ui.board, true);
    render();
  }
  $('baseSat').addEventListener('click', function () { setBase('sat'); });
  $('baseDrawn').addEventListener('click', function () { setBase('drawn'); });
  $('zoomIn').addEventListener('click', function () { zoomCenter(1.5); });
  $('zoomOut').addEventListener('click', function () { zoomCenter(1 / 1.5); });
  $('zoomFit').addEventListener('click', function () {
    ui.vb = { x: ui.home.x, y: ui.home.y, w: ui.home.w, h: ui.home.h };
    applyViewBox();
  });
  $('newGame').addEventListener('click', openSetup);
  $('banner').addEventListener('click', function (e) {
    if (e.target.id === 'bannerNew') openSetup();
    if (e.target.id === 'bannerHide') { ui.bannerClosed = true; $('banner').hidden = true; }
  });
  window.addEventListener('resize', updateScale);

  // Map pointer input: click a county, drag to move the map, wheel or pinch to zoom.
  var ptrs = {};
  var drag = null;
  var pinch = null;
  function ptrList() { return Object.keys(ptrs).map(function (k) { return ptrs[k]; }); }
  svg.addEventListener('pointerdown', function (e) {
    ptrs[e.pointerId] = { x: e.clientX, y: e.clientY };
    var list = ptrList();
    if (list.length === 1) {
      var hit = e.target.closest ? e.target.closest('[data-i]') : null;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, vx: ui.vb.x, vy: ui.vb.y, k: svg.getScreenCTM().a, moved: false, hit: hit };
    } else if (list.length === 2) {
      drag = null;
      pinch = { d: Math.hypot(list[0].x - list[1].x, list[0].y - list[1].y) || 1 };
    }
  });
  svg.addEventListener('pointermove', function (e) {
    if (ptrs[e.pointerId]) { ptrs[e.pointerId].x = e.clientX; ptrs[e.pointerId].y = e.clientY; }
    var list = ptrList();
    if (pinch && list.length === 2) {
      var d = Math.hypot(list[0].x - list[1].x, list[0].y - list[1].y) || 1;
      zoomAt((list[0].x + list[1].x) / 2, (list[0].y + list[1].y) / 2, d / pinch.d);
      pinch.d = d;
      return;
    }
    if (drag && e.pointerId === drag.id) {
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) > 6) {
        drag.moved = true;
        svg.classList.add('panning');
        tip.hidden = true;
        try { svg.setPointerCapture(e.pointerId); } catch (err) { /* the pointer is gone */ }
      }
      if (drag.moved) {
        ui.vb.x = drag.vx - dx / drag.k;
        ui.vb.y = drag.vy - dy / drag.k;
        clampView();
        applyViewBox();
      }
      return;
    }
    if (e.pointerType === 'mouse') {
      var over = e.target.closest ? e.target.closest('[data-i]') : null;
      if (over) showTip(Number(over.getAttribute('data-i')), e.clientX, e.clientY);
      else tip.hidden = true;
    }
  });
  function pointerEnd(e) {
    delete ptrs[e.pointerId];
    if (pinch) { if (ptrList().length < 2) pinch = null; return; }
    if (drag && e.pointerId === drag.id) {
      var d = drag;
      drag = null;
      svg.classList.remove('panning');
      if (!d.moved && d.hit && e.type === 'pointerup') clickTerritory(Number(d.hit.getAttribute('data-i')));
    }
  }
  svg.addEventListener('pointerup', pointerEnd);
  svg.addEventListener('pointercancel', pointerEnd);
  svg.addEventListener('pointerleave', function () { tip.hidden = true; });
  svg.addEventListener('wheel', function (e) {
    e.preventDefault();
    zoomAt(e.clientX, e.clientY, e.deltaY < 0 ? 1.2 : 1 / 1.2);
  }, { passive: false });
  svg.addEventListener('keydown', function (e) {
    var hit = e.target.closest ? e.target.closest('[data-i]') : null;
    if (hit && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      clickTerritory(Number(hit.getAttribute('data-i')));
    }
  });
  svg.addEventListener('focusin', function (e) {
    var hit = e.target.closest ? e.target.closest('[data-i]') : null;
    if (!hit || !hit.matches(':focus-visible')) return;
    var i = Number(hit.getAttribute('data-i'));
    var t = ui.board.territories[i];
    var pt = svg.createSVGPoint();
    pt.x = t.x; pt.y = t.y;
    var p = pt.matrixTransform(svg.getScreenCTM());
    showTip(i, p.x, p.y);
  });
  svg.addEventListener('focusout', function () { tip.hidden = true; });

  function showTip(i, cx, cy) {
    var s = ui.state, t = ui.board.territories[i], reg = ui.board.regions[t.region];
    tip.innerHTML = '<b>' + esc(t.full) + '</b>' + esc(pname(s.owner[i])) + ' &middot; ' + armiesText(s.armies[i]) +
      '<br>' + esc(reg.name) + ' region (+' + reg.bonus + ') &middot; ' + t.sqmi.toLocaleString('en-US') + ' sq mi' +
      (isReal() ? factsHtml(i) : '');
    tip.className = isReal() ? 'tip wide' : 'tip';
    tip.hidden = false;
    var r = sheet.getBoundingClientRect();
    var x = cx - r.left + 16, y = cy - r.top + 16;
    if (x + tip.offsetWidth > r.width - 8) x = cx - r.left - tip.offsetWidth - 12;
    if (y + tip.offsetHeight > r.height - 8) y = cy - r.top - tip.offsetHeight - 12;
    tip.style.left = Math.max(8, x) + 'px';
    tip.style.top = Math.max(8, y) + 'px';
  }

  // Why an attack on county i uses fewer dice (realistic game).
  function hardText(i) {
    var S = E.stats(ui.board);
    return S.large[i] && S.rough[i] ? 'is a large county with rough terrain' : S.rough[i] ? 'has rough terrain' : 'is a large county';
  }

  // The real data of county i and the game values that come from the data (realistic game).
  function factsHtml(i) {
    var b = ui.board, t = b.territories[i], S = E.stats(b), R = E.REAL;
    var none = 'no data, middle level';
    var res = [];
    if (t.farm != null && t.mine != null) res.push('farms ' + bigDollars(t.farm), 'mines ' + bigDollars(t.mine));
    else if (t.res != null) res.push('output ' + bigDollars(t.res));
    else res.push('output: no data');
    if (t.water > 0) res.push('water ' + whole(t.water) + ' sq mi (' + Math.round(100 * t.water / (t.water + t.sqmi)) + '% of the area)');
    var rows = [
      ['People', t.pop != null ? whole(t.pop) : none, S.people[i]],
      ['Income', t.inc != null ? dollars(t.inc) + ' for a household' : none, S.wealth[i]],
      ['Resources', res.join(', '), S.resources[i]]
    ];
    if (t.lc) {
      rows.push(['Land', ['forest', 'wetland', 'farm', 'city', 'open'].map(function (name, k) { return name + ' ' + t.lc[k] + '%'; }).join(', '), '']);
    }
    var h = '<table class="facts">' + rows.map(function (r) {
      return '<tr><th scope="row">' + r[0] + '</th><td>' + esc(r[1]) + '</td><td class="pts">' + r[2] + '</td></tr>';
    }).join('') +
      '<tr class="sum"><th scope="row">Value</th><td>1 army for each ' + R.valuePerArmy + ' points</td><td class="pts">' + S.value[i] + '</td></tr></table>';
    if (S.hard[i]) {
      h += '<span class="note">' + (S.large[i] && S.rough[i] ? 'Large county with rough terrain' : S.rough[i] ? 'Rough terrain (forest and wetland on ' + R.roughPercent + '% or more of the land)' : 'Large county') +
        ': an attack on it uses ' + R.hardDice + ' dice at most.</span>';
    }
    return h;
  }

  var classicRules = $('rulesList').innerHTML;
  function realRulesHtml() {
    var R = E.REAL;
    return [
      'Each county has a value of 1 to 8 points. The value is the sum of three parts. Each part compares the county with the median county of the state.',
      'People: 1 to ' + R.peopleMax + ' points for the population. Below 1/2 of the median: 1 point. Below 2 times the median: 2 points. Below 8 times the median: 3 points. 8 times the median or more: 4 points.',
      'Income: 0 to 2 points for the median household income. Below ' + R.wealthLow + ' times the median: 0 points. ' + R.wealthHigh + ' times the median or more: 2 points. Between them: 1 point.',
      'Resources: 0 to ' + R.resourceMax + ' points. The yearly output of farms, forests and fisheries plus mines and wells gives 1 point at ' + R.outputOne + ' times the median and 2 points at ' + R.outputTwo + ' times the median. Water on 1/3 or more of the county area gives 1 point.',
      'Deal. The counties are dealt in bands of equal value, thus each player starts with almost the same total value. A county starts with 1 army for each people point. Then each player gets armies up to the same total.',
      'Reinforce. You get 1 army for each ' + R.valuePerArmy + ' value points that you hold (3 armies minimum), plus the bonus of each region that you hold fully.',
      'Attack. The dice rules are those of the classic game, with one change: an attack on a large county or on rough terrain uses ' + R.hardDice + ' dice at most. A large county has ' + R.largeRatio + ' times the land area of the median county, or more. Rough terrain is a county where forest and wetland cover ' + R.roughPercent + '% or more of the land. The land cover is from satellite data. The map shows these counties with a line texture.',
      'Fortify. Move armies one time between two of your counties that a path through your counties connects. Then your turn ends.',
      'You win when you hold the number of counties that the game goal gives, or when you are the last player.',
      'Point at a county to see its data. The Value button colors the map by county value. The Land button colors the map by land type.',
      'County data: ' + ui.board.data.source + '.'
    ].map(function (line) { return '<li>' + esc(line) + '</li>'; }).join('');
  }

  // ------------------------------------------------------------- new game

  var setup = $('setup');
  function openSetup() {
    $('setBoard').innerHTML = INDEX.map(function (b) {
      return '<option value="' + esc(b.id) + '"' + (ui.board && ui.board.id === b.id ? ' selected' : '') + '>' + esc(b.name) + ' (' + b.count + ' counties)</option>';
    }).join('');
    $('boardField').hidden = INDEX.length < 2;
    var current = {};
    if (ui.state) ui.state.players.forEach(function (p) { current[p.slot] = p.ai ? 'ai' : 'human'; });
    else current = { 0: 'human', 1: 'ai', 2: 'ai' };
    $('setPlayers').innerHTML = ROSTER.map(function (r, k) {
      var v = current[k] || 'none';
      return '<div class="field c' + k + '" style="margin-bottom:8px">' + swatch(k) + '<label for="setP' + k + '">' + esc(r.name) + '</label>' +
        '<select id="setP' + k + '">' +
        '<option value="human"' + (v === 'human' ? ' selected' : '') + '>Person</option>' +
        '<option value="ai"' + (v === 'ai' ? ' selected' : '') + '>Computer</option>' +
        '<option value="none"' + (v === 'none' ? ' selected' : '') + '>Not in the game</option>' +
        '</select></div>';
    }).join('');
    $('setFast').checked = ui.fast;
    $('setMode').value = isReal() ? 'realistic' : 'classic';
    modeHint();
    $('setupError').textContent = '';
    if (setup.showModal) { if (!setup.open) setup.showModal(); } else setup.setAttribute('open', '');
  }
  function closeSetup() {
    if (setup.close) setup.close(); else setup.removeAttribute('open');
  }
  function modeHint() {
    $('modeHint').textContent = $('setMode').value === 'realistic'
      ? 'Realistic: the population, income, resources and land area of each county change the game. See Rules in the side column.'
      : 'Classic: all counties are equal.';
  }
  $('setMode').addEventListener('change', modeHint);
  $('setupCancel').addEventListener('click', closeSetup);
  $('setupForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var players = [];
    ROSTER.forEach(function (r, k) {
      var v = $('setP' + k).value;
      if (v !== 'none') players.push({ name: r.name, ai: v === 'ai', slot: k });
    });
    if (players.length < 2) {
      $('setupError').textContent = 'A game needs 2 or more players. Set one more player to Person or Computer.';
      return;
    }
    var id = $('setBoard').value;
    var mode = $('setMode').value === 'realistic' ? 'realistic' : 'classic';
    $('setupError').textContent = BOARDS[id] ? '' : 'The board loads now.';
    ensureBoard(id, function () {
      if (mode === 'realistic' && !E.stats(BOARDS[id]).ok) {
        $('setupError').textContent = 'This board has no county data. Select Classic rules, or select a different board.';
        return;
      }
      ui.fast = $('setFast').checked;
      closeSetup();
      startGame(id, players, Number($('setGoal').value), mode);
    }, function () {
      $('setupError').textContent = 'The board file did not load. Check the connection, then try again, or select a different board.';
    });
  });

  // Load a board file if the page does not have it.
  function ensureBoard(id, ok, fail) {
    if (BOARDS[id]) return ok();
    var entry = INDEX.filter(function (b) { return b.id === id; })[0];
    if (!entry) return fail();
    var tag = document.createElement('script');
    tag.src = entry.file;
    tag.onload = function () { if (BOARDS[id]) ok(); else fail(); };
    tag.onerror = fail;
    document.head.appendChild(tag);
  }

  function randomSeed() {
    try { return crypto.getRandomValues(new Uint32Array(1))[0] || 1; } catch (e) { return (Date.now() % 4294967295) || 1; }
  }

  function startGame(boardId, players, goalShare, mode) {
    clearTimeout(ui.timer);
    ui.board = BOARDS[boardId];
    ui.state = E.newGame(ui.board, { players: players, seed: randomSeed(), goalShare: goalShare, mode: mode === 'realistic' ? 'realistic' : 'classic' });
    if ((ui.view === 'value' || ui.view === 'land') && !isReal()) ui.view = 'owners';
    ui.sel = null; ui.tgt = null; ui.lastRoll = null; ui.flash = null; ui.msg = '';
    ui.bannerClosed = false;
    ui.log = [];
    log('Round 1. ' + pname(0) + ' gets ' + armiesText(ui.state.income) + '.');
    $('banner').hidden = true;
    buildMap(ui.board);
    done();
  }

  function restore(data) {
    if (!data || data.v !== 1 || !data.state || data.state.v !== 1) return false;
    var board = BOARDS[data.state.boardId];
    if (!board || !Array.isArray(data.state.owner) || data.state.owner.length !== board.territories.length) return false;
    // A saved game with no mode is a classic game: an older page saved it.
    if (data.state.mode === 'realistic' && !E.stats(board).ok) return false;
    ui.board = board;
    ui.state = data.state;
    ui.log = Array.isArray(data.log) ? data.log : [];
    ui.view = data.view === 'regions' ? 'regions' : (data.view === 'value' || data.view === 'land') && isReal() ? data.view : 'owners';
    ui.fast = !!data.fast;
    ui.base = data.base === 'drawn' ? 'drawn' : 'sat';   // a saved game from an older page opens with the satellite map
    ui.amount = data.amount === 'all' || data.amount === 5 ? data.amount : 1;
    ui.sel = null; ui.tgt = null; ui.lastRoll = null; ui.flash = null; ui.msg = '';
    if (ui.state.pending) ui.state.pending = null;   // the armies that attacked are in; no more move is waiting
    buildMap(board);
    render();
    scheduleAI(600);
    return true;
  }

  function savedBoard(data) {
    return data && data.v === 1 && data.state && data.state.v === 1 ? data.state.boardId : null;
  }
  function start(data) {
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch (e) { saved = null; }
    var tries = [data, saved].filter(savedBoard);
    (function next() {
      var c = tries.shift();
      if (!c) return startDefault();
      ensureBoard(savedBoard(c), function () { if (!restore(c)) next(); }, next);
    })();
  }
  function startDefault() {
    var first = BOARDS['12'] ? '12' : Object.keys(BOARDS)[0];
    startGame(first, [
      { name: ROSTER[0].name, ai: false, slot: 0 },
      { name: ROSTER[1].name, ai: true, slot: 1 },
      { name: ROSTER[2].name, ai: true, slot: 2 }
    ], 0.75);
  }

  var hot = window.claude && window.claude.hot;
  if (hot && hot.snapshot) hot.snapshot(snapshot);
  if (hot && hot.ready) hot.ready(start); else start((hot && hot.data) || {});
})();
