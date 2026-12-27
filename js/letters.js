/* Epilogues live entirely in the archive and never write to a playthrough. */
const IrisLetters = (() => {
  "use strict";

  const mail = {
    silas: {
      title: "七十分钟的欠条",
      greeting: "早安，我的小姐。",
      lines: [
        "今晨七点，我照例端着大吉岭上楼。您闭着眼睛拉住我的袖口，说只借我五分钟。",
        "怀表作证，等我也醒过来，已经八点一刻。茶凉了，蜂蜜沉在杯底。真稀奇，我竟一点也不想把指针往回拨。",
        "扣去说好的五分钟，您还欠我整整七十分钟。请问小姐，打算什么时候还？",
      ],
      replies: [
        ["现在就还。换你睡，我来泡茶。", "他把怀表搁到窗台，枕着我的膝盖闭上眼。水还没烧开，袖口就被他牵住了。\n“再借您五分钟，好吗？”"],
        ["今晚八点，请您来赴约。", "七点五十九分，门外传来一声很轻的咳嗽。我拉开门，西拉斯抱着一束白鸢尾，正低头和怀表商量。\n“今天就不能快一点吗？”"],
      ],
    },
    cain: {
      title: "炉边的麦饼",
      greeting: "喂，起来吃早饭。",
      lines: [
        "麦饼在炉边。拿上头那张，底下焦的归老子。米拉说我偏心，趁我转身把焦的搁到上头去了。我又给换回来了。",
        "昨晚她趴在我胸口听了半天，非说里头养了匹马。今早我问她还听不听，她说等你回来，那匹马才肯跑。",
        "……别冲着纸傻笑。我去街上买钉子了，要带什么写背面，叫米拉捎来。",
      ],
      replies: [
        ["两颗糖，给咱们的小信差。", "米拉揣着两颗糖跑了。凯恩摊开手，掌心里还藏着一颗，糖纸都给攥热了。\n“啧。你小时候没人教过你，买东西得算上自己？”"],
        ["把那匹马带回来，我也想听。", "石板路上响起一串急促的脚步声。凯恩刚进门就把我的耳朵按到他心口。\n“听见了？……刚才跑着回来的。少瞎想。”"],
      ],
    },
    noel: {
      title: "三点十四分的小太阳",
      greeting: "早上好。",
      lines: [
        "昨夜三点十四分，我又醒了。以前躲在床底下数你呼吸的时候，总觉得天亮还好远。",
        "这次我刚翻了个身，你就迷迷糊糊地把被角给我掖好了。我的脚趾头第一次暖到了天亮。",
        "早上我用剩下的黄布缝了个小太阳，最后一针留给你啦。今天是阴天。你想把它缝在哪儿？我想带着它和你一起去散步。",
      ],
      replies: [
        ["缝在你的口袋上，贴着心口。", "针尖刚收好，他就屏住了呼吸。一小团金黄在胸口轻轻地颤。\n“你看，太阳也有心跳了。……你再靠近一点，它就跳得更快。”"],
        ["缝在伞面上，我们去等雨。", "第一滴雨落下来的时候，他把伞举得很低，刚好罩住我们两个。\n“从前我以为，太阳出来，雨就得走了。”他偷偷把手伸出伞去，“原来可以一起呀。”"],
      ],
    },
  };
  const ids = Object.keys(mail);
  const key = "iris_letters";
  let currentShelf, listScroll;
  const session = {};

  function read(name) {
    try { return JSON.parse(localStorage.getItem(name)) || {}; }
    catch { return {}; }
  }

  function unlocked() {
    const seen = read("iris_endings");
    return ids.filter(id => seen["he_" + id] || seen["te_" + id]);
  }

  function choices() {
    const stored = read(key);
    const result = {};
    for (const id of ids) {
      const value = session[id] ?? stored[id];
      if (value === 0 || value === 1) result[id] = value;
    }
    return result;
  }

  function render(shelf) {
    currentShelf = shelf;
    const open = unlocked();
    const saved = choices();
    shelf.innerHTML = ids.map(id => {
      const ready = open.includes(id);
      const state = !ready ? "尚未送达" : id in saved ? "重读回信" : "拆开来信";
      return `<button class="morning-envelope morning-${id}" data-letter="${id}" ${ready ? "" : "disabled"}>
        <span class="morning-seal" aria-hidden="true">${id[0].toUpperCase()}</span>
        <span><small>${CHARACTERS[id].name}　·　${state}</small>
        <strong>${ready ? mail[id].title : "等待天明"}</strong></span>
      </button>`;
    }).join("") + `<p>${open.length < ids.length ? "达成他的 HE 或真结局，收取清晨的来信" : "信纸可以再次展开，回信也可以重写"}</p>`;
    shelf.querySelectorAll("[data-letter]:enabled").forEach(button => {
      button.onclick = () => show(shelf, button.dataset.letter);
    });
    shelf.scrollTop = 0;
  }

  function back() {
    const detail = currentShelf?.querySelector("[data-open-letter]");
    if (!detail) return false;
    const id = detail.dataset.openLetter;
    render(currentShelf);
    currentShelf.scrollTop = listScroll;
    currentShelf.querySelector(`[data-letter="${id}"]`).focus({ preventScroll: true });
    return true;
  }

  function show(shelf, id) {
    const letter = mail[id];
    listScroll = shelf.scrollTop;
    shelf.innerHTML = `<section class="morning-sheet morning-${id}" data-open-letter="${id}">
      <button data-letter-back>‹　返回来信</button>
      <article>
        <h3>${letter.title}</h3>
        <p>${letter.greeting}</p>
        ${letter.lines.map(line => `<p>${line}</p>`).join("")}
        <footer>—— ${CHARACTERS[id].name}</footer>
      </article>
      <div class="morning-post"></div>
    </section>`;
    const post = shelf.querySelector(".morning-post");
    const exit = shelf.querySelector("[data-letter-back]");
    exit.onclick = back;

    function compose() {
      post.innerHTML = "<h4>提笔回信</h4>" + letter.replies.map(([text], i) =>
        `<button data-reply="${i}">${text}</button>`).join("");
      post.querySelectorAll("[data-reply]").forEach((button, i) => {
        button.onclick = () => {
          try {
            localStorage.setItem(key, JSON.stringify({ ...choices(), [id]: i }));
            delete session[id];
          } catch { session[id] = i; }
          echo(i);
          post.querySelector(".morning-echo").focus({ preventScroll: true });
          post.scrollIntoView({ block: "nearest" });
        };
      });
    }

    function echo(i) {
      const [reply, scene] = letter.replies[i];
      post.innerHTML = `<div class="morning-echo" tabindex="-1">
        <h4>我写下了</h4><q>${reply}</q><p>${scene}</p></div>
        <div class="morning-actions"><button data-letter-again>再回一封</button><button data-letter-fold>收好信件</button></div>`;
      post.querySelector("[data-letter-fold]").onclick = back;
      post.querySelector("[data-letter-again]").onclick = () => {
        compose();
        post.querySelector("button").focus();
      };
    }

    const previous = choices()[id];
    if (previous === undefined) compose();
    else echo(previous);
    shelf.scrollTop = 0;
    exit.focus({ preventScroll: true });
  }

  return { render, count: () => unlocked().length, back };
})();
