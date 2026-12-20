'use strict';

function enterLocalMode() {
  var raw = null;
  try { raw = localStorage.getItem(KEY); } catch (e) { raw = null; }
  state.mode = 'local';
  Repo = LocalRepo;
  auth.state = 'local';
  auth.user = null;
  if (raw) {
    load();
  } else if (state.records.length || state.rewards.length || state.redeems.length) {
    persist();
  } else {
    seedAll();
  }
  if (shouldMigrate30()) {
    state.settings.pomodoroMin = 30;
    markSeen30();
  }
  persist();
  gateHide();
  renderTop();
  render();
  markSync('local');
  toast('已进入本地模式，数据只保存在这台浏览器');
}

async function startLogin() {
  try {
    var raw = localStorage.getItem(KEY);
    if (raw) {
      var d = JSON.parse(raw);
      if (d && d.mode === 'local') { d.mode = 'cloud'; localStorage.setItem(KEY, JSON.stringify(d)); }
    }
  } catch (e) { /* 忽略 */ }
  if (!cloud) initCloud();
  if (!cloud) { setGate('error', cloudInitError); return; }
  var btn = $('#gateLogin');
  if (btn) { btn.disabled = true; btn.textContent = '正在跳转…'; }
  try {
    /* 回调必须回到当前页面本身：站点根路径是中转页，会把 ?code= 丢掉 */
    var back = new URL(location.href);
    ['code', 'state', 'provider'].forEach(function (k) { back.searchParams.delete(k); });
    var res = await cloud.auth.signInWithOAuth({ provider: 'workbuddy', redirectTo: back.toString() });
    if (res && res.error) throw new Error(res.error.message || '发起登录失败');
    if (!res || !res.data || !res.data.url) throw new Error('没有拿到授权地址，请重试');
    location.assign(res.data.url);
  } catch (e) {
    if (btn) { btn.disabled = false; btn.textContent = '使用 WorkBuddy 登录'; }
    var err = $('#gateErr');
    if (err) { err.hidden = false; err.textContent = e.message || '登录失败，请重试'; }
  }
}

async function handleAuthCallback() {
  var url = new URL(location.href);
  if (!url.searchParams.has('code') && !url.searchParams.has('error')) return null;
  if (url.searchParams.get('provider') !== 'workbuddy') return null;
  if (typeof cloud.auth.handleWorkBuddyCallback !== 'function') {
    throw new Error('当前云 SDK 不支持 WorkBuddy 登录，请刷新页面重试');
  }
  var res = await cloud.auth.handleWorkBuddyCallback();
  ['code', 'state', 'provider'].forEach(function (k) { url.searchParams.delete(k); });
  history.replaceState(null, '', url.pathname + url.search + url.hash);
  if (res && res.error) throw new Error(res.error.message || '登录失败');
  return res ? res.data : null;
}

async function boot() {
  try {
    await ensureSdk();
  } catch (e) {
    setGate('error', e.message);
    return;
  }
  initCloud();
  if (!cloud) { setGate('error', cloudInitError); return; }
  setGate('boot');
  try {
    await handleAuthCallback();
    var sres = await cloud.auth.getSession();
    if (sres && sres.error) throw new Error(sres.error.message || '读取登录状态失败');
    var session = sres ? sres.data : null;
    if (!session) { setGate('login'); return; }
    auth.user = session.user || {};
    var data = await loadCloud();
    var migrated = 0;
    var cache = localCache;
    var cacheOwner = cache && cache.uid ? cache.uid : null;
    var sameOwner = !cacheOwner || cacheOwner === (auth.user.id || '');
    if (!data.records.length && !data.rewards.length && !data.redeems.length && hadLocalCache && cache && sameOwner && cache.records && cache.records.length) {
      migrated = cache.records.length;
      await pushAll(cache);
      data = await loadCloud();
    }
    applyCloud(data);
    var bumped30 = false;
    if (shouldMigrate30()) {
      state.settings = Object.assign({}, state.settings, { pomodoroMin: 30 });
      try { await Repo.saveSettings(state.settings); markSeen30(); bumped30 = true; } catch (e) { /* 下次再试 */ }
    }
    persist();
    auth.state = 'ready';
    gateHide();
    renderTop();
    render();
    markSync('idle');
    if (migrated) toast('已把本机 ' + migrated + ' 条记录同步到云端');
    else if (bumped30) toast('番茄钟已改为 30 分钟，历史积分已重算');
  } catch (e) {
    setGate('error', (e && e.message) || '云服务连接失败');
  }
}

