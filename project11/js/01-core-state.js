'use strict';

/* ================= 工具 ================= */
var WEEK = ['日', '一', '二', '三', '四', '五', '六'];
var KEY = 'kaoyan.points.v1';
var CKEY = 'kaoyan.points.cloud.v1';

function $(sel, root) { return (root || document).querySelector(sel); }
function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
function esc(v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function safeId(v) {
  var s = String(v == null ? '' : v).replace(/[^A-Za-z0-9_-]/g, '');
  return s || uid();
}
function pad2(n) { return String(n).padStart(2, '0'); }
function clamp(n, a, b) { return Math.min(b, Math.max(a, n)); }

/* 图标：Lucide（https://lucide.dev，ISC License），内联路径，离线可用 */
function svg(d, cls) {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"' + (cls ? ' class="' + cls + '"' : '') + '>' + d + '</svg>';
}
var IC = {
  plus: svg('<path d="M5 12h14"/><path d="M12 5v14"/>'),
  minus: svg('<path d="M5 12h14"/>'),
  spark: svg('<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/><path d="M4 17v2"/><path d="M5 18H3"/>'),
  edit: svg('<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>'),
  trash: svg('<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><path d="M10 11v6"/><path d="M14 11v6"/>'),
  x: svg('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>'),
  search: svg('<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>'),
  grid: svg('<rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/>'),
  list: svg('<path d="M3 12h.01"/><path d="M3 18h.01"/><path d="M3 6h.01"/><path d="M8 12h13"/><path d="M8 18h13"/><path d="M8 6h13"/>'),
  wallet: svg('<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>'),
  gift: svg('<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13"/><path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/><path d="M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5"/>'),
  clock: svg('<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>'),
  flame: svg('<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>'),
  target: svg('<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>'),
  book: svg('<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20"/>'),
  coin: svg('<circle cx="12" cy="12" r="10"/><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8"/><path d="M12 18V6"/>'),
  star: svg('<path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"/>'),
  empty: svg('<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>')
};

/* ================= 日期 ================= */
function todayISO() {
  var d = new Date();
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}
function dnum(iso) {
  var p = String(iso).split('-');
  return Math.floor(Date.UTC(+p[0], +p[1] - 1, +p[2]) / 86400000);
}
function fromDnum(n) {
  var d = new Date(n * 86400000);
  return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
}
function addDays(iso, n) { return fromDnum(dnum(iso) + n); }
function weekday(iso) {
  var p = String(iso).split('-');
  return WEEK[new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])).getUTCDay()];
}
function fmtMD(iso) {
  var p = String(iso).split('-');
  return (+p[1]) + '月' + (+p[2]) + '日';
}
function fmtFull(iso) {
  var p = String(iso).split('-');
  return p[0] + '年' + (+p[1]) + '月' + (+p[2]) + '日';
}
function fmtYM(key) {
  var p = key.split('-');
  return p[0] + '年' + (+p[1]) + '月';
}
function fmtHM(min) {
  min = Math.max(0, Math.round(min || 0));
  var h = Math.floor(min / 60), m = min % 60;
  if (!h) return m + ' 分钟';
  return h + ' 小时' + (m ? ' ' + m + ' 分' : '');
}
function fmtHMShort(min) {
  min = Math.max(0, Math.round(min || 0));
  var h = Math.floor(min / 60), m = min % 60;
  return h ? (m ? h + 'h' + pad2(m) + 'm' : h + 'h') : m + 'm';
}

