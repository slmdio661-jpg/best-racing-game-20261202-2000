// Duskline GP audio: every sound is synthesised with WebAudio, no audio
// files. Engine hum follows speed, skids hiss, the countdown beeps and
// the finish plays a short fanfare. Audio starts only after a user
// gesture, so headless renders stay silent.
(function () {
  'use strict';

  var ctx = null;
  var engineOsc = null;
  var engineOsc2 = null;
  var engineGain = null;
  var skidGain = null;
  var skidSrc = null;
  var muted = false;
  var started = false;

  function ensure() {
    if (ctx) return true;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
    } catch (e) {
      return false;
    }
    // Engine: two detuned sawtooth oscillators through a low-pass filter.
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc2 = ctx.createOscillator();
    engineOsc2.type = 'square';
    var filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    filter.Q.value = 2;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(filter);
    engineOsc2.connect(filter);
    filter.connect(engineGain);
    engineGain.connect(ctx.destination);
    engineOsc.start();
    engineOsc2.start();
    // Skid: looped noise through a band-pass filter.
    var len = ctx.sampleRate;
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var data = buf.getChannelData(0);
    for (var i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    skidSrc = ctx.createBufferSource();
    skidSrc.buffer = buf;
    skidSrc.loop = true;
    var band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 1100;
    band.Q.value = 0.8;
    skidGain = ctx.createGain();
    skidGain.gain.value = 0;
    skidSrc.connect(band);
    band.connect(skidGain);
    skidGain.connect(ctx.destination);
    skidSrc.start();
    started = true;
    return true;
  }

  function start() {
    if (ensure() && ctx.state === 'suspended') ctx.resume();
  }

  function beep(freq, dur, vol, when) {
    if (!ctx || muted) return;
    var t = ctx.currentTime + (when || 0);
    var o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = freq;
    var g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(ctx.destination);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  function countdownBeep(final) {
    beep(final ? 880 : 440, final ? 0.5 : 0.18, 0.25, 0);
  }

  function fanfare() {
    if (!ctx || muted) return;
    var notes = [523, 659, 784, 1046];
    for (var i = 0; i < notes.length; i++) beep(notes[i], 0.34, 0.22, i * 0.13);
  }

  function update(speedRatio, drifting, racing) {
    if (!ctx || muted) return;
    if (!started) return;
    var rpm = 0.25 + speedRatio * 0.75;
    var now = ctx.currentTime;
    engineOsc.frequency.setTargetAtTime(55 + rpm * 165, now, 0.05);
    engineOsc2.frequency.setTargetAtTime(82 + rpm * 248, now, 0.05);
    engineGain.gain.setTargetAtTime(racing ? 0.05 + rpm * 0.06 : 0.0, now, 0.08);
    skidGain.gain.setTargetAtTime(drifting ? 0.09 : 0.0, now, 0.06);
  }

  function toggleMute() {
    muted = !muted;
    if (ctx) {
      var now = ctx.currentTime;
      engineGain.gain.setTargetAtTime(0, now, 0.02);
      skidGain.gain.setTargetAtTime(0, now, 0.02);
    }
    return muted;
  }

  window.DuskAudio = {
    start: start,
    update: update,
    countdownBeep: countdownBeep,
    fanfare: fanfare,
    toggleMute: toggleMute,
    isMuted: function () { return muted; },
  };
})();
