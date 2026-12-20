'use strict';

/* ================= 成长系统：周期 / 等级 / 任务 / 月卡 / 盲盒 ================= */
function weekKeyOf(iso) {
  var n = dnum(iso);
  var wd = new Date(n * 86400000).getUTCDay();
  return fromDnum(n - ((wd + 6) % 7));
}
function periodKey(period, iso) {
  iso = iso || todayISO();
  if (period === 'day') return iso;
  if (period === 'week') return weekKeyOf(iso);
  return iso.slice(0, 7);
}
function prevMonthKey(key) {
  var y = Number(key.slice(0, 4)), m = Number(key.slice(5, 7));
  m -= 1;
  if (m === 0) { m = 12; y -= 1; }
  return y + '-' + (m < 10 ? '0' : '') + m;
}

var boxMinCache = null, boxMinRev = -1;
function boxMinMap() {
  if (boxMinCache && boxMinRev === dataRev) return boxMinCache;
  var acc = { day: {}, week: {}, month: {} };
  state.records.forEach(function (r) {
    var m = Math.max(0, Math.min(1440, Math.round(Number(r.minutes) || 0)));
    if (!m) return;
    acc.day[r.date] = (acc.day[r.date] || 0) + m;
    var kw = weekKeyOf(r.date);
    acc.week[kw] = (acc.week[kw] || 0) + m;
    var km = r.date.slice(0, 7);
    acc.month[km] = (acc.month[km] || 0) + m;
  });
  boxMinCache = acc; boxMinRev = dataRev;
  return acc;
}
function boxMinutes(period, key) { return boxMinMap()[period][key] || 0; }

function boxThreshold(period) {
  var s = state.settings || {};
  var v = period === 'day' ? s.boxDay : period === 'week' ? s.boxWeek : s.boxMonth;
  v = Math.round(Number(v));
  return isFinite(v) && v > 0 ? v : 0;
}
function bonusOf(kind, ref) {
  for (var i = 0; i < state.bonuses.length; i++) {
    if (state.bonuses[i].kind === kind && state.bonuses[i].ref === ref) return state.bonuses[i];
  }
  return null;
}
function boxOf(period, key) { return bonusOf('box', period + ':' + key); }

function monthCarryOpen() {
  var t = todayISO();
  return dnum(t) - dnum(t.slice(0, 7) + '-01') < BOX_MONTH_CARRY_DAYS;
}
function boxCarry(period) {
  if (period === 'week') return { period: 'week', key: addDays(periodKey('week'), -7) };
  if (period === 'month' && monthCarryOpen()) return { period: 'month', key: prevMonthKey(periodKey('month')) };
  return null;
}
function boxState(period, keyOverride, offset) {
  var key = keyOverride || periodKey(period);
  var th = boxThreshold(period);
  var mins = boxMinutes(period, key);
  var row = boxOf(period, key);
  var ready = th > 0 && !row && mins >= th;
  return {
    period: period, key: key, offset: offset || 0,
    threshold: th, minutes: mins, row: row,
    disabled: th <= 0, opened: !!row, ready: ready,
    pct: th > 0 ? Math.min(100, Math.round(mins / th * 100)) : 0,
    gap: Math.max(0, th - mins)
  };
}
function boxStates() { return ['day', 'week', 'month'].map(function (p) { return boxState(p); }); }
function boxCarryStates() {
  var out = [];
  ['week', 'month'].forEach(function (p) {
    var c = boxCarry(p);
    if (!c) return;
    var st = boxState(p, c.key, 1);
    if (!st.opened && st.minutes > 0) out.push(st);
  });
  return out;
}
function boxReadyCount() { return boxStates().filter(function (x) { return x.ready; }).length; }

