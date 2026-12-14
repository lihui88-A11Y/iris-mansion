/* 角色与场景配置
 * 新增角色/表情：在 images 里加一项，图片放到 assets/char/ 下即可。
 * 剧本里用 @show 角色ID 表情 位置，例如：@show baiyan smile right
 */
const CHARACTERS = {
  baiyan: {
    name: "白砚",
    color: "#c9a45c",
    stat: "baiyan",                       // 对应的好感度变量
    images: { default: "assets/char/baiyan.jpg" },
  },
  luchen: {
    name: "陆沉",
    color: "#8fa3b5",
    stat: "luchen",
    images: { default: "assets/char/luchen.jpg" },
  },
  wenji: {
    name: "温霁",
    color: "#b9c7d6",
    stat: "wenji",
    images: { default: "assets/char/wenji.jpg" },
  },
};

/* 其他会说话的人（不是可攻略角色）。剧本里"名字：台词"只有登记过的名字才会被当作台词。
 * 想让"???"说话时高亮某个角色，写成 ???@baiyan：台词 */
const EXTRA_SPEAKERS = ["沈栀", "???", "姐姐", "门外的声音", "镜子里的我"];

const BACKGROUNDS = {
  gate: "assets/bg/gate.jpg",
  hall: "assets/bg/hall.jpg",
  bedroom: "assets/bg/bedroom.jpg",
  black: "",
};

/* 游戏变量初始值 */
const INITIAL_VARS = {
  baiyan: 0,   // 白砚好感
  luchen: 0,   // 陆沉好感
  wenji: 0,    // 温霁好感
  sanity: 100, // 理智值（0~100）
};

/* 剧本文件，按顺序加载 */
const STORY_FILES = ["story/prologue.txt"];