function seedData() {
  return {
    records: SEED.map(function (row, i) {
      return { id: 'r' + i, date: row[0], items: row[1].slice(), subject: '', minutes: row[2], note: '', created: i };
    }),
    rewards: SEED_REWARDS.map(function (r, i) { return { id: 'w' + i, name: r[0], cost: r[1], kind: 'extra' }; }),
    redeems: [{ id: 'd0', name: '拇指琴', cost: 500, date: '2026-10-31', rewardId: 'w4', kind: 'extra' }],
    bonuses: [],
    settings: Object.assign({}, DEFAULT_SETTINGS)
  };
}
function seedAll() {
  bumpRev();
  var d = seedData();
  state.records = d.records;
  state.rewards = d.rewards;
  state.redeems = d.redeems;
  state.bonuses = d.bonuses;
  state.settings = d.settings;
}

/* ================= 持久化 ================= */
/* 两套存储互不覆盖：本地模式写 KEY（含迁移前的老数据），云端模式只写云端缓存 CKEY */
function storeKey() { return state.mode === 'local' ? KEY : CKEY; }
function persist() {
  bumpRev();
  try {
    localStorage.setItem(storeKey(), JSON.stringify({
      v: 2,
      mode: state.mode,
      uid: (auth && auth.user && (auth.user.id || auth.user.name)) || null,
      savedAt: new Date().toISOString(),
      records: state.records,
      rewards: state.rewards,
      redeems: state.redeems,
      bonuses: state.bonuses,
      settings: state.settings
    }));
  } catch (e) { /* 隐私模式下静默失败 */ }
}
function normRecord(r) {
  if (!r || typeof r.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(r.date)) return null;
  var items = Array.isArray(r.items) ? r.items.map(String).filter(Boolean) : [];
  var cid = (r.cid != null && r.cid !== '') ? r.cid : null;
  return {
    id: cid ? 'c' + cid : safeId(r.id),
    cid: cid,
    date: r.date,
    items: items,
    subject: String(r.subject || ''),
    minutes: clamp(Math.round(Number(r.minutes) || 0), 0, 1440),
    note: String(r.note || ''),
    created: Number(r.created) || Date.now()
  };
}
function load() {
  var raw = null;
  try { raw = localStorage.getItem(KEY); } catch (e) { raw = null; }
  if (!raw) { seedAll(); return; }
  hadLocalCache = true;
  try {
    var d = JSON.parse(raw);
    if (!d || !Array.isArray(d.records)) throw new Error('bad');
    localCache = d;
    state.records = d.records.map(normRecord).filter(Boolean);
    state.rewards = (Array.isArray(d.rewards) ? d.rewards : []).map(function (r) {
      if (!r || !r.name) return null;
      var kind = normKind(r.kind);
      return { id: safeId(r.id), name: String(r.name), cost: kind === 'daily' ? 0 : clamp(Math.round(Number(r.cost) || 0), 0, 99999), kind: kind };
    }).filter(Boolean);
    state.redeems = (Array.isArray(d.redeems) ? d.redeems : []).map(function (r) {
      if (!r || !/^\d{4}-\d{2}-\d{2}$/.test(String(r.date || ''))) return null;
      return { id: safeId(r.id), name: String(r.name || '兑换'), cost: clamp(Math.round(Number(r.cost) || 0), 0, 99999), date: r.date, rewardId: r.rewardId ? safeId(r.rewardId) : null, kind: normKind(r.kind) };
    }).filter(Boolean);
    state.bonuses = (Array.isArray(d.bonuses) ? d.bonuses : []).map(normBonus).filter(Boolean);
    if (d.settings) state.settings = normSettings(d.settings);
    bumpRev();
  } catch (e) {
    seedAll();
    persist();
    setTimeout(function () { toast('本地数据损坏，已载入初始数据'); }, 300);
  }
}