/* ---------- 等级 ---------- */
function levelNeed(n) { return Math.round(LEVEL_BASE * Math.pow(n, LEVEL_EXP) / 10) * 10; }
function levelInfo() {
  var xp = 0;
  state.records.forEach(function (r) { xp += Math.max(0, Math.round(Number(r.minutes) || 0)); });
  state.bonuses.forEach(function (b) { xp += Number(b.xp) || 0; });
  var level = 1, prev = 0, need = levelNeed(1);
  while (xp >= prev + need && level < 9999) {
    prev += need;
    level += 1;
    need = levelNeed(level);
  }
  return { xp: xp, level: level, prev: prev, need: need, next: prev + need,
    pct: need > 0 ? Math.min(100, (xp - prev) / need * 100) : 0 };
}
function levelReward(n) { return Math.min(10, 2 + Math.floor((n - 1) / 5)); }
function levelClaimable() {
  var lv = levelInfo().level, out = [];
  for (var n = 2; n <= lv; n++) if (!bonusOf('level', String(n))) out.push(n);
  return out;
}

/* ---------- 每日任务 ---------- */
function questState() {
  var t = todayISO();
  var mins = boxMinutes('day', t);
  var pomo = 0, hasContent = false;
  state.records.forEach(function (r) {
    if (r.date !== t) return;
    pomo += Math.max(0, Math.round((Number(r.minutes) || 0) / (state.settings.pomodoroMin || 30)));
    if ((Array.isArray(r.items) && r.items.length) || String(r.note || '').trim()) hasContent = true;
  });
  var done = { t1: mins >= 60, t2: pomo >= 4, t3: hasContent };
  var claimed = {};
  QUEST_TASKS.forEach(function (tk) { claimed[tk.id] = !!bonusOf('quest', t + ':' + tk.id); });
  var allDone = done.t1 && done.t2 && done.t3;
  var allClaimed = !!bonusOf('quest', t + ':all');
  var taskClaimable = QUEST_TASKS.some(function (tk) { return done[tk.id] && !claimed[tk.id]; });
  return {
    date: t, minutes: mins, pomo: pomo, done: done, claimed: claimed,
    allDone: allDone, allClaimed: allClaimed,
    claimable: taskClaimable || (allDone && !allClaimed)
  };
}

/* ---------- 月卡 ---------- */
function passInfo() {
  var latest = null;
  state.bonuses.forEach(function (b) {
    if (b.kind !== 'pass_buy') return;
    var u = String(b.meta && b.meta.until || '');
    if (!latest || u > String(latest.meta && latest.meta.until || '')) latest = b;
  });
  var until = latest ? String(latest.meta && latest.meta.until || '') : '';
  var t = todayISO();
  var active = !!until && dnum(t) <= dnum(until);
  var claimed = !!bonusOf('pass', t);
  var mins = boxMinutes('day', t);
  return {
    active: active, until: until,
    daysLeft: active ? dnum(until) - dnum(t) + 1 : 0,
    claimed: claimed, minutes: mins,
    canClaim: active && !claimed && mins >= PASS_MIN_MINUTES
  };
}

/* ---------- 抽奖 ---------- */
function boxPity() {
  var arr = state.bonuses.filter(function (b) { return b.kind === 'box'; })
    .slice().sort(function (a, b) { return (b.at || 0) - (a.at || 0) || String(b.id).localeCompare(String(a.id)); });
  var n = 0;
  for (var i = 0; i < arr.length; i++) {
    var r = (arr[i].meta && arr[i].meta.rarity) || 'common';
    if (r === 'epic' || r === 'legend') break;
    n += 1;
  }
  return n;
}
function ownedBadges() {
  var set = {};
  state.bonuses.forEach(function (b) {
    if (b.kind === 'box' && b.meta && b.meta.badgeId) set[b.meta.badgeId] = 1;
  });
  return set;
}
function randInt(a, b) { return a + Math.floor(Math.random() * (b - a + 1)); }
function boxRoll(period) {
  var pity = boxPity();
  var rarity;
  if (pity >= BOX_PITY_LIMIT - 1) rarity = 'epic';
  else {
    var total = 0, i;
    for (i = 0; i < BOX_RARITY.length; i++) total += BOX_RARITY[i].weight;
    var r = Math.random() * total, acc = 0;
    rarity = 'common';
    for (i = 0; i < BOX_RARITY.length; i++) {
      acc += BOX_RARITY[i].weight;
      if (r < acc) { rarity = BOX_RARITY[i].id; break; }
    }
  }
  var meta = BOX_RARITY.filter(function (x) { return x.id === rarity; })[0] || BOX_RARITY[0];
  var span = BOX_BASE[period] || BOX_BASE.day;
  var base = randInt(span[0], span[1]);
  var points = base * meta.mult;
  var badgeId = null, coupon = false, dup = false;
  if (rarity === 'epic') {
    if (Math.random() < 0.6) {
      badgeId = BOX_BADGES[Math.floor(Math.random() * BOX_BADGES.length)].id;
      if (ownedBadges()[badgeId]) { dup = true; points += BOX_DUP_BONUS; }
    } else {
      coupon = true;
    }
  }
  if (rarity === 'legend') coupon = true;
  if (coupon && couponOf()) { coupon = false; points += BOX_DUP_BONUS; dup = true; }
  return { rarity: rarity, name: meta.name, base: base, points: points, badgeId: badgeId, badgeDup: dup, coupon: coupon };
}

