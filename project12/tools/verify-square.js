#!/usr/bin/env node
'use strict';

/**
 * 四象限任务簿 · 逻辑层无头校验
 *
 * 从 quadrant.html 中按标记提取纯逻辑段（/* @core:begin *\/ … /* @core:end *\/），
 * 在 Node 中求值并断言。零依赖，不需要浏览器。
 *
 *   node tools/verify-square.js            # 全量（含结构 / UI 语法）
 *   node tools/verify-square.js --core-only # 只跑逻辑层
 */

const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '..', 'quadrant.html');
const html = fs.readFileSync(FILE, 'utf8');
const CORE_ONLY = process.argv.indexOf('--core-only') >= 0;

let pass = 0;
let fail = 0;
const failures = [];
let group = '';

function section(name) {
  group = name;
  process.stdout.write('\n' + name + '\n');
}

function ok(cond, label, detail) {
  if (cond) {
    pass++;
    process.stdout.write('  \u2713 ' + label + '\n');
  } else {
    fail++;
    const line = (group ? group + ' / ' : '') + label + (detail ? ' \u2192 ' + detail : '');
    failures.push(line);
    process.stdout.write('  \u2717 ' + label + (detail ? ' \u2192 ' + detail : '') + '\n');
  }
}

function eq(actual, expected, label) {
  ok(Object.is(actual, expected), label, 'got ' + JSON.stringify(actual) + ', want ' + JSON.stringify(expected));
}