/* ================= 计算（派生值不落库） ================= */
/* ---------- 积分引擎：单条 → 整串（含每日上限与连击加成） ---------- */
var dataRev = 0, scoreCache = null, scoreCacheRev = -1;
function bumpRev() { dataRev++; scoreCache = null; }

function scoreOne(r, s) {
  s = s || state.settings;
  var minutes = Math.max(0, Math.min(1440, Math.round(Number(r.minutes) || 0)));
  var pomo = Math.round(minutes / (s.pomodoroMin || 30));
  var base = pomo * (Number(s.pointsPerPomodoro) || 0);
  return { minutes: minutes, pomo: pomo, base: base, capped: base, bonus: 0, points: base };
}

function scoreAll(records, s) {
  s = s || state.settings;
  var pmin = Math.max(5, Math.round(Number(s.pomodoroMin) || 30));
  var ppp = Math.max(0, Number(s.pointsPerPomodoro) || 0);
  var cap = Math.max(0, Math.round(Number(s.dailyCap) || 0));
  var step = Math.max(0, Number(s.streakBonus) || 0);

  var byDate = Object.create(null), dates = [], out = Object.create(null);
  records.forEach(function (r) {
    var minutes = Math.max(0, Math.min(1440, Math.round(Number(r.minutes) || 0)));
    var pomo = Math.round(minutes / pmin);
    var g = byDate[r.date];
    if (!g) { g = byDate[r.date] = []; dates.push(r.date); }
    g.push({ id: r.id, date: r.date, created: Number(r.created) || 0, minutes: minutes, pomo: pomo, base: pomo * ppp });
  });
  dates.sort(function (a, b) { return dnum(a) - dnum(b); });

  var run = 0, prev = null;
  dates.forEach(function (date) {
    run = (prev !== null && dnum(date) - dnum(prev) === 1) ? run + 1 : 1;
    prev = date;
    var level = 0;
    for (var t = 0; t < STREAK_STEPS.length; t++) if (run >= STREAK_STEPS[t]) level = t + 1;
    var bonus = step * level;

    var group = byDate[date].slice().sort(function (a, b) {
      return a.created - b.created || String(a.id).localeCompare(String(b.id));
    });
    var remain = cap > 0 ? cap : Infinity;
    group.forEach(function (it, idx) {
      var c = remain === Infinity ? it.base : Math.min(it.base, Math.max(0, remain));
      if (remain !== Infinity) remain -= c;
      var b = idx === 0 ? bonus : 0;
      out[it.id] = { date: it.date, minutes: it.minutes, pomo: it.pomo, base: it.base, capped: c, bonus: b, points: c + b };
    });
  });
  return out;
}

function scores() {
  if (scoreCache && scoreCacheRev === dataRev) return scoreCache;
  scoreCache = scoreAll(state.records, state.settings);
  scoreCacheRev = dataRev;
  return scoreCache;
}

function sumScores(map) {
  var t = { minutes: 0, pomo: 0, base: 0, bonus: 0, points: 0, days: 0 };
  var seen = {};
  Object.keys(map).forEach(function (k) {
    var v = map[k];
    t.minutes += v.minutes; t.pomo += v.pomo; t.base += v.capped; t.bonus += v.bonus; t.points += v.points;
    seen[v.date] = 1;
  });
  t.days = Object.keys(seen).length;
  return t;
}

function avgEarn(sm) {
  sm = sm || summary();
  if (sm.days && sm.earned > 0) return sm.earned / sm.days;
  var st = state.settings;
  return (Number(st.pointsPerPomodoro) || 0) * (240 / (Number(st.pomodoroMin) || 30));
}

