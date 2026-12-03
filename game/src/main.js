// Duskline GP main: the game loop and the state machine — title,
// countdown, racing, paused, finished — plus the ?shot= staging modes
// used for screenshots and ?autodrive=1 for hands-free testing.
(function () {
  'use strict';

  var TOTAL_LAPS = 3;
  var VIEW_W = 1280;
  var VIEW_H = 800;

  var canvas = null;
  var ctx = null;
  var game = null;
  var lastT = 0;
  var shotMode = null;
  var autoDrive = false;
  var ffMultiplier = 1; // fast-forward for testing (?ff=4)

  function queryParams() {
    var out = {};
    var q = window.location.search.replace(/^\?/, '');
    if (!q) return out;
    q.split('&').forEach(function (pair) {
      var kv = pair.split('=');
      out[decodeURIComponent(kv[0])] = decodeURIComponent(kv[1] || '');
    });
    return out;
  }

  function makeDrivers() {
    return [
      { name: 'YOU', color: '#f5a623', accent: '#7a4d00', number: 7, isPlayer: true },
      { name: 'AZURE', color: '#29b6f6', accent: '#0d4f6e', number: 12, isPlayer: false },
      { name: 'JADE', color: '#9ccc65', accent: '#3d5a1e', number: 23, isPlayer: false },
      { name: 'MAGENTA', color: '#ec407a', accent: '#6e1030', number: 44, isPlayer: false },
    ];
  }

  function newGame() {
    var track = window.DuskTrack;
    var specs = makeDrivers();
    var cars = specs.map(function (s) { return new window.DuskCar.Car(s); });
    var aiDrivers = window.DuskAI.makeField();
    // Player starts last on the grid (slot 3); rivals ahead.
    cars[0].placeOnGrid(3, track);
    cars[1].placeOnGrid(0, track);
    cars[2].placeOnGrid(1, track);
    cars[3].placeOnGrid(2, track);
    return {
      track: track,
      cars: cars,
      aiDrivers: aiDrivers,
      playerIndex: 0,
      totalLaps: TOTAL_LAPS,
      viewW: VIEW_W,
      viewH: VIEW_H,
      state: 'title', // title | countdown | racing | paused | finished
      countdown: 3,
      countdownBeeped: 0,
      raceTime: 0,
      camera: { x: cars[0].x, y: cars[0].y, zoom: 0.92 },
      finishShownAt: 0,
    };
  }

  function racePositions(gameState) {
    return gameState.cars.slice().sort(function (a, b) {
      return b.totalProgress - a.totalProgress;
    });
  }

  function applyPlayerInput(car) {
    var input = window.DuskInput;
    car.throttle = input.isDown('up') ? 1 : 0;
    car.brake = input.isDown('down') ? 1 : 0;
    var steer = 0;
    if (input.isDown('left')) steer -= 1;
    if (input.isDown('right')) steer += 1;
    car.steer = steer;
    car.handbrake = input.isDown('drift');
  }

  function stepRace(dt) {
    var player = game.cars[game.playerIndex];
    if (autoDrive) {
      // The player car is driven by the strongest AI line for testing.
      var auto = new window.DuskAI.AIDriver({ skill: 0.9, lineOffset: 0, aggression: 0.7, wobblePhase: 0, wobbleAmp: 0 });
      auto.drive(player, game.track, game.raceTime, game.cars, dt);
    } else {
      applyPlayerInput(player);
    }
    for (var i = 1; i < game.cars.length; i++) {
      game.aiDrivers[i - 1].drive(game.cars[i], game.track, game.raceTime, game.cars, dt);
    }
    for (var c = 0; c < game.cars.length; c++) {
      game.cars[c].step(dt, game.track, game.raceTime, game.totalLaps);
    }
    // Pairwise car collisions.
    for (var a = 0; a < game.cars.length; a++) {
      for (var b = a + 1; b < game.cars.length; b++) {
        window.DuskCar.Car.resolveCollision(game.cars[a], game.cars[b]);
      }
    }
    // Audio follows the player.
    window.DuskAudio.update(Math.min(1, Math.abs(player.speed) / 90), player.drifting, true);

    // Finish: once the player is done, give the moment a beat, then show
    // the results screen.
    if (player.finished && game.state === 'racing') {
      if (game.finishShownAt === 0) {
        game.finishShownAt = game.raceTime;
        window.DuskAudio.fanfare();
      }
      if (game.raceTime - game.finishShownAt > 1.6) {
        game.state = 'finished';
        writeTestResult();
      }
    }
  }

  function writeTestResult() {
    var el = document.getElementById('test-result');
    if (!el) return;
    var order = racePositions(game);
    el.textContent = JSON.stringify({
      state: game.state,
      raceTime: game.raceTime,
      order: order.map(function (c) {
        return { name: c.name, lap: c.lap, finished: c.finished, finishTime: c.finishTime, bestLap: c.bestLapTime };
      }),
    });
  }

  function update(dt) {
    var input = window.DuskInput;
    if (input.wasPressed('mute')) window.DuskAudio.toggleMute();

    if (game.state === 'title') {
      if (input.wasPressed('confirm') || input.getClick()) {
        window.DuskAudio.start();
        game.state = 'countdown';
        game.countdown = 3.999;
        game.countdownBeeped = 0;
      }
      // Let the cars idle on the grid behind the title overlay.
      return;
    }

    if (game.state === 'countdown') {
      game.countdown -= dt;
      var whole = Math.ceil(game.countdown);
      if (whole !== game.countdownBeeped && whole >= 0) {
        game.countdownBeeped = whole;
        window.DuskAudio.countdownBeep(whole === 0);
      }
      if (game.countdown <= 0) {
        game.state = 'racing';
        game.raceTime = 0;
        for (var i = 0; i < game.cars.length; i++) {
          game.cars[i].lapStartTime = 0;
          game.cars[i].crossings = 0;
        }
        writeTestResult();
      }
      return;
    }

    if (game.state === 'racing') {
      if (input.wasPressed('pause')) {
        game.state = 'paused';
        return;
      }
      game.raceTime += dt;
      stepRace(dt);
      return;
    }

    if (game.state === 'paused') {
      if (input.wasPressed('pause')) game.state = 'racing';
      if (input.wasPressed('restart')) restartRace();
      return;
    }

    if (game.state === 'finished') {
      if (input.wasPressed('restart')) restartRace();
      return;
    }
  }

  function restartRace() {
    var keepShot = game.state;
    game = newGame();
    if (shotMode) stageShot(shotMode);
    else game.state = 'title';
    game.state = keepShot === 'finished' ? 'title' : game.state;
  }

  // Screenshot staging: put the race into a chosen moment, deterministically.
  function stageShot(mode) {
    var track = game.track;
    var L = track.length;
    if (mode === 'start') {
      game.state = 'countdown';
      game.countdown = 3.2;
      game.countdownBeeped = 3;
      return;
    }
    if (mode === 'race') {
      // Lap 2, mid-pack through the S-curves, player closing on a rival.
      game.state = 'racing';
      game.raceTime = 74.5;
      game.cars[0].placeAt(L * 0.30, -18, 62, 2, track, TOTAL_LAPS);
      game.cars[1].placeAt(L * 0.30 + 55, 14, 58, 2, track, TOTAL_LAPS);
      game.cars[2].placeAt(L * 0.30 - 90, 20, 60, 2, track, TOTAL_LAPS);
      game.cars[3].placeAt(L * 0.30 - 210, -8, 55, 2, track, TOTAL_LAPS);
      game.cars[0].bestLapTime = 68.42;
      game.cars[0].lastLapTime = 68.42;
      game.cars[0].lapStartTime = 6.1;
      return;
    }
    if (mode === 'overtake') {
      // Hairpin exit, player alongside the leader.
      game.state = 'racing';
      game.raceTime = 132.8;
      game.cars[0].placeAt(L * 0.47, 22, 48, 2, track, TOTAL_LAPS);
      game.cars[1].placeAt(L * 0.47 + 12, -20, 47, 2, track, TOTAL_LAPS);
      game.cars[2].placeAt(L * 0.47 - 130, 10, 52, 2, track, TOTAL_LAPS);
      game.cars[3].placeAt(L * 0.47 - 260, -14, 50, 2, track, TOTAL_LAPS);
      game.cars[0].bestLapTime = 67.9;
      game.cars[0].lastLapTime = 67.9;
      game.cars[0].lapStartTime = 64.9;
      return;
    }
    if (mode === 'finish') {
      // Final lap, player about to take the chequered flag.
      game.state = 'racing';
      game.raceTime = 198.4;
      game.cars[0].placeAt(L - 160, -10, 88, 3, track, TOTAL_LAPS);
      game.cars[1].placeAt(L - 320, 18, 84, 3, track, TOTAL_LAPS);
      game.cars[2].placeAt(L - 480, -22, 80, 3, track, TOTAL_LAPS);
      game.cars[3].placeAt(L - 640, 8, 78, 3, track, TOTAL_LAPS);
      game.cars[0].bestLapTime = 66.8;
      game.cars[0].lastLapTime = 66.8;
      game.cars[0].lapStartTime = 131.6;
      return;
    }
    if (mode === 'results') {
      game.state = 'finished';
      game.raceTime = 208.6;
      var times = [208.6, 211.3, 214.9, 219.2];
      var bests = [66.8, 67.4, 68.1, 69.5];
      for (var i = 0; i < 4; i++) {
        game.cars[i].finished = true;
        game.cars[i].finishTime = times[i];
        game.cars[i].totalTime = times[i];
        game.cars[i].bestLapTime = bests[i];
        game.cars[i].lap = 3;
      }
      writeTestResult();
      return;
    }
  }

  function draw() {
    ctx.clearRect(0, 0, VIEW_W, VIEW_H);
    window.DuskRender.renderWorld(ctx, game, 0.016);
    var ui = window.DuskUI;
    if (game.state === 'title') {
      ui.drawTitle(ctx, game);
    } else if (game.state === 'countdown') {
      ui.drawHud(ctx, game);
      ui.drawCountdown(ctx, game);
    } else if (game.state === 'racing') {
      ui.drawHud(ctx, game);
    } else if (game.state === 'paused') {
      ui.drawHud(ctx, game);
      ui.drawPaused(ctx, game);
    } else if (game.state === 'finished') {
      ui.drawResults(ctx, game);
    }
  }

  function frame(t) {
    requestAnimationFrame(frame);
    var dt = 0;
    if (lastT) dt = (t - lastT) / 1000;
    lastT = t;
    if (dt > 1 / 20) dt = 1 / 20;
    if (dt <= 0) dt = 0.016;
    dt *= ffMultiplier;
    update(dt);
    draw();
    window.DuskInput.endFrame();
  }

  function init() {
    canvas = document.getElementById('game');
    canvas.width = VIEW_W;
    canvas.height = VIEW_H;
    ctx = canvas.getContext('2d');
    window.DuskInput.init(canvas);
    var params = queryParams();
    shotMode = params.shot || null;
    autoDrive = params.autodrive === '1';
    ffMultiplier = params.ff ? Math.max(1, Math.min(8, parseFloat(params.ff) || 1)) : 1;
    game = newGame();
    if (shotMode) stageShot(shotMode);
    if (autoDrive && !shotMode) {
      // Hands-free test: skip the title and go straight to racing.
      game.state = 'racing';
      game.raceTime = 0;
    }
    // Draw one frame immediately so a headless screenshot never catches
    // a blank canvas.
    draw();
    window.DuskInput.endFrame();
    requestAnimationFrame(frame);
  }

  window.addEventListener('DOMContentLoaded', init);
})();
