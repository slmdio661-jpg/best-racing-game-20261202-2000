// Duskline GP track: a closed loop built from a Catmull-Rom spline through
// hand-placed control points. The track is a dense polyline with arc-length
// lookup, so cars, AI and the minimap all share one notion of "where on
// the track" something is.
(function () {
  'use strict';

  var HALF_WIDTH = 58; // half the drivable asphalt width, in world units
  var WORLD_W = 2400;
  var WORLD_H = 1600;

  // Control points, clockwise from the start straight (bottom of the map).
  // Shape: long main straight, fast right kink, S-curves, hairpin, back
  // straight, chicane, sweeping left-hander home.
  var CONTROL_POINTS = [
    [350, 1250], // start / finish straight
    [900, 1300],
    [1500, 1260],
    [1950, 1150], // braking zone, end of the straight
    [2150, 900], // fast right-hander
    [2050, 650], // S-curve left
    [2200, 420], // S-curve right
    [1950, 220], // hairpin entry
    [1650, 90], // hairpin apex (pushed north so the legs stay apart)
    [1250, 320], // hairpin exit (pushed south)
    [950, 180], // back straight
    [600, 260],
    [380, 480], // chicane in
    [520, 750], // chicane out
    [300, 1000], // sweeping left-hander
    [250, 1150],
  ];

  function catmullRom(p0, p1, p2, p3, t) {
    var t2 = t * t;
    var t3 = t2 * t;
    return [
      0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t +
        (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
        (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
      0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t +
        (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
        (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
    ];
  }

  // Sample the closed spline into a dense polyline.
  function buildCenterline() {
    var pts = [];
    var n = CONTROL_POINTS.length;
    var perSegment = 48;
    for (var i = 0; i < n; i++) {
      var p0 = CONTROL_POINTS[(i - 1 + n) % n];
      var p1 = CONTROL_POINTS[i];
      var p2 = CONTROL_POINTS[(i + 1) % n];
      var p3 = CONTROL_POINTS[(i + 2) % n];
      for (var j = 0; j < perSegment; j++) {
        pts.push(catmullRom(p0, p1, p2, p3, j / perSegment));
      }
    }
    return pts;
  }

  var centerline = buildCenterline();
  var count = centerline.length;
  var cumLength = [0];
  for (var i = 1; i <= count; i++) {
    var a = centerline[i - 1];
    var b = centerline[i % count];
    cumLength.push(cumLength[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  var trackLength = cumLength[count];

  function wrapS(s) {
    s = s % trackLength;
    return s < 0 ? s + trackLength : s;
  }

  // Arc-length s -> { x, y, angle } on the centerline.
  function pointAt(s) {
    s = wrapS(s);
    var lo = 0;
    var hi = count;
    while (lo < hi) {
      var mid = (lo + hi) >> 1;
      if (cumLength[mid + 1] < s) lo = mid + 1;
      else hi = mid;
    }
    var i = Math.min(lo, count - 1);
    var segLen = cumLength[i + 1] - cumLength[i] || 1;
    var f = (s - cumLength[i]) / segLen;
    var a = centerline[i];
    var b = centerline[(i + 1) % count];
    var x = a[0] + (b[0] - a[0]) * f;
    var y = a[1] + (b[1] - a[1]) * f;
    return { x: x, y: y, angle: Math.atan2(b[1] - a[1], b[0] - a[0]), index: i };
  }

  function tangentAt(s) {
    var p = pointAt(s);
    return { x: Math.cos(p.angle), y: Math.sin(p.angle) };
  }

  // Signed curvature ahead: positive when the track bends left. Estimated
  // from the heading change over a look-ahead window.
  function curvatureAhead(s, lookAhead) {
    var a0 = pointAt(s).angle;
    var a1 = pointAt(s + lookAhead).angle;
    var d = a1 - a0;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    return d / Math.max(lookAhead, 1);
  }

  // Project (x, y) onto segment i -> i+1: arc position, distance and
  // signed lateral offset from the centerline.
  function project(i, x, y) {
    var i1 = (i + 1) % count;
    var ax = centerline[i][0];
    var ay = centerline[i][1];
    var bx = centerline[i1][0];
    var by = centerline[i1][1];
    var abx = bx - ax;
    var aby = by - ay;
    var len2 = abx * abx + aby * aby || 1;
    var t = ((x - ax) * abx + (y - ay) * aby) / len2;
    t = Math.max(0, Math.min(1, t));
    var s = cumLength[i] + Math.sqrt(len2) * t;
    var px = ax + abx * t;
    var py = ay + aby * t;
    var dx = x - px;
    var dy = y - py;
    var dist = Math.sqrt(dx * dx + dy * dy);
    // Signed lateral offset: positive to the left of travel direction.
    var ang = Math.atan2(aby, abx);
    var side = (dx * -Math.sin(ang) + dy * Math.cos(ang)) >= 0 ? 1 : -1;
    return { s: wrapS(s), index: i, dist: dist, lateral: dist * side };
  }

  function wrapDelta(d) {
    while (d > trackLength / 2) d -= trackLength;
    while (d < -trackLength / 2) d += trackLength;
    return d;
  }

  // Nearest centerline arc position to (x, y). hintIndex seeds a local
  // search, which is exact while the car moves continuously; a full scan
  // is used when no hint is given. prevS (the car's last arc position)
  // guards against snapping across to a nearby parallel leg — at the
  // hairpin the two legs run close together, and a geometric nearest
  // point on the wrong leg would fake a lap. When the best point implies
  // an impossible jump from prevS, the search prefers continuity.
  function nearestS(x, y, hintIndex, prevS) {
    var best = -1;
    var bestD2 = Infinity;
    function test(i) {
      var p = centerline[i];
      var dx = p[0] - x;
      var dy = p[1] - y;
      var d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = i;
      }
    }
    if (hintIndex === undefined || hintIndex === null) {
      for (var i = 0; i < count; i++) test(i);
    } else {
      var span = 48;
      for (var k = -span; k <= span; k++) {
        test(((hintIndex + k) % count + count) % count);
      }
      // If the local window found nothing close, fall back to a full scan.
      if (bestD2 > HALF_WIDTH * HALF_WIDTH * 9) {
        for (var j = 0; j < count; j++) test(j);
      }
    }
    var result = project(best, x, y);
    if (prevS !== undefined && prevS !== null) {
      var jump = Math.abs(wrapDelta(result.s - prevS));
      if (jump > 200) {
        // Suspicious snap: rescan for the closest point that keeps the
        // car moving continuously along the track.
        var alt = null;
        var altJump = Infinity;
        for (var m = 0; m < count; m++) {
          var r = project(m, x, y);
          if (r.dist > 200) continue;
          var dj = Math.abs(wrapDelta(r.s - prevS));
          if (dj < altJump) {
            altJump = dj;
            alt = r;
          }
        }
        if (alt) return alt;
      }
    }
    return result;
  }

  // Scenery placed once from a fixed seed: trees, tyre stacks and
  // grandstands that never sit on the asphalt.
  function buildScenery() {
    var rand = window.DuskRng.mulberry32(window.DuskRng.hashSeed('duskline-scenery'));
    var range = window.DuskRng.makeRange(rand);
    var trees = [];
    var tyres = [];
    var tries = 0;
    while (trees.length < 90 && tries < 3000) {
      tries++;
      var x = range(80, WORLD_W - 80);
      var y = range(80, WORLD_H - 80);
      var near = nearestS(x, y, null);
      if (near.dist < HALF_WIDTH + 55) continue;
      trees.push({ x: x, y: y, r: range(13, 22), shade: range(0, 1) });
    }
    // Tyre stacks guard the outside of the hairpin and the chicane.
    var guardSpots = [0.42, 0.44, 0.46, 0.62, 0.64];
    guardSpots.forEach(function (frac) {
      var p = pointAt(trackLength * frac);
      var nx = -Math.sin(p.angle);
      var ny = Math.cos(p.angle);
      tyres.push({ x: p.x + nx * (HALF_WIDTH + 26), y: p.y + ny * (HALF_WIDTH + 26) });
      tyres.push({ x: p.x + nx * (HALF_WIDTH + 52), y: p.y + ny * (HALF_WIDTH + 26) });
    });
    return { trees: trees, tyres: tyres };
  }

  var scenery = buildScenery();

  window.DuskTrack = {
    HALF_WIDTH: HALF_WIDTH,
    WORLD_W: WORLD_W,
    WORLD_H: WORLD_H,
    length: trackLength,
    centerline: centerline,
    scenery: scenery,
    wrapS: wrapS,
    pointAt: pointAt,
    tangentAt: tangentAt,
    curvatureAhead: curvatureAhead,
    nearestS: nearestS,
  };
})();
