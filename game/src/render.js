// Duskline GP world renderer: draws the track, scenery, cars and skid
// marks on the canvas. The camera follows the player at a fixed zoom
// that opens up a little with speed, north-up so the track stays readable.
(function () {
  'use strict';

  var skids = []; // fading tyre marks { x, y, angle, life }
  var dust = []; // dust puffs { x, y, vx, vy, life, size }

  function addSkid(x, y, angle) {
    skids.push({ x: x, y: y, angle: angle, life: 1 });
    if (skids.length > 420) skids.splice(0, skids.length - 420);
  }

  function addDust(x, y) {
    if (dust.length > 120) return;
    dust.push({
      x: x + (Math.random() - 0.5) * 10,
      y: y + (Math.random() - 0.5) * 10,
      vx: (Math.random() - 0.5) * 14,
      vy: (Math.random() - 0.5) * 14,
      life: 0.8,
      size: 5 + Math.random() * 7,
    });
  }

  function updateFx(dt) {
    for (var i = skids.length - 1; i >= 0; i--) {
      skids[i].life -= dt / 3.2;
      if (skids[i].life <= 0) skids.splice(i, 1);
    }
    for (var j = dust.length - 1; j >= 0; j--) {
      var p = dust[j];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.size += 14 * dt;
      if (p.life <= 0) dust.splice(j, 1);
    }
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawTrack(ctx, track) {
    var pts = track.centerline;
    var n = pts.length;

    // Asphalt ribbon.
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i <= n; i++) ctx.lineTo(pts[i % n][0], pts[i % n][1]);
    ctx.closePath();
    ctx.strokeStyle = '#3d414d';
    ctx.lineWidth = track.HALF_WIDTH * 2;
    ctx.stroke();

    // Inner asphalt shading: a slightly lighter ribbon down the middle.
    ctx.strokeStyle = '#434855';
    ctx.lineWidth = track.HALF_WIDTH * 2 - 26;
    ctx.stroke();

    // Edge lines.
    ctx.strokeStyle = '#e8e6df';
    ctx.lineWidth = 3;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (var j = 1; j <= n; j++) ctx.lineTo(pts[j % n][0], pts[j % n][1]);
    ctx.closePath();
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Red/white curbs where the track bends hard.
    var step = 6;
    for (var k = 0; k < n; k += step) {
      var s = (k / n) * track.length;
      var bend = Math.abs(track.curvatureAhead(s, 90));
      if (bend < 0.0016) continue;
      var p = track.pointAt(s);
      var nx = -Math.sin(p.angle);
      var ny = Math.cos(p.angle);
      var side = track.curvatureAhead(s, 90) > 0 ? -1 : 1;
      var cx = p.x + nx * side * (track.HALF_WIDTH - 2);
      var cy = p.y + ny * side * (track.HALF_WIDTH - 2);
      ctx.fillStyle = Math.floor(k / step) % 2 === 0 ? '#d8443c' : '#f2efe6';
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(p.angle);
      ctx.fillRect(-14, -8, 28, 16);
      ctx.restore();
    }

    // Dashed centre line.
    ctx.strokeStyle = '#c9cdd6';
    ctx.lineWidth = 3;
    ctx.setLineDash([26, 34]);
    ctx.globalAlpha = 0.55;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (var m = 1; m <= n; m++) ctx.lineTo(pts[m % n][0], pts[m % n][1]);
    ctx.closePath();
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;

    // Start / finish checker line.
    var start = track.pointAt(0);
    var sx = -Math.sin(start.angle);
    var sy = Math.cos(start.angle);
    var cell = 9.5;
    for (var r = -3; r < 3; r++) {
      for (var c = 0; c < 12; c++) {
        var even = (r + c) % 2 === 0;
        ctx.fillStyle = even ? '#111214' : '#f5f3ec';
        var px = start.x + sx * (r * cell) + Math.cos(start.angle) * (c * cell - 6 * cell);
        var py = start.y + sy * (r * cell) + Math.sin(start.angle) * (c * cell - 6 * cell);
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(start.angle);
        ctx.fillRect(-cell / 2, -cell / 2, cell, cell);
        ctx.restore();
      }
    }

    // Track name painted on the main straight.
    var name = track.pointAt(track.length * 0.06);
    ctx.save();
    ctx.translate(name.x, name.y);
    ctx.rotate(name.angle);
    ctx.fillStyle = 'rgba(232, 230, 223, 0.5)';
    ctx.font = 'bold 44px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('DUSKLINE GP', 0, 0);
    ctx.restore();
  }

  function drawScenery(ctx, track) {
    var trees = track.scenery.trees;
    for (var i = 0; i < trees.length; i++) {
      var t = trees[i];
      ctx.fillStyle = t.shade > 0.5 ? '#24382a' : '#1e3024';
      ctx.beginPath();
      ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#2c4a33';
      ctx.beginPath();
      ctx.arc(t.x - t.r * 0.25, t.y - t.r * 0.25, t.r * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
    var tyres = track.scenery.tyres;
    for (var j = 0; j < tyres.length; j++) {
      var ty = tyres[j];
      ctx.fillStyle = '#17181c';
      ctx.beginPath();
      ctx.arc(ty.x, ty.y, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#2c2e35';
      ctx.beginPath();
      ctx.arc(ty.x, ty.y, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    // Grandstand beside the main straight.
    var gs = track.pointAt(track.length * 0.03);
    var gx = -Math.sin(gs.angle);
    var gy = Math.cos(gs.angle);
    ctx.save();
    ctx.translate(gs.x + gx * (track.HALF_WIDTH + 70), gs.y + gy * (track.HALF_WIDTH + 70));
    ctx.rotate(gs.angle);
    ctx.fillStyle = '#5a3d2b';
    roundRect(ctx, -110, -34, 220, 68, 6);
    ctx.fill();
    ctx.fillStyle = '#7a5a40';
    for (var row = 0; row < 3; row++) {
      ctx.fillRect(-100, -26 + row * 20, 200, 12);
    }
    ctx.fillStyle = '#f5a623';
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('DUSKLINE', 0, 2);
    ctx.restore();
  }

  function drawCar(ctx, car, isPlayer, raceTime) {
    ctx.save();
    ctx.translate(car.x, car.y);
    // Shadow.
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.beginPath();
    ctx.ellipse(2, 4, 20, 12, car.angle, 0, Math.PI * 2);
    ctx.fill();
    ctx.rotate(car.angle);
    // Body: rounded rectangle, 36 long, 20 wide.
    ctx.fillStyle = car.color;
    roundRect(ctx, -19, -10, 38, 20, 6);
    ctx.fill();
    // Nose stripe and number.
    ctx.fillStyle = car.accent;
    ctx.fillRect(-19, -3, 38, 6);
    ctx.fillStyle = '#101216';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(car.number), -8, 0);
    // Windshield and rear wing.
    ctx.fillStyle = 'rgba(16, 20, 28, 0.85)';
    roundRect(ctx, -2, -8, 10, 16, 3);
    ctx.fill();
    ctx.fillStyle = '#101216';
    ctx.fillRect(-19, -12, 4, 24);
    // Player marker: a small chevron above the car.
    if (isPlayer) {
      ctx.rotate(-car.angle);
      var bob = Math.sin(raceTime * 5) * 2;
      ctx.fillStyle = '#ffd54a';
      ctx.beginPath();
      ctx.moveTo(0, -30 + bob);
      ctx.lineTo(-8, -40 + bob);
      ctx.lineTo(8, -40 + bob);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function renderWorld(ctx, game, dt) {
    var track = game.track;
    var vw = game.viewW;
    var vh = game.viewH;
    var player = game.cars[game.playerIndex];

    updateFx(dt);

    // Camera: follow the player, zoom opens up with speed.
    var speedRatio = Math.min(1, Math.abs(player.speed) / 90);
    var zoom = 0.92 - speedRatio * 0.16;
    var camX = player.x + player.vx * 0.35;
    var camY = player.y + player.vy * 0.35;
    game.camera = { x: camX, y: camY, zoom: zoom };

    // Background: dusk grass with a soft radial vignette.
    var bg = ctx.createRadialGradient(vw / 2, vh / 2, vh * 0.3, vw / 2, vh / 2, vw * 0.75);
    bg.addColorStop(0, '#33402f');
    bg.addColorStop(1, '#232d26');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, vw, vh);

    ctx.save();
    ctx.translate(vw / 2, vh / 2);
    ctx.scale(zoom, zoom);
    ctx.translate(-camX, -camY);

    drawScenery(ctx, track);
    drawTrack(ctx, track);

    // Skid marks.
    for (var i = 0; i < skids.length; i++) {
      var sk = skids[i];
      ctx.save();
      ctx.translate(sk.x, sk.y);
      ctx.rotate(sk.angle);
      ctx.fillStyle = 'rgba(12, 12, 14, ' + (sk.life * 0.5).toFixed(3) + ')';
      ctx.fillRect(-7, -3, 14, 6);
      ctx.restore();
    }
    // Dust.
    for (var j = 0; j < dust.length; j++) {
      var p = dust[j];
      ctx.fillStyle = 'rgba(210, 196, 160, ' + (p.life * 0.45).toFixed(3) + ')';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }

    // Record fresh skid marks and dust from the cars.
    for (var c = 0; c < game.cars.length; c++) {
      var car = game.cars[c];
      if (car.drifting && Math.abs(car.speed) > 15) {
        var rear = 14;
        var bx = car.x - Math.cos(car.angle) * rear;
        var by = car.y - Math.sin(car.angle) * rear;
        addSkid(bx, by, car.angle);
      }
      if (car.offTrack && Math.abs(car.speed) > 20) {
        addDust(car.x - Math.cos(car.angle) * 12, car.y - Math.sin(car.angle) * 12);
      }
    }

    // Cars, slowest first so the leader draws on top.
    var order = game.cars.slice().sort(function (a, b) {
      return a.totalProgress - b.totalProgress;
    });
    for (var k = 0; k < order.length; k++) {
      drawCar(ctx, order[k], order[k] === player, game.raceTime);
    }

    ctx.restore();
  }

  window.DuskRender = {
    renderWorld: renderWorld,
    updateFx: updateFx,
    addSkid: addSkid,
    addDust: addDust,
  };
})();