/* ---------- 折扣券 ---------- */
function markCouponUsed(c) {
  if (!c) return;
  c.meta = Object.assign({}, c.meta, { couponUsed: true });
  if (state.mode !== 'local' && c.cid != null) {
    Repo.updateBonusMeta(c.cid, c.meta).catch(function () { /* 忽略：下次刷新会保留，影响仅是多一张券 */ });
  }
  persist();
}
function couponOf() {
  var best = null;
  state.bonuses.forEach(function (b) {
    if (b.kind !== 'box' || !b.meta || !b.meta.coupon || b.meta.couponUsed) return;
    if (!best || (b.at || 0) > (best.at || 0)) best = b;
  });
  return best;
}
function couponPay(cost) {
  var c = couponOf();
  if (!c) return { pay: cost, saved: 0, coupon: null };
  var pay = Math.round(cost * COUPON_PCT);
  var saved = cost - pay;
  if (saved > COUPON_CAP) { saved = COUPON_CAP; pay = cost - saved; }
  pay = Math.max(1, pay);
  return { pay: pay, saved: cost - pay, coupon: c };
}
function badgeMeta(id) {
  for (var i = 0; i < BOX_BADGES.length; i++) if (BOX_BADGES[i].id === id) return BOX_BADGES[i];
  return { id: id, name: id, ch: '?', color: '#6f8481' };
}
function streakInfo() {
  var days = Object.keys(state.records.reduce(function (a, r) { a[r.date] = 1; return a; }, {})).sort();
  if (!days.length) return { cur: 0, best: 0 };
  var best = 1, run = 1;
  for (var i = 1; i < days.length; i++) {
    run = (dnum(days[i]) - dnum(days[i - 1]) === 1) ? run + 1 : 1;
    if (run > best) best = run;
  }
  var last = days[days.length - 1];
  var cur = 0;
  if (dnum(todayISO()) - dnum(last) <= 1) {
    cur = 1;
    for (var j = days.length - 1; j > 0; j--) {
      if (dnum(days[j]) - dnum(days[j - 1]) === 1) cur++; else break;
    }
  }
  return { cur: cur, best: best };
}
function subjectList(includeAll) {
  var set = {};
  state.records.forEach(function (r) {
    var s = (r.subject || '').trim();
    if (s) set[s] = 1;
  });
  var arr = Object.keys(set).sort();
  if (includeAll) return arr;
  return arr;
}
function trendDays(n) {
  var recs = sortedRecords();
  var latest = recs.length ? recs[recs.length - 1].date : todayISO();
  var anchor = Math.max(dnum(todayISO()), dnum(latest));
  var map = {};
  recs.forEach(function (r) {
    var m = metrics(r), o = map[r.date] || { points: 0, minutes: 0 };
    o.points += m.points; o.minutes += m.minutes; map[r.date] = o;
  });
  var out = [];
  for (var i = n - 1; i >= 0; i--) {
    var iso = fromDnum(anchor - i);
    var v = map[iso] || { points: 0, minutes: 0 };
    out.push({ date: iso, points: v.points, minutes: v.minutes });
  }
  return out;
}
function monthlyStats() {
  var map = {};
  state.records.forEach(function (r) {
    var k = r.date.slice(0, 7), m = metrics(r), o = map[k] || { key: k, days: 0, minutes: 0, points: 0 };
    o.days++; o.minutes += m.minutes; o.points += m.points; map[k] = o;
  });
  return Object.keys(map).sort().reverse().map(function (k) { return map[k]; });
}
function subjectStats() {
  var map = {};
  state.records.forEach(function (r) {
    var k = (r.subject || '').trim() || '未分类';
    var m = metrics(r), o = map[k] || { name: k, days: 0, minutes: 0, points: 0 };
    o.days++; o.minutes += m.minutes; o.points += m.points; map[k] = o;
  });
  return Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) { return b.minutes - a.minutes; });
}

