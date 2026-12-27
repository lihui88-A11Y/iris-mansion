/* Optional asides. No story flags, relationship points or save data are changed. */
const IrisTouch = (() => {
  "use strict";

  const replies = {
    silas: [
      ["{call:silas}，管家的铃在那边。", "嗯？您打算把我当铃使吗？"],
      ["我的怀表又慢了一拍。您猜是谁的错？", "偏偏是您。我连装作没察觉都做不到。"],
      ["别松手。就让我忘一会儿规矩。", "您一碰我，我就忘了该怎么笑。"],
      ["{call:silas}，这一秒，能再借我一次吗？", "再来一次吧。这次，换我握住您。"],
    ],
    cain: [
      ["啧。手指头不想要了？", "有话就说。老子又不聋。"],
      ["怕了？抓衣角。别碰枪。", "……手怎么这么凉？揣我兜里。"],
      ["手给我。……谁让你只给一根指头了？", "别看我耳朵。热的，行了吧？"],
      ["{call:cain}，下次直接牵。老子又不躲。", "攥紧了。这回你甩不开我了。"],
    ],
    noel: [
      ["软的。你的指节……可以拆下来吗？", "别动。让我数数你有几根骨头。"],
      ["我把针收起来了。这样就不会扎到你了。", "这里也可以碰吗？我会很轻的。"],
      ["每一只眼睛都记得，你的手有多暖。", "你碰到的那只眼睛，舍不得眨了。"],
      ["{call:noel}，不用线了。我知道你会回来。", "你看，我松开手了。……你还在。"],
    ],
  };
  const awakened = ["嘘。你把藏在裂缝里的眼睛吵醒了。", "它们在眨眼。每一只都想再碰你一下。"];

  // The first key is the current speaker. Cain cannot see Noel at dinner.
  const rivals = {
    silas: { cain: "看来，猎魔人先生的袖口也很讨您喜欢。", noel: "那双瓷手太凉。换我替您暖一暖？" },
    cain: { silas: "摸够那只花孔雀了？……手拿来。", noel: "对着空椅子比划半天。老子在这儿呢。" },
    noel: { silas: "他的手套可以脱下来。我这双手，整双都给你。", cain: "他看不见我。你也要只看他吗？" },
  };

  const layer = document.createElement("div");
  layer.id = "touch-layer";
  const message = document.createElement("div");
  message.className = "touch-reply";
  message.setAttribute("role", "status");
  const row = document.createElement("div");
  row.className = "touch-row";
  layer.append(message, row);
  document.querySelector("#textbox").append(layer);

  let timer, last;
  function dismiss() {
    clearTimeout(timer);
    last = null;
    document.querySelectorAll(".sprite[data-touch-face]").forEach(n => delete n.dataset.touchFace);
    message.textContent = "";
  }

  function render(chars, tierOf, fmt) {
    dismiss();
    row.replaceChildren();
    const order = { left: 0, center: 1, right: 2 };
    const cast = Object.keys(chars).filter(id => replies[id])
      .sort((a, b) => order[chars[a].pos] - order[chars[b].pos]);
    layer.hidden = !cast.length;
    for (const id of cast) {
      const c = CHARACTERS[id];
      const tier = tierOf(id);
      const sprite = document.querySelector(`.sprite[data-id="${id}"]:not([data-removing])`);
      const lines = id === "noel" && tier === 1 && sprite?.dataset.img === c.images.awake
        ? awakened : replies[id][tier];
      let index = 0;
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.touch = id;
      button.style.setProperty("--accent", c.color);
      const tag = document.createElement("span");
      tag.textContent = cast.length === 1 ? "戳一戳" : "戳 · " + c.name;
      button.append(tag);
      button.onclick = (event) => {
        event.stopPropagation();
        clearTimeout(timer);
        const line = rivals[id][last] || lines[index++ % lines.length];
        document.querySelectorAll(".sprite[data-touch-face]").forEach(n => delete n.dataset.touchFace);
        if (sprite && sprite.dataset.face !== "awake") {
          const jealous = Boolean(rivals[id][last]);
          sprite.dataset.touchFace = jealous || (id === "noel" && tier < 2) ? "tense" : "warm";
        }
        message.style.setProperty("--accent", c.color);
        message.textContent = (cast.length > 1 ? c.name + "：" : "") + fmt(line);
        last = id;
        timer = setTimeout(dismiss, 4200);
      };
      row.append(button);
    }
  }

  return { render, dismiss };
})();
