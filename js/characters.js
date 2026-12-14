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
    images: { default: "assets/char/silas.jpg" },
  },
  cain: {
    name: "凯恩",
    color: "#a8b4c0",
    stat: "cain",
    images: { default: "assets/char/cain.jpg" },
  },
  noel: {
    name: "诺艾尔",
    color: "#9fc3e0",
    stat: "noel",
    images: { default: "assets/char/noel.jpg", awake: "assets/char/noel_awake.jpg" },
    // 觉醒度：好感达到 at 后，默认立绘自动换成觉醒形态
    awaken: { at: 30, expr: "awake" },
  },
};

/* 其他会说话的人（不是可攻略角色）。剧本里"名字：台词"只有登记过的名字才会被当作台词。
 * {name} 代表女主（玩家开局输入的名字）。
 * 想让"???"说话时高亮某个角色，写成 ???@silas：台词 */
const EXTRA_SPEAKERS = ["{name}", "???", "莉莉安", "门外的声音", "镜子里的我", "女主人"];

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

/* 游戏变量初始值 */
const INITIAL_VARS = {
  silas: 0,    // 西拉斯好感
  cain: 0,     // 凯恩好感
  noel: 0,     // 诺艾尔好感（同时是觉醒度）
  sanity: 100, // 理智值（0~100）
};

/* 剧本文件，按顺序加载 */
const STORY_FILES = ["story/prologue.txt", "story/chapter1.txt", "story/chapter2.txt"];