/* ================= 成就：上下文 / 判定 ================= */
var achvCtxCache = null, achvCtxRev = -1, achvCtxDay = '';
var achvEvalCache = null, achvEvalRev = -1, achvEvalDay = '';
var achvRuntime = { baseline: null, notifyTimer: null };
var achvBusy = { all: false, ids: {} };

function achvCtx() {
  var day = todayISO();
  if (achvCtxCache && achvCtxRev === dataRev && achvCtxDay === day) return achvCtxCache;
  var s = summary(), st = streakInfo(), lv = levelInfo();
  var dayMin = {}, dayPomo = {}, dates = {}, contentDays = {};
  var weekDays = {}, monthDays = {};
  state.records.forEach(function (r) {
    var m = metrics(r);
    dayMin[r.date] = (dayMin[r.date] || 0) + m.minutes;
    dayPomo[r.date] = (dayPomo[r.date] || 0) + m.pomo;
    dates[r.date] = 1;
    if ((r.items && r.items.length) || String(r.note || '').trim()) contentDays[r.date] = 1;
    var wk = weekKeyOf(r.date);
    if (!weekDays[wk]) weekDays[wk] = {};
    weekDays[wk][r.date] = 1;
    var mk = r.date.slice(0, 7);
    if (!monthDays[mk]) monthDays[mk] = {};
    monthDays[mk][r.date] = 1;
  });
  var dateList = Object.keys(dates).sort();
  var maxGap = 0;
  for (var i = 1; i < dateList.length; i++) {
    var g = dnum(dateList[i]) - dnum(dateList[i - 1]);
    if (g > maxGap) maxGap = g;
  }
  var maxDayMinutes = 0, maxDayPomo = 0;
  Object.keys(dayMin).forEach(function (k) { if (dayMin[k] > maxDayMinutes) maxDayMinutes = dayMin[k]; });
  Object.keys(dayPomo).forEach(function (k) { if (dayPomo[k] > maxDayPomo) maxDayPomo = dayPomo[k]; });
  var maxWeekDays = 0, maxMonthDays = 0;
  Object.keys(weekDays).forEach(function (k) { var n = Object.keys(weekDays[k]).length; if (n > maxWeekDays) maxWeekDays = n; });
  Object.keys(monthDays).forEach(function (k) { var n = Object.keys(monthDays[k]).length; if (n > maxMonthDays) maxMonthDays = n; });
  var subjects = {};
  state.records.forEach(function (r) { var v = String(r.subject || '').trim(); if (v) subjects[v] = 1; });
  var redeemKinds = {};
  state.redeems.forEach(function (r) { redeemKinds[String(r.name || '兑换')] = 1; });
  var boxCount = 0, legendBox = 0, couponUsed = 0, passBuy = 0;
  state.bonuses.forEach(function (b) {
    if (b.kind === 'box') {
      boxCount++;
      if (b.meta && b.meta.rarity === 'legend') legendBox++;
      if (b.meta && b.meta.couponUsed) couponUsed++;
    } else if (b.kind === 'pass_buy') passBuy++;
  });
  var claimed = {};
  state.bonuses.forEach(function (b) {
    if (b.kind === 'achv' && b.meta && b.meta.achvId) claimed[b.meta.achvId] = 1;
  });
  var ctx = {
    summary: s, streak: st, level: lv,
    totalMinutes: s.minutes, totalPomo: s.pomodoros,
    totalEarned: s.earned + s.bonusIn,
    days: dateList.length,
    maxDayMinutes: maxDayMinutes, maxDayPomo: maxDayPomo,
    maxWeekDays: maxWeekDays, maxMonthDays: maxMonthDays,
    contentDays: Object.keys(contentDays).length,
    subjectCount: Object.keys(subjects).length,
    redeemCount: state.redeems.length, redeemKinds: Object.keys(redeemKinds).length,
    boxCount: boxCount, legendBoxCount: legendBox, couponUsedCount: couponUsed, passBuyCount: passBuy,
    badgeCount: Object.keys(ownedBadges()).length,
    maxGapDays: maxGap,
    dailyGoal: state.settings.dailyGoal,
    claimed: claimed
  };
  achvCtxCache = ctx; achvCtxRev = dataRev; achvCtxDay = day;
  return ctx;
}

