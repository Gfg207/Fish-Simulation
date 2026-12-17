(function () {
  'use strict';

  var TAU = Math.PI * 2;

  function rand(a, b) { return a + Math.random() * (b - a); }

  function World(width, height) {
    this.width = width;
    this.height = height;
    this.algae = [];
    this.plants = [];
  }

  World.prototype.reset = function (nAlgae, nPlants) {
    this.algae.length = 0;
    this.plants.length = 0;
    for (var i = 0; i < nAlgae; i++) this.spawnAlgae();
    for (var j = 0; j < nPlants; j++) this.spawnPlant();
  };

  World.prototype.spawnAlgae = function () {
    this.algae.push({
      x: rand(0, this.width),
      y: rand(0, this.height),
      r: rand(4, 7),
      seed: Math.random()
    });
  };

  World.prototype.spawnPlant = function () {
    var bolts = [];
    var n = 4 + (Math.random() * 3 | 0);
    for (var i = 0; i < n; i++) {
      bolts.push({ a: rand(0, TAU), len: rand(1.4, 2.2) });
    }
    this.plants.push({
      x: rand(0, this.width),
      y: rand(0, this.height),
      r: rand(9, 14),
      phase: rand(0, TAU),
      bolts: bolts
    });
  };

  World.prototype.torusDelta = function (ax, ay, bx, by) {
    var dx = bx - ax, dy = by - ay;
    var hw = this.width / 2, hh = this.height / 2;
    if (dx > hw) dx -= this.width; else if (dx < -hw) dx += this.width;
    if (dy > hh) dy -= this.height; else if (dy < -hh) dy += this.height;
    return [dx, dy];
  };

  World.prototype.wrap = function (v, max) {
    if (v < 0) return v + max;
    if (v >= max) return v - max;
    return v;
  };

  window.FishSim = window.FishSim || {};
  window.FishSim.World = World;
})();
