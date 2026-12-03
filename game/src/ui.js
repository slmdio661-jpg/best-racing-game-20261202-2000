// Duskline GP interface: the HUD (lap, time, position, speed, minimap)
// and the title, countdown, pause and results screens. Everything is
// drawn on the same canvas so a screenshot always shows the full game.
(function () {
  'use strict';

  function fmtTime(t) {
    if (!t || t <= 0) return '--:--.---';
    var m = Math.floor(t / 60);
    var s = t - m * 60;
    var whole = Math.floor(s);
    var ms = Math.floor((s - whole) * 1000);
    return (m < 10 ? '0' : '') + m + ':' +
      (whole < 10 ? '0' : '') + whole + '.' +
      ('00' + ms).slice(-3);
  }

  function positionOf(game, car) {
    var pos = 1;
    for (var i = 0; i < game.cars.length; i++) {
      if (game.cars[i].totalProgress > car.totalProgress) pos++;
    }
    return pos;
  }

  function ordinal(n) {
    if (n === 1) return '1st';
    if (n === 2) return '2nd';
    if (n === 3) return '3rd';
    return n + 'th';
  }

  function panel(ctx, x, y, w, h, alpha) {
    ctx.fillStyle = 'rgba(10, 12, 18, ' + (alpha || 0.62) + ')';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  function drawMinimap(ctx, game) {
    var track = game.track;
    var w = 218;
    var h = 150;
    var x0 = 18;
    var y0 = game.viewH - h - 18;
    panel(ctx, x0, y0, w, h, 0.66);
    var scale = Math.min((w - 24) / track.WORLD_W, (h - 24) / track.WORLD_H);
    var ox = x0 + 12 + (w - 24 - track.WORLD_W * scale) / 2;
    var oy = y0 + 12 + (h - 24 - track.WORLD_H * scale) / 2;
    var pts = track.centerline;
    ctx.beginPath();
    for (var i = 0; i <= pts.length; i++) {
      var p = pts[i % pts.length];
      var px = ox + p[0] * scale;
      var py = oy + p[1] * scale;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.strokeStyle = '#8a8f9c';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.strokeStyle = '#dfe3ea';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // Start line tick.
    var st = track.pointAt(0);
    ctx.fillStyle = '#ffd54a';
    ctx.beginPath();
    ctx.arc(ox + st.x * scale, oy + st.y * scale, 4, 0, Math.PI * 2);
    ctx.fill();
    for (var c = 0; c < game.cars.length; c++) {
      var car = game.cars[c];
      ctx.fillStyle = car.color;
      ctx.beginPath();
      ctx.arc(ox + car.x * scale, oy + car.y * scale, car.isPlayer ? 6 : 4.5, 0, Math.PI * 2);
      ctx.fill();
      if (car.isPlayer) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
  }

  function drawHud(ctx, game) {
    var player = game.cars[game.playerIndex];
    var pos = positionOf(game, player);
    var vw = game.viewW;

    // Top-left: lap and times.
    panel(ctx, 18, 16, 250, 108, 0.62);
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#ffd54a';
    ctx.font = 'bold 30px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('LAP ' + player.lap + '/' + game.totalLaps, 34, 52);
    ctx.fillStyle = '#e8e6df';
    ctx.font = '20px sans-serif';
    ctx.fillText('TIME  ' + fmtTime(game.raceTime), 34, 82);
    ctx.fillStyle = '#9aa0ad';
    ctx.font = '17px sans-serif';
    ctx.fillText('BEST  ' + fmtTime(player.bestLapTime), 34, 108);

    // Top-centre: position.
    panel(ctx, vw / 2 - 78, 16, 156, 76, 0.62);
    ctx.fillStyle = pos === 1 ? '#ffd54a' : '#ffffff';
    ctx.font = 'bold 40px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('P' + pos, vw / 2, 62);
    ctx.fillStyle = '#9aa0ad';
    ctx.font = '15px sans-serif';
    ctx.fillText('of ' + game.cars.length, vw / 2, 82);

    // Top-right: race clock and gap to the car ahead.
    var ahead = null;
    var best = Infinity;
    for (var i = 0; i < game.cars.length; i++) {
      var o = game.cars[i];
      if (o === player) continue;
      var gap = o.totalProgress - player.totalProgress;
      if (gap > 0 && gap < best) { best = gap; ahead = o; }
    }
    panel(ctx, vw - 268, 16, 250, 108, 0.62);
    ctx.fillStyle = '#e8e6df';
    ctx.font = '20px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('RACE  ' + fmtTime(game.raceTime), vw - 252, 52);
    ctx.fillStyle = '#9aa0ad';
    ctx.font = '17px sans-serif';
    if (ahead) ctx.fillText('AHEAD  ' + ahead.name + '  +' + (best / 28).toFixed(1) + 's', vw - 252, 82);
    else ctx.fillText('AHEAD  —  you lead', vw - 252, 82);
    ctx.fillText('DRIFT  ' + (player.drifting ? 'ON' : '—'), vw - 252, 108);

    // Bottom-right: speed, big and readable at a glance.
    panel(ctx, vw - 238, game.viewH - 128, 220, 110, 0.66);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 54px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(String(Math.round(player.kmh)), vw - 92, game.viewH - 52);
    ctx.fillStyle = '#9aa0ad';
    ctx.font = '18px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('km/h', vw - 84, game.viewH - 52);
    // Speed bar.
    var bw = 188;
    var frac = Math.min(1, Math.abs(player.speed) / 96);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(vw - 222, game.viewH - 40, bw, 8);
    ctx.fillStyle = frac > 0.85 ? '#ff5a4e' : '#ffd54a';
    ctx.fillRect(vw - 222, game.viewH - 40, bw * frac, 8);

    if (player.offTrack) {
      ctx.fillStyle = '#ff5a4e';
      ctx.font = 'bold 22px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('OFF TRACK — SLOWING', vw / 2, game.viewH - 150);
    }
    if (player.wrongWay) {
      ctx.fillStyle = '#ff5a4e';
      ctx.font = 'bold 26px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('WRONG WAY', vw / 2, game.viewH - 180);
    }

    drawMinimap(ctx, game);
  }

  function drawTitle(ctx, game) {
    var vw = game.viewW;
    var vh = game.viewH;
    ctx.fillStyle = 'rgba(8, 10, 16, 0.55)';
    ctx.fillRect(0, 0, vw, vh);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd54a';
    ctx.font = 'bold 84px sans-serif';
    ctx.fillText('DUSKLINE GP', vw / 2, vh / 2 - 118);
    ctx.fillStyle = '#e8e6df';
    ctx.font = '26px sans-serif';
    ctx.fillText('A sunset sprint around the cliff circuit — 3 laps, 4 cars, one winner.', vw / 2, vh / 2 - 68);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText('Press ENTER or click to race', vw / 2, vh / 2 + 6);
    ctx.fillStyle = '#9aa0ad';
    ctx.font = '20px sans-serif';
    ctx.fillText('W / ↑ accelerate    S / ↓ brake & reverse    A D steer    SPACE drift    P pause    M mute', vw / 2, vh / 2 + 52);
    ctx.fillText('Amber #7 is you. Beat the blue, green and pink rivals over 3 laps.', vw / 2, vh / 2 + 84);
    ctx.fillStyle = '#ffd54a';
    ctx.font = '18px sans-serif';
    ctx.fillText('Tip: brake early for the hairpin — the S-curves reward a smooth line.', vw / 2, vh / 2 + 122);
  }

  function drawCountdown(ctx, game) {
    var vw = game.viewW;
    var vh = game.viewH;
    var t = game.countdown;
    var label = t > 2 ? '3' : t > 1 ? '2' : t > 0 ? '1' : 'GO!';
    ctx.textAlign = 'center';
    ctx.fillStyle = label === 'GO!' ? '#7ddb6a' : '#ffd54a';
    ctx.font = 'bold 150px sans-serif';
    ctx.globalAlpha = 0.95;
    // Upper third, so the number never hides the cars on the grid.
    ctx.fillText(label, vw / 2, vh * 0.32);
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#ffffff';
    ctx.font = '24px sans-serif';
    ctx.fillText('Hold W to launch — lights out on GO', vw / 2, vh * 0.32 + 70);
  }

  function drawPaused(ctx, game) {
    var vw = game.viewW;
    var vh = game.viewH;
    ctx.fillStyle = 'rgba(8, 10, 16, 0.6)';
    ctx.fillRect(0, 0, vw, vh);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 64px sans-serif';
    ctx.fillText('PAUSED', vw / 2, vh / 2 - 20);
    ctx.fillStyle = '#9aa0ad';
    ctx.font = '22px sans-serif';
    ctx.fillText('P / Esc to resume    R to restart the race', vw / 2, vh / 2 + 30);
  }

  function drawResults(ctx, game) {
    var vw = game.viewW;
    var vh = game.viewH;
    var order = game.cars.slice().sort(function (a, b) {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.totalProgress - a.totalProgress;
    });
    var player = game.cars[game.playerIndex];
    var playerPos = order.indexOf(player) + 1;

    ctx.fillStyle = 'rgba(8, 10, 16, 0.72)';
    ctx.fillRect(0, 0, vw, vh);
    ctx.textAlign = 'center';
    ctx.fillStyle = playerPos === 1 ? '#ffd54a' : '#ffffff';
    ctx.font = 'bold 58px sans-serif';
    ctx.fillText(playerPos === 1 ? 'YOU WIN!' : 'RACE COMPLETE', vw / 2, 150);
    ctx.fillStyle = '#e8e6df';
    ctx.font = '24px sans-serif';
    ctx.fillText('You finished ' + ordinal(playerPos) + ' of ' + game.cars.length +
      '  •  Total ' + fmtTime(player.totalTime) + '  •  Best lap ' + fmtTime(player.bestLapTime), vw / 2, 196);

    var x0 = vw / 2 - 330;
    var y0 = 250;
    panel(ctx, x0, y0, 660, 64 + order.length * 52, 0.8);
    ctx.font = 'bold 22px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#9aa0ad';
    ctx.fillText('POS', x0 + 28, y0 + 42);
    ctx.fillText('DRIVER', x0 + 110, y0 + 42);
    ctx.fillText('BEST LAP', x0 + 330, y0 + 42);
    ctx.fillText('TOTAL / GAP', x0 + 480, y0 + 42);
    for (var i = 0; i < order.length; i++) {
      var car = order[i];
      var y = y0 + 76 + i * 52;
      ctx.fillStyle = car === player ? '#ffd54a' : '#ffffff';
      ctx.font = 'bold 24px sans-serif';
      ctx.fillText(ordinal(i + 1), x0 + 28, y);
      ctx.fillStyle = car.color;
      ctx.beginPath();
      ctx.arc(x0 + 96, y - 8, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '22px sans-serif';
      ctx.fillText(car.name, x0 + 118, y);
      ctx.fillText(fmtTime(car.bestLapTime), x0 + 330, y);
      if (car.finished) {
        ctx.fillText(i === 0 ? fmtTime(car.finishTime) : '+' + (car.finishTime - order[0].finishTime).toFixed(3) + 's', x0 + 480, y);
      } else {
        ctx.fillText('DNF', x0 + 480, y);
      }
    }
    ctx.fillStyle = '#9aa0ad';
    ctx.font = '20px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Press R to race again    •    Duskline GP — 3 laps around the cliff circuit', vw / 2, y0 + 96 + order.length * 52);
  }

  window.DuskUI = {
    fmtTime: fmtTime,
    positionOf: positionOf,
    ordinal: ordinal,
    drawHud: drawHud,
    drawTitle: drawTitle,
    drawCountdown: drawCountdown,
    drawPaused: drawPaused,
    drawResults: drawResults,
  };
})();