function same(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function count(hay, needle) {
  let n = 0;
  let i = hay.indexOf(needle);
  while (i >= 0) {
    n++;
    i = hay.indexOf(needle, i + needle.length);
  }
  return n;
}

/* ------------------------------------------------------------------ */
/* 0. 提取                                                             */
/* ------------------------------------------------------------------ */

const BEGIN = '/* @core:begin */';
const END = '/* @core:end */';
const b0 = html.indexOf(BEGIN);
const b1 = html.indexOf(END);

let Core = null;
let coreSrc = '';
let coreError = null;

if (b0 < 0 || b1 < 0 || b1 < b0) {
  coreError = '找不到 @core 标记';
} else {
  coreSrc = html.slice(b0 + BEGIN.length, b1);
  try {
    const factory = new Function('module', coreSrc + '\n;return module.exports;');
    const mod = { exports: {} };
    Core = factory(mod);
  } catch (e) {
    coreError = e.message;
  }
}

function task(over) {
  const base = {
    id: 'x',
    title: '任务',
    urgent: false,
    important: false,
    completed: false,
    createdAt: NOW,
    completedAt: null,
    updatedAt: NOW,
    order: Core ? Core.ORDER_GAP : 1024
  };
  return Object.assign(base, over || {});
}

/* 固定时间基准（本地时区，保证跨机器一致） */
const NOW = new Date(2026, 10, 6, 9, 54, 27).getTime();
const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/* ------------------------------------------------------------------ */
/* 1. 结构与语法                                                       */
/* ------------------------------------------------------------------ */

if (!CORE_ONLY) {
  section('1. 结构与语法');

  eq(count(html, '<script'), 3, '<script> 恰好 3 块（boot / core / ui）');
  eq(count(html, BEGIN), 1, '@core:begin 唯一');
  eq(count(html, END), 1, '@core:end 唯一');
  eq((html.match(/var APP_VER = '/g) || []).length, 1, 'APP_VER 只在 UI 块定义一次');

  const appVerMatch = html.match(/var APP_VER = '(\d+\.\d+\.\d+)'/);
  ok(!!appVerMatch, 'APP_VER 可解析', appVerMatch ? '' : '未找到定义');

  const uiStart = html.indexOf('<script id="ui">');
  const uiEnd = html.indexOf('</script>', uiStart);
  let uiSrc = '';
  if (uiStart >= 0 && uiEnd > uiStart) {
    uiSrc = html.slice(uiStart + '<script id="ui">'.length, uiEnd);
    let compiled = true;
    try {
      new Function(uiSrc);
    } catch (e) {
      compiled = false;
      ok(false, 'UI 块语法可编译', e.message);
    }
    if (compiled) ok(true, 'UI 块语法可编译');
    ok(uiSrc.indexOf('"use strict"') >= 0 || uiSrc.indexOf("'use strict'") >= 0, 'UI 块处于严格模式');
    ok(!/innerHTML\s*=/.test(uiSrc), 'UI 块不使用 innerHTML 赋值');
    ok(!/onclick\s*=/.test(uiSrc), 'UI 块不写内联 onclick');
  } else {
    ok(false, 'UI 块存在');
  }
}

/* ------------------------------------------------------------------ */
/* 2. 逻辑层纯净性                                                     */
/* ------------------------------------------------------------------ */

section('2. 逻辑层纯净性');

ok(!coreError, 'core 可求值', coreError || '');
if (!Core) {
  process.stdout.write('\n通过 ' + pass + ' / 失败 ' + fail + '\n');
  process.exit(1);
}

ok(!/document\s*\./.test(coreSrc), 'core 不访问 document');
ok(!/localStorage/.test(coreSrc), 'core 不访问 localStorage');
ok(!/sessionStorage/.test(coreSrc), 'core 不访问 sessionStorage');
ok(!/indexedDB/.test(coreSrc), 'core 不访问 indexedDB');
ok(!/window\s*\./.test(coreSrc), 'core 不访问 window');

const API = [
  'SCHEMA_VERSION', 'STORAGE_KEY', 'LEGACY_KEY', 'BACKUP_KEY', 'VIEW_KEY', 'THEME_KEY',
  'ORDER_GAP', 'TITLE_MAX', 'QUAD_IDS', 'QUAD_META',
  'uid', 'makeId', 'clampTitle', 'quadrantOf', 'quadOfFlags', 'coordText', 'cloneTask',
  'byOrder', 'sortList', 'sortDone', 'tokenize', 'matchTokens', 'derive',
  'relTime', 'clock', 'doneLabel', 'parseDateLoose', 'normalizeTask', 'finalize',
  'migrateLegacy', 'parseEnvelope', 'parseImport', 'serialize', 'mergeById', 'findById',
  'add', 'updateTitle', 'setDone', 'remove', 'removeCompleted', 'move', 'reorder'
];
for (const name of API) {
  ok(Core[name] !== undefined, '导出 ' + name);
}

eq(Core.SCHEMA_VERSION, 2, 'SCHEMA_VERSION = 2');
eq(Core.ORDER_GAP, 1024, 'ORDER_GAP = 1024');
eq(Core.TITLE_MAX, 120, 'TITLE_MAX = 120');
eq(Core.QUAD_IDS.length, 4, 'QUAD_IDS 有 4 项');
eq(Core.STORAGE_KEY, 'quad.tasks.v2', '新存储键');
eq(Core.LEGACY_KEY, 'four_quadrant_tasks_v2', '旧存储键保留');

/* ------------------------------------------------------------------ */
/* 3. 象限判定                                                         */
/* ------------------------------------------------------------------ */

section('3. 象限判定');

eq(Core.quadrantOf(task({ urgent: true, important: true })), 'q1', '重要+紧急 → q1');
eq(Core.quadrantOf(task({ urgent: false, important: true })), 'q2', '重要+不紧急 → q2');
eq(Core.quadrantOf(task({ urgent: true, important: false })), 'q3', '不重要+紧急 → q3');
eq(Core.quadrantOf(task({ urgent: false, important: false })), 'q4', '不重要+不紧急 → q4');
eq(Core.quadrantOf(task({ urgent: true, important: true, completed: true })), 'q1', '已完成的象限归属不变');
eq(Core.quadrantOf({}), 'q4', '缺字段按 falsy 处理');
eq(Core.quadrantOf(null), 'q4', 'null 安全');
eq(Core.quadOfFlags(true, true), 'q1', 'quadOfFlags(1,1)');
eq(Core.quadOfFlags(false, true), 'q2', 'quadOfFlags(0,1)');
eq(Core.quadOfFlags(true, false), 'q3', 'quadOfFlags(1,0)');
eq(Core.quadOfFlags(false, false), 'q4', 'quadOfFlags(0,0)');
ok(Core.QUAD_META.q1.urgent && Core.QUAD_META.q1.important, 'Q1 元数据：紧急+重要');
ok(!Core.QUAD_META.q2.urgent && Core.QUAD_META.q2.important, 'Q2 元数据：不紧急+重要');
ok(Core.QUAD_META.q3.urgent && !Core.QUAD_META.q3.important, 'Q3 元数据：紧急+不重要');
ok(!Core.QUAD_META.q4.urgent && !Core.QUAD_META.q4.important, 'Q4 元数据：不紧急+不重要');
eq(Core.coordText({ urgent: true, important: false }), '重要性 低 · 紧急性 高', '坐标文案');

/* ------------------------------------------------------------------ */
/* 4. 标题归一化                                                       */
/* ------------------------------------------------------------------ */

section('4. 标题归一化');

eq(Core.clampTitle('  写  周报  '), '写 周报', '折叠空白并 trim');
eq(Core.clampTitle(''), '', '空串 → 空');
eq(Core.clampTitle('   '), '', '纯空白 → 空');
eq(Core.clampTitle(null), '', 'null → 空');
eq(Core.clampTitle(123), '', '非字符串 → 空');
eq(Array.from(Core.clampTitle('字'.repeat(200))).length, 120, '超长截断到 120');
eq(Array.from(Core.clampTitle('😀'.repeat(200))).length, 120, 'emoji 按字符截断不劈半');

/* ------------------------------------------------------------------ */
/* 5. 排序                                                             */
/* ------------------------------------------------------------------ */

section('5. 排序');

const s1 = task({ id: 'a', title: '阿尔法', order: 1024, createdAt: NOW - 3 * DAY });
const s2 = task({ id: 'b', title: '贝塔', order: 2048, createdAt: NOW - 2 * DAY });
const s3 = task({ id: 'c', title: '伽马', order: 3072, createdAt: NOW - 1 * DAY });
const shuffledInput = [s3, s1, s2];

eq(Core.sortList(shuffledInput, 'manual').map(t => t.id).join(''), 'abc', '手动排序按 order 升序');
eq(Core.sortList([s1, s2, s3], 'recent').map(t => t.id).join(''), 'cba', '最新排序按 createdAt 降序');
eq(shuffledInput.map(t => t.id).join(''), 'cab', 'sortList 不修改入参');

const tieA = task({ id: 'a', order: 1024, createdAt: NOW - DAY });
const tieB = task({ id: 'b', order: 1024, createdAt: NOW });
eq(Core.sortList([tieA, tieB], 'manual').map(t => t.id).join(''), 'ba', 'order 相同按 createdAt 降序');

const zh1 = task({ id: '1', title: '第2章 复盘', order: 1 });
const zh2 = task({ id: '2', title: '第10章 复盘', order: 2 });
eq(Core.sortList([zh2, zh1], 'title').map(t => t.id).join(''), '12', '标题排序数字按数值（第2章 < 第10章）');

const en1 = task({ id: '1', title: 'apple', order: 1 });
const en2 = task({ id: '2', title: 'Banana', order: 2 });
eq(Core.sortList([en2, en1], 'title').map(t => t.id).join(''), '12', '标题排序不区分大小写');

const c1 = task({ id: 'a', title: '甲', order: 1, createdAt: NOW });
const c2 = task({ id: 'b', title: '乙', order: 2, createdAt: NOW });
let stable = true;
const baseSig = Core.sortList([c1, c2], 'manual').map(t => t.id).join('');
for (let seed = 0; seed < 200; seed++) {
  const rnd = lcg(seed + 1);
  const arr = [c1, c2].slice();
  if (rnd() > 0.5) arr.reverse();
  const sig = Core.sortList(arr, 'manual').map(t => t.id).join('');
  if (sig !== baseSig) stable = false;
}
ok(stable, '200 次打乱排序结果稳定');

const d1 = task({ id: 'a', completed: true, completedAt: NOW - 2 * HOUR });
const d2 = task({ id: 'b', completed: true, completedAt: NOW - 1 * HOUR });
eq(Core.sortDone([d1, d2]).map(t => t.id).join(''), 'ba', '完成历史按 completedAt 降序');

function lcg(seed) {
  let s = seed >>> 0;
  return function () {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/* ------------------------------------------------------------------ */
/* 6. 派生与统计                                                       */
/* ------------------------------------------------------------------ */

section('6. 派生与统计');

const empty = Core.derive([], { sort: 'manual', filter: 'all' }, NOW);
eq(empty.stats.rate, 0, '空集完成率为 0');
ok(!Number.isNaN(empty.stats.rate), '空集完成率不是 NaN');
eq(empty.stats.total, 0, '空集 total = 0');
eq(empty.counts.all, 0, '空集 counts.all = 0');
eq(empty.done.length, 0, '空集历史为空');

const dset = [
  task({ id: 'a', title: '写方案', urgent: true, important: true, order: 1024 }),
  task({ id: 'b', title: '读书', urgent: false, important: true, order: 2048 }),
  task({ id: 'c', title: '回邮件', urgent: true, important: false, order: 3072 }),
  task({ id: 'd', title: '刷视频', urgent: false, important: false, order: 4096 }),
  task({ id: 'e', title: '交房租', urgent: true, important: true, completed: true, completedAt: NOW - HOUR, order: 5120 })
];

const dv = Core.derive(dset, { sort: 'manual', filter: 'all' }, NOW);
eq(dv.counts.all, 4, 'counts.all 只算进行中');
eq(dv.counts.done, 1, 'counts.done 统计已完成');
eq(dv.stats.total, 5, 'total 含已完成');
eq(dv.stats.active, 4, 'active 不含已完成');
eq(dv.stats.done, 1, 'done 计数');
eq(dv.stats.rate, 20, '完成率 1/5 = 20');
eq(dv.stats.byQuad.q1 + dv.stats.byQuad.q2 + dv.stats.byQuad.q3 + dv.stats.byQuad.q4, dv.stats.active, 'byQuad 求和 = active');
eq(dv.visible.q1.length, 1, 'q1 可见 1 项');
ok(dv.visible.q1.every(t => !t.completed), '已完成不进象限');
eq(dv.done[0].id, 'e', '历史含已完成项');

const q2only = Core.derive(dset, { sort: 'manual', filter: 'q2' }, NOW);
eq(q2only.visible.q1.length, 0, '筛选 q2 时 q1 隐藏');
eq(q2only.visible.q2.length, 1, '筛选 q2 时 q2 保留');
eq(q2only.counts.q2, 1, '筛选不影响计数芯片');

const doneOnly = Core.derive(dset, { sort: 'manual', filter: 'done' }, NOW);
eq(doneOnly.visible.q1.length + doneOnly.visible.q2.length + doneOnly.visible.q3.length + doneOnly.visible.q4.length, 0, '筛选「已完成」时象限清空');
eq(doneOnly.done.length, 1, '筛选「已完成」时历史仍在');

const searched = Core.derive(dset, { sort: 'manual', filter: 'all', query: '方案' }, NOW);
eq(searched.counts.all, 1, '搜索命中 1 项');
eq(searched.visible.q1.length, 1, '搜索后 q1 只剩命中项');

const multi = Core.derive(dset, { sort: 'manual', filter: 'all', query: '写  方案' }, NOW);
eq(multi.counts.all, 1, '多关键词 AND 命中（全角/连续空格）');

const nfkc = Core.derive(dset, { sort: 'manual', filter: 'all', query: 'Ｗ' }, NOW);
eq(nfkc.counts.all, 0, '全角 Ｗ 归一化后不误命中');

const lower = Core.derive([task({ id: 'z', title: 'Write Report', order: 1 })], { sort: 'manual', filter: 'all', query: 'report' }, NOW);
eq(lower.counts.all, 1, '搜索不区分大小写');

const noHit = Core.derive(dset, { sort: 'manual', filter: 'all', query: 'zzz' }, NOW);
eq(noHit.counts.all, 0, '无命中 counts 为 0');
eq(noHit.stats.total, 5, '搜索不影响 stats');

/* ------------------------------------------------------------------ */
/* 7. 相对时间                                                         */
/* ------------------------------------------------------------------ */

section('7. 相对时间');

eq(Core.relTime(NOW, NOW), '刚刚', '0 秒 → 刚刚');
eq(Core.relTime(NOW - 59 * 1000, NOW), '刚刚', '59 秒 → 刚刚');
eq(Core.relTime(NOW - 60 * 1000, NOW), '1 分钟前', '60 秒 → 1 分钟前');
eq(Core.relTime(NOW - 59 * MIN, NOW), '59 分钟前', '59 分钟');
eq(Core.relTime(NOW - 2 * HOUR, NOW), '2 小时前', '2 小时');
eq(Core.relTime(NOW - DAY, NOW), '昨天', '昨天');
eq(Core.relTime(NOW - 2 * DAY, NOW), '前天', '前天');
eq(Core.relTime(NOW - 5 * DAY, NOW), '5 天前', '5 天前');
eq(Core.relTime(new Date(2026, 5, 1, 12, 0, 0).getTime(), NOW), '6 月 1 日', '同年更早 → 月日');
eq(Core.relTime(new Date(2024, 1, 3, 12, 0, 0).getTime(), NOW), '2024 年 2 月 3 日', '跨年 → 年月日');
eq(Core.relTime(NOW + HOUR, NOW), '刚刚', '未来时间 → 刚刚');
eq(Core.relTime(null, NOW), '', 'null → 空串');
eq(Core.clock(new Date(2026, 10, 6, 8, 5, 0).getTime()), '08:05', 'clock 补零');
eq(Core.doneLabel(NOW - HOUR, NOW), '今天 08:54', '完成于今天');
eq(Core.doneLabel(NOW - DAY, NOW), '昨天 09:54', '完成于昨天');
eq(Core.doneLabel(null, NOW), '完成时间未知', '缺失完成时间');

/* ------------------------------------------------------------------ */
/* 8. 时间解析与迁移                                                   */
/* ------------------------------------------------------------------ */

section('8. 时间解析与迁移');

const p1 = Core.parseDateLoose('2026/11/6 09:54:27');
eq(p1, new Date(2026, 10, 6, 9, 54, 27).getTime(), '解析 2026/11/6 09:54:27');
eq(Core.parseDateLoose('2026/11/6 上午9:54:27'), new Date(2026, 10, 6, 9, 54, 27).getTime(), '解析「上午」格式');
eq(Core.parseDateLoose('2026/11/6 下午2:05:00'), new Date(2026, 10, 6, 14, 5, 0).getTime(), '解析「下午」格式');
eq(Core.parseDateLoose('2026-11-06 09:54'), new Date(2026, 10, 6, 9, 54, 0).getTime(), '解析 2026-11-06 09:54');
eq(Core.parseDateLoose('2026-11-06'), new Date(2026, 10, 6, 0, 0, 0).getTime(), '解析纯日期');
eq(Core.parseDateLoose(NOW), NOW, '数字时间戳原样返回');
eq(Core.parseDateLoose(null), null, 'null → null');
eq(Core.parseDateLoose(''), null, '空串 → null');
eq(Core.parseDateLoose('Invalid Date'), null, '非法字符串 → null');
eq(Core.parseDateLoose('2026/13/45 09:54'), null, '越界日期 → null');

const legacyRaw = [
  { id: 'L1', title: '旧任务一', urgent: true, important: true, completed: false, createdAt: '2026/11/5 09:00:00' },
  { id: 'L2', title: '旧任务二', urgent: false, important: true, completed: true, createdAt: '2026/11/4 10:00:00', completedAt: '2026/11/5 18:30:00' },
  { id: 'L3', title: '旧任务三', urgent: true, important: false, completed: false, createdAt: '不是日期' },
  { id: 'L4', title: '', urgent: false, important: false, completed: false, createdAt: '2026/11/3 10:00:00' },
  { id: 'L2', title: '重复 id 的任务', urgent: false, important: false, completed: false, createdAt: '2026/11/2 10:00:00' },
  { title: '没有 id 的任务', urgent: false, important: false, completed: false, createdAt: '2026/11/1 10:00:00' }
];

const migrated = Core.migrateLegacy(legacyRaw, NOW);
eq(migrated.length, 5, '迁移丢弃空标题，保留 5 条');
ok(migrated.every(t => typeof t.id === 'string' && t.id), '迁移后每条都有 id');
eq(new Set(migrated.map(t => t.id)).size, migrated.length, '迁移后 id 唯一');
ok(migrated.every(t => Number.isFinite(t.createdAt)), '迁移后 createdAt 全是数字');
ok(migrated.every(t => Number.isFinite(t.order)), '迁移后 order 全是数字');
ok(migrated.every(t => t.v === 2), '迁移后版本号 = 2');

const m1 = migrated.filter(t => t.title === '旧任务一')[0];
eq(m1.urgent, true, '迁移保留紧急标记');
eq(m1.important, true, '迁移保留重要标记');
eq(m1.createdAt, new Date(2026, 10, 5, 9, 0, 0).getTime(), '迁移解析旧时间字符串');

const m2 = migrated.filter(t => t.title === '旧任务二')[0];
eq(m2.completed, true, '迁移保留完成状态');
eq(m2.completedAt, new Date(2026, 10, 5, 18, 30, 0).getTime(), '迁移解析 completedAt');

const l3 = migrated.filter(t => t.title === '旧任务三')[0];
eq(l3.createdAt, NOW, '非法时间回落为 now');

eq(Math.min.apply(null, migrated.map(t => t.order)), 1024, '最小 order = 1024');
const byOrderList = Core.sortList(migrated, 'manual');
eq(
  byOrderList.map(t => t.title).join('|'),
  '旧任务三|旧任务一|旧任务二|重复 id 的任务|没有 id 的任务',
  '迁移后按新建时间倒序编号（非法时间视为最新）'
);
const orders = byOrderList.map(t => t.order);
ok(orders.every((o, i) => i === 0 || o > orders[i - 1]), '迁移后 order 严格递增');
ok(same(Core.migrateLegacy(migrated, NOW), migrated), '迁移幂等（再迁移结果不变）');
ok(same(Core.migrateLegacy(JSON.stringify(legacyRaw), NOW), migrated), 'JSON 字符串与数组迁移一致');

const noDone = Core.migrateLegacy([{ title: '无完成时间', completed: true, createdAt: '2026/11/5 09:00:00' }], NOW);
eq(noDone[0].completedAt, noDone[0].createdAt, '完成但缺时间 → 回落 createdAt');

eq(Core.migrateLegacy('not json', NOW).length, 0, '非法 JSON → 空数组');
eq(Core.migrateLegacy(null, NOW).length, 0, 'null → 空数组');
eq(Core.migrateLegacy({ tasks: [{ title: '信封内', createdAt: NOW }] }, NOW).length, 1, '接受信封对象');

const proto = Core.migrateLegacy(JSON.parse('[{"__proto__":{"polluted":true},"title":"注入","createdAt":1234567890123}]'), NOW);
eq({}.polluted, undefined, '原型未被污染');
eq(proto.length, 1, '__proto__ 键不影响任务解析');

eq(Array.from(Core.migrateLegacy([{ title: 'x'.repeat(200), createdAt: NOW }], NOW)[0].title).length, 120, '导入标题截断 120');

const env = Core.parseEnvelope('{"app":"quad","schemaVersion":2,"tasks":[{"title":"信封任务","createdAt":1234567890123}]}', NOW);
ok(env.ok, 'parseEnvelope 接受信封');
eq(env.kind, 'envelope', 'kind = envelope');
eq(env.tasks.length, 1, '信封内任务被解析');

const envBad = Core.parseEnvelope('{"foo":1}', NOW);
ok(!envBad.ok, '结构非法 → ok=false');
eq(Core.parseEnvelope('', NOW).kind, 'empty', '空字符串 kind = empty');

/* ------------------------------------------------------------------ */
/* 9. 导入                                                             */
/* ------------------------------------------------------------------ */

section('9. 导入');

const goodImport = Core.parseImport(JSON.stringify({ app: 'quad', schemaVersion: 2, tasks: [
  { id: 'i1', title: '导入一', urgent: true, important: true, createdAt: '2026/11/5 09:00:00' },
  { id: 'i2', title: '', createdAt: '2026/11/5 09:00:00' }
] }), NOW);
ok(goodImport.ok, '合法备份可导入');
eq(goodImport.tasks.length, 1, '无效条目被丢弃');
eq(goodImport.dropped, 1, 'dropped 计数正确');

ok(!Core.parseImport('', NOW).ok, '空文件被拒');
ok(!Core.parseImport('{', NOW).ok, '破损 JSON 被拒');
ok(!Core.parseImport('{"tasks":[]}', NOW).ok, '没有任务被拒');
eq(Core.parseImport('{"tasks":[]}', NOW).error, '没有可导入的任务', '空任务给出明确错误');
ok(!Core.parseImport('x'.repeat(5 * 1024 * 1024), NOW).ok, '超过 4MB 被拒');

const base = [task({ id: 'a', title: '原任务', updatedAt: NOW - HOUR })];
const incoming = [
  task({ id: 'a', title: '新版本', updatedAt: NOW }),
  task({ id: 'b', title: '新增任务', updatedAt: NOW })
];
const merged = Core.mergeById(base, incoming);
eq(merged.tasks.length, 2, '合并后 2 条');
eq(merged.added, 1, '合并新增 1 条');
eq(merged.updated, 1, '合并更新 1 条');
eq(merged.tasks.filter(t => t.id === 'a')[0].title, '新版本', '同 id 取 updatedAt 较新者');

const stale = Core.mergeById([task({ id: 'a', title: '较新', updatedAt: NOW })], [task({ id: 'a', title: '较旧', updatedAt: NOW - HOUR })]);
eq(stale.tasks[0].title, '较新', '旧数据不覆盖新数据');

/* ------------------------------------------------------------------ */
/* 10. 增删改                                                          */
/* ------------------------------------------------------------------ */

section('10. 增删改');

const added = Core.add([], { title: '第一条', quad: 'q2' }, NOW, 0.5);
eq(added.tasks.length, 1, '新增返回 1 条');
eq(added.task.important, true, 'quad=q2 → important');
eq(added.task.urgent, false, 'quad=q2 → not urgent');
eq(added.task.order, 1024, '空象限首条 order = 1024');

const added2 = Core.add(added.tasks, { title: '插到顶部', quad: 'q2' }, NOW + 1000, 0.25);
eq(added2.tasks.length, 2, '再次新增 2 条');
ok(added2.task.order < added.task.order, '新任务排在顶部（order 更小）');
eq(Core.quadrantOf(added2.task), 'q2', '新任务落在 q2');

const emptyTitle = Core.add([], { title: '   ', quad: 'q1' }, NOW, 0.1);
eq(emptyTitle.tasks.length, 0, '空标题不入库');

const renamed = Core.updateTitle([task({ id: 'a', title: '旧' })], 'a', '  新标题  ', NOW);
eq(renamed[0].title, '新标题', '重命名并归一化');
eq(renamed[0].updatedAt, NOW, '重命名刷新 updatedAt');
eq(Core.updateTitle([task({ id: 'a', title: '旧' })], 'a', '  ', NOW)[0].title, '旧', '空标题不覆盖');

const done1 = Core.setDone([task({ id: 'a' })], 'a', true, NOW);
eq(done1[0].completed, true, '标记完成');
eq(done1[0].completedAt, NOW, '记录完成时间');
const undone = Core.setDone(done1, 'a', false, NOW + 1000);
eq(undone[0].completed, false, '取消完成');
eq(undone[0].completedAt, null, '清空完成时间');

eq(Core.remove([task({ id: 'a' }), task({ id: 'b' })], 'a').length, 1, '删除 1 条');
const cleared = Core.removeCompleted([task({ id: 'a', completed: true }), task({ id: 'b' })]);
eq(cleared.tasks.length, 1, '清空已完成后剩 1 条');
eq(cleared.removed.length, 1, '返回被清除的条目');

/* ------------------------------------------------------------------ */
/* 11. 移动与重排                                                      */
/* ------------------------------------------------------------------ */

section('11. 移动与重排');

const mv0 = [
  task({ id: 'a', title: 'A', urgent: true, important: true, order: 1024 }),
  task({ id: 'b', title: 'B', urgent: false, important: true, order: 2048 }),
  task({ id: 'c', title: 'C', urgent: false, important: true, order: 3072 })
];

const mv1 = Core.move(mv0, 'a', 'q2', null, NOW);
eq(mv1.changed, true, '跨象限移动生效');
const mvA = Core.findById(mv1.tasks, 'a');
eq(mvA.important, true, '移入 q2 后 important = true');
eq(mvA.urgent, false, '移入 q2 后 urgent = false');
eq(Core.quadrantOf(mvA), 'q2', '停留象限正确');

const mv2 = Core.move(mv0, 'a', 'q1', null, NOW);
eq(mv2.changed, false, '移到自己所在象限末尾 → 无变化');

const mv3 = Core.move(mv0, 'c', 'q2', 'b', NOW);
const q2ids = Core.derive(mv3.tasks, { sort: 'manual', filter: 'q2' }, NOW).visible.q2.map(t => t.id);
eq(q2ids.join(''), 'cb', '插到 b 之前');
ok(Core.findById(mv3.tasks, 'c').order < Core.findById(mv3.tasks, 'b').order, '插队后 order 更小');

const toEmpty = Core.move(mv0, 'b', 'q4', null, NOW);
eq(Core.quadrantOf(Core.findById(toEmpty.tasks, 'b')), 'q4', '移入空象限');
eq(Core.findById(toEmpty.tasks, 'b').order, 1024, '空象限 order = 1024');

const gapBase = [
  task({ id: 'a', order: 1024 }),
  task({ id: 'b', order: 1025 }),
  task({ id: 'c', order: 2048 })
];
const gapMove = Core.move(gapBase, 'c', 'q4', 'b', NOW);
eq(gapMove.renumbered, true, '间隙不足触发重编号');
const afterRenumber = Core.sortList(gapMove.tasks.filter(t => Core.quadrantOf(t) === 'q4'), 'manual').map(t => t.id);
eq(afterRenumber.join(''), 'acb', '重编号后把 c 插到 b 之前');
const q4orders = Core.sortList(gapMove.tasks.filter(t => Core.quadrantOf(t) === 'q4'), 'manual').map(t => t.order);
ok(q4orders.every((o, i) => i === 0 || o > q4orders[i - 1]), '重编号后 order 递增');

const ro0 = [
  task({ id: 'a', title: 'A', order: 1024 }),
  task({ id: 'b', title: 'B', order: 2048 }),
  task({ id: 'c', title: 'C', order: 3072 })
];
const ro1 = Core.reorder(ro0, 'b', -1, NOW);
eq(ro1.changed, true, '上移生效');
eq(Core.sortList(ro1.tasks, 'manual').map(t => t.id).join(''), 'bac', '上移后顺序 b,a,c');
eq(Core.reorder(ro0, 'a', -1, NOW).changed, false, '首项上移无操作');
eq(Core.reorder(ro0, 'c', 1, NOW).changed, false, '末项下移无操作');
const ro4 = Core.reorder(ro0, 'a', 1, NOW);
eq(Core.sortList(ro4.tasks, 'manual').map(t => t.id).join(''), 'bac', '下移后顺序 b,a,c');
eq(mv0.map(t => t.id).join(''), 'abc', 'move/reorder 不修改入参');

/* ------------------------------------------------------------------ */
/* 12. 不变量（固定种子 500 步）                                        */
/* ------------------------------------------------------------------ */

section('12. 随机操作不变量');

let tasks = [];
const rnd = lcg(20261106);
const QUADS = Core.QUAD_IDS;

for (let step = 0; step < 500; step++) {
  const r = rnd();
  if (r < 0.4) {
    const q = QUADS[Math.floor(rnd() * 4) % 4];
    tasks = Core.add(tasks, { title: '任务' + step, quad: q }, NOW + step * 1000, rnd()).tasks;
  } else if (r < 0.55 && tasks.length) {
    const t = tasks[Math.floor(rnd() * tasks.length) % tasks.length];
    tasks = Core.setDone(tasks, t.id, !t.completed, NOW + step * 1000);
  } else if (r < 0.75 && tasks.length) {
    const t = tasks[Math.floor(rnd() * tasks.length) % tasks.length];
    const q = QUADS[Math.floor(rnd() * 4) % 4];
    tasks = Core.move(tasks, t.id, q, null, NOW + step * 1000).tasks;
  } else if (r < 0.85 && tasks.length) {
    const t = tasks[Math.floor(rnd() * tasks.length) % tasks.length];
    tasks = Core.updateTitle(tasks, t.id, '改名' + step, NOW + step * 1000);
  } else if (r < 0.95 && tasks.length) {
    const t = tasks[Math.floor(rnd() * tasks.length) % tasks.length];
    tasks = Core.remove(tasks, t.id);
  } else if (tasks.length) {
    const t = tasks[Math.floor(rnd() * tasks.length) % tasks.length];
    tasks = Core.reorder(tasks, t.id, rnd() > 0.5 ? 1 : -1, NOW + step * 1000).tasks;
  }
}

ok(tasks.length > 0, '随机操作后仍有任务');
eq(new Set(tasks.map(t => t.id)).size, tasks.length, 'id 全唯一');
ok(tasks.every(t => Number.isFinite(t.order)), 'order 全是有限数');
ok(tasks.every(t => t.completed === (t.completedAt !== null)), 'completed 与 completedAt 同步');
ok(tasks.every(t => !t.completed || t.completedAt >= t.createdAt), 'completedAt 不早于 createdAt');
ok(tasks.every(t => Core.QUAD_IDS.indexOf(Core.quadrantOf(t)) >= 0), '每条都归属合法象限');

const frozen = Core.derive(tasks, { sort: 'manual', filter: 'all' }, NOW);
eq(
  frozen.stats.byQuad.q1 + frozen.stats.byQuad.q2 + frozen.stats.byQuad.q3 + frozen.stats.byQuad.q4,
  frozen.stats.active,
  '随机数据下 byQuad 求和仍等于 active'
);

/* ------------------------------------------------------------------ */

process.stdout.write('\n' + (fail === 0 ? '全部通过' : '存在失败') + '：通过 ' + pass + ' / 失败 ' + fail + '\n');
if (fail) {
  process.stdout.write('\n失败明细：\n');
  for (const f of failures) process.stdout.write('  - ' + f + '\n');
  process.exit(1);
}
