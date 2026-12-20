'use strict';

/* ================= 视图：兑换价目 ================= */
function redeemMatchesReward(rd, rw) {
  if (!rd || !rw) return false;
  return rd.rewardId === rw.id || (rw.cid != null && rd.cid === rw.cid) || rd.name === rw.name;
}
function resetDailyDraft(day) { state.ui.dailyDraft = { day: day || todayISO(), vals: {} }; }
function dailyValsSame(daily, vals, existing) {
  var sum = 0;
  for (var i = 0; i < daily.length; i++) {
    var v = vals[daily[i].id] || 0;
    sum += v;
    if (v !== dailyRecordedFor(daily[i])) return false;
  }
  return sum === existing;
}
function dailyRecordedFor(rw) {
  var t = todayISO(), sum = 0;
  state.redeems.forEach(function (rd) {
    if (rd.date !== t || redeemKind(rd) !== 'daily' || !redeemMatchesReward(rd, rw)) return;
    sum += Number(rd.cost) || 0;
  });
  return sum;
}

/* 日常自动扣：沿用上一次填的分，每天首次打开时自动记一次 */
function dailyPresetOf(rw) {
  var t = todayISO(), best = 0, bestDate = '';
  state.redeems.forEach(function (rd) {
    if (redeemKind(rd) !== 'daily' || rd.date >= t || !redeemMatchesReward(rd, rw)) return;
    var v = Number(rd.cost) || 0;
    if (v <= 0) return;
    if (rd.date >= bestDate) { bestDate = rd.date; best = v; }
  });
  return best;
}
var AUTO_DAILY_KEY = 'kaoyan.daily.auto';
var dailyAutoBusy = false;
function dailyAutoMarked(t) { try { return localStorage.getItem(AUTO_DAILY_KEY) === t; } catch (e) { return false; } }
function dailyAutoMark(t) { try { localStorage.setItem(AUTO_DAILY_KEY, t); } catch (e) { /* 忽略 */ } }
function autoSettleDaily() {
  if (dailyAutoBusy || dailyCommitting) return;
  /* 只在会话可用时跑：本地模式，或云端已登录。启动早期的 render 会先于 enterLocalMode 触发 */
  if (auth.state !== 'local' && auth.state !== 'ready') return;
  var t = todayISO();
  if (dailyAutoMarked(t)) return;
  var daily = state.rewards.filter(isDailyReward);
  if (!daily.length) return;
  var touched = false;
  daily.forEach(function (rw) { if (dailyRecordedFor(rw) > 0) touched = true; });
  if (touched) { dailyAutoMark(t); return; }
  var vals = {}, sum = 0;
  daily.forEach(function (rw) {
    var pre = dailyPresetOf(rw);
    if (pre > 0) { vals[rw.id] = pre; sum += pre; }
  });
  if (!sum) { dailyAutoMark(t); return; }
  if (sum > summary().balance) { dailyAutoMark(t); toast('余额不足，今天没自动记日常（需 ' + sum + ' 分）'); return; }
  dailyAutoMark(t);
  dailyAutoBusy = true;
  var hit = daily.filter(function (rw) { return (vals[rw.id] || 0) > 0; }).map(function (rw) { return rw.name; });
  var msg = '已自动记入今日日常 · ' + sum + ' 分' + (hit.length === 1 ? '（' + hit[0] + '）' : '');
  Promise.resolve(doCommitDaily(daily, vals, sum, { msg: msg }))
    .catch(function () { /* 失败已由内部提示 */ })
    .then(function () { dailyAutoBusy = false; });
}
/* 日常总开销：优先用面板当前填写，其次今日已记，最后最近一次日常记录 */
function dailyOverhead() {
  var sum = readDailyInputs().sum;
  if (sum > 0) return sum;
  var rec = 0;
  state.rewards.filter(isDailyReward).forEach(function (rw) { rec += dailyRecordedFor(rw); });
  if (rec > 0) return rec;
  var lastDate = '';
  state.redeems.forEach(function (rd) {
    if (redeemKind(rd) !== 'daily') return;
    if (!lastDate || dnum(rd.date) > dnum(lastDate)) lastDate = rd.date;
  });
  if (!lastDate) return 0;
  var t = 0;
  state.redeems.forEach(function (rd) {
    if (rd.date === lastDate && redeemKind(rd) === 'daily') t += Number(rd.cost) || 0;
  });
  return t;
}

