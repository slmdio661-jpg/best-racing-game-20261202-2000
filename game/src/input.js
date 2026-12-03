// Duskline GP input: keyboard plus mouse click / tap to start. The game
// only ever reads this state; nothing here touches the simulation.
(function () {
  'use strict';

  var keys = {};
  var pressed = {}; // edge-triggered: true only on the frame a key goes down
  var click = null; // { x, y } of the latest click, consumed by the game

  var KEYMAP = {
    ArrowUp: 'up',
    KeyW: 'up',
    ArrowDown: 'down',
    KeyS: 'down',
    ArrowLeft: 'left',
    KeyA: 'left',
    ArrowRight: 'right',
    KeyD: 'right',
    Space: 'drift',
    Enter: 'confirm',
    KeyP: 'pause',
    Escape: 'pause',
    KeyM: 'mute',
    KeyR: 'restart',
  };

  function onKeyDown(e) {
    var action = KEYMAP[e.code];
    if (!action) return;
    if (!keys[action]) pressed[action] = true;
    keys[action] = true;
    if (action === 'drift' || action === 'up' || action === 'down') e.preventDefault();
  }

  function onKeyUp(e) {
    var action = KEYMAP[e.code];
    if (action) keys[action] = false;
  }

  function onMouseDown(e) {
    var rect = e.target.getBoundingClientRect();
    click = { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function init(canvas) {
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    canvas.addEventListener('mousedown', onMouseDown);
    canvas.addEventListener('touchstart', function (e) {
      var t = e.touches[0];
      var rect = canvas.getBoundingClientRect();
      click = { x: t.clientX - rect.left, y: t.clientY - rect.top };
      e.preventDefault();
    }, { passive: false });
  }

  function endFrame() {
    pressed = {};
    click = null;
  }

  window.DuskInput = {
    keys: keys,
    pressed: pressed,
    getClick: function () { return click; },
    init: init,
    endFrame: endFrame,
    isDown: function (action) { return !!keys[action]; },
    wasPressed: function (action) { return !!pressed[action]; },
  };
})();