/* ================= 种子数据（源自「考研积分系统.xlsx」） ================= */
var SEED = [
  ['2026-09-05', ['os', '单词'], 282],
  ['2026-09-06', ['javase项目'], 279],
  ['2026-09-07', ['javase项目'], 474],
  ['2026-09-08', [], 147],
  ['2026-09-09', [], 326],
  ['2026-09-10', [], 403],
  ['2026-09-11', [], 163],
  ['2026-09-12', [], 192],
  ['2026-09-13', [], 186],
  ['2026-09-14', [], 258],
  ['2026-09-15', [], 222],
  ['2026-09-16', [], 258],
  ['2026-09-17', [], 312],
  ['2026-09-18', [], 240],
  ['2026-09-19', [], 198],
  ['2026-09-20', [], 246],
  ['2026-09-21', [], 306],
  ['2026-09-22', [], 96],
  ['2026-09-23', [], 252],
  ['2026-09-24', [], 168],
  ['2026-09-25', [], 228],
  ['2026-09-26', [], 84],
  ['2026-09-27', [], 168],
  ['2026-09-28', [], 288],
  ['2026-09-29', [], 156],
  ['2026-09-30', [], 414],
  ['2026-10-01', [], 102],
  ['2026-10-02', [], 324],
  ['2026-10-03', [], 240],
  ['2026-10-04', [], 324],
  ['2026-10-05', [], 12],
  ['2026-10-06', [], 318],
  ['2026-10-07', [], 324],
  ['2026-10-08', [], 354],
  ['2026-10-09', [], 336],
  ['2026-10-10', [], 324],
  ['2026-10-11', [], 126],
  ['2026-10-12', [], 300],
  ['2026-10-13', [], 348],
  ['2026-10-14', [], 360],
  ['2026-10-15', [], 318],
  ['2026-10-16', [], 372],
  ['2026-10-17', [], 60],
  ['2026-10-18', [], 234],
  ['2026-10-19', [], 276],
  ['2026-10-20', [], 348],
  ['2026-10-21', [], 360],
  ['2026-10-22', [], 318],
  ['2026-10-23', [], 378],
  ['2026-10-24', [], 276],
  ['2026-10-25', [], 264],
  ['2026-10-26', [], 210],
  ['2026-10-27', [], 330],
  ['2026-10-28', [], 324],
  ['2026-10-29', [], 390],
  ['2026-10-30', [], 366],
  ['2026-10-31', [], 0]
];
var SEED_REWARDS = [['奶茶一杯', 80], ['周六看电影', 200], ['大餐一顿', 250], ['新外设', 500], ['拇指琴', 500]];
var DEFAULT_SETTINGS = { pomodoroMin: 30, pointsPerPomodoro: 1, dailyGoal: 12, dailyCap: 0, streakBonus: 0, dailyBudget: 0, boxDay: 300, boxWeek: 1800, boxMonth: 7800 };
var PRESET = { pomodoroMin: 30, pointsPerPomodoro: 2, dailyGoal: 12, dailyCap: 40, streakBonus: 1, dailyBudget: 0, boxDay: 300, boxWeek: 1800, boxMonth: 7800 };
var PRESET_REWARDS = [
  { name: '奶茶一杯', cost: 40 },
  { name: '周六看电影', cost: 80 },
  { name: '大餐一顿', cost: 120 },
  { name: '拇指琴', cost: 200 },
  { name: '新外设', cost: 300 }
];
var STREAK_STEPS = [3, 7, 14];
var MAX_BATCH = 366;
var SEEN30 = 'kaoyan.points.seen30';
var SPEND_RATIO = 0.35;   /* 今日零花建议上限 = 毛日均 × 35% */
function one(v) { return String(Math.round((Number(v) || 0) * 10) / 10); }

