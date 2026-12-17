(function () {
  'use strict';

  var TAU = Math.PI * 2;
  var World = FishSim.World;
  var Population = FishSim.Population;
  var INFO = FishSim.BRAIN_INFO;

  var WORLD_SIZE = 4000;
  var HALF = WORLD_SIZE / 2;
  var RANGE = 300;
  var RANGE2 = RANGE * RANGE;
  var SECTORS = 8;
  var SECTOR = TAU / SECTORS;
  var EAT_R = 12;
  var EAT_R2 = EAT_R * EAT_R;
  var MAX_TICKS = 3000;
  var N_INPUTS = 20;

  var cfg = {
    pop: 60,
    mutationRate: 0.03,
    algae: 220,
    plants: 25,
    followBest: true,
    showRays: false,
    stepsPerFrame: 1,
    maxMode: false,
    paused: false
  };

  var canvas = document.getElementById('pond');
  var ctx = canvas.getContext('2d');
  var chart = document.getElementById('chart');
  var chartCtx = chart.getContext('2d');

  var world = new World(WORLD_SIZE, WORLD_SIZE);
  var pop = null;
  var fishes = [];
  var sensors = new Float32Array(0);
  var tick = 0;
  var gen = 0;
  var record = 0;
  var bestHist = [];
  var avgHist = [];
  var tps = 0, tpsCount = 0, tpsLast = performance.now();
  var lastHud = 0;
  var cam = { x: WORLD_SIZE / 2, y: WORLD_SIZE / 2, scale: 0.2 };
  var drawScale = 1;
  var bestFishCache = null, bestFishFrame = -1;

  var els = {};
  ['st-gen', 'st-alive', 'st-pop', 'st-record', 'st-fit', 'st-tps', 'backend', 'netinfo'].forEach(function (id) {
    els[id.replace('st-', '')] = document.getElementById(id);
  });

  function spawnFish() {
    var f = {
      x: Math.random() * WORLD_SIZE,
      y: Math.random() * WORLD_SIZE,
      h: Math.random() * TAU,
      speed: 1,
      energy: 100,
      eaten: 0,
      fit: 0,
      alive: true,
      deathTick: 0,
      size: 0.85 + Math.random() * 0.4,
      hue: 185 + Math.random() * 55,
      turn: 0
    };
    for (var t = 0; t < 20; t++) {
      var ok = true;
      for (var p = 0; p < world.plants.length; p++) {
        var d = world.torusDelta(f.x, f.y, world.plants[p].x, world.plants[p].y);
        if (d[0] * d[0] + d[1] * d[1] < 150 * 150) { ok = false; break; }
      }
      if (ok) break;
      f.x = Math.random() * WORLD_SIZE;
      f.y = Math.random() * WORLD_SIZE;
    }
    return f;
  }

  function resetRun() {
    gen++;
    tick = 0;
    var n = pop ? pop.size : cfg.pop;
    world.reset(cfg.algae, cfg.plants);
    fishes = [];
    for (var i = 0; i < n; i++) fishes.push(spawnFish());
    sensors = new Float32Array(n * N_INPUTS);
  }

  function resetAll() {
    if (pop) pop.dispose();
    pop = new Population(cfg.pop);
    gen = 0;
    record = 0;
    bestHist.length = 0;
    avgHist.length = 0;
    resetRun();
    drawChart();
  }

  function sense(f, base) {
    var algae = world.algae, plants = world.plants;
    var cosH = Math.cos(f.h), sinH = Math.sin(f.h);
    var i, dx, dy, d2;

    for (i = 0; i < algae.length; i++) {
      var a = algae[i];
      dx = a.x - f.x; dy = a.y - f.y;
      if (dx > HALF) dx -= WORLD_SIZE; else if (dx < -HALF) dx += WORLD_SIZE;
      if (dy > HALF) dy -= WORLD_SIZE; else if (dy < -HALF) dy += WORLD_SIZE;
      d2 = dx * dx + dy * dy;
      if (d2 < RANGE2 && d2 > 0.01) {
        var lx = dx * cosH + dy * sinH;
        var ly = -dx * sinH + dy * cosH;
        var sec = ((Math.atan2(ly, lx) + Math.PI) / SECTOR) | 0;
        if (sec >= SECTORS) sec = SECTORS - 1;
        var prox = 1 - Math.sqrt(d2) / RANGE;
        if (prox > sensors[base + sec * 2]) sensors[base + sec * 2] = prox;
      }
    }

    for (i = 0; i < plants.length; i++) {
      var pl = plants[i];
      dx = pl.x - f.x; dy = pl.y - f.y;
      if (dx > HALF) dx -= WORLD_SIZE; else if (dx < -HALF) dx += WORLD_SIZE;
      if (dy > HALF) dy -= WORLD_SIZE; else if (dy < -HALF) dy += WORLD_SIZE;
      d2 = dx * dx + dy * dy;
      if (d2 < RANGE2 && d2 > 0.01) {
        var lx2 = dx * cosH + dy * sinH;
        var ly2 = -dx * sinH + dy * cosH;
        var sec2 = ((Math.atan2(ly2, lx2) + Math.PI) / SECTOR) | 0;
        if (sec2 >= SECTORS) sec2 = SECTORS - 1;
        var prox2 = 1 - Math.sqrt(d2) / RANGE;
        if (prox2 > sensors[base + sec2 * 2 + 1]) sensors[base + sec2 * 2 + 1] = prox2;
      }
    }

    sensors[base + 16] = Math.min(1, Math.max(0, (f.energy - 50) / 100));
    sensors[base + 17] = (f.speed - 0.4) / 2;
    sensors[base + 18] = sinH;
    sensors[base + 19] = cosH;
  }

  function act(f, out, i) {
    var turn = out[i * 2];
    var thrust = out[i * 2 + 1];
    f.turn = turn;
    f.speed += (0.4 + (thrust + 1) * 0.8 - f.speed) * 0.12;
    var agility = 0.35 + 0.65 * (f.speed / 2.4);
    f.h += turn * 0.25 * agility;
    if (f.h < 0) f.h += TAU; else if (f.h >= TAU) f.h -= TAU;
    f.x = world.wrap(f.x + Math.cos(f.h) * f.speed, WORLD_SIZE);
    f.y = world.wrap(f.y + Math.sin(f.h) * f.speed, WORLD_SIZE);
    f.energy -= 0.035 + f.speed * 0.012;

    var algae = world.algae, plants = world.plants;
    var j, dx, dy;

    for (j = 0; j < algae.length; j++) {
      var a = algae[j];
      dx = a.x - f.x; dy = a.y - f.y;
      if (dx > HALF) dx -= WORLD_SIZE; else if (dx < -HALF) dx += WORLD_SIZE;
      if (dy > HALF) dy -= WORLD_SIZE; else if (dy < -HALF) dy += WORLD_SIZE;
      if (dx * dx + dy * dy < EAT_R2) {
        f.energy = Math.min(150, f.energy + 30);
        f.eaten++;
        if (f.eaten > record) record = f.eaten;
        a.x = Math.random() * WORLD_SIZE;
        a.y = Math.random() * WORLD_SIZE;
      }
    }

    for (j = 0; j < plants.length; j++) {
      var pl = plants[j];
      dx = pl.x - f.x; dy = pl.y - f.y;
      if (dx > HALF) dx -= WORLD_SIZE; else if (dx < -HALF) dx += WORLD_SIZE;
      if (dy > HALF) dy -= WORLD_SIZE; else if (dy < -HALF) dy += WORLD_SIZE;
      var pr = pl.r + 6;
      if (dx * dx + dy * dy < pr * pr) {
        f.alive = false;
        f.deathTick = tick;
        return;
      }
    }

    if (f.energy <= 0) {
      f.alive = false;
      f.deathTick = tick;
      return;
    }

    f.fit = f.eaten * 100 + tick * 0.05;
  }

  function stepSim() {
    if (cfg.paused || pop === null) return;
    tick++;
    tpsCount++;

    var i;
    sensors.fill(0);
    for (i = 0; i < fishes.length; i++) {
      if (fishes[i].alive) sense(fishes[i], i * N_INPUTS);
    }

    var out = pop.forward(sensors);

    var aliveCount = 0;
    for (i = 0; i < fishes.length; i++) {
      if (!fishes[i].alive) continue;
      act(fishes[i], out, i);
      if (fishes[i].alive) aliveCount++;
    }

    if (aliveCount === 0 || tick >= MAX_TICKS) endGeneration();
  }

  function endGeneration() {
    var fit = new Float32Array(fishes.length);
    var best = 0, sum = 0;
    for (var i = 0; i < fishes.length; i++) {
      fit[i] = fishes[i].fit;
      sum += fit[i];
      if (fit[i] > best) best = fit[i];
    }
    bestHist.push(best);
    avgHist.push(sum / fishes.length);
    if (bestHist.length > 240) { bestHist.shift(); avgHist.shift(); }

    pop.evolve(fit, cfg.mutationRate);
    resetRun();
    drawChart();
  }

  function bestAliveFish() {
    var stamp = tick + gen * 1000000;
    if (bestFishFrame === stamp && bestFishCache && bestFishCache.alive) return bestFishCache;
    var best = null;
    for (var i = 0; i < fishes.length; i++) {
      var f = fishes[i];
      if (f.alive && (best === null || f.fit > best.fit)) best = f;
    }
    bestFishCache = best;
    bestFishFrame = stamp;
    return best;
  }

  function resize() {
    var dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    canvas.style.width = window.innerWidth + 'px';
    canvas.style.height = window.innerHeight + 'px';
  }

  function drawFishShape(f, i, now, dead) {
    var hue = f.hue || 205;
    var speedF = dead ? 0 : (0.4 + f.speed * 0.8);
    var wag = dead ? 0.3 : Math.sin(now * 0.005 * speedF + i * 2.4);
    var bend = dead ? 0 : (f.turn || 0) * 2.5;
    var tailY = (wag * 2 + bend) * 1.2;

    if (dead) {
      ctx.fillStyle = 'rgba(120,135,150,0.4)';
    } else {
      ctx.fillStyle = 'hsla(' + hue + ',60%,62%,0.55)';
    }
    ctx.beginPath();
    ctx.moveTo(-7.5, tailY * 0.45);
    ctx.lineTo(-13.5, -5 + tailY);
    ctx.quadraticCurveTo(-10.5, tailY, -13.5, 5 + tailY);
    ctx.closePath();
    ctx.fill();

    if (dead) {
      ctx.fillStyle = 'rgba(120,135,150,0.4)';
    } else {
      ctx.fillStyle = 'hsla(' + hue + ',55%,42%,0.8)';
    }
    ctx.beginPath();
    ctx.moveTo(1.5, -4.6 + (wag + bend) * 0.3);
    ctx.quadraticCurveTo(-1.5, -9, -5.5, -4 + tailY * 0.5);
    ctx.closePath();
    ctx.fill();

    if (dead) {
      ctx.fillStyle = 'rgba(140,155,168,0.45)';
    } else {
      var grd = ctx.createLinearGradient(0, -7, 0, 7);
      grd.addColorStop(0, 'hsl(' + hue + ',62%,42%)');
      grd.addColorStop(0.55, 'hsl(' + hue + ',52%,58%)');
      grd.addColorStop(1, 'hsl(' + hue + ',38%,82%)');
      ctx.fillStyle = grd;
    }
    ctx.beginPath();
    ctx.moveTo(11, 0);
    ctx.quadraticCurveTo(6, -6, -4, -4.5 + tailY * 0.35);
    ctx.quadraticCurveTo(-8.5, -1.8 + tailY * 0.7, -9, tailY * 0.45);
    ctx.quadraticCurveTo(-8.5, 1.8 + tailY * 0.7, -4, 4.5 + tailY * 0.35);
    ctx.quadraticCurveTo(6, 6, 11, 0);
    ctx.closePath();
    ctx.fill();

    if (!dead) {
      ctx.fillStyle = 'hsla(' + hue + ',50%,72%,0.55)';
      ctx.beginPath();
      ctx.moveTo(3, 2);
      ctx.quadraticCurveTo(0.5, 5.5 + wag * 1.2, -2.5, 2.5 + wag * 0.6);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = 'hsla(' + hue + ',50%,30%,0.5)';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(4.2, -2.8);
      ctx.quadraticCurveTo(2.6, 0, 4.2, 2.8);
      ctx.stroke();

      ctx.fillStyle = '#f2f7fa';
      ctx.beginPath();
      ctx.arc(7.3, -1.3, 1.6, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#10222c';
      ctx.beginPath();
      ctx.arc(7.8, -1.3, 0.85, 0, TAU);
      ctx.fill();
    }
  }

  function drawFishes(now) {
    var k = drawScale;
    for (var i = 0; i < fishes.length; i++) {
      var f = fishes[i];
      var s = (f.size || 1) * k;
      if (f.alive) {
        s *= 0.9 + 0.2 * Math.max(0, f.energy) / 150;

        ctx.fillStyle = 'rgba(2,10,18,0.18)';
        ctx.beginPath();
        ctx.ellipse(f.x + 4, f.y + 6, 11 * s, 4.5 * s, f.h, 0, TAU);
        ctx.fill();
      }

      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.rotate(f.h);
      if (!f.alive) ctx.scale(1, -0.85);
      ctx.scale(s, s);
      drawFishShape(f, i, now, !f.alive);
      ctx.restore();
    }
    var b = bestAliveFish();
    if (b) {
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 1.5 / cam.scale;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(b.x, b.y, 15, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  function drawPlants(now) {
    var k = drawScale;
    for (var i = 0; i < world.plants.length; i++) {
      var pl = world.plants[i];
      var flick = 0.55 + 0.45 * Math.sin(now * 0.004 + pl.phase);

      ctx.strokeStyle = 'rgba(255,230,0,' + (0.3 + 0.45 * flick).toFixed(3) + ')';
      ctx.lineWidth = 2 * k;
      ctx.beginPath();
      for (var b = 0; b < pl.bolts.length; b++) {
        var bolt = pl.bolts[b];
        ctx.moveTo(pl.x, pl.y);
        ctx.lineTo(pl.x + Math.cos(bolt.a) * pl.r * bolt.len * k, pl.y + Math.sin(bolt.a) * pl.r * bolt.len * k);
      }
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255,240,80,' + (0.1 + 0.12 * flick).toFixed(3) + ')';
      ctx.lineWidth = 1 * k;
      ctx.beginPath();
      ctx.arc(pl.x, pl.y, (pl.r + 6) * k, 0, TAU);
      ctx.stroke();

      ctx.fillStyle = 'rgba(255,230,0,' + (0.7 + 0.3 * flick).toFixed(3) + ')';
      ctx.beginPath();
      ctx.arc(pl.x, pl.y, pl.r * (0.8 + 0.25 * flick) * k, 0, TAU);
      ctx.fill();
    }
  }

  function drawAlgae() {
    var k = drawScale;
    ctx.fillStyle = '#0c5a1e';
    for (var i = 0; i < world.algae.length; i++) {
      var a = world.algae[i];
      ctx.beginPath();
      ctx.arc(a.x, a.y, a.r * k, 0, TAU);
      ctx.fill();
    }
  }

  function drawRays() {
    var f = bestAliveFish();
    if (!f) return;
    var base = fishes.indexOf(f) * N_INPUTS;
    if (base < 0) return;
    ctx.lineWidth = 1.5 / cam.scale;
    for (var s = 0; s < SECTORS; s++) {
      var pa = sensors[base + s * 2];
      var pp = sensors[base + s * 2 + 1];
      var prox = Math.max(pa, pp);
      if (prox <= 0.01) continue;
      var ang = f.h - Math.PI + s * SECTOR + SECTOR / 2;
      var len = 30 + 160 * prox;
      ctx.strokeStyle = pp > pa
        ? 'rgba(255,230,0,' + (0.25 + 0.55 * prox).toFixed(3) + ')'
        : 'rgba(60,220,90,' + (0.25 + 0.55 * prox).toFixed(3) + ')';
      ctx.beginPath();
      ctx.moveTo(f.x, f.y);
      ctx.lineTo(f.x + Math.cos(ang) * len, f.y + Math.sin(ang) * len);
      ctx.stroke();
    }
  }

  function render(now) {
    var w = window.innerWidth, h = window.innerHeight;
    var dpr = window.devicePixelRatio || 1;

    var target;
    if (cfg.followBest) {
      var b = bestAliveFish();
      if (b) target = { x: b.x, y: b.y, scale: 1.6 };
    }
    if (!target) target = { x: WORLD_SIZE / 2, y: WORLD_SIZE / 2, scale: Math.min(w / WORLD_SIZE, h / WORLD_SIZE) };
    cam.x += (target.x - cam.x) * 0.12;
    cam.y += (target.y - cam.y) * 0.12;
    cam.scale += (target.scale - cam.scale) * 0.12;
    drawScale = Math.max(cam.scale, 0.55) / cam.scale;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#02090f';
    ctx.fillRect(0, 0, w, h);
    ctx.translate(w / 2 - cam.x * cam.scale, h / 2 - cam.y * cam.scale);
    ctx.scale(cam.scale, cam.scale);

    var g = ctx.createLinearGradient(0, 0, 0, WORLD_SIZE);
    g.addColorStop(0, '#06304a');
    g.addColorStop(1, '#03202f');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, WORLD_SIZE, WORLD_SIZE);

    drawAlgae();
    drawPlants(now);
    drawFishes(now);
    if (cfg.showRays) drawRays();

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    updateHud(now);
  }

  function updateHud(now) {
    if (now - lastHud < 150) return;
    lastHud = now;
    var alive = 0, best = 0;
    for (var i = 0; i < fishes.length; i++) {
      if (fishes[i].alive) alive++;
      if (fishes[i].fit > best) best = fishes[i].fit;
    }
    els.gen.textContent = gen;
    els.alive.textContent = alive;
    els.pop.textContent = pop ? pop.size : cfg.pop;
    els.record.textContent = record;
    els.fit.textContent = Math.round(best);
    els.tps.textContent = Math.round(tps);
  }

  function drawChart() {
    var W = chart.width, H = chart.height;
    chartCtx.fillStyle = '#0a141d';
    chartCtx.fillRect(0, 0, W, H);
    if (bestHist.length < 2) return;
    var max = 1;
    for (var i = 0; i < bestHist.length; i++) {
      if (bestHist[i] > max) max = bestHist[i];
    }
    max *= 1.1;

    function line(arr, color) {
      chartCtx.strokeStyle = color;
      chartCtx.lineWidth = 1.5;
      chartCtx.beginPath();
      for (var j = 0; j < arr.length; j++) {
        var x = (j / (arr.length - 1)) * (W - 8) + 4;
        var y = H - 6 - (arr[j] / max) * (H - 14);
        if (j === 0) chartCtx.moveTo(x, y); else chartCtx.lineTo(x, y);
      }
      chartCtx.stroke();
    }
    line(avgHist, '#ffb347');
    line(bestHist, '#3fd0ff');
  }

  function frame(now) {
    requestAnimationFrame(frame);

    if (now - tpsLast > 500) {
      tps = tpsCount * 1000 / (now - tpsLast);
      tpsCount = 0;
      tpsLast = now;
    }

    try {
      if (!cfg.paused) {
        if (cfg.maxMode) {
          var t0 = performance.now();
          while (performance.now() - t0 < 12) stepSim();
        } else {
          for (var s = 0; s < cfg.stepsPerFrame; s++) stepSim();
        }
      }

      render(now);
    } catch (e) {
      document.getElementById('backend').textContent = 'Błąd: ' + e.message;
    }
  }

  function setPaused(p) {
    cfg.paused = p;
    document.getElementById('btn-pause').textContent = p ? '▶ Wznów (spacja)' : '⏸ Pauza (spacja)';
  }

  function wireUi() {
    var speedButtons = document.querySelectorAll('#speed-row button');
    speedButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        speedButtons.forEach(function (b) { b.classList.remove('active'); });
        btn.classList.add('active');
        var v = btn.dataset.speed;
        if (v === 'max') { cfg.maxMode = true; }
        else { cfg.maxMode = false; cfg.stepsPerFrame = parseInt(v, 10); }
      });
    });

    document.getElementById('btn-pause').addEventListener('click', function () { setPaused(!cfg.paused); });
    document.getElementById('btn-reset').addEventListener('click', resetAll);

    var mut = document.getElementById('in-mut');
    mut.addEventListener('input', function () {
      cfg.mutationRate = mut.value / 1000;
      document.getElementById('val-mut').textContent = (mut.value / 10).toLocaleString('pl-PL', { maximumFractionDigits: 1 }) + '%';
    });

    var popIn = document.getElementById('in-pop');
    popIn.addEventListener('input', function () {
      cfg.pop = parseInt(popIn.value, 10);
      document.getElementById('val-pop').textContent = cfg.pop;
    });

    var algaeIn = document.getElementById('in-algae');
    algaeIn.addEventListener('input', function () {
      cfg.algae = parseInt(algaeIn.value, 10);
      document.getElementById('val-algae').textContent = cfg.algae;
    });

    var plantsIn = document.getElementById('in-plants');
    plantsIn.addEventListener('input', function () {
      cfg.plants = parseInt(plantsIn.value, 10);
      document.getElementById('val-plants').textContent = cfg.plants;
    });

    document.getElementById('in-follow').addEventListener('change', function (e) {
      cfg.followBest = e.target.checked;
    });
    document.getElementById('in-rays').addEventListener('change', function (e) {
      cfg.showRays = e.target.checked;
    });

    document.getElementById('panel-toggle').addEventListener('click', function () {
      document.getElementById('panel').classList.toggle('hidden');
    });

    window.addEventListener('keydown', function (e) {
      if (e.code === 'Space') {
        e.preventDefault();
        setPaused(!cfg.paused);
      } else if (e.key === 'f' || e.key === 'F') {
        cfg.followBest = !cfg.followBest;
        document.getElementById('in-follow').checked = cfg.followBest;
      }
    });
  }

  function start() {
    els.netinfo.textContent =
      'Wejścia: 20 — 8 sektorów × (glony, prąd) + energia, prędkość, kierunek\n' +
      'Warstwy: 20 → 160 → 128 → 64 → 2 (relu/tanh)\n' +
      'Połączeń na rybę: ' + INFO.genomeSize.toLocaleString('pl-PL') + '\n' +
      'Mózgów na GPU: ' + cfg.pop + ' (jeden batched matmul na warstwę)';

    wireUi();
    resetAll();
    requestAnimationFrame(frame);
  }

  window.addEventListener('resize', resize);
  resize();

  var badge = document.getElementById('backend');
  if (typeof tf === 'undefined') {
    badge.textContent = 'TensorFlow.js niezaładowany (brak internetu?)';
    return;
  }

  tf.setBackend('webgl')
    .catch(function () {})
    .then(function () { return tf.ready(); })
    .then(function () {
      var b = tf.getBackend();
      badge.textContent = 'GPU: ' + (b === 'webgl' ? 'WebGL ✓' : b === 'webgpu' ? 'WebGPU ✓' : b + ' (bez GPU)');
      start();
    });
})();
