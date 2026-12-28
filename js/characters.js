/* 角色与场景配置
 * 新增角色/表情：在 images 里加一项，图片放到 assets/char/ 下即可。
 * 剧本里用 @show 角色ID 表情 位置，例如：@show silas default right
 * 想把男主改回中文名，只需要改这里的 name（剧本里的台词名字也要同步替换）。
 */
const CHARACTERS = {
  silas: {
    name: "西拉斯",
    color: "#c9a45c",
    stat: "silas",                        // 对应的好感度变量
    images: { default: "assets/char/silas.jpg", sheet: "assets/char/silas_faces.webp" },
    meter: "心门",                         // 笔记里显示的数值名：他的爱不会变，变的是他敢不敢再期待
    calls: [[0, "小姐"], [30, "我的小姐"], [60, "{name}"]],   // 称呼随好感变化，剧本里写 {call:silas}
    tierHints: ["他笑得无懈可击。笑得越完美，离你越远。", "他偶尔会走神，看着你，像在看很远的地方。", "他不太会笑了。在你面前，他忘了戴面具。", "他不再掩饰了。"],
    toastUp: "西拉斯的心门，松动了一点",
    toastDown: "西拉斯的笑容，又变得完美了",
  },
  cain: {
    name: "凯恩",
    color: "#a8b4c0",
    stat: "cain",
    images: { default: "assets/char/cain.jpg", sheet: "assets/char/cain_faces.webp" },
    meter: "好感",
    calls: [[0, "麻烦精"], [30, "你"], [60, "{name}"]],
    tierHints: ["他嫌你麻烦。", "他嘴上骂着，脚步却慢下来等你。", "他总是挡在你前面半步。", "他看你的眼神，像看着这世上唯一干净的东西。"],
    toastUp: "凯恩对你的好感上升了",
    toastDown: "凯恩：“……啧。”",
  },
  noel: {
    name: "诺艾尔",
    color: "#9fc3e0",
    stat: "noel",
    images: { default: "assets/char/noel.jpg", sheet: "assets/char/noel_faces.webp", awake: "assets/char/noel_awake.webp" },
    meter: "安心",                         // 他的执念不会变，变的是他信不信你会回来
    calls: [[0, "你"], [30, "第三百一十七号"], [60, "{name}"]],
    tierHints: ["他歪着头打量你的脖子和手腕，像在量一块做人偶的材料。", "他开始记住你怕疼，却还是不懂怎么像活人一样喜欢谁。", "他所有的眼睛，都只看着你。", "他相信，你这一次不会走了。"],
    toastUp: "诺艾尔安心了一点",
    toastDown: "诺艾尔的裂缝里，有什么睁开了眼睛",
    // 觉醒度：好感达到 at 后，默认立绘自动换成觉醒形态
    awaken: { at: 45, expr: "awake" },
  },
};

/* 好感分档：疏远 0+ / 在意 30+ / 心动 60+ / 深爱 80+ */
const TIERS = [0, 30, 60, 80];
const TIER_NAMES = ["疏远", "在意", "心动", "深爱"];

/* 其他会说话的人（不是可攻略角色）。剧本里"名字：台词"只有登记过的名字才会被当作台词。
 * {name} 代表女主（玩家开局输入的名字）。
 * 想让"???"说话时高亮某个角色，写成 ???@silas：台词 */
const EXTRA_SPEAKERS = ["{name}", "???", "莉莉安", "门外的声音", "镜子里的我", "女主人", "伊莉丝", "米拉", "审判官"];

const DEFAULT_PLAYER_NAME = "艾琳";

const BACKGROUNDS = {
  gate: "assets/bg/gate.jpg",
  hall: "assets/bg/hall.jpg",
  room: "assets/bg/room.jpg",
  basement: "assets/bg/basement.jpg",
  library: "assets/bg/library.jpg",
  chapel: "assets/bg/chapel.jpg",
  mirror: "assets/bg/mirror.jpg",
  // CG（整屏插画，同样用 @bg 显示）
  gallery: "assets/bg/gallery.jpg",
  inner: "assets/bg/inner.jpg",
  tower: "assets/bg/tower.jpg",
  cg_silas_memory: "assets/cg/silas_memory.jpg",
  cg_cain_cross: "assets/cg/cain_cross.jpg",
  cg_noel_hands: "assets/cg/noel_hands.jpg",
  black: "",
};

// Side-story art is independent of the main archive and its CG unlocks.
const MOON_ART = {
  silas: { scene: "assets/moon/glass.webp", still: "assets/moon/silas.webp" },
  cain: { scene: "assets/moon/roof.webp", still: "assets/moon/cain.webp" },
  noel: { scene: "assets/moon/river.webp", still: "assets/moon/noel.webp" },
};
const MOON_PHOTO = "assets/moon/friends.webp";
const MOON_TOKENS = "assets/moon/tokens.webp";

/* 游戏变量初始值 */
const INITIAL_VARS = {
  silas: 0,    // 西拉斯好感
  cain: 0,     // 凯恩好感
  noel: 0,     // 诺艾尔好感（同时是觉醒度）
  sanity: 100, // 理智值（0~100）
};

/* 剧本文件，按顺序加载 */
const STORY_FILES = ["story/prologue.txt", "story/chapter1.txt", "story/chapter2.txt", "story/chapter3.txt", "story/chapter4.txt", "story/chapter5.txt"];
