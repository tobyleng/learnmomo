/* Momo grove: a procedural bamboo forest that parts around the pointer.
   Back canvas: far and middle stalks, mist, falling leaves. Front canvas: a few near stalks at the edges.
   Rules kept from the effect references: spring that stiffens with distance and is clamped,
   DPR capped at 2, paused off screen, a still frame for reduced motion. */
(function () {
  var hero = document.querySelector('.hero');
  var back = document.getElementById('grove-back');
  var front = document.getElementById('grove-front');
  if (!hero || !back || !front) return;
  var bctx = back.getContext('2d');
  var fctx = front.getContext('2d');
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var W = 0, H = 0, DPR = 1, t = 0, last = 0, visible = true, raf = 0;
  var stalks = [], falling = [];
  var P = { x: -1e4, y: -1e4, vx: 0, vy: 0, px: 0, py: 0, inside: false, lastMove: 0 };
  // scrolling is walking into the grove: stalks part outward with scroll speed
  var S = { y: window.scrollY, v: 0 };
  // a breeze that crosses the grove now and then, so it moves before anyone touches it
  var G = { x: -1, next: 1.2, dir: 1 };

  // palette (rgb)
  var MIST = [238, 243, 226];
  var SCARF = [155, 197, 61];
  var BOOK = [62, 107, 44];
  var DEEP = [38, 70, 28];

  function mix(a, b, k) { return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; }
  function css(c, a) { return 'rgba(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ',' + (a == null ? 1 : a) + ')'; }
  function rng(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
      var r = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
      return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
  }

  function makeStalk(r, x, z, isFront) {
    var w = 3 + z * z * 34 + r() * 3;
    var seg = 46 + z * 120 + r() * 34;
    var hue = mix(SCARF, BOOK, 0.35 + r() * 0.65);
    if (z > 0.85) hue = mix(BOOK, DEEP, r() * 0.6);
    var fade = Math.pow(1 - z, 1.4) * 0.86;          // far stalks melt into the mist
    var base = mix(hue, MIST, fade);
    var s = {
      x: x, z: z, w: w, seg: seg, front: !!isFront,
      color: base, node: mix(base, DEEP, 0.25), shine: mix(base, [255, 255, 240], 0.28),
      phase: r() * 6.283, b: 0, v: 0, lean: (r() - 0.5) * (isFront ? 0.06 : 0.17),
      leaves: []
    };
    // leaf clusters on the upper nodes
    var nodes = Math.ceil((H + 40) / seg) + 1;
    for (var n = 2; n < nodes; n++) {
      var y = H + 20 - n * seg;
      if (y > H * 0.62 || y < -seg) continue;
      if (r() > 0.42 + z * 0.2) continue;
      var count = 3 + ((r() * (3 + z * 4)) | 0);
      var side = r() < 0.5 ? -1 : 1;
      for (var k = 0; k < count; k++) {
        var L = (10 + z * 46) * (0.7 + r() * 0.6);
        var lh = mix(SCARF, BOOK, r());
        s.leaves.push({
          n: n, L: L, Wd: L * (0.13 + r() * 0.05),
          a: -0.25 + r() * 1.25, side: side, ph: r() * 6.283,
          color: css(mix(lh, MIST, fade * 0.95), 1)
        });
        if (r() < 0.35) side = -side;
      }
    }
    return s;
  }

  function build() {
    var r = rng(20261209);
    stalks = [];
    var narrow = W < 900;
    var count = Math.round(W / (narrow ? 22 : 24));
    for (var i = 0; i < count; i++) {
      var x = r() * (W + 80) - 40;
      var z = Math.pow(r(), 1.5) * 0.78;
      // keep the calm part behind the headline (left on desktop, upper band on phones) misty
      var inText = narrow ? (x > W * 0.07 && x < W * 0.93) : (x > W * 0.02 && x < W * 0.52);
      if (inText && z > 0.32) z *= 0.55;
      stalks.push(makeStalk(r, x, z, false));
    }
    // near stalks frame the scene at the edges, one passes in front of Momo's side
    // phones get one near stalk half off the left edge, away from Momo and his speech bubble
    var spots = narrow ? [-0.01] : [0.012, 0.6, 0.93, 0.985];
    for (var j = 0; j < spots.length; j++) {
      var zz = narrow ? 0.8 : 0.86 + r() * 0.14;
      stalks.push(makeStalk(r, spots[j] * W + (narrow ? 0 : (r() - 0.5) * 24), zz, true));
    }
    stalks.sort(function (a, b) { return a.z - b.z; });
  }

  function resize() {
    var rect = hero.getBoundingClientRect();
    W = Math.max(320, rect.width); H = Math.max(400, rect.height);
    DPR = Math.min(2, window.devicePixelRatio || 1);
    [back, front].forEach(function (c) {
      c.width = Math.round(W * DPR); c.height = Math.round(H * DPR);
    });
    build();
    draw();
  }

  // horizontal offset of a stalk at height y given its bend
  function offset(s, y, sway) {
    var h = (H + 20 - y) / H;               // 0 at the ground, ~1 at the top
    return (s.b + sway + s.lean) * h * h * H * 0.55;
  }

  function step(dt) {
    t += dt;
    var speed = Math.hypot(P.vx, P.vy);
    var sy = window.scrollY, dy = sy - S.y; S.y = sy;
    S.v = S.v * 0.82 + Math.max(-40, Math.min(40, dy)) * 0.18;
    var walk = Math.min(1, Math.abs(S.v) / 14);
    // breeze front: starts off one edge and crosses in about two seconds
    if (G.x < 0 && t > G.next) { G.dir = Math.random() < 0.5 ? 1 : -1; G.x = 0; }
    var gx = -1e4;
    if (G.x >= 0) {
      G.x += dt * (W + 300) / 2.1;
      gx = G.dir > 0 ? G.x - 150 : W + 150 - G.x;
      if (G.x > W + 300) { G.x = -1; G.next = t + 6 + Math.random() * 5; }
    }
    for (var i = 0; i < stalks.length; i++) {
      var s = stalks[i];
      var target = 0;
      if (P.inside) {
        var hAt = (H + 20 - P.y) / H;
        var sx = s.x + offset(s, P.y, 0);
        var d = sx - P.x;
        var R = 50 + s.z * 150;
        var ad = Math.abs(d);
        if (ad < R && hAt > 0.05) {
          var f = 1 - ad / R;
          target = (d >= 0 ? 1 : -1) * f * f * (0.12 + s.z * 0.12) / Math.max(0.35, hAt);
          target += P.vx * f * 0.0004;
          // brushing through fast shakes leaves loose
          if (speed > 9 && Math.random() < 0.06 * f * (0.4 + s.z) && falling.length < 70) spawnLeaf(s, P.y);
        }
      }
      // walking in: each side of the grove leans away from the middle
      if (walk > 0.02) {
        target += (s.x < W / 2 ? -1 : 1) * walk * (0.05 + s.z * 0.09);
        if (Math.random() < 0.012 * walk * (0.3 + s.z) && falling.length < 60) spawnLeaf(s, H * (0.05 + Math.random() * 0.4));
      }
      // the breeze pushes stalks as it passes them
      var gd = Math.abs(s.x - gx);
      if (gd < 140) s.v += G.dir * (1 - gd / 140) * 0.0016 * (0.4 + s.z);
      // spring that stiffens with distance, clamped
      var diff = target - s.b;
      var k = 0.035 + Math.min(0.08, Math.abs(diff) * 0.5);
      s.v = (s.v + diff * k) * 0.9;
      s.b = Math.max(-0.32, Math.min(0.32, s.b + s.v));
    }
    P.vx *= 0.85; P.vy *= 0.85;
    if (performance.now() - P.lastMove > 120) P.vx = P.vy = 0;

    // ambient leaves, a few at a time
    if (Math.random() < dt * 0.55 && falling.length < 40) {
      var s2 = stalks[(Math.random() * stalks.length) | 0];
      spawnLeaf(s2, H * (0.05 + Math.random() * 0.35));
    }
    for (var j = falling.length - 1; j >= 0; j--) {
      var L = falling[j];
      L.vy = Math.min(L.vmax, L.vy + 0.02);
      L.x += Math.sin(t * L.wob + L.ph) * L.drift + L.vx; L.vx *= 0.97;
      L.y += L.vy;
      L.rot += Math.sin(t * L.wob * 0.8 + L.ph) * 0.03 + L.vr;
      if (L.y > H + 40) falling.splice(j, 1);
    }
  }

  function spawnLeaf(s, y) {
    var z = s.z;
    falling.push({
      x: s.x + offset(s, y, 0) + (Math.random() - 0.5) * 30, y: y,
      vx: P.vx * 0.15, vy: 0.2 + Math.random() * 0.4, vmax: 0.6 + z * 1.2,
      drift: 0.3 + Math.random() * 0.7, wob: 1.2 + Math.random() * 1.6, ph: Math.random() * 6.283,
      rot: Math.random() * 6.283, vr: (Math.random() - 0.5) * 0.02,
      L: 10 + z * 30, color: css(mix(mix(SCARF, BOOK, Math.random()), MIST, Math.pow(1 - z, 1.4) * 0.8), 1),
      front: s.front || Math.random() < 0.2
    });
  }

  function leafPath(ctx, L, Wd) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(L * 0.45, -Wd, L, 0);
    ctx.quadraticCurveTo(L * 0.45, Wd, 0, 0);
    ctx.fill();
  }

  function drawStalk(ctx, s) {
    var sway = reduce ? 0 : Math.sin(t * 0.55 + s.phase + s.x * 0.003) * (0.006 + 0.01 * (1 - s.z));
    var y = H + 20, n = 0;
    ctx.lineCap = 'butt';
    while (y > -s.seg) {
      var y2 = y - s.seg;
      var x1 = s.x + offset(s, y, sway), x2 = s.x + offset(s, y2, sway);
      var taper = 0.82 + 0.18 * Math.max(0, y / H);
      var w = s.w * taper;
      // segment body
      ctx.strokeStyle = css(s.color);
      ctx.lineWidth = w;
      ctx.beginPath(); ctx.moveTo(x1, y - 2); ctx.lineTo(x2, y2 + 2); ctx.stroke();
      // light from the upper left
      if (s.w > 7) {
        ctx.strokeStyle = css(s.shine, 0.55);
        ctx.lineWidth = w * 0.22;
        ctx.beginPath(); ctx.moveTo(x1 - w * 0.22, y - 4); ctx.lineTo(x2 - w * 0.22, y2 + 4); ctx.stroke();
      }
      // node ring
      ctx.strokeStyle = css(s.node);
      ctx.lineWidth = Math.max(1.2, w * 0.12);
      ctx.beginPath(); ctx.moveTo(x2 - w * 0.58, y2); ctx.lineTo(x2 + w * 0.58, y2); ctx.stroke();
      y = y2; n++;
    }
    // leaves
    for (var i = 0; i < s.leaves.length; i++) {
      var lf = s.leaves[i];
      var ly = H + 20 - lf.n * s.seg;
      var lx = s.x + offset(s, ly, sway);
      var flutter = reduce ? 0 : Math.sin(t * 1.6 + lf.ph) * 0.07;
      var ang = (lf.side > 0 ? lf.a : Math.PI - lf.a) + s.b * 1.4 + flutter;
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(ang);
      ctx.fillStyle = lf.color;
      leafPath(ctx, lf.L, lf.Wd);
      ctx.restore();
    }
  }

  function drawFalling(ctx, wantFront) {
    for (var i = 0; i < falling.length; i++) {
      var L = falling[i];
      if (L.front !== wantFront) continue;
      ctx.save();
      ctx.translate(L.x, L.y);
      ctx.rotate(L.rot);
      ctx.scale(1, 0.55 + 0.45 * Math.abs(Math.sin(t * L.wob + L.ph)));   // turning in the air
      ctx.fillStyle = L.color;
      leafPath(ctx, L.L, L.L * 0.16);
      ctx.restore();
    }
  }

  function draw() {
    bctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    fctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    // ground: morning mist, lighter where the light comes through (upper right)
    var g = bctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#f2f6e8'); g.addColorStop(0.55, '#eaf0dc'); g.addColorStop(1, '#f4f6ee');
    bctx.fillStyle = g; bctx.fillRect(0, 0, W, H);
    var sun = bctx.createRadialGradient(W * 0.78, -H * 0.05, 0, W * 0.78, -H * 0.05, H * 0.9);
    sun.addColorStop(0, 'rgba(255,252,232,0.9)'); sun.addColorStop(1, 'rgba(255,252,232,0)');
    bctx.fillStyle = sun; bctx.fillRect(0, 0, W, H);

    fctx.clearRect(0, 0, W, H);
    var mistDone1 = false, mistDone2 = false;
    for (var i = 0; i < stalks.length; i++) {
      var s = stalks[i];
      if (!mistDone1 && s.z > 0.3) { haze(0.22); mistDone1 = true; }
      if (!mistDone2 && s.z > 0.55) { haze(0.14); mistDone2 = true; }
      drawStalk(s.front ? fctx : bctx, s);
    }
    drawFalling(bctx, false);
    drawFalling(fctx, true);
    groundFade(bctx, false); groundFade(fctx, true);
  }

  // the grove dissolves into the page: eased stops so there is no visible band
  var PAGE = [244, 246, 238];
  // the back layer is painted toward the page colour; the front layer (over Momo) is erased instead, so Momo stays crisp
  function groundFade(ctx, erase) {
    var top = H * 0.58, g = ctx.createLinearGradient(0, top, 0, H);
    var stops = [[0, 0], [0.2, 0.06], [0.4, 0.2], [0.6, 0.45], [0.78, 0.72], [0.9, 0.9], [1, 1]];
    for (var i = 0; i < stops.length; i++) g.addColorStop(stops[i][0], css(PAGE, stops[i][1]));
    if (erase) ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = g; ctx.fillRect(0, top, W, H - top);
    ctx.globalCompositeOperation = 'source-over';
  }

  // a band of low mist between depths, heaviest near the ground
  function haze(a) {
    var g = bctx.createLinearGradient(0, H * 0.25, 0, H);
    g.addColorStop(0, css(MIST, 0)); g.addColorStop(1, css(MIST, a));
    bctx.fillStyle = g; bctx.fillRect(0, 0, W, H);
  }

  function loop(now) {
    raf = requestAnimationFrame(loop);
    if (!visible) { last = now; return; }
    var dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    step(dt);
    draw();
  }

  // pointer: the grove listens to the whole hero, including over the copy
  function onMove(e) {
    var rect = hero.getBoundingClientRect();
    var x = e.clientX - rect.left, y = e.clientY - rect.top;
    var now = performance.now();
    if (P.inside) { P.vx = (x - P.x); P.vy = (y - P.y); }
    P.x = x; P.y = y; P.inside = true; P.lastMove = now;
  }
  hero.addEventListener('pointermove', onMove, { passive: true });
  hero.addEventListener('pointerdown', function (e) {
    onMove(e);
    // a tap is a small gust: shake loose a few leaves near the finger
    for (var i = 0; i < stalks.length; i++) {
      var s = stalks[i];
      if (Math.abs(s.x + offset(s, P.y, 0) - P.x) < 90 && Math.random() < 0.5 && falling.length < 70) spawnLeaf(s, Math.min(P.y, H * 0.55));
      s.v += (s.x > P.x ? 1 : -1) * 0.02 * (0.5 + s.z);
    }
  }, { passive: true });
  hero.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') P.inside = false; });
  function onTouch(e) { var tch = e.touches[0]; if (tch) onMove(tch); }
  hero.addEventListener('touchstart', onTouch, { passive: true });
  hero.addEventListener('touchmove', onTouch, { passive: true });
  hero.addEventListener('touchend', function () { setTimeout(function () { P.inside = false; }, 250); }, { passive: true });

  new IntersectionObserver(function (es) { visible = es[0].isIntersecting; }).observe(hero);
  var rt;
  window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(resize, 120); });

  resize();
  if (!reduce) raf = requestAnimationFrame(loop);
})();