function dailyDraftState() {
  var t = todayISO();
  if (!state.ui.dailyDraft || state.ui.dailyDraft.day !== t) resetDailyDraft(t);
  return state.ui.dailyDraft;
}

/* ================= 成长系统：动作 ================= */
var boxBusy = false;
function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

function bonusRowsForLocal(rows) {
  var now = Date.now();
  return rows.map(function (b, i) {
    return normBonus(Object.assign({}, b, { id: nextLocalId(), cid: null, at: now + i, date: b.date || todayISO() }));
  });
}
async function addBonuses(rows) {
  if (state.mode === 'local') {
    var local = bonusRowsForLocal(rows);
    state.bonuses = state.bonuses.concat(local);
    persist();
    return local;
  }
  var created = await Repo.insertBonuses(rows.map(function (b) {
    return { kind: b.kind, ref: b.ref, points: b.points || 0, xp: b.xp || 0, meta: b.meta || {}, date: b.date || todayISO() };
  }));
  var mapped = mapBonuses(created);
  state.bonuses = state.bonuses.concat(mapped);
  persist();
  return mapped;
}

async function commitBox(row, period, key) {
  if (state.mode === 'local') {
    if (boxOf(period, key)) throw new Error('这个盒子已经开过了');
    var local = bonusRowsForLocal([row])[0];
    state.bonuses.push(local);
    persist();
    return local;
  }
  var created = await Repo.insertBonus(row);
  var mapped = mapBonuses([created])[0] || normBonus(Object.assign({}, row, { cid: created.id }));
  state.bonuses.push(mapped);
  persist();
  return mapped;
}

