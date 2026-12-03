// Duskline GP car: one arcade physics model shared by the player and the
// AI drivers. Velocity is a vector; grip bleeds off the lateral part, so
// the car slides when you throw it into a corner and grips when you are
// smooth. Progress is an unwrapped arc position: 0 is the start line,
// negative is the grid behind it, and each lap adds one track length.
// All timing uses accumulated game time, never the wall clock.
(function () {
  'use strict';

  var MAX_SPEED = 96; // world units per second (~210 km/h on the dial)
  var ENGINE_ACCEL = 52;
  var BRAKE_FORCE = 95;
  var REVERSE_MAX = 26;
  var GRIP_ROAD = 7.5; // lateral velocity decay per second on asphalt
  var GRIP_GRASS = 2.2; // loose on the grass: the car slides wide
  var GRIP_DRIFT = 3.4; // handbrake loosens the rear end on purpose
  var DRAG = 0.22;
  var ROLLING = 1.6;
  var CAR_RADIUS = 15;

  function Car(spec) {
    this.name = spec.name;
    this.color = spec.color;
    this.accent = spec.accent;
    this.number = spec.number;
    this.isPlayer = !!spec.isPlayer;
    this.x = 0;
    this.y = 0;
    this.angle = 0;
    this.vx = 0;
    this.vy = 0;
    this.steer = 0;
    this.throttle = 0;
    this.brake = 0;
    this.handbrake = false;
    this.offTrack = false;
    this.drifting = false;
    this.speed = 0; // forward speed along the heading
    this.kmh = 0;
    this.s = 0; // arc position on the track, wrapped
    this.hintIndex = 0;
    this.u = 0; // unwrapped arc position: 0 = start line
    this.prevS = 0;
    this.lap = 1; // display lap, 1..totalLaps
    this.crossings = 0; // start-line crossings so far
    this.totalProgress = 0; // = u, used for ranking
    this.lapStartTime = 0;
    this.lastLapTime = 0;
    this.bestLapTime = 0;
    this.totalTime = 0;
    this.finished = false;
    this.finishTime = 0;
    this.skid = 0; // 0..1, how hard the tyres are sliding
    this.wrongWay = false;
  }

  Car.prototype.placeOnGrid = function (slot, track) {
    // Grid slots sit behind the start line, two abreast.
    var back = 46 + Math.floor(slot / 2) * 26;
    var side = slot % 2 === 0 ? -26 : 26;
    var p = track.pointAt(track.length - back);
    var nx = -Math.sin(p.angle);
    var ny = Math.cos(p.angle);
    this.x = p.x + nx * side;
    this.y = p.y + ny * side;
    this.angle = p.angle;
    this.vx = 0;
    this.vy = 0;
    this.s = track.wrapS(track.length - back);
    this.prevS = this.s;
    this.u = -back;
    this.hintIndex = p.index;
    this.lap = 1;
    this.crossings = 0;
    this.totalProgress = this.u;
    this.lapStartTime = 0;
    this.lastLapTime = 0;
    this.bestLapTime = 0;
    this.totalTime = 0;
    this.finished = false;
    this.finishTime = 0;
  };

  // Place a car at an arbitrary arc position (used by screenshot staging).
  // lapNumber sets the display lap; u is set so ranking stays consistent.
  Car.prototype.placeAt = function (s, lateral, speed, lapNumber, track, totalLaps) {
    var p = track.pointAt(s);
    var nx = -Math.sin(p.angle);
    var ny = Math.cos(p.angle);
    this.x = p.x + nx * lateral;
    this.y = p.y + ny * lateral;
    this.angle = p.angle;
    this.vx = Math.cos(p.angle) * speed;
    this.vy = Math.sin(p.angle) * speed;
    this.s = track.wrapS(s);
    this.prevS = this.s;
    this.u = (lapNumber - 1) * track.length + s;
    this.crossings = lapNumber;
    this.hintIndex = p.index;
    this.lap = Math.min(lapNumber, totalLaps);
    this.totalProgress = this.u;
    this.lapStartTime = 0;
    this.totalTime = 0;
    this.finished = false;
  };

  Car.prototype.step = function (dt, track, raceTime, totalLaps) {
    if (this.finished) {
      // A finished car coasts to a stop on the straight.
      this.throttle = 0;
      this.brake = 0.4;
    }
    var cos = Math.cos(this.angle);
    var sin = Math.sin(this.angle);
    // Split velocity into forward and lateral parts relative to heading.
    var forward = this.vx * cos + this.vy * sin;
    var lateral = -this.vx * sin + this.vy * cos;

    // Steering: sharper at low speed, steadier at full speed.
    var speedFactor = Math.min(1, Math.abs(forward) / 34);
    var turnRate = 2.35 * speedFactor;
    if (forward < 0) turnRate = -turnRate;
    this.angle += this.steer * turnRate * dt;

    // Longitudinal forces.
    var accel = 0;
    if (this.throttle > 0) accel += this.throttle * ENGINE_ACCEL;
    if (this.brake > 0) {
      if (forward > 1) accel -= this.brake * BRAKE_FORCE;
      else accel -= this.brake * ENGINE_ACCEL * 0.55; // reverse
    }
    forward += accel * dt;
    forward -= forward * DRAG * dt * Math.abs(forward) * 0.02;
    forward -= Math.sign(forward) * ROLLING * dt;
    if (Math.abs(forward) < 0.4 && this.throttle === 0 && this.brake === 0) forward = 0;

    // Off-track costs grip and top speed.
    var near = track.nearestS(this.x, this.y, this.hintIndex, this.prevS);
    this.hintIndex = near.index;
    this.offTrack = near.dist > track.HALF_WIDTH - 4;
    var grip = this.offTrack ? GRIP_GRASS : GRIP_ROAD;
    if (this.handbrake) grip = GRIP_DRIFT;
    lateral *= Math.exp(-grip * dt);
    if (this.offTrack) forward *= Math.exp(-0.55 * dt);

    // Rebuild the velocity vector from the new heading.
    cos = Math.cos(this.angle);
    sin = Math.sin(this.angle);
    this.vx = cos * forward - sin * lateral;
    this.vy = sin * forward + cos * lateral;
    this.x += this.vx * dt;
    this.y += this.vy * dt;

    // Keep the car inside the world: soft push off the outer boundary.
    var margin = 40;
    if (this.x < margin) { this.x = margin; this.vx = Math.abs(this.vx) * 0.4; }
    if (this.x > track.WORLD_W - margin) { this.x = track.WORLD_W - margin; this.vx = -Math.abs(this.vx) * 0.4; }
    if (this.y < margin) { this.y = margin; this.vy = Math.abs(this.vy) * 0.4; }
    if (this.y > track.WORLD_H - margin) { this.y = track.WORLD_H - margin; this.vy = -Math.abs(this.vy) * 0.4; }

    // If the car ends up far from the asphalt (spun out), pull it back to
    // the edge of the track instead of letting it drive across the grass.
    var after = track.nearestS(this.x, this.y, this.hintIndex, this.prevS);
    this.hintIndex = after.index;
    var maxDist = track.HALF_WIDTH + 26;
    if (after.dist > maxDist) {
      var p = track.pointAt(after.s);
      var dx = this.x - p.x;
      var dy = this.y - p.y;
      var d = Math.sqrt(dx * dx + dy * dy) || 1;
      this.x = p.x + (dx / d) * maxDist;
      this.y = p.y + (dy / d) * maxDist;
      // Kill the outward velocity component.
      var ox = dx / d;
      var oy = dy / d;
      var out = this.vx * ox + this.vy * oy;
      if (out > 0) {
        this.vx -= ox * out * 1.4;
        this.vy -= oy * out * 1.4;
      }
      after = track.nearestS(this.x, this.y, this.hintIndex, this.prevS);
      this.hintIndex = after.index;
    }

    // Unwrapped progress: integrate the wrapped arc delta.
    var ds = after.s - this.prevS;
    if (ds > track.length / 2) ds -= track.length;
    if (ds < -track.length / 2) ds += track.length;
    this.u += ds;
    this.prevS = after.s;
    this.s = after.s;
    this.totalProgress = this.u;
    this.speed = forward;
    this.kmh = Math.abs(forward) * 2.2;
    if (this.kmh > 320) this.kmh = 320;
    this.drifting = Math.abs(lateral) > 9 && Math.abs(forward) > 20;
    this.skid = Math.max(0, Math.min(1, (Math.abs(lateral) - 6) / 18));

    // Start-line crossings: u crosses 0, L, 2L, ... upward. u is negative
    // on the grid, so crossings = floor(u / L) + 1 (0 before the line).
    var L = track.length;
    var crossed = Math.max(0, Math.floor(this.u / L) + 1);
    if (crossed > this.crossings) {
      var gained = crossed - this.crossings;
      for (var c = 0; c < gained; c++) {
        this.crossings++;
        if (this.crossings === 1) {
          // First crossing starts lap 1.
          this.lapStartTime = raceTime;
          this.lap = 1;
        } else {
          var lapTime = raceTime - this.lapStartTime;
          // A lap under 20 s is a timing artefact (a dip back across the
          // line and straight over it again), never a real lap: ignore it
          // and keep the timer running from the original crossing.
          if (lapTime > 20) {
            this.lastLapTime = lapTime;
            if (this.bestLapTime === 0 || lapTime < this.bestLapTime) this.bestLapTime = lapTime;
            this.lapStartTime = raceTime;
          }
          this.lap = Math.min(this.crossings, totalLaps);
          if (this.crossings > totalLaps) {
            this.finished = true;
            this.finishTime = raceTime;
            this.totalTime = raceTime;
          }
        }
      }
    }
    // Note: driving backwards across the line deliberately does not
    // decrement the lap — a dip back and over again must not fake a lap
    // time, and no car reverses a whole lap.

    // Wrong-way flag: heading opposed to the track direction.
    var tan = track.tangentAt(this.s);
    var headingX = Math.cos(this.angle);
    var headingY = Math.sin(this.angle);
    this.wrongWay = headingX * tan.x + headingY * tan.y < -0.25 && Math.abs(forward) > 6;

    // Hard speed cap.
    var sp = Math.hypot(this.vx, this.vy);
    if (sp > MAX_SPEED) {
      this.vx *= MAX_SPEED / sp;
      this.vy *= MAX_SPEED / sp;
    }
    if (forward < -REVERSE_MAX) {
      var back = -REVERSE_MAX / Math.abs(forward);
      this.vx *= back;
      this.vy *= back;
    }
  };

  // Simple circle collision between two cars: push apart and trade a
  // little speed along the impact direction.
  Car.resolveCollision = function (a, b) {
    var dx = b.x - a.x;
    var dy = b.y - a.y;
    var d = Math.hypot(dx, dy);
    var min = CAR_RADIUS * 2 + 2;
    if (d >= min || d === 0) return;
    var nx = dx / d;
    var ny = dy / d;
    var overlap = (min - d) / 2;
    a.x -= nx * overlap;
    a.y -= ny * overlap;
    b.x += nx * overlap;
    b.y += ny * overlap;
    var relVx = b.vx - a.vx;
    var relVy = b.vy - a.vy;
    var closing = relVx * nx + relVy * ny;
    if (closing < 0) {
      var impulse = -closing * 0.55;
      a.vx -= nx * impulse;
      a.vy -= ny * impulse;
      b.vx += nx * impulse;
      b.vy += ny * impulse;
    }
  };

  window.DuskCar = { Car: Car, MAX_SPEED: MAX_SPEED, CAR_RADIUS: CAR_RADIUS };
})();