/* ---------- 成长系统常量 ---------- */
var BOX_RARITY = [
  { id: 'common', name: '普通', weight: 68, mult: 1 },
  { id: 'rare', name: '稀有', weight: 20, mult: 2 },
  { id: 'epic', name: '史诗', weight: 10, mult: 1 },
  { id: 'legend', name: '传说', weight: 2, mult: 3 }
];
var BOX_BASE = { day: [1, 2], week: [3, 6], month: [10, 20] };
var BOX_BADGES = [
  { id: 'dawn', name: '破晓', ch: '破', color: '#f5e642' },
  { id: 'orbit', name: '星轨', ch: '星', color: '#22e6ff' },
  { id: 'ink', name: '墨影', ch: '墨', color: '#7c85b8' },
  { id: 'gale', name: '疾风', ch: '风', color: '#22e6ff' },
  { id: 'lamp', name: '灯下', ch: '灯', color: '#ff4d6d' },
  { id: 'sea', name: '山海', ch: '山', color: '#c56bff' }
];
var BOX_PITY_LIMIT = 10;
var BOX_DUP_BONUS = 5;
var BOX_MONTH_CARRY_DAYS = 7;
var COUPON_PCT = 0.8;
var COUPON_CAP = 30;
var PASS_PRICE = 60;
var PASS_DAYS = 30;
var PASS_DAILY_POINTS = 3;
var PASS_DAILY_XP = 10;
var PASS_MIN_MINUTES = 60;
var QUEST_XP = 15;
var QUEST_ALL_POINTS = 2;
var QUEST_ALL_XP = 25;
var QUEST_TASKS = [
  { id: 't1', name: '学习满 60 分钟', hint: '当天记录合计 ≥ 60 分钟' },
  { id: 't2', name: '完成 4 个番茄', hint: '按当前番茄时长折算' },
  { id: 't3', name: '记一条学习内容', hint: '学习内容或备注非空' }
];
var LEVEL_BASE = 60;
var LEVEL_EXP = 1.35;