async function openBox(period, key) {
  if (boxBusy) return;
  var st = boxState(period, key, 0);
  if (st.disabled) { toast('这个周期还没启用'); return; }
  if (st.opened) { toast('这个盒子已经开过了'); return; }
  if (!st.ready) { toast('还没有达到解锁时长'); return; }
  boxBusy = true;
  var draw = boxRoll(period);
  var row = {
    kind: 'box', ref: period + ':' + st.key, points: draw.points, xp: 0, date: todayISO(),
    meta: {
      period: period, rarity: draw.rarity, badgeId: draw.badgeId, badgeDup: draw.badgeDup, coupon: draw.coupon,
      base: draw.base, minutes: st.minutes, threshold: st.threshold
    }
  };
  state.modal = { type: 'box', phase: 'shake', period: period, key: st.key, draw: draw, pending: row };
  renderModal();
  var reduce = false;
  try { reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { reduce = false; }
  await wait(reduce ? 0 : 640);
  try {
    var saved = await commitBox(row, period, st.key);
    state.modal = { type: 'box', phase: 'reveal', period: period, key: st.key, draw: draw, row: saved };
    renderModal();
    render();
  } catch (err) {
    if (state.mode !== 'local') {
      try { applyCloud(await loadCloud()); persist(); } catch (e2) { /* 忽略 */ }
    }
    var exist = boxOf(period, st.key);
    if (exist) {
      state.modal = { type: 'box', phase: 'reveal', period: period, key: st.key, draw: draw, row: exist, foreign: true };
      renderModal(); render();
    } else {
      state.modal = { type: 'box', phase: 'error', period: period, key: st.key, draw: draw, pending: row, err: err.message || '开箱失败，请重试' };
      renderModal();
    }
  } finally {
    boxBusy = false;
  }
}

async function retryBox() {
  if (!state.modal || state.modal.type !== 'box' || !state.modal.pending) return;
  var m = state.modal;
  m.phase = 'shake';
  renderModal();
  try {
    var saved = await commitBox(m.pending, m.period, m.key);
    state.modal = { type: 'box', phase: 'reveal', period: m.period, key: m.key, draw: m.draw, row: saved };
    renderModal(); render();
  } catch (err) {
    m.phase = 'error';
    m.err = err.message || '开箱失败，请重试';
    renderModal();
  }
}

function claimLevels() {
  var list = levelClaimable();
  if (!list.length) { toast('没有可领取的等级奖励'); return; }
  var rows = list.map(function (n) {
    return { kind: 'level', ref: String(n), points: levelReward(n), xp: 0, date: todayISO(), meta: { level: n } };
  });
  var sum = rows.reduce(function (a, b) { return a + b.points; }, 0);
  addBonuses(rows).then(function () {
    render(); toast('已领取 ' + list.length + ' 级奖励，共 +' + sum + ' 分');
  }).catch(function (err) {
    if (state.mode !== 'local') { loadCloud().then(function (d) { applyCloud(d); persist(); render(); }).catch(function () {}); }
    toast(err.message || '领取失败，请重试');
  });
}

function claimQuests() {
  var q = questState();
  if (!q.claimable) { toast('今天还没有可领的任务奖励'); return; }
  var rows = [];
  QUEST_TASKS.forEach(function (tk) {
    if (q.done[tk.id] && !q.claimed[tk.id]) {
      rows.push({ kind: 'quest', ref: q.date + ':' + tk.id, points: 0, xp: QUEST_XP, date: q.date, meta: { task: tk.id } });
    }
  });
  if (q.allDone && !q.allClaimed) {
    rows.push({ kind: 'quest', ref: q.date + ':all', points: QUEST_ALL_POINTS, xp: QUEST_ALL_XP, date: q.date, meta: { task: 'all' } });
  }
  if (!rows.length) { toast('今日奖励已领取'); return; }
  addBonuses(rows).then(function () {
    render(); toast('任务奖励已领取' + (q.allDone ? '，含全完成 +' + QUEST_ALL_POINTS + ' 分' : ''));
  }).catch(function (err) {
    if (state.mode !== 'local') { loadCloud().then(function (d) { applyCloud(d); persist(); render(); }).catch(function () {}); }
    toast(err.message || '领取失败，请重试');
  });
}

function buyPass() {
  var info = passInfo();
  if (info.active) { toast('月卡还在生效中'); return; }
  var s = summary();
  if (s.balance < PASS_PRICE) { toast('余额不足，还差 ' + (PASS_PRICE - s.balance) + ' 分'); return; }
  confirmAction({
    title: '开通学习月卡？',
    msg: '花 <b>' + PASS_PRICE + ' 分</b> 开通 ' + PASS_DAYS + ' 天。每天学习满 ' + PASS_MIN_MINUTES + ' 分钟可领 +' + PASS_DAILY_POINTS + ' 分 +' + PASS_DAILY_XP + ' 经验，漏签不补。',
    okText: '开通',
    onOk: function () {
      var t = todayISO();
      var row = {
        kind: 'pass_buy', ref: 'buy:' + new Date().toISOString(), points: -PASS_PRICE, xp: 0, date: t,
        meta: { until: addDays(t, PASS_DAYS - 1), price: PASS_PRICE }
      };
      addBonuses([row]).then(function () { render(); toast('月卡已开通，今天开始记得来领'); })
        .catch(function (err) { toast(err.message || '开通失败'); });
    }
  });
}

function claimPass() {
  var info = passInfo();
  if (!info.active) { toast('月卡还没有开通'); return; }
  if (info.claimed) { toast('今天已经领过了'); return; }
  if (info.minutes < PASS_MIN_MINUTES) { toast('今天还差 ' + (PASS_MIN_MINUTES - info.minutes) + ' 分钟'); return; }
  var row = { kind: 'pass', ref: todayISO(), points: PASS_DAILY_POINTS, xp: PASS_DAILY_XP, date: todayISO(), meta: { until: info.until } };
  addBonuses([row]).then(function () {
    render(); toast('月卡今日奖励 +' + PASS_DAILY_POINTS + ' 分 +' + PASS_DAILY_XP + ' 经验');
  }).catch(function (err) { toast(err.message || '领取失败'); });
}
