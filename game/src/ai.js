// Duskline GP AI driver: each opponent chases a point ahead on its own
// racing line, braking for corners by the bend it sees coming. Different
// skill, line offset and aggression per driver, all from a fixed seed, so
// every race against the same field plays out the same way.
(function () {
  'use strict';

  function AIDriver(spec) {
    this.skill = spec.skill; // 0..1, higher is faster and smoother
    this.lineOffset = spec.lineOffset; // preferred lateral offset, units
    this.aggression = spec.aggression; // 0..1, how late it brakes
    this.wobblePhase = spec.wobblePhase;
    this.wobbleAmp = spec.wobbleAmp;
    this.maxSpeed = 82 + this.skill * 14;
    this.cornerSpeed = 0;
    this.stuckTime = 0; // time spent barely moving while trying to go
    this.reverseTime = 0; // time left in a reverse-to-recover manoeuvre
  }

  // Steer angle difference wrapped to [-PI, PI].
  function angleDiff(a, b) {
    var d = a - b;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    return d;
  }

  AIDriver.prototype.drive = function (car, track, raceTime, others, dt) {
    dt = dt || 1 / 60;
    // Aim point: ahead on the racing line, further ahead at speed.
    var lookAhead = 60 + Math.abs(car.speed) * 1.15;
    var wobble = Math.sin(raceTime * 0.55 + this.wobblePhase) * this.wobbleAmp;
    var offset = this.lineOffset + wobble;

    // Nudge the line away from a slower car directly ahead.
    var ahead = null;
    var aheadGap = Infinity;
    for (var i = 0; i < others.length; i++) {
      var o = others[i];
      if (o === car) continue;
      var gap = o.totalProgress - car.totalProgress;
      if (gap > 0 && gap < 150) {
        var rel = o.s - car.s;
        if (rel < 0) rel += track.length;
        if (rel < 150 && gap < aheadGap) {
          aheadGap = gap;
          ahead = o;
        }
      }
    }
    if (ahead !== null) {
      var aheadNear = track.nearestS(ahead.x, ahead.y, ahead.hintIndex);
      offset += aheadNear.lateral > 0 ? -34 : 34;
    }

    var target = track.pointAt(car.s + lookAhead);
    var nx = -Math.sin(target.angle);
    var ny = Math.cos(target.angle);
    var tx = target.x + nx * offset;
    var ty = target.y + ny * offset;
    var wantAngle = Math.atan2(ty - car.y, tx - car.x);
    var diff = angleDiff(wantAngle, car.angle);
    car.steer = Math.max(-1, Math.min(1, diff * 2.4));

    // Corner speed: the tighter the bend ahead, the slower the target.
    var bend = Math.abs(track.curvatureAhead(car.s, 130));
    var bend2 = Math.abs(track.curvatureAhead(car.s + 130, 130));
    var worst = Math.max(bend, bend2 * 0.8);
    // Lateral acceleration budget grows with skill; brake later if brave.
    var latBudget = 3.6 + this.skill * 1.6 + this.aggression * 0.6;
    var cornerLimit = worst > 0.0004 ? Math.sqrt(latBudget / worst) : this.maxSpeed;
    var targetSpeed = Math.min(this.maxSpeed, cornerLimit);
    // Ease off on the grass: the AI lifts instead of ploughing on.
    if (car.offTrack) targetSpeed = Math.min(targetSpeed, 34);
    this.cornerSpeed = targetSpeed;

    var forward = car.speed;
    if (this.reverseTime > 0) {
      // Reversing out of a stuck spot: keep the wheel turned and back up.
      this.reverseTime -= dt;
      car.throttle = 0;
      car.brake = 0.7;
      car.steer = -car.steer;
      car.handbrake = false;
      return;
    }
    if (forward < targetSpeed - 1.5) {
      car.throttle = 1;
      car.brake = 0;
    } else if (forward > targetSpeed + 3) {
      car.throttle = 0;
      car.brake = 1;
    } else {
      car.throttle = 0.35;
      car.brake = 0;
    }
    // Stuck detection: only reverse after genuinely failing to move for
    // a while (never at the standing start, where speed is 0 by design).
    if (Math.abs(forward) < 2 && car.throttle > 0) {
      this.stuckTime += dt;
      if (this.stuckTime > 2.0) {
        this.reverseTime = 0.9;
        this.stuckTime = 0;
      }
    } else {
      this.stuckTime = 0;
    }
    car.handbrake = false;
  };

  // A pre-set field: three rivals with distinct pace and character.
  function makeField() {
    return [
      new AIDriver({ skill: 0.82, lineOffset: -14, aggression: 0.75, wobblePhase: 0.4, wobbleAmp: 7 }),
      new AIDriver({ skill: 0.66, lineOffset: 16, aggression: 0.5, wobblePhase: 2.1, wobbleAmp: 10 }),
      new AIDriver({ skill: 0.5, lineOffset: 6, aggression: 0.35, wobblePhase: 4.4, wobbleAmp: 12 }),
    ];
  }

  window.DuskAI = { AIDriver: AIDriver, makeField: makeField, angleDiff: angleDiff };
})();
