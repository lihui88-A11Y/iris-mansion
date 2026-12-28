/* Procedural sound effects. Audio is optional, including in offline WebViews. */
const SFX = (() => {
  const Audio = window.AudioContext || window.webkitAudioContext;
  const active = new Set();
  let ctx, master, limiter, scene, drone, rain;
  let volume = 0.65, muted = false;

  function syncPlayback() {
    if (!ctx || ctx.state === "closed") return;
    // A browser can deny resume until the next user gesture.
    const task = document.hidden ? ctx.suspend() : ctx.resume();
    task.catch(() => {});
  }
  document.addEventListener("visibilitychange", () => {
    syncPlayback();
    syncMusic();
  });

  function unlock() {
    if (!Audio) return null;
    if (!ctx) {
      try {
        ctx = new Audio();
        master = ctx.createGain();
        master.gain.value = muted ? 0 : volume;
        limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = -10;
        limiter.knee.value = 8;
        limiter.ratio.value = 8;
        limiter.attack.value = 0.003;
        limiter.release.value = 0.18;
        limiter.connect(master).connect(ctx.destination);
      } catch {
        ctx?.close().catch(() => {});
        ctx = master = null;
        return null;
      }
    }
    syncPlayback();
    return ctx;
  }

  function updateVolume() {
    if (master) master.gain.setTargetAtTime(muted ? 0 : volume, ctx.currentTime, 0.012);
    syncMusic();
  }
  function setVolume(value) {
    if (!Number.isFinite(value)) return;
    volume = Math.min(1, Math.max(0, value));
    updateVolume();
  }
  function setMuted(value) {
    muted = !!value;
    updateVolume();
  }

  function ready() {
    if (!ctx && !unlock()) return false;
    if (!scene) {
      scene = ctx.createGain();
      scene.gain.value = browsing ? 0.2 : 1;
      scene.connect(limiter);
    }
    return true;
  }

  function start(source, time, duration) {
    source.onended = () => active.delete(source);
    active.add(source);
    source.start(time);
    if (duration) source.stop(time + duration);
  }

  function noise(seconds) {
    const src = ctx.createBufferSource();
    const buffer = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    src.buffer = buffer;
    return src;
  }

  function pulse(source, t, peak, duration, attack = 0.006) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    source.connect(g).connect(scene);
    start(source, t, duration);
  }

  function tone(hz, type = "sine") {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = hz;
    return osc;
  }

  function knock(times = 3) {
    if (document.hidden || !ready()) return;
    for (let i = 0; i < times; i++) {
      const t = ctx.currentTime + i * 0.42;
      const osc = tone(140);
      osc.frequency.setValueAtTime(140, t);
      osc.frequency.exponentialRampToValueAtTime(55, t + 0.12);
      pulse(osc, t, 0.56, 0.26);
    }
  }

  function stinger() {
    if (document.hidden || !ready()) return;
    const t = ctx.currentTime;
    for (const hz of [311, 329.6, 466]) {
      const osc = tone(hz, "triangle");
      osc.frequency.setValueAtTime(hz, t);
      osc.frequency.linearRampToValueAtTime(hz * 0.94, t + 1.2);
      pulse(osc, t, 0.068, 1.3, 0.045);
    }
    pulse(noise(0.4), t, 0.07, 0.4, 0.016);
  }

  function heartbeat(beats = 4) {
    if (document.hidden || !ready()) return;
    for (let i = 0; i < beats; i++) {
      const t = ctx.currentTime + i * 0.85;
      pulse(tone(65), t, 0.45, 0.23, 0.012);
      pulse(tone(55), t + 0.22, 0.28, 0.19, 0.012);
    }
  }

  function bell(times = 1) {
    if (document.hidden || !ready()) return;
    for (let i = 0; i < times; i++) {
      const t = ctx.currentTime + i * 1.1;
      [220, 444.4, 653.4].forEach((hz, k) => pulse(tone(hz), t, 0.19 / (k + 1), 2.2));
    }
  }

  function ambient(sources, level, filter) {
    const g = ctx.createGain();
    g.gain.value = 0;
    g.gain.setTargetAtTime(level, ctx.currentTime, 0.6);
    g.connect(scene);
    if (filter) filter.connect(g);
    for (const src of sources) {
      src.connect(filter || g);
      start(src, ctx.currentTime);
    }
    return () => {
      g.gain.setTargetAtTime(0, ctx.currentTime, 0.22);
      for (const src of sources) src.stop(ctx.currentTime + 1.5);
    };
  }

  // One escapement tick or the two curtains of a mechanical shutter.
  function mechanicalClick(shutter = false) {
    if (document.hidden || !ready()) return;
    const t = ctx.currentTime;
    for (const offset of shutter ? [0, 0.085] : [0]) {
      pulse(noise(0.08), t + offset, shutter ? 0.16 : 0.06, 0.07, 0.002);
      pulse(tone(shutter ? 265 : 1510), t + offset, 0.045, 0.048, 0.001);
    }
  }

  function droneOn() {
    if (drone || !ready()) return;
    drone = ambient([55, 55.7, 82.4].map(hz => tone(hz, "triangle")), 0.04);
  }
  function droneOff() { drone?.(); drone = null; }

  function rainOn() {
    if (rain || !ready()) return;
    const src = noise(2);
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 1200;
    rain = ambient([src], 0.10, filter);
  }
  function rainOff() { rain?.(); rain = null; }

  function stopAll() {
    if (!scene) return;
    // Fade the old scene only. Cancel scheduled beats, knocks and fading loops.
    const t = ctx.currentTime;
    scene.gain.linearRampToValueAtTime(0, t + 0.02);
    for (const src of active) src.stop(t + 0.02);
    active.clear();
    drone = rain = scene = null;
  }

  // Keep music separate from disposable effects so loading a save in the same
  // location does not restart its score. Each media element has one source.
  const tracks = new Map();
  const levels = { castle: 0.52, moon: 0.69, archive: 0.78 };
  let requested = null, enabled = true, browsing = false, galleryOn = false;

  function getTrack(name) {
    if (tracks.has(name)) return tracks.get(name);
    const player = document.getElementById(name + "-music");
    if (!player || !unlock()) return null;
    try {
      const gain = ctx.createGain();
      gain.gain.value = 0;
      ctx.createMediaElementSource(player).connect(gain).connect(limiter);
      const track = { player, gain: gain.gain, timer: null };
      tracks.set(name, track);
      return track;
    } catch { return null; }
  }

  function syncMusic() {
    const silent = document.hidden || muted || !volume;
    const name = browsing ? galleryOn && "archive" : enabled && requested;
    const next = !silent && name ? getTrack(name) : null;
    for (const track of tracks.values()) {
      if (track === next || (!track.timer && track.player.paused)) continue;
      if (silent) {
        // Media elements have their own clock, even with a suspended context.
        clearTimeout(track.timer);
        track.timer = null;
        track.gain.setValueAtTime(0, ctx.currentTime);
        track.player.pause();
      } else if (!track.timer) {
        track.gain.setTargetAtTime(0, ctx.currentTime, 0.055);
        track.timer = setTimeout(() => {
          track.timer = null;
          track.player.pause();
        }, 340);
      }
    }
    if (!next || (!next.timer && !next.player.paused)) return;
    clearTimeout(next.timer);
    next.timer = null;
    next.gain.setTargetAtTime(levels[name], ctx.currentTime, 0.09);
    if (next.player.paused) next.player.play().catch(error => {
      if (error.name === "NotAllowedError") {
        document.addEventListener("click", retryMusic, true);
        document.addEventListener("keydown", retryMusic, true);
      }
    });
  }

  // A scene can first request playback from a timer. Retry denied playback
  // within a fresh gesture, using only the currently requested track.
  function retryMusic() {
    document.removeEventListener("click", retryMusic, true);
    document.removeEventListener("keydown", retryMusic, true);
    if (ctx?.state === "suspended") syncPlayback();
    syncMusic();
  }

  function score(name) {
    requested = name === "castle" || name === "moon" ? name : null;
    syncMusic();
  }

  function setScoreEnabled(value) {
    enabled = !!value;
    syncMusic();
  }

  function gallery(on) {
    browsing = document.getElementById("archive").open;
    galleryOn = on;
    scene?.gain.setTargetAtTime(browsing ? 0.2 : 1, ctx.currentTime, 0.08);
    syncMusic();
  }

  return { unlock, setVolume, setMuted, score, setScoreEnabled, gallery, mechanicalClick, knock, stinger, heartbeat, bell, droneOn, droneOff, rainOn, rainOff, stopAll };
})();
