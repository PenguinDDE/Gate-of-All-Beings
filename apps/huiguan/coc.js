/* 西木会馆 · 人设细表（COC 六页）
 * 数据存在人设档案的 data.coc 字段，经 /api/oc/coc 读写；
 * 未登录或没有 ?code= 时只展示示例档案，不写入任何账户。
 */
(function () {
  "use strict";

  var STATS = [
    { key: "str", label: "力量", short: "STR" },
    { key: "con", label: "体质", short: "CON" },
    { key: "siz", label: "体型", short: "SIZ" },
    { key: "dex", label: "敏捷", short: "DEX" },
    { key: "app", label: "外貌", short: "APP" },
    { key: "int", label: "智力", short: "INT" },
    { key: "pow", label: "意志", short: "POW" },
    { key: "edu", label: "教育", short: "EDU" },
    { key: "luck", label: "幸运", short: "LUCK" }
  ];

  /* 设定参考（coc-lore.js，由 tools/build/build-coc-lore.py 从世界观库生成）；缺失时页面照常可用，只是没有说明与建议。 */
  var LORE = window.COC_LORE || {};
  var LORE_SYSTEMS = Array.isArray(LORE.systems) ? LORE.systems : [];
  var LORE_ITEMS = Array.isArray(LORE.items) ? LORE.items : [];
  var LORE_REALMS = Array.isArray(LORE.realms) ? LORE.realms : [];
  var PLACEHOLDER = LORE.placeholder || {};
  var ICON_BASE = "assets/coc/icons/";

  var SYSTEMS = LORE_SYSTEMS.length ? LORE_SYSTEMS.map(function (s) { return s.value; })
    : ["御灵·金", "御灵·木", "御灵·水", "御灵·火", "御灵·土", "御灵·风", "生灵", "造物", "空间", "心灵", "锁御", "合璧", "未定"];
  var LEVELS = ["初阶", "中阶", "高阶", "自创", "合璧", "禁忌", "失传"];

  function systemInfo(value) {
    for (var i = 0; i < LORE_SYSTEMS.length; i++) if (LORE_SYSTEMS[i].value === value) return LORE_SYSTEMS[i];
    return null;
  }

  function systemIndex(value) {
    return SYSTEMS.indexOf(value);
  }

  /* 系别图标：有美术图用图，没有就用文字占位（标“占位”）。 */
  function systemIconInner(value) {
    var info = systemInfo(value);
    if (info && info.icon) {
      return "<img src=\"" + ICON_BASE + esc(info.icon) + "\" alt=\"\" width=\"40\" height=\"40\" draggable=\"false\">";
    }
    var glyph = info && info.glyph ? info.glyph : (String(value || "？").replace(/^御灵·/, "").charAt(0) || "？");
    return "<span class=\"sys-glyph\" title=\"占位图标，待美术工单\">" + esc(glyph) + "</span>";
  }

  /* 评定 → 建议单次灵力消耗（占位）。 */
  function suggestedMp(level) {
    var table = PLACEHOLDER.levelMp || {};
    var v = table[level];
    return typeof v === "number" ? v : null;
  }

  function hasValue(value) {
    return value != null && String(value).trim() !== "";
  }

  function validMp(value) {
    return (typeof value === "number" || typeof value === "string") && isFinite(Number(value)) && Number(value) >= 0;
  }

  function abilityIsBlank(a) {
    return ![a.name, a.cost, a.mp, a.check, a.effect, a.drawback, a.note].some(hasValue);
  }

  function abilityMp(a) {
    if (hasValue(a.mp)) return validMp(a.mp) ? { value: Number(a.mp) } : null;
    var cost = String(a.cost || "").trim();
    var legacy = /^(\d+(?:\.\d+)?)\s*MP$/i.exec(cost);
    if (legacy && validMp(legacy[1])) return { value: Number(legacy[1]), legacy: true };
    if (cost) return null; // 非单一 MP 消耗（例如持续消耗或材料）请单独填写数值。
    var s = suggestedMp(a.level);
    return s == null ? null : { value: s, placeholder: true };
  }

  function loreItem(name) {
    name = String(name || "").trim();
    if (!name) return null;
    for (var i = 0; i < LORE_ITEMS.length; i++) if (LORE_ITEMS[i].name === name) return LORE_ITEMS[i];
    return null;
  }

  function realmInfo(key) {
    for (var i = 0; i < LORE_REALMS.length; i++) if (LORE_REALMS[i].key === key) return LORE_REALMS[i];
    return null;
  }

  var DEFAULT_SKILLS = [
    { name: "侦查", group: "探索", base: 25, work: true },
    { name: "聆听", group: "探索", base: 20, work: true },
    { name: "图书馆使用", group: "探索", base: 20, work: true },
    { name: "潜行", group: "探索", base: 20 },
    { name: "追踪", group: "探索", base: 10 },
    { name: "魅惑", group: "交涉", base: 15 },
    { name: "恐吓", group: "交涉", base: 15 },
    { name: "说服", group: "交涉", base: 10 },
    { name: "话术", group: "交涉", base: 5 },
    { name: "格斗（拳）", group: "战斗", base: 25 },
    { name: "手枪", group: "战斗", base: 20 },
    { name: "剑", group: "战斗", base: 20 },
    { name: "弓术", group: "战斗", base: 15 },
    { name: "急救", group: "技艺", base: 30 },
    { name: "医术", group: "技艺", base: 1 },
    { name: "神秘学", group: "技艺", base: 5 },
    { name: "历史", group: "技艺", base: 5 },
    { name: "博物学", group: "技艺", base: 10 },
    { name: "书法", group: "技艺", base: 5 },
    { name: "灵笔抄录", group: "会馆", base: 5 },
    { name: "古文辨识", group: "会馆", base: 5 },
    { name: "攀爬", group: "行动", base: 20 },
    { name: "跳跃", group: "行动", base: 20 },
    { name: "游泳", group: "行动", base: 20 },
    { name: "投掷", group: "行动", base: 20 },
    { name: "闪避", group: "自动", base: 0, auto: "dodge" },
    { name: "母语", group: "自动", base: 0, auto: "edu" }
  ];

  var DEFAULT_ABILITIES = [
    { name: "鹤唳清越", system: "御灵·风", level: "中阶", cost: "3 MP", mp: 3, check: "意志对抗", effect: "一声清唳，压住室内杂音与低语；对灵体可使其短暂凝滞。", drawback: "化形状态下会露出颈侧细羽。", note: "", enabled: true },
    { name: "纸中取物", system: "空间", level: "中阶", cost: "5 MP", mp: 5, check: "神秘学（普通）", effect: "从视线内任意书页 / 纸叠中取出曾被夹入的小物件。", drawback: "取出的纸会皱，且留下指印。", note: "", enabled: true },
    { name: "补字术", system: "造物", level: "初阶", cost: "2 MP", mp: 2, check: "书法（普通）", effect: "把残缺字迹补全到可读，字形随施术者习惯，会被行家认出。", drawback: "补过的页不能再作伪。", note: "", enabled: true },
    { name: "守夜灯", system: "心灵", level: "初阶", cost: "1 MP / 刻", mp: 1, check: "无", effect: "在书库点起一盏不灭的小灯，范围内的人不易被旧物低语影响。", drawback: "灯灭前不能离开书库。", note: "", enabled: true },
    { name: "折羽为刃", system: "御灵·金", level: "中阶", cost: "4 MP", mp: 4, check: "格斗（拳）或投掷", effect: "拔下一根鹤羽，化为薄刃射出或握持。", drawback: "每次拔羽都会留下秃斑，恢复需数日。", note: "伤害数值待检定组填写。", enabled: true },
    { name: "旧页回廊", system: "空间", level: "自创", cost: "7 MP", mp: 7, check: "图书馆使用（困难）", effect: "把一整排书架折成一条短廊，藏身或隔断追兵。", drawback: "廊内存放的纸会被顺序打乱，事后需重新编目。", note: "", enabled: true },
    { name: "空白一页", system: "锁御", level: "禁忌", cost: "10 MP", mp: 10, check: "意志（极限）", effect: "让自己在一份记录中暂时“不存在”，可绕过名册、门禁与登记。", drawback: "使用后本人也会忘记这段时间。", note: "会馆明令禁用，需馆长授权。", enabled: true }
  ];

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function blankAbility() {
    return { name: "", system: "未定", level: "初阶", cost: "", mp: "", check: "", effect: "", drawback: "", note: "", enabled: true };
  }

  function blankCharacter() {
    var skills = DEFAULT_SKILLS.map(function (s) {
      return { name: s.name, group: s.group, base: s.base, auto: s.auto || "", work: !!s.work, occ: 0, int: 0, note: "" };
    });
    var abilities = [blankAbility()];
    var stats = {};
    var mods = {};
    var notes = {};
    STATS.forEach(function (s) { stats[s.key] = 50; mods[s.key] = 0; notes[s.key] = ""; });

    return {
      schema: 1,
      id: "",
      identity: {
        name: "", code: "", gender: "女", species_type: "妖精", species_detail: "",
        org: "", role: "", age_actual: "", age_apparent: "", cultivation_years: "",
        awaken_year: "", height: "", residence: "", birthplace: "", recorder: "",
        status: "在馆", realm: "",
        quote: "", intro: "", appearance: "", personality: "",
        likes: "", dislikes: "", food: "", background: "", secret: "",
        belief: "", treasure: "", misc: "", portrait: ""
      },
      meta: { archive_no: "" },
      rules: { initial_budget: 575, age_note: "" },
      stats: stats,
      stats_mod: mods,
      stats_note: notes,
      skills: skills,
      abilities: abilities,
      timeline: [],
      relationships: [],
      inventory: [],
      assets: { credit: 0, living: "普通", note: "" },
      checks: { notes: "", attr_notes: {}, custom: [] }
    };
  }

  function sampleCharacter() {
    var c = blankCharacter();
    c.id = "shen-qingwu";
    Object.assign(c.identity, {
      name: "沈青梧",
      code: "青梧",
      species_type: "妖精",
      species_detail: "鹤科 · 白鹤（西木泽旧族群）",
      org: "西木会馆 · 藏卷司",
      role: "司书 / 古籍修复",
      age_actual: 212,
      age_apparent: 24,
      cultivation_years: 186,
      awaken_year: "公元 1814 年",
      height: "168cm（化形）/ 翼展 2.4m",
      residence: "会馆东厢 · 听雨阁",
      birthplace: "西木泽北岸 · 苇汀",
      recorder: "徐砚",
      quote: "纸会记仇，所以落笔要轻。",
      intro: "藏卷司里最年轻的司书，修补会馆收来的旧纸与旧事；能用一支秃笔，把残页上的字「请」回来。",
      appearance: "化形后身形清瘦，鹤羽化作灰白长发，发尾留一撮墨色。常穿藏青短褂，袖口有洗不掉的墨渍。眼尾微挑，看人时习惯先垂眼。情绪起伏大时，颈侧会浮出细羽。",
      personality: "安静、慢热，对纸和字有近乎固执的耐心。不擅长拒绝人，被冒犯时先道歉再记仇。喜欢在雨天整理书库，讨厌别人替她决定「哪一页不重要」。",
      likes: "旧纸的气味、雨天、糯米浆糊、无人打扰的午后。",
      dislikes: "湿手翻书、火、被催促、把古物当摆设的人。",
      food: "爱桂花糖藕、温过的米酒；忌一切带焦味的东西，会想起旧火。",
      background: "生于西木泽苇汀，幼时被猎户所伤，由会馆上一任藏卷司司书收养。1814 年随养父入馆，学修补、辨字、抄录。1900 年旧馆失火，她为抢出一函残卷烧伤了左肩，从此怕火，也更固执。近十年独自守着无人问津的残卷库。",
      secret: "她的名字不在最初的入馆名册上——名册上写的是养父早夭的女儿。她替那个孩子活着，也替那个孩子记着。",
      belief: "字被写下来，就该有人读到最后。为此可以破一次规矩。",
      treasure: "一支秃了尖的鹤羽笔（养父遗物）、半块焦边的端砚。",
      misc: "左肩旧伤：阴雨天抬不起手，长时间抄写需休息。",
      status: "在馆",
      realm: "golden"
    });
    c.meta.archive_no = "HG-OC-0013";
    c.rules.age_note = "外表 24 岁（20–39 档）：1 次教育进步；修炼年数计入「修炼加点」列，不占初始点数。";
    c.stats = { str: 45, con: 50, siz: 50, dex: 70, app: 65, int: 80, pow: 70, edu: 80, luck: 65 };
    c.stats_mod = { str: 5, con: 5, siz: 0, dex: 5, app: 0, int: 10, pow: 10, edu: 15, luck: 5 };
    c.stats_note = {
      str: "长年搬卷、执笔", con: "鹤骨轻，底子弱", siz: "", dex: "鹤步轻捷",
      app: "", int: "辨字、记目", pow: "静坐守库", edu: "会馆藏书自修", luck: ""
    };

    var overrides = {
      "侦查": { occ: 40, int: 5, note: "找错架、找夹页" },
      "聆听": { occ: 20, note: "" },
      "图书馆使用": { occ: 35, int: 10, note: "会馆书库 +10" },
      "潜行": { int: 15, note: "" },
      "说服": { int: 10, note: "" },
      "话术": { int: 5, note: "" },
      "急救": { int: 10, note: "" },
      "神秘学": { occ: 45, note: "处理带灵性的旧物" },
      "历史": { occ: 30, note: "会馆沿革" },
      "博物学": { int: 10, note: "" },
      "书法": { occ: 40, note: "抄录与补字" },
      "灵笔抄录": { occ: 50, note: "残页复原" },
      "古文辨识": { occ: 35, note: "读旧档、辨伪" }
    };
    c.skills.forEach(function (s) {
      if (["神秘学", "历史", "书法", "灵笔抄录", "古文辨识"].indexOf(s.name) > -1) s.work = true;
      var o = overrides[s.name];
      if (o) { if (o.occ != null) s.occ = o.occ; if (o.int != null) s.int = o.int; if (o.note != null) s.note = o.note; }
    });
    c.abilities = DEFAULT_ABILITIES.map(function (a) { return clone(a); });

    c.timeline = [
      { when: "1814", what: "随养父入馆，登记为藏卷司学徒。" },
      { when: "1900", what: "旧馆失火，抢出《西木泽志》残卷，左肩烧伤。" },
      { when: "1962", what: "养父病故，接任藏卷司司书。" },
      { when: "2019", what: "在残卷库发现一页写着自己名字的纸，未上报。" },
      { when: "2026", what: "被指派整理一批残卷。" }
    ];
    c.relationships = [
      { name: "徐砚", role: "现任馆长", note: "养父之子，名义上的兄长；替她压下了名册的事。" },
      { name: "陆小满", role: "抄书学徒", note: "吵，但可靠；唯一会直接问她「你累不累」的人。" },
      { name: "无名氏", role: "残卷作者", note: "只在纸上出现过的笔迹。" }
    ];
    c.inventory = [
      { name: "鹤羽笔（秃尖）", qty: "1", note: "养父遗物；笔锋已散，仍能引灵。" },
      { name: "焦边端砚", qty: "1", note: "旧馆火灾后留下，砚底刻「留白」二字。" },
      { name: "《西木泽志》残卷", qty: "一函", note: "缺第七、十二折；会馆一级藏品。" }
    ];
    c.assets = { credit: 35, living: "普通", note: "会馆俸禄 + 修补私活；无地产。" };
    c.checks.attr_notes = { pow: "对抗旧物低语时 +10" };
    c.checks.custom = [
      { name: "辨认残页笔迹", base: 55, note: "古文辨识与灵笔抄录的平均值。" }
    ];
    c.checks.notes = "本角色与「纸 / 字 / 旧档」相关的检定 +10。以上为草案，请检定组复核。";
    return c;
  }

  var state = { sheet: null, code: "", version: 0, dirty: false, portrait: "", lastName: "", readOnly: false };

  function current() { return state.sheet; }

  function num(v) {
    var n = Number(v);
    return isFinite(n) ? n : 0;
  }

  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function getPath(root, path) {
    var parts = path.split("."), node = root;
    for (var i = 0; i < parts.length; i++) {
      if (node == null) return "";
      node = node[parts[i]];
    }
    return node == null ? "" : node;
  }

  function setPath(root, path, value) {
    var parts = path.split("."), node = root;
    for (var i = 0; i < parts.length - 1; i++) {
      var key = parts[i];
      if (!node[key] || typeof node[key] !== "object") node[key] = /^\d+$/.test(parts[i + 1]) ? [] : {};
      node = node[key];
    }
    node[parts[parts.length - 1]] = value;
  }

  function readEl(el) {
    if (el.type === "checkbox") return el.checked;
    if (el.type === "number" && el.value !== "") return Number(el.value);
    return el.value;
  }

  function fillDefaults(target, base) {
    Object.keys(base).forEach(function (k) {
      if (target[k] === undefined || target[k] === null) {
        target[k] = clone(base[k]);
      } else if (base[k] && typeof base[k] === "object" && !Array.isArray(base[k]) &&
                 target[k] && typeof target[k] === "object" && !Array.isArray(target[k])) {
        fillDefaults(target[k], base[k]);
      }
    });
    if (Array.isArray(target.skills)) {
      target.skills.forEach(function (s) {
        if (typeof s !== "object" || s === null) return;
        s.base = num(s.base); s.occ = num(s.occ); s.int = num(s.int);
        s.work = !!s.work; s.note = s.note || ""; s.group = s.group || "自设"; s.auto = s.auto || "";
      });
    }
    return target;
  }

  function normalize(sheet) {
    var c = fillDefaults(sheet, blankCharacter());
    if (!c.id) c.id = genId();
    return c;
  }

  function genId() {
    return "oc-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 6);
  }

  /* ---------- 计算 ---------- */

  function ageBand(age) {
    if (!age) return null;
    if (age < 15) return { label: "未成年", checks: 0 };
    if (age < 20) return { label: "15–19", checks: 0 };
    if (age < 40) return { label: "20–39", checks: 1 };
    if (age < 50) return { label: "40–49", checks: 2 };
    if (age < 60) return { label: "50–59", checks: 3 };
    if (age < 70) return { label: "60–69", checks: 4 };
    if (age < 80) return { label: "70–79", checks: 5 };
    return { label: "80+", checks: 5 };
  }

  function movPenalty(age) {
    if (age >= 80) return 5;
    if (age >= 70) return 4;
    if (age >= 60) return 3;
    if (age >= 50) return 2;
    if (age >= 40) return 1;
    return 0;
  }

  function dbBuild(total) {
    if (total < 65) return { db: "-2", build: -2 };
    if (total < 85) return { db: "-1", build: -1 };
    if (total < 125) return { db: "0", build: 0 };
    if (total < 165) return { db: "+1D4", build: 1 };
    if (total < 205) return { db: "+1D6", build: 2 };
    if (total < 285) return { db: "+2D6", build: 3 };
    if (total < 365) return { db: "+3D6", build: 4 };
    return { db: "+4D6", build: 5 };
  }

  function skillBase(s, finals) {
    if (s.auto === "dodge") return Math.floor(finals.dex / 2);
    if (s.auto === "edu") return finals.edu;
    return num(s.base);
  }

  function compute() {
    var c = current(), d = {};
    if (!c) return d;

    var finals = {};
    var initUsed = 0, addUsed = 0;
    STATS.forEach(function (s) {
      var raw = num(c.stats[s.key]);
      var mod = num(c.stats_mod[s.key]);
      initUsed += raw;
      addUsed += mod;
      finals[s.key] = Math.max(0, Math.round(raw + mod));
    });

    var age = num(c.identity.age_apparent);
    var total = finals.str + finals.siz;
    var sanMax = 99;

    d["init-used"] = initUsed;
    d["init-budget"] = num(c.rules.initial_budget);
    d["add-used"] = addUsed;
    d["hp"] = Math.floor((finals.con + finals.siz) / 10);
    d["san"] = Math.max(0, Math.min(finals.pow, sanMax));
    d["san-max"] = sanMax;
    d["mp"] = Math.floor(finals.pow / 5);
    d["dodge"] = Math.floor(finals.dex / 2);
    d["mother-tongue"] = finals.edu;
    d["occ-pool"] = finals.edu * 4;
    d["int-pool"] = finals.int * 2;
    d["edu-checks"] = ageBand(age) ? ageBand(age).checks : 0;
    d["apparent-age"] = age || "—";
    d["db"] = dbBuild(total).db;
    d["build"] = dbBuild(total).build;

    var baseMov = 8;
    if (finals.dex < finals.str && finals.dex < finals.siz) baseMov = 7;
    else if (finals.str < finals.dex && finals.siz < finals.dex) baseMov = 9;
    d["mov"] = Math.max(0, baseMov - movPenalty(age));

    STATS.forEach(function (s) {
      var v = finals[s.key];
      d["final-" + s.key] = v;
      d["half-" + s.key] = Math.floor(v / 2);
      d["fifth-" + s.key] = Math.floor(v / 5);
    });

    var occUsed = 0, intUsed = 0;
    c.skills.forEach(function (s, i) {
      var base = Math.round(skillBase(s, finals));
      var pct = base + num(s.occ) + num(s.int);
      d["skill-base-" + i] = base;
      d["skill-pct-" + i] = pct;
      d["skill-half-" + i] = Math.floor(pct / 2);
      d["skill-fifth-" + i] = Math.floor(pct / 5);
      d["skill-name-" + i] = s.name || "（未命名）";
      d["skill-note-" + i] = s.note || "";
      d["skill-cat-" + i] = s.auto ? "自动" : (s.work ? "本职" : "一般");
      occUsed += num(s.occ);
      intUsed += num(s.int);
    });
    d["occ-used"] = occUsed;
    d["int-used"] = intUsed;

    var mpSum = 0, mpPlaceholder = 0, mpUnknown = 0, mpCount = 0;
    c.abilities.forEach(function (a, i) {
      var blank = abilityIsBlank(a);
      var mp = blank ? null : abilityMp(a);
      var mpText = mp ? (mp.value + " MP" + (mp.placeholder ? "（占位）" : "")) : "待定";
      d["ability-name-" + i] = a.name || "（未命名能力）";
      d["ability-level-" + i] = a.level || "未定";
      d["ability-meta-" + i] = [a.system, a.level, a.cost && !(mp && mp.legacy) ? "消耗说明：" + a.cost : "", blank ? "" : "灵力：" + mpText].filter(Boolean).join(" · ");
      d["ability-check-" + i] = a.check || "检定基准待检定组填写";
      if (!a.enabled || blank) return;
      mpCount++;
      if (!mp) { mpUnknown++; return; }
      mpSum += mp.value;
      if (mp.placeholder) mpPlaceholder++;
    });
    d["ability-mp-sum"] = mpSum;
    d["ability-mp-note"] = !mpCount ? "没有启用的能力" : ([mpPlaceholder ? mpPlaceholder + " 项按评定占位" : "", mpUnknown ? mpUnknown + " 项消耗待定（未计入）" : ""].filter(Boolean).join("，") || "均有明确数值");
    if (mpSum > d["mp"]) d["ability-mp-note"] += "；超过灵力上限，满灵力也无法每项各用一次（恢复规则待定）";

    c.checks.custom.forEach(function (x, i) {
      var pct = num(x.base);
      d["custom-pct-" + i] = pct;
      d["custom-half-" + i] = Math.floor(pct / 2);
      d["custom-fifth-" + i] = Math.floor(pct / 5);
    });

    return d;
  }

  /* ---------- 渲染 ---------- */

  function renderHeading() {
    var c = current();
    if (!c) return;
    var name = c.identity.name || "未命名";
    document.getElementById("docTitle").textContent = state.readOnly ? name + " · 示例" : name;
    document.getElementById("docMeta").textContent =
      (c.identity.code ? "档案 " + c.identity.code : "未填代号") + (state.version ? " · 版本 " + state.version : "");
  }

  function fillBindings() {
    var c = current();
    if (!c) return;
    document.querySelectorAll("[data-bind]").forEach(function (el) {
      var v = getPath(c, el.dataset.bind);
      if (el.type === "checkbox") el.checked = !!v;
      else el.value = v == null ? "" : v;
    });
  }

  function fillTexts(c) {
    document.querySelectorAll("[data-bind-text]").forEach(function (el) {
      var v = getPath(c, el.dataset.bindText);
      el.textContent = v === "" || v == null ? "—" : v;
    });
  }

  function setOutputs(d) {
    document.querySelectorAll("[data-out]").forEach(function (el) {
      var v = d[el.dataset.out];
      el.textContent = v === undefined || v === null || v === "" ? "—" : v;
    });
  }

  function updateAgeHint(c) {
    var age = num(c.identity.age_apparent);
    var hint = document.getElementById("ageHint");
    if (!age) { hint.textContent = ""; return; }
    var band = ageBand(age);
    var lines = [];
    if (band.label === "未成年") {
      lines.push("未成年：属性可自由微调，不建议进入正式检定。");
    } else if (band.label === "15–19") {
      lines.push("15–19 档：力量与体型合计 -5；幸运两次取高；教育进步 0 次。");
    } else if (band.label === "20–39") {
      lines.push("20–39 档：无年龄修正；教育进步 1 次。");
    } else {
      lines.push(band.label + " 档：力量 / 体质 / 敏捷合计 -5，外貌 -5；移动 -" + movPenalty(age) + "；教育进步 " + band.checks + " 次。");
    }
    if (num(c.identity.cultivation_years) > 0) {
      lines.push("修炼 " + num(c.identity.cultivation_years) + " 年：加点请填「修炼加点」列，并在此说明来源。");
    }
    hint.textContent = lines.join(" ");
  }

  function renderPortrait() {
    var c = current();
    if (!c) return;
    var url = String(c.identity.portrait || "").trim();
    var name = String(c.identity.name || "").trim();
    state.portrait = url;
    state.lastName = name;
    var box = document.getElementById("portrait");
    var initial = document.getElementById("portraitInitial");
    var old = box.querySelector("img");
    if (old) old.remove();
    initial.textContent = name ? name.charAt(0) : "？";
    initial.style.display = "grid";
    if (!url) return;
    var img = new Image();
    img.alt = name;
    img.onload = function () { initial.style.display = "none"; box.appendChild(img); };
    img.src = url;
  }

  function renderAttrs() {
    var c = current();
    var body = document.getElementById("attrRows");
    body.innerHTML = STATS.map(function (s) {
      return "<tr>" +
        "<td><b>" + s.label + "</b> <span class=\"tiny\">" + s.short + "</span></td>" +
        "<td><input type=\"number\" min=\"0\" data-field=\"stats." + s.key + "\" aria-label=\"" + s.label + "初始\"></td>" +
        "<td><input type=\"number\" data-field=\"stats_mod." + s.key + "\" aria-label=\"" + s.label + "年龄或修炼加点\"></td>" +
        "<td class=\"final-cell\" data-out=\"final-" + s.key + "\"></td>" +
        "<td class=\"half-cell\" data-out=\"half-" + s.key + "\"></td>" +
        "<td class=\"fifth-cell\" data-out=\"fifth-" + s.key + "\"></td>" +
        "<td><input type=\"text\" data-field=\"stats_note." + s.key + "\" placeholder=\"状态 / 来源\" aria-label=\"" + s.label + "备注\"></td>" +
        "</tr>";
    }).join("");
    fillFields(body, c, "stats");
    fillFields(body, c, "stats_mod");
    fillFields(body, c, "stats_note");
  }

  function renderSkills() {
    var c = current();
    var body = document.getElementById("skillBody");
    var html = "", group = "";
    c.skills.forEach(function (s, i) {
      if (s.group && s.group !== group) {
        group = s.group;
        html += "<tr class=\"skills-group\"><td colspan=\"10\">" + esc(group) + "</td></tr>";
      }
      var auto = s.auto ? " readonly" : "";
      html += "<tr data-skill=\"" + i + "\">" +
        "<td class=\"check-work\"><input type=\"checkbox\" data-field=\"skills." + i + ".work\" aria-label=\"本职\"></td>" +
        "<td><input type=\"text\" data-field=\"skills." + i + ".name\" aria-label=\"技能名\"" + auto + "></td>" +
        "<td class=\"base-cell\" data-out=\"skill-base-" + i + "\"></td>" +
        "<td><input type=\"number\" min=\"0\" data-field=\"skills." + i + ".occ\" aria-label=\"职业点\"></td>" +
        "<td><input type=\"number\" min=\"0\" data-field=\"skills." + i + ".int\" aria-label=\"兴趣点\"></td>" +
        "<td class=\"pct\" data-out=\"skill-pct-" + i + "\"></td>" +
        "<td class=\"pct\" data-out=\"skill-half-" + i + "\"></td>" +
        "<td class=\"pct\" data-out=\"skill-fifth-" + i + "\"></td>" +
        "<td><input type=\"text\" data-field=\"skills." + i + ".note\" placeholder=\"备注\"></td>" +
        "<td>" + (s.auto ? "" : "<button type=\"button\" class=\"icon-btn\" data-remove=\"skills\" data-index=\"" + i + "\" aria-label=\"删除技能\">✕</button>") + "</td>" +
        "</tr>";
    });
    body.innerHTML = html;
    fillFields(body, c, "skills");
  }

  function renderAbilities() {
    var c = current();
    var list = document.getElementById("abilityList");
    list.innerHTML = c.abilities.map(function (a, i) {
      return "<article class=\"card ability-card\" data-ability-card=\"" + i + "\">" +
        "<div class=\"card-head\">" +
          "<button type=\"button\" class=\"sys-icon\" data-sys-icon=\"" + i + "\" aria-expanded=\"false\" aria-label=\"展开系别说明\"></button>" +
          "<label class=\"inline-field ability-toggle\"><input type=\"checkbox\" data-field=\"abilities." + i + ".enabled\" aria-label=\"启用\"><span class=\"ability-badge\" data-out=\"ability-level-" + i + "\"></span></label>" +
          "<button type=\"button\" class=\"icon-btn\" data-remove=\"abilities\" data-index=\"" + i + "\" aria-label=\"删除能力\">✕</button>" +
        "</div>" +
        "<div class=\"sys-lore\" data-sys-lore=\"" + i + "\"></div>" +
        "<div class=\"form-grid\">" +
          "<label class=\"field col-12\"><span>名称</span><input type=\"text\" data-field=\"abilities." + i + ".name\" placeholder=\"能力 / 招式名\" autocomplete=\"off\"></label>" +
          "<label class=\"field col-6\"><span>系别</span><select data-field=\"abilities." + i + ".system\">" +
            SYSTEMS.map(function (x) { return "<option>" + esc(x) + "</option>"; }).join("") + "</select></label>" +
          "<label class=\"field col-6\"><span>评定</span><select data-field=\"abilities." + i + ".level\">" +
            LEVELS.map(function (x) { return "<option>" + esc(x) + "</option>"; }).join("") + "</select></label>" +
          "<label class=\"field col-4\"><span>消耗</span><input type=\"text\" data-field=\"abilities." + i + ".cost\" placeholder=\"MP / 材料 / 代价\"></label>" +
          "<label class=\"field col-3\"><span>灵力 MP</span><input type=\"number\" min=\"0\" step=\"any\" data-field=\"abilities." + i + ".mp\" aria-label=\"单次灵力消耗\" aria-describedby=\"mp-error-" + i + "\"><small id=\"mp-error-" + i + "\" class=\"mp-error\" hidden>请填写非负数，或留空。</small></label>" +
          "<label class=\"field col-5\"><span>检定基准</span><input type=\"text\" data-field=\"abilities." + i + ".check\" placeholder=\"技能 + 难度\"></label>" +
          "<label class=\"field col-12\"><span>效果</span><textarea rows=\"3\" data-field=\"abilities." + i + ".effect\" placeholder=\"能做到什么、范围、持续时间\"></textarea></label>" +
          "<label class=\"field col-12\"><span>代价 / 副作用</span><textarea rows=\"2\" data-field=\"abilities." + i + ".drawback\" placeholder=\"每次使用的损耗、后遗症\"></textarea></label>" +
          "<label class=\"field col-12\"><span>备注（合璧 / 禁忌 / 待核定）</span><input type=\"text\" data-field=\"abilities." + i + ".note\"></label>" +
        "</div>" +
      "</article>";
    }).join("");
    fillFields(list, c, "abilities");
  }

  function fillFields(root, c, prefix) {
    root.querySelectorAll("[data-field]").forEach(function (el) {
      var path = el.dataset.field;
      if (path.indexOf(prefix + ".") !== 0) return;
      var v = getPath(c, path);
      if (el.type === "checkbox") el.checked = !!v;
      else el.value = v == null ? "" : v;
    });
  }

  function renderHistory() {
    var c = current();
    var tl = document.getElementById("timelineList");
    tl.innerHTML = c.timeline.length ? c.timeline.map(function (x, i) {
      return "<div class=\"row timeline-row\">" +
        "<input type=\"text\" data-field=\"timeline." + i + ".when\" placeholder=\"时间\" aria-label=\"时间\">" +
        "<input type=\"text\" data-field=\"timeline." + i + ".what\" placeholder=\"发生了什么\" aria-label=\"事件\">" +
        "<button type=\"button\" class=\"icon-btn\" data-remove=\"timeline\" data-index=\"" + i + "\" aria-label=\"删除节点\">✕</button>" +
        "</div>";
    }).join("") : "<p class=\"empty\">还没有时间线节点。</p>";

    var rl = document.getElementById("relationList");
    rl.innerHTML = c.relationships.length ? c.relationships.map(function (x, i) {
      return "<div class=\"row relation-row\">" +
        "<input type=\"text\" data-field=\"relationships." + i + ".name\" placeholder=\"名字 / 称呼\" aria-label=\"关系人\">" +
        "<input type=\"text\" data-field=\"relationships." + i + ".role\" placeholder=\"关系\" aria-label=\"关系\">" +
        "<input type=\"text\" data-field=\"relationships." + i + ".note\" placeholder=\"对角色意味着什么\" aria-label=\"关系备注\">" +
        "<button type=\"button\" class=\"icon-btn\" data-remove=\"relationships\" data-index=\"" + i + "\" aria-label=\"删除关系\">✕</button>" +
        "</div>";
    }).join("") : "<p class=\"empty\">还没有关系人。</p>";

    var il = document.getElementById("inventoryList");
    il.innerHTML = c.inventory.length ? c.inventory.map(function (x, i) {
      return "<div class=\"row inventory-row\">" +
        "<input type=\"text\" data-field=\"inventory." + i + ".name\" placeholder=\"物品\" aria-label=\"物品\" list=\"coc-items\" autocomplete=\"off\">" +
        "<input type=\"text\" data-field=\"inventory." + i + ".qty\" placeholder=\"数量\" aria-label=\"数量\">" +
        "<input type=\"text\" data-field=\"inventory." + i + ".note\" placeholder=\"来历 / 用途\" aria-label=\"物品备注\">" +
        "<button type=\"button\" class=\"icon-btn\" data-remove=\"inventory\" data-index=\"" + i + "\" aria-label=\"删除物品\">✕</button>" +
        "<p class=\"item-lore tiny\" data-item-lore=\"" + i + "\" hidden></p>" +
        "</div>";
    }).join("") : "<p class=\"empty\">还没有记录持有物。</p>";

    fillFields(tl, c, "timeline");
    fillFields(rl, c, "relationships");
    fillFields(il, c, "inventory");
  }

  /* 设定参考：datalist 只建一次，供名称 / 组织 / 持有物输入建议。 */
  function buildDatalists() {
    if (document.getElementById("coc-lore-lists")) return;
    var box = document.createElement("div");
    box.id = "coc-lore-lists";
    box.hidden = true;
    var html = "";
    LORE_SYSTEMS.forEach(function (s, i) {
      if (!s.skills || !s.skills.length) return;
      html += "<datalist id=\"coc-skills-" + i + "\">" + s.skills.map(function (k) {
        return "<option value=\"" + esc(k.name) + "\">" + esc(k.desc) + "</option>";
      }).join("") + "</datalist>";
    });
    html += "<datalist id=\"coc-items\">" + LORE_ITEMS.map(function (k) {
      return "<option value=\"" + esc(k.name) + "\">" + esc(k.desc) + "</option>";
    }).join("") + "</datalist>";
    html += "<datalist id=\"coc-orgs\">" + (LORE.orgs || []).map(function (k) {
      return "<option value=\"" + esc(k) + "\"></option>";
    }).join("") + "</datalist>";
    box.innerHTML = html;
    document.body.appendChild(box);
    var org = document.querySelector("[data-bind='identity.org']");
    if (org) org.setAttribute("list", "coc-orgs");

    var realm = document.getElementById("realmSelect");
    if (realm && realm.options.length <= 1) {
      LORE_REALMS.forEach(function (r) {
        var o = document.createElement("option");
        o.value = r.key;
        o.textContent = r.name;
        realm.appendChild(o);
      });
    }
  }

  function decorateAbilities() {
    var c = current();
    document.querySelectorAll("[data-ca-icon]").forEach(function (el) {
      var a = c.abilities[Number(el.dataset.caIcon)];
      if (!a || el.dataset.system === a.system) return;
      var info = systemInfo(a.system);
      el.dataset.system = a.system;
      el.innerHTML = systemIconInner(a.system);
      el.style.setProperty("--sys-tone", info && info.tone ? info.tone : "var(--line)");
    });
    document.querySelectorAll("[data-sys-icon]").forEach(function (btn) {
      var i = Number(btn.dataset.sysIcon), a = c.abilities[i];
      if (!a) return;
      var info = systemInfo(a.system);
      if (btn.dataset.system !== a.system) {
        btn.dataset.system = a.system;
        btn.innerHTML = systemIconInner(a.system);
        btn.style.setProperty("--sys-tone", info && info.tone ? info.tone : "var(--line)");
        btn.title = a.system + (info && info.canon === false ? " · 共创 / 待核" : "");
        var lore = document.querySelector("[data-sys-lore='" + i + "']");
        if (lore) {
          var skills = info && info.skills && info.skills.length
            ? "<div class=\"sys-skills\"><b>原作技能参考</b><ul>" + info.skills.map(function (k) {
                return "<li><details><summary>" + esc(k.name) + "</summary><p>" + esc(k.desc) + "</p></details></li>";
              }).join("") + "</ul></div>" : "";
          lore.innerHTML = info
            ? "<p class=\"sys-desc\">" + esc(info.desc || "本版本暂未提供该系的设定说明。") + "</p>" +
              (info.caveat ? "<p class=\"sys-caveat\">" + esc(info.caveat) + "</p>" : "") + skills
            : "<p class=\"sys-desc\">这个系别不在设定参考里，请检定组核对。</p>";
        }
        var nameInput = document.querySelector("[data-field='abilities." + i + ".name']");
        var idx = systemIndex(a.system);
        if (nameInput) {
          if (idx > -1 && document.getElementById("coc-skills-" + idx)) nameInput.setAttribute("list", "coc-skills-" + idx);
          else nameInput.removeAttribute("list");
        }
      }
      var mpInput = document.querySelector("[data-field='abilities." + i + ".mp']");
      if (mpInput) {
        var readCost = abilityMp({ cost: a.cost, level: a.level });
        mpInput.placeholder = !readCost ? "待定" : (readCost.legacy ? "旧档 " : "占位 ") + readCost.value;
      }
    });
  }

  function decorateInventory() {
    var c = current();
    document.querySelectorAll("[data-item-lore]").forEach(function (el) {
      var x = c.inventory[Number(el.dataset.itemLore)];
      var hit = x ? loreItem(x.name) : null;
      el.textContent = hit ? "设定参考：" + hit.desc : "";
      el.hidden = !hit;
    });
  }

  function updateRealmHint(c, d) {
    var hint = document.getElementById("realmHint");
    if (!hint) return;
    var realm = realmInfo(c.identity.realm);
    if (!realm) {
      hint.textContent = "修为档为共创占位，尚未纳入正式规则；不选不影响任何计算。";
      hint.classList.remove("over");
      return;
    }
    var cap = realm.addCap;
    var used = d["add-used"] || 0;
    hint.textContent = realm.name + "：年龄与修炼净加点参考上限 " + (cap == null ? "待定" : cap) +
      "（占位，待策划核定），当前净加点 " + used + "。现有栏位没有分开记录两者。";
    hint.classList.toggle("over", cap != null && used > cap);
  }

  function renderChecks() {
    var c = current();

    document.getElementById("checkAttrs").innerHTML = STATS.map(function (s) {
      return "<tr>" +
        "<td><b>" + s.label + "</b> <span class=\"tiny\">" + s.short + "</span></td>" +
        "<td class=\"num-strong\" data-out=\"final-" + s.key + "\"></td>" +
        "<td class=\"pct\" data-out=\"half-" + s.key + "\"></td>" +
        "<td class=\"pct\" data-out=\"fifth-" + s.key + "\"></td>" +
        "<td><input type=\"text\" data-field=\"checks.attr_notes." + s.key + "\" placeholder=\"修正 / 特殊判定\"></td>" +
        "</tr>";
    }).join("");

    document.getElementById("checkSkills").innerHTML = c.skills.map(function (s, i) {
      return "<tr>" +
        "<td data-out=\"skill-name-" + i + "\"></td>" +
        "<td class=\"tiny\" data-out=\"skill-cat-" + i + "\"></td>" +
        "<td class=\"pct\" data-out=\"skill-pct-" + i + "\"></td>" +
        "<td class=\"pct\" data-out=\"skill-half-" + i + "\"></td>" +
        "<td class=\"pct\" data-out=\"skill-fifth-" + i + "\"></td>" +
        "<td class=\"tiny\" data-out=\"skill-note-" + i + "\"></td>" +
        "</tr>";
    }).join("");

    document.getElementById("checkCustom").innerHTML = c.checks.custom.map(function (x, i) {
      return "<tr>" +
        "<td><input type=\"text\" data-field=\"checks.custom." + i + ".name\" placeholder=\"检定名称\"></td>" +
        "<td><input type=\"number\" min=\"0\" data-field=\"checks.custom." + i + ".base\" aria-label=\"成功率\"></td>" +
        "<td class=\"pct\" data-out=\"custom-half-" + i + "\"></td>" +
        "<td class=\"pct\" data-out=\"custom-fifth-" + i + "\"></td>" +
        "<td><input type=\"text\" data-field=\"checks.custom." + i + ".note\" placeholder=\"修正 / 待核定\"></td>" +
        "<td><button type=\"button\" class=\"icon-btn\" data-remove=\"checks.custom\" data-index=\"" + i + "\" aria-label=\"删除检定\">✕</button></td>" +
        "</tr>";
    }).join("");
    if (!c.checks.custom.length) {
      document.getElementById("checkCustom").innerHTML = "<tr><td colspan=\"6\" class=\"empty\">还没有自设检定。</td></tr>";
    }

    document.getElementById("checkAbilities").innerHTML = c.abilities.map(function (a, i) {
      return "<div class=\"ca-row\">" +
        "<span class=\"ca-icon\" data-ca-icon=\"" + i + "\" aria-hidden=\"true\"></span>" +
        "<span class=\"ca-name\" data-out=\"ability-name-" + i + "\"></span>" +
        "<span class=\"ca-meta\" data-out=\"ability-meta-" + i + "\"></span>" +
        "<span class=\"tiny\" data-out=\"ability-check-" + i + "\"></span>" +
        "</div>";
    }).join("");

    fillFields(document.getElementById("checkAttrs"), c, "checks.attr_notes");
    fillFields(document.getElementById("checkCustom"), c, "checks.custom");
  }

  function refresh() {
    var c = current();
    if (!c) return;
    var d = compute();
    setOutputs(d);
    fillTexts(c);
    updateAgeHint(c);
    updateRealmHint(c, d);
    decorateAbilities();
    decorateInventory();

    var initUsed = d["init-used"] || 0;
    var budget = d["init-budget"] || 0;
    document.getElementById("initStat").classList.toggle("over", budget > 0 && initUsed > budget);
    document.getElementById("occStat").classList.toggle("over", (d["occ-pool"] || 0) > 0 && (d["occ-used"] || 0) > (d["occ-pool"] || 0));
    document.getElementById("intStat").classList.toggle("over", (d["int-pool"] || 0) > 0 && (d["int-used"] || 0) > (d["int-pool"] || 0));
    var mpPlan = document.getElementById("mpPlanStat");
    if (mpPlan) mpPlan.classList.toggle("over", (d["ability-mp-sum"] || 0) > (d["mp"] || 0));

    document.querySelectorAll("[data-ability-card]").forEach(function (card) {
      var a = c.abilities[Number(card.dataset.abilityCard)];
      card.classList.toggle("is-hidden", !!a && !a.enabled);
    });

    var url = String(c.identity.portrait || "").trim();
    var name = String(c.identity.name || "").trim();
    if (url !== state.portrait || name !== state.lastName) renderPortrait();
    else {
      var initial = document.getElementById("portraitInitial");
      if (initial.style.display !== "none") initial.textContent = name ? name.charAt(0) : "？";
    }
  }

  function renderAll() {
    buildDatalists();
    renderHeading();
    fillBindings();
    renderAttrs();
    renderSkills();
    renderAbilities();
    renderHistory();
    renderChecks();
    renderPortrait();
    refresh();
  }

  function setStatus(text, mode) {
    var el = document.getElementById("saveState");
    el.textContent = text;
    el.dataset.state = mode || "";
  }

  function markDirty() {
    if (state.readOnly) return;
    state.dirty = true;
    setStatus("未保存", "dirty");
  }

  var toastTimer = null;
  function toast(text, isError) {
    var el = document.getElementById("toast");
    el.textContent = text;
    el.classList.toggle("error", !!isError);
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove("show"); }, 2600);
  }

  /* ---------- 数据读写 ---------- */

  function pageError(text) {
    var box = document.getElementById("pageState");
    box.hidden = false;
    box.textContent = text;
  }

  function seedSheet(doc) {
    var c = blankCharacter(), seed = doc.seed || {}, id = c.identity;
    var species = ["妖精", "人类", "半妖", "造物", "灵体", "其他"];
    var gender = { "男": "男", "女": "女", "中性/无": "中性 / 无", "中性 / 无": "中性 / 无" }[seed.gender];
    id.name = seed.name || doc.name || "";
    id.code = seed.code || doc.code || "";
    if (gender) id.gender = gender;
    if (species.indexOf(seed.species_type) > -1) id.species_type = seed.species_type;
    id.species_detail = seed.species_detail || "";
    id.personality = seed.personality || "";
    id.appearance = seed.appearance || "";
    id.likes = seed.likes || "";
    id.dislikes = seed.dislikes || "";
    id.food = seed.food || "";
    id.background = seed.background || "";
    id.intro = seed.intro || "";
    id.org = seed.org || "";
    if (seed.age) id.age_actual = seed.age;
    if (seed.height) id.height = seed.height;
    return c;
  }

  function lockSheet() {
    state.readOnly = true;
    document.getElementById("saveBtn").hidden = true;
    document.getElementById("saveState").hidden = true;
    document.querySelectorAll("main :is(input, select, textarea)").forEach(function (el) { el.disabled = true; });
    document.querySelectorAll("main :is([data-action='add-row'], [data-remove])").forEach(function (el) { el.hidden = true; });
  }

  function showExample(reason) {
    state.sheet = sampleCharacter();
    renderAll();
    document.getElementById("exampleBanner").hidden = false;
    lockSheet();
    if (reason) pageError(reason);
  }

  // 5xx 时保持普通页面：不渲染示例档案，也不允许在空表上编辑。
  function showLoadFailure(reason) {
    lockSheet();
    pageError(reason);
  }

  function openFirstOwned() {
    fetch("/api/get-characters", { credentials: "include" })
      .then(function (r) { return r.ok ? r.json() : {}; })
      .then(function (doc) {
        var list = (doc && doc.characters) || [];
        if (!list.length) {
          showExample("你还没有已登记人设。先回会馆登记一份，再回来写细表。");
          return;
        }
        location.replace("/hero.html?code=" + encodeURIComponent(list[0].code));
      })
      .catch(function () { showExample("读取失败，请刷新或回会馆重试。"); });
  }

  function loadSheet() {
    var code = new URLSearchParams(location.search).get("code") || "";
    if (!code) {
      // 登录用户不该看到别人的示例档案，直接接到自己第一份已登记人设。
      fetch("/api/user", { credentials: "include" })
        .then(function (r) { return r.ok ? r.json() : {}; })
        .then(function (me) { if (me && me.logged_in) openFirstOwned(); else showExample(""); })
        .catch(function () { showExample(""); });
      return;
    }
    setStatus("读取中…", "");
    fetch("/api/oc/coc?code=" + encodeURIComponent(code), { credentials: "include" })
      .then(function (r) {
        if (r.status === 401 || r.status === 403) throw new Error("auth");
        if (r.status === 404) throw new Error("missing");
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      })
      .then(function (doc) {
        state.code = doc.code;
        state.version = doc.version || 0;
        state.sheet = doc.coc ? normalize(doc.coc) : seedSheet(doc);
        renderAll();
        setStatus("就绪", "saved");
        document.getElementById("saveBtn").hidden = false;
        document.getElementById("saveState").hidden = false;
      })
      .catch(function (err) {
        if (err.message === "missing") { pageError("没有找到「" + code + "」这份人设档案。"); return; }
        if (err.message === "auth") { showExample("登录后从「已登记人设 → 细表」进入，才能编辑自己的细表。"); return; }
        showLoadFailure("读取细表失败：" + err.message + "，请刷新页面重试。");
      });
  }

  function save(silent) {
    var c = current();
    if (!c || state.readOnly) return;
    var invalidMp = document.querySelector(".ability-card input[type='number']:invalid");
    if (invalidMp) {
      document.querySelector(".tabs button[data-tab='abilities']").click();
      invalidMp.reportValidity();
      return;
    }
    setStatus("保存中…", "");
    fetch("/api/oc/coc", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: state.code, version: state.version, coc: c })
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok) { var e = new Error(d.message || d.error || ("HTTP " + r.status)); e.status = r.status; throw e; }
        return d;
      });
    }).then(function (d) {
      if (typeof d.version === "number") state.version = d.version;
      state.dirty = false;
      renderHeading();
      setStatus(silent ? "已自动保存" : "已保存", "saved");
    }).catch(function (err) {
      setStatus("保存失败", "error");
      toast(err.status === 409 ? "细表已被其它窗口更新，请刷新后再改。" : "保存失败：" + err.message, true);
    });
  }

  /* ---------- 交互 ---------- */

  function handleEdit(e) {
    var el = e.target;
    if (!el.dataset) return;
    var path = el.dataset.bind || el.dataset.field;
    if (!path) return;
    var c = current();
    if (!c || state.readOnly) return;
    if (/^abilities\.\d+\.mp$/.test(path)) {
      var invalid = !el.validity.valid || (el.value !== "" && !validMp(el.value));
      document.getElementById(el.getAttribute("aria-describedby")).hidden = !invalid;
      if (invalid) el.setAttribute("aria-invalid", "true");
      else el.removeAttribute("aria-invalid");
      if (invalid) return;
    }
    setPath(c, path, readEl(el));
    markDirty();
    refresh();
  }

  function addRow(list) {
    var c = current();
    if (!c) return;
    if (list === "skills") c.skills.push({ name: "", group: "自设", base: 0, auto: "", work: false, occ: 0, int: 0, note: "" });
    else if (list === "abilities") c.abilities.push(blankAbility());
    else if (list === "timeline") c.timeline.push({ when: "", what: "" });
    else if (list === "relationships") c.relationships.push({ name: "", role: "", note: "" });
    else if (list === "inventory") c.inventory.push({ name: "", qty: "", note: "" });
    else if (list === "checks.custom") c.checks.custom.push({ name: "", base: 50, note: "" });
    markDirty();
    if (list === "skills") { renderSkills(); refresh(); }
    else if (list === "abilities") { renderAbilities(); renderChecks(); refresh(); }
    else if (list === "timeline" || list === "relationships" || list === "inventory") { renderHistory(); refresh(); }
    else { renderChecks(); refresh(); }
  }

  function removeRow(list, index) {
    var c = current();
    if (!c) return;
    var arr = list === "checks.custom" ? c.checks.custom : c[list];
    if (!Array.isArray(arr) || !arr[index]) return;
    arr.splice(index, 1);
    markDirty();
    if (list === "skills") { renderSkills(); renderChecks(); refresh(); }
    else if (list === "abilities") { renderAbilities(); renderChecks(); refresh(); }
    else if (list === "timeline" || list === "relationships" || list === "inventory") { renderHistory(); refresh(); }
    else { renderChecks(); refresh(); }
  }

  function download() {
    var c = current();
    if (!c) return;
    var name = (c.identity.name || "oc").replace(/[\\/:*?"<>|]/g, "");
    var blob = new Blob([JSON.stringify(c, null, 2)], { type: "application/json" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name + "·会馆人设.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    toast("已导出 JSON");
  }

  /* 系别图标：按下缩小、松手复原并换成“点击后”图（美术示意），同时展开 / 收起系别说明。 */
  var iconTimers = {};
  function pressSystemIcon(btn) {
    var i = btn.dataset.sysIcon;
    var info = systemInfo(btn.dataset.system);
    var card = btn.closest(".ability-card");
    var open = card.classList.toggle("lore-open");
    btn.setAttribute("aria-expanded", open ? "true" : "false");
    btn.setAttribute("aria-label", open ? "收起系别说明" : "展开系别说明");
    btn.classList.remove("is-bounce");
    void btn.offsetWidth;
    btn.classList.add("is-bounce");
    var img = btn.querySelector("img");
    if (!img || !info || !info.iconActive) return;
    img.src = ICON_BASE + info.iconActive;
    clearTimeout(iconTimers[i]);
    iconTimers[i] = setTimeout(function () {
      var now = btn.querySelector("img");
      if (now && btn.dataset.system === info.value) now.src = ICON_BASE + info.icon;
    }, 1400);
  }

  function confirmDiscard() {
    return !state.dirty || confirm("当前档案有未保存的改动，刷新后会丢失。继续？");
  }

  function bindEvents() {
    document.addEventListener("input", handleEdit);

    document.querySelectorAll(".tabs button").forEach(function (btn) {
      btn.addEventListener("click", function () {
        document.querySelectorAll(".tabs button").forEach(function (b) { b.classList.remove("active"); });
        document.querySelectorAll(".panel").forEach(function (p) { p.classList.remove("active"); });
        btn.classList.add("active");
        var panel = document.getElementById("tab-" + btn.dataset.tab);
        if (panel) panel.classList.add("active");
      });
    });

    document.getElementById("saveBtn").addEventListener("click", function () { save(false); });
    document.getElementById("exportBtn").addEventListener("click", download);
    document.getElementById("printBtn").addEventListener("click", function () { window.print(); });

    document.addEventListener("click", function (e) {
      var icon = e.target.closest("[data-sys-icon]");
      if (icon) { pressSystemIcon(icon); return; }
      var add = e.target.closest("[data-action='add-row']");
      if (add) { addRow(add.dataset.list); return; }
      var rm = e.target.closest("[data-remove]");
      if (rm) { removeRow(rm.dataset.remove, Number(rm.dataset.index)); }
    });

    document.addEventListener("keydown", function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        save(false);
      }
    });

    window.addEventListener("beforeunload", function (e) {
      if (!state.dirty) return;
      e.preventDefault();
      e.returnValue = "";
    });
  }

  bindEvents();
  var hashTab = (location.hash || "").replace("#", "");
  var hashBtn = document.querySelector('.tabs button[data-tab="' + hashTab + '"]');
  if (hashBtn) hashBtn.click();
  loadSheet();
})();