function achvEval() {
  var day = todayISO();
  if (achvEvalCache && achvEvalRev === dataRev && achvEvalDay === day) return achvEvalCache;
  var c = achvCtx();
  var items = ACHV_DEFS.map(function (d) {
    var goal = typeof d.goal === 'function'
      ? Math.max(1, Math.round(Number(d.goal(c)) || 1))
      : Math.max(1, Math.round(Number(d.goal) || 1));
    var raw = Math.round(Number(d.prog(c)) || 0);
    if (raw < 0) raw = 0;
    var claimed = !!c.claimed[d.id];
    var done = raw >= goal || claimed;
    var cur = claimed ? goal : Math.min(raw, goal);
    return {
      def: d, raw: raw, cur: cur, goal: goal,
      done: done, claimed: claimed, claimable: done && !claimed,
      pct: claimed ? 100 : (goal > 0 ? Math.min(100, Math.round(raw / goal * 100)) : 0)
    };
  });
  var doneCount = 0, claimedCount = 0, claimableCount = 0;
  items.forEach(function (x) {
    if (x.done) doneCount++;
    if (x.claimed) claimedCount++;
    if (x.claimable) claimableCount++;
  });
  var res = { items: items, total: items.length, done: doneCount, claimed: claimedCount, claimable: claimableCount };
  achvEvalCache = res; achvEvalRev = dataRev; achvEvalDay = day;
  return res;
}
function achvClaimable() {
  return achvEval().items.filter(function (x) { return x.claimable; });
}
function achvDoneSet() {
  var set = {};
  achvEval().items.forEach(function (x) { if (x.done) set[x.def.id] = 1; });
  return set;
}
function achvProgText(x) {
  var u = x.def.unit || '';
  if (u === '分钟') return fmtHMShort(x.cur) + ' / ' + fmtHMShort(x.goal);
  return x.cur + ' / ' + x.goal + (u ? ' ' + u : '');
}
function checkAchvUnlock() {
  if (auth.state !== 'ready' && auth.state !== 'local') { achvRuntime.baseline = null; return; }
  var set = achvDoneSet();
  if (!achvRuntime.baseline) { achvRuntime.baseline = set; return; }
  var added = [];
  Object.keys(set).forEach(function (id) { if (!achvRuntime.baseline[id]) added.push(id); });
  achvRuntime.baseline = set;
  if (!added.length) return;
  if (state.modal && state.modal.type === 'achv') return;
  var msg;
  if (added.length === 1) {
    var d = achvDef(added[0]);
    msg = d ? '成就解锁 · ' + d.name : '成就解锁';
  } else {
    msg = '解锁 ' + added.length + ' 项成就';
  }
  clearTimeout(achvRuntime.notifyTimer);
  achvRuntime.notifyTimer = setTimeout(function () { toast(msg); }, 1300);
}