/* ---------- 成就系统常量 ---------- */
var ACHV_CATS = [
  { id: 'time', name: '学习时长', color: '#22e6ff', soft: '#062330', icon: 'clock' },
  { id: 'streak', name: '坚持打卡', color: '#f5e642', soft: '#2a2609', icon: 'flame' },
  { id: 'content', name: '科目内容', color: '#22e6ff', soft: '#062330', icon: 'book' },
  { id: 'points', name: '积分账本', color: '#f5e642', soft: '#2a2609', icon: 'coin' },
  { id: 'growth', name: '成长体系', color: '#c56bff', soft: '#1c1238', icon: 'spark' },
  { id: 'challenge', name: '挑战', color: '#ff4d6d', soft: '#2b0a14', icon: 'target' },
  { id: 'secret', name: '隐藏', color: '#7c85b8', soft: '#181530', icon: 'star' }
];
function catMeta(id) {
  for (var i = 0; i < ACHV_CATS.length; i++) if (ACHV_CATS[i].id === id) return ACHV_CATS[i];
  return ACHV_CATS[0];
}
function achv(id, cat, name, desc, goal, unit, prog, points, xp, hidden) {
  return {
    id: id, cat: cat, name: name, desc: desc, goal: goal, unit: unit,
    prog: prog, reward: { points: points, xp: xp }, hidden: !!hidden
  };
}
var ACHV_DEFS = [
  achv('study_60', 'time', '初识书海', '累计学习满 1 小时', 60, '分钟', function (c) { return c.totalMinutes; }, 2, 0),
  achv('study_600', 'time', '渐入佳境', '累计学习满 10 小时', 600, '分钟', function (c) { return c.totalMinutes; }, 5, 10),
  achv('study_3000', 'time', '半百光阴', '累计学习满 50 小时', 3000, '分钟', function (c) { return c.totalMinutes; }, 15, 30),
  achv('study_6000', 'time', '百时修行', '累计学习满 100 小时', 6000, '分钟', function (c) { return c.totalMinutes; }, 30, 60),
  achv('study_12000', 'time', '千锤百炼', '累计学习满 200 小时', 12000, '分钟', function (c) { return c.totalMinutes; }, 60, 100),
  achv('day_480', 'time', '一日千里', '单日学习满 8 小时', 480, '分钟', function (c) { return c.maxDayMinutes; }, 20, 40),

  achv('days_7', 'streak', '七日之约', '累计打卡 7 天', 7, '天', function (c) { return c.days; }, 3, 0),
  achv('days_30', 'streak', '月满则盈', '累计打卡 30 天', 30, '天', function (c) { return c.days; }, 10, 20),
  achv('days_100', 'streak', '百日筑基', '累计打卡 100 天', 100, '天', function (c) { return c.days; }, 40, 80),
  achv('streak_7', 'streak', '周而复始', '历史最长连续打卡 7 天', 7, '天', function (c) { return c.streak.best; }, 6, 10),
  achv('streak_14', 'streak', '披星戴月', '历史最长连续打卡 14 天', 14, '天', function (c) { return c.streak.best; }, 15, 30),
  achv('streak_30', 'streak', '滴水穿石', '历史最长连续打卡 30 天', 30, '天', function (c) { return c.streak.best; }, 40, 80),
  achv('week_5', 'streak', '一周五练', '任意自然周打卡 5 天', 5, '天', function (c) { return c.maxWeekDays; }, 8, 10),

  achv('subj_3', 'content', '博采众长', '记录过 3 个不同科目', 3, '门', function (c) { return c.subjectCount; }, 4, 0),
  achv('subj_5', 'content', '五艺俱全', '记录过 5 个不同科目', 5, '门', function (c) { return c.subjectCount; }, 10, 5),
  achv('content_10', 'content', '笔耕不辍', '10 天记录了学习内容或备注', 10, '天', function (c) { return c.contentDays; }, 3, 0),
  achv('content_50', 'content', '著书立说', '50 天记录了学习内容或备注', 50, '天', function (c) { return c.contentDays; }, 12, 20),
  achv('pomo_500', 'content', '时光匠人', '累计完成 500 个番茄', 500, '个', function (c) { return c.totalPomo; }, 25, 50),

  achv('earn_500', 'points', '腰缠万贯', '累计赚取 500 积分', 500, '分', function (c) { return c.totalEarned; }, 10, 0),
  achv('redeem_1', 'points', '初次犒赏', '完成第一次兑换', 1, '次', function (c) { return c.redeemCount; }, 5, 0),
  achv('redeem_10', 'points', '劳逸结合', '累计兑换 10 次', 10, '次', function (c) { return c.redeemCount; }, 15, 0),
  achv('redeem_kinds', 'points', '品味多元', '兑换过 5 种不同奖励', 5, '种', function (c) { return c.redeemKinds; }, 12, 10),

  achv('lv_5', 'growth', '崭露头角', '达到 Lv.5', 5, '级', function (c) { return c.level.level; }, 6, 15),
  achv('lv_10', 'growth', '登堂入室', '达到 Lv.10', 10, '级', function (c) { return c.level.level; }, 18, 40),
  achv('lv_20', 'growth', '炉火纯青', '达到 Lv.20', 20, '级', function (c) { return c.level.level; }, 50, 100),
  achv('box_1', 'growth', '初开盲盒', '开启第一个学习盲盒', 1, '次', function (c) { return c.boxCount; }, 3, 0),
  achv('box_20', 'growth', '收藏家', '累计开启 20 个盲盒', 20, '次', function (c) { return c.boxCount; }, 15, 30),
  achv('badge_all', 'growth', '徽章满堂', '集齐 6 枚盲盒徽章', 6, '枚', function (c) { return c.badgeCount; }, 40, 80),
  achv('pass_1', 'growth', '月卡初体验', '第一次开通学习月卡', 1, '次', function (c) { return c.passBuyCount; }, 5, 0),

  achv('month_20', 'challenge', '月满勤耕', '任意自然月打卡 20 天', 20, '天', function (c) { return c.maxMonthDays; }, 20, 40),
  achv('perfect_day', 'challenge', '今日达标', '单日番茄达到每日目标', function (c) { return c.dailyGoal; }, '个', function (c) { return c.maxDayPomo; }, 8, 15),
  achv('box_legend', 'challenge', '传说之手', '开出一次传说盲盒', 1, '次', function (c) { return c.legendBoxCount; }, 25, 50),
  achv('coupon_use', 'challenge', '精打细算', '使用一张 8 折券', 1, '次', function (c) { return c.couponUsedCount; }, 6, 10),

  achv('secret_zero', 'secret', '千金散尽', '把可用积分恰好花到 0', 1, '次', function (c) { return (c.summary.balance === 0 && c.totalEarned > 0) ? 1 : 0; }, 15, 30, true),
  achv('secret_flow', 'secret', '心流合一', 'Lv.10 且历史最长连续 14 天', 1, '次', function (c) { return (c.level.level >= 10 && c.streak.best >= 14) ? 1 : 0; }, 30, 60, true),
  achv('secret_comeback', 'secret', '卷土重来', '断签 3 天后重新开始打卡', 1, '次', function (c) { return c.maxGapDays >= 4 ? 1 : 0; }, 20, 40, true)
];
function achvDef(id) {
  for (var i = 0; i < ACHV_DEFS.length; i++) if (ACHV_DEFS[i].id === id) return ACHV_DEFS[i];
  return null;
}

