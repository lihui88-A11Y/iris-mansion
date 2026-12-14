/* 程序合成音效（暂无音频素材时使用，无需任何文件）
 * 以后有正式音效，可替换为 <audio> 播放。
 */
const SFX = (() => {
  let ctx = null;
  let drone = null;

  function ac() {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }

  function noiseBuffer(c, dur) {
    const buf = c.createBuffer(1, c.sampleRate * dur, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  // 敲门声：三下闷响
  function knock(times = 3) {
    const c = ac();
    for (let i = 0; i < times; i++) {
      const t = c.currentTime + i * 0.42;
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = "sine";
      o.frequency.setValueAtTime(140, t);
      o.frequency.exponentialRampToValueAtTime(55, t + 0.12);
      g.gain.setValueAtTime(0.9, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      o.connect(g).connect(c.destination);
      o.start(t); o.stop(t + 0.2);
    }
  }

  // 惊吓音：刺耳的不和谐音
  function stinger() {
    const c = ac();
    const t = c.currentTime;
    [311, 329.6, 466].forEach((f) => {
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = "sawtooth";
      o.frequency.setValueAtTime(f, t);
      o.frequency.linearRampToValueAtTime(f * 0.94, t + 1.2);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.12, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.3);
      o.connect(g).connect(c.destination);
      o.start(t); o.stop(t + 1.35);
    });
    const n = c.createBufferSource();
    const ng = c.createGain();
    n.buffer = noiseBuffer(c, 0.4);
    ng.gain.setValueAtTime(0.25, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    n.connect(ng).connect(c.destination);
    n.start(t);
  }

  // 心跳
  function heartbeat(beats = 4) {
    const c = ac();
    for (let i = 0; i < beats; i++) {
      [0, 0.22].forEach((off, k) => {
        const t = c.currentTime + i * 0.85 + off;
        const o = c.createOscillator();
        const g = c.createGain();
        o.frequency.setValueAtTime(k ? 50 : 60, t);
        g.gain.setValueAtTime(k ? 0.5 : 0.8, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
        o.connect(g).connect(c.destination);
        o.start(t); o.stop(t + 0.16);
      });
    }
  }

  // 钟声
  function bell(times = 1) {
    const c = ac();
    for (let i = 0; i < times; i++) {
      const t = c.currentTime + i * 1.1;
      [220, 440 * 1.01, 660 * 0.99].forEach((f, k) => {
        const o = c.createOscillator();
        const g = c.createGain();
        o.frequency.value = f;
        g.gain.setValueAtTime(0.25 / (k + 1), t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 2.2);
        o.connect(g).connect(c.destination);
        o.start(t); o.stop(t + 2.3);
      });
    }
  }

  // 环境低鸣（持续）
  function droneOn() {
    if (drone) return;
    const c = ac();
    const g = c.createGain();
    g.gain.value = 0;
    g.gain.linearRampToValueAtTime(0.06, c.currentTime + 3);
    const oscs = [55, 55.7, 82.4].map((f) => {
      const o = c.createOscillator();
      o.type = "triangle";
      o.frequency.value = f;
      o.connect(g);
      o.start();
      return o;
    });
    g.connect(c.destination);
    drone = { g, oscs };
  }

  function droneOff() {
    if (!drone) return;
    const c = ac();
    const d = drone;
    drone = null;
    d.g.gain.linearRampToValueAtTime(0, c.currentTime + 1.5);
    setTimeout(() => d.oscs.forEach((o) => o.stop()), 1600);
  }

  // 雨声（持续）
  let rain = null;
  function rainOn() {
    if (rain) return;
    const c = ac();
    const src = c.createBufferSource();
    src.buffer = noiseBuffer(c, 2);
    src.loop = true;
    const f = c.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = 1200;
    const g = c.createGain();
    g.gain.value = 0;
    g.gain.linearRampToValueAtTime(0.08, c.currentTime + 2);
    src.connect(f).connect(g).connect(c.destination);
    src.start();
    rain = { src, g };
  }
  function rainOff() {
    if (!rain) return;
    const c = ac();
    const r = rain;
    rain = null;
    r.g.gain.linearRampToValueAtTime(0, c.currentTime + 1.5);
    setTimeout(() => r.src.stop(), 1600);
  }

  function stopAll() { droneOff(); rainOff(); }

  return { unlock: ac, knock, stinger, heartbeat, bell, droneOn, droneOff, rainOn, rainOff, stopAll };
})();