/* 近 n 个自然日（含今日）的兑换合计，未来日期不计入 */
function spendInLast(days) {
  var end = dnum(todayISO()), start = end - (days - 1), sum = 0;
  state.redeems.forEach(function (r) {
    var n = dnum(r.date);
    if (n >= start && n <= end) sum += Number(r.cost) || 0;
  });
  return sum;
}
function recentSpendPerDay() {
  var s7 = spendInLast(7);
  if (s7 > 0) return s7 / 7;
  var s30 = spendInLast(30);
  if (s30 > 0) return s30 / 30;
  return 0;
}
function todaySpendByKind() {
  var t = todayISO(), out = { daily: 0, extra: 0 };
  state.redeems.forEach(function (rd) {
    if (rd.date !== t) return;
    out[redeemKind(rd) === 'daily' ? 'daily' : 'extra'] += Number(rd.cost) || 0;
  });
  return out;
}

function daysToAfford(cost, balance, net) {
  if (balance >= cost) return 0;
  if (!net || net <= 0) return null;
  return Math.ceil((cost - balance) / net);
}
function dailyBudget(avg) {
  var manual = Math.round(Number(state.settings.dailyBudget) || 0);
  if (manual > 0) return manual;
  avg = avg == null ? avgEarn() : avg;
  return Math.max(1, Math.round(avg * SPEND_RATIO));
}
function budgetBasis(avg) {
  var manual = Math.round(Number(state.settings.dailyBudget) || 0);
  if (manual > 0) return '自定义 ' + manual + ' 分';
  return '日均 ' + one(avg) + ' × 35% ≈ ' + dailyBudget(avg) + ' 分';
}
function fmtEta(eta) {
  return eta == null ? '—' : (eta === 0 ? '今天' : eta + ' 天');
}

function previewScore(date, minutes, excludeId) {
  var list = state.records.filter(function (r) { return r.id !== excludeId; }).map(function (r) {
    return { id: r.id, date: r.date, minutes: r.minutes, created: r.created };
  });
  list.push({ id: '__preview__', date: date, minutes: minutes, created: Number.MAX_SAFE_INTEGER });
  var map = scoreAll(list, state.settings);
  return map['__preview__'] || scoreOne({ minutes: minutes }, state.settings);
}

function metrics(r, s) {
  if (!s && r && r.id) {
    var hit = scores()[r.id];
    if (hit) return hit;
  }
  return scoreOne(r, s || state.settings);
}
function sortedRecords() {
  return state.records.slice().sort(function (a, b) {
    return dnum(a.date) - dnum(b.date) || (a.created || 0) - (b.created || 0);
  });
}
function cumulativeMap() {
  var map = {}, acc = 0;
  sortedRecords().forEach(function (r) { acc += metrics(r).points; map[r.id] = acc; });
  return map;
}
function summary() {
  var minutes = 0, points = 0, pomo = 0;
  state.records.forEach(function (r) {
    var m = metrics(r);
    minutes += m.minutes; points += m.points; pomo += m.pomo;
  });
  var spent = state.redeems.reduce(function (a, r) { return a + (Number(r.cost) || 0); }, 0);
  var bonusIn = 0, bonusOut = 0, bonusXp = 0;
  state.bonuses.forEach(function (b) {
    var p = Number(b.points) || 0;
    if (p > 0) bonusIn += p;
    else if (p < 0) bonusOut += -p;
    bonusXp += Number(b.xp) || 0;
  });
  spent += bonusOut;
  var days = {};
  state.records.forEach(function (r) { days[r.date] = 1; });
  return {
    minutes: minutes,
    earned: points,
    bonusIn: bonusIn,
    bonusOut: bonusOut,
    bonusEarned: bonusIn,
    bonusXp: bonusXp,
    spent: spent,
    balance: points + bonusIn - spent,
    pomodoros: pomo,
    days: Object.keys(days).length
  };
}
