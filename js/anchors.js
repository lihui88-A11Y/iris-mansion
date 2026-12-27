/* Locate a save inside its labelled scene, independent of global line numbers. */
const IrisAnchors = (() => {
  "use strict";

  const scenes = new Map();
  const byPc = [];

  function keyFor(line) {
    // Ignore source line numbers, presentation metadata and translated button text.
    if (line.t === "choice") return JSON.stringify(["choice", ...line.opts.map(o => o.target).sort()]);
    if (line.t === "say") return JSON.stringify(["say", line.who, line.text]);
    return JSON.stringify(["cmd", line.cmd, line.arg]);
  }

  function init({ lines, labels }) {
    scenes.clear();
    byPc.length = 0;
    const starts = new Map(Object.entries(labels).map(([label, pc]) => [pc, label]));
    let scene;
    lines.forEach((line, pc) => {
      if (pc === 0 || starts.has(pc)) {
        scene = { label: starts.get(pc) ?? "", start: pc, keys: [] };
        scenes.set(scene.label, scene);
      }
      byPc.push(scene);
      scene.keys.push(keyFor(line));
    });
  }

  function matches({ keys }, { key, context }) {
    const found = [];
    keys.forEach((candidate, i) => {
      if (candidate === key && context.every((pair, n) => Array.isArray(pair) &&
          pair[0] === (keys[i - n - 1] ?? null) && pair[1] === (keys[i + n + 1] ?? null))) {
        found.push(i);
      }
    });
    return found;
  }

  function at(pc) {
    const scene = byPc[pc];
    if (!scene) return null;
    const { label, start, keys } = scene;
    const i = pc - start;
    const anchor = { label, key: keys[i], context: [] };
    // Repeated dialogue needs only enough neighbours to distinguish it within this scene.
    for (let d = 1; matches(scene, anchor).length > 1; d++) {
      anchor.context.push([keys[i - d] ?? null, keys[i + d] ?? null]);
    }
    return anchor;
  }

  function resolve(save) {
    if (!save) return null;
    const { version, pc, anchor } = save;
    if (version === undefined || version === 1 || version === 2) {
      return Number.isInteger(pc) && pc >= 0 && pc < byPc.length ? pc : null;
    }
    // Never guess using an obsolete PC when a scene has disappeared or is ambiguous.
    const scene = scenes.get(anchor?.label);
    if (version !== 3 || !scene || !Array.isArray(anchor.context)) return null;
    const found = matches(scene, anchor);
    return found.length === 1 ? scene.start + found[0] : null;
  }

  return { init, at, resolve };
})();