/* 奖励分两类：daily（日常，直接填分） / extra（额外，固定单价） */
function normKind(v) { return v === 'daily' ? 'daily' : 'extra'; }
function isDailyReward(rw) { return !!rw && rw.kind === 'daily'; }
function rewardById(id) {
  if (id == null) return null;
  for (var i = 0; i < state.rewards.length; i++) if (state.rewards[i].id === id) return state.rewards[i];
  return null;
}
function redeemKind(rd) {
  if (!rd) return 'extra';
  if (rd.kind === 'daily' || rd.kind === 'extra') return rd.kind;
  var rw = rewardById(rd.rewardId);
  if (rw) return isDailyReward(rw) ? 'daily' : 'extra';
  for (var i = 0; i < state.rewards.length; i++) {
    if (state.rewards[i].name === rd.name) return isDailyReward(state.rewards[i]) ? 'daily' : 'extra';
  }
  return 'extra';
}

function numOr(v, d) {
  var n = Number(v);
  return isFinite(n) ? n : d;
}
function normSettings(o) {
  o = o || {};
  return {
    pomodoroMin: clamp(Math.round(numOr(o.pomodoroMin, 30)), 5, 120),
    pointsPerPomodoro: clamp(numOr(o.pointsPerPomodoro, 1), 0.5, 20),
    dailyGoal: clamp(Math.round(numOr(o.dailyGoal, 12)), 1, 60),
    dailyCap: clamp(Math.round(numOr(o.dailyCap, 0)), 0, 999),
    streakBonus: clamp(Math.round(numOr(o.streakBonus, 0)), 0, 10),
    dailyBudget: clamp(Math.round(numOr(o.dailyBudget, 0)), 0, 9999),
    boxDay: clamp(Math.round(numOr(o.boxDay, 300)), 0, 1440),
    boxWeek: clamp(Math.round(numOr(o.boxWeek, 1800)), 0, 10080),
    boxMonth: clamp(Math.round(numOr(o.boxMonth, 7800)), 0, 44640)
  };
}
function shouldMigrate30() {
  var seen = false;
  try { seen = localStorage.getItem(SEEN30) === '1'; } catch (e) { seen = false; }
  if (seen) return false;
  var st = state.settings || {};
  return Number(st.pomodoroMin) === 25 && Number(st.pointsPerPomodoro) === 1 &&
    Number(st.dailyGoal) === 12 && !Number(st.dailyCap) && !Number(st.streakBonus);
}
function markSeen30() {
  try { localStorage.setItem(SEEN30, '1'); } catch (e) { /* 忽略 */ }
}

/* ================= 状态 ================= */
var state = {
  records: [],
  rewards: [],
  redeems: [],
  bonuses: [],
  settings: Object.assign({}, DEFAULT_SETTINGS),
  ui: {
    tab: 'dash',
    q: '',
    subject: 'all',
    from: '',
    to: '',
    sort: 'date-desc',
    page: 1,
    pageSize: 20,
    achvCat: 'all'
  },
  modal: null,
  mode: 'cloud'
};
