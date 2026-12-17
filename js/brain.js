(function () {
  'use strict';

  var TAU = Math.PI * 2;

  var INPUTS = 20;
  var HIDDEN = [160, 128, 64];
  var OUTPUTS = 2;

  var ROWS = [INPUTS + 1, HIDDEN[0] + 1, HIDDEN[1] + 1, HIDDEN[2] + 1];
  var COLS = [HIDDEN[0], HIDDEN[1], HIDDEN[2], OUTPUTS];

  var GENOME_SIZE = 0;
  for (var l = 0; l < 4; l++) GENOME_SIZE += ROWS[l] * COLS[l];

  function gauss() {
    var u = 0, v = 0;
    while (u === 0) u = Math.random();
    while (v === 0) v = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v);
  }

  function Population(size) {
    this.size = size;
    this.genome = new Float32Array(size * GENOME_SIZE);
    for (var i = 0; i < this.genome.length; i++) this.genome[i] = gauss() * 0.5;
    this.buildTensors();
  }

  Population.prototype.buildTensors = function () {
    this.disposeTensors();
    this.gT = tf.tensor2d(this.genome, [this.size, GENOME_SIZE]);
    this.W = [];
    var off = 0;
    for (var l = 0; l < 4; l++) {
      var n = ROWS[l] * COLS[l];
      this.W.push(this.gT.slice([0, off], [this.size, n]).reshape([this.size, ROWS[l], COLS[l]]));
      off += n;
    }
  };

  Population.prototype.disposeTensors = function () {
    if (this.W) {
      for (var i = 0; i < this.W.length; i++) this.W[i].dispose();
      this.W = null;
    }
    if (this.gT) { this.gT.dispose(); this.gT = null; }
  };

  Population.prototype.dispose = function () { this.disposeTensors(); };

  Population.prototype.forward = function (sensors) {
    var self = this;
    var out = tf.tidy(function () {
      var x = tf.tensor3d(sensors, [self.size, 1, INPUTS]);
      x = tf.concat([x, tf.ones([self.size, 1, 1])], 2);
      x = tf.relu(tf.matMul(x, self.W[0]));
      x = tf.concat([x, tf.ones([self.size, 1, 1])], 2);
      x = tf.relu(tf.matMul(x, self.W[1]));
      x = tf.concat([x, tf.ones([self.size, 1, 1])], 2);
      x = tf.relu(tf.matMul(x, self.W[2]));
      x = tf.concat([x, tf.ones([self.size, 1, 1])], 2);
      return tf.tanh(tf.matMul(x, self.W[3]));
    });
    var data = out.dataSync();
    out.dispose();
    return data;
  };

  Population.prototype.evolve = function (fitness, mutationRate) {
    var self = this;
    var size = this.size;

    var idx = [];
    for (var i = 0; i < size; i++) idx.push(i);
    idx.sort(function (a, b) { return fitness[b] - fitness[a]; });

    var elite = 2;
    var fresh = Math.max(1, Math.round(size * 0.05));
    var nKids = size - elite - fresh;
    if (nKids < 0) {
      elite = 0;
      fresh = Math.min(fresh, size);
      nKids = size - elite - fresh;
    }

    var children = [];
    for (var e = 0; e < elite; e++) {
      children.push(this.gT.slice([idx[e], 0], [1, GENOME_SIZE]));
    }

    var half = Math.max(2, Math.floor(size / 2));
    function pick() {
      var best = idx[(Math.random() * half) | 0];
      for (var t = 0; t < 2; t++) {
        var c = idx[(Math.random() * half) | 0];
        if (fitness[c] > fitness[best]) best = c;
      }
      return best;
    }

    for (var k = 0; k < nKids; k++) {
      var pa = pick(), pb = pick();
      var child = tf.tidy(function () {
        var a = self.gT.slice([pa, 0], [1, GENOME_SIZE]);
        var b = self.gT.slice([pb, 0], [1, GENOME_SIZE]);
        var mask = tf.greater(tf.randomUniform([1, GENOME_SIZE]), 0.5);
        var c = tf.where(mask, a, b);
        var mMask = tf.cast(tf.less(tf.randomUniform([1, GENOME_SIZE]), mutationRate), 'float32');
        var noise = tf.randomNormal([1, GENOME_SIZE]).mul(0.25);
        return c.add(noise.mul(mMask));
      });
      children.push(child);
    }

    for (var f = 0; f < fresh; f++) {
      children.push(tf.randomNormal([1, GENOME_SIZE]).mul(0.5));
    }

    var merged = tf.concat(children, 0);
    var data = merged.dataSync();
    merged.dispose();
    for (var d = 0; d < children.length; d++) children[d].dispose();

    this.genome = new Float32Array(data);
    this.buildTensors();
  };

  window.FishSim = window.FishSim || {};
  window.FishSim.Population = Population;
  window.FishSim.BRAIN_INFO = {
    inputs: INPUTS,
    hidden: HIDDEN,
    outputs: OUTPUTS,
    genomeSize: GENOME_SIZE
  };
})();
