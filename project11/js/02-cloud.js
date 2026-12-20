'use strict';

/* ================= 云服务（WorkBuddy Cloud Service） ================= */
var CLOUD_CONFIG = {
  endpoint: 'https://kaoyan-points-52669.app.workbuddy.host',
  oauthRelayBaseUrl: 'https://www.workbuddy.cn/v2/as/genie-baas/oauth',
  publishableKey: 'wbpk_fQwlxcyd4Gf2LjEv4z1sjQ_1z0XaJ0PT6CcyXnMk6tYdQYTZIlLrcls'
};

var cloud = null;
var cloudInitError = '';
var settingsDegraded = false;
var hadLocalCache = false;
var localCache = null;
var auth = { state: 'boot', user: null };

function ensureSdk() {
  return new Promise(function (resolve, reject) {
    if (window.WorkBuddyCloud && typeof window.WorkBuddyCloud.createWorkBuddyCloud === 'function') return resolve();
    var tag = document.createElement('script');
    tag.src = 'workbuddy-cloud-sdk.global.js';
    tag.onload = function () {
      if (window.WorkBuddyCloud && typeof window.WorkBuddyCloud.createWorkBuddyCloud === 'function') resolve();
      else reject(new Error('云服务 SDK 版本异常，请刷新页面'));
    };
    tag.onerror = function () { reject(new Error('云服务 SDK 加载失败，请检查网络后刷新')); };
    document.head.appendChild(tag);
  });
}

function initCloud() {
  try {
    if (!window.WorkBuddyCloud || typeof window.WorkBuddyCloud.createWorkBuddyCloud !== 'function') {
      throw new Error('云服务 SDK 未能加载，请检查网络后刷新页面');
    }
    cloud = window.WorkBuddyCloud.createWorkBuddyCloud({
      endpoint: CLOUD_CONFIG.endpoint,
      oauthRelayBaseUrl: CLOUD_CONFIG.oauthRelayBaseUrl,
      publishableKey: CLOUD_CONFIG.publishableKey
    });
  } catch (e) {
    cloud = null;
    cloudInitError = (e && e.message) || '云服务初始化失败';
  }
}

function dbError(err) {
  if (!err) return '云同步失败，请重试';
  var code = err.code;
  if (code === '42501') return '没有权限读写这条数据';
  if (code === '23505') return '该日期已有记录';
  if (code === '42P01') return '云端数据表缺失，请刷新页面';
  if (code === '42703') return '云端设置表还没有新字段，请先执行迁移';
  if (code === '42P10') return '云端缺少 (owner_id,date) 唯一索引，无法去重导入';
  return err.message || '云同步失败，请重试';
}

function db(table) { return cloud.database.from(table); }

function unwrap(p) {
  return p.then(function (res) {
    if (res && res.error) throw new Error(dbError(res.error));
    return res ? res.data : null;
  });
}

var Repo = {
  listRecords: function () { return unwrap(db('kp_records').select('*').order('date', { ascending: true })); },
  listRewards: function () { return unwrap(db('kp_rewards').select('*').order('id', { ascending: true })); },
  listRedeems: function () { return unwrap(db('kp_redeems').select('*').order('id', { ascending: true })); },
  getSettings: function () { return unwrap(db('kp_settings').select('*').limit(1)); },
  insertRecord: function (r) {
    return unwrap(db('kp_records').insert({ date: r.date, items: r.items, subject: r.subject, minutes: r.minutes, note: r.note }).select())
      .then(function (rows) { if (!rows || !rows.length) throw new Error('保存失败，请重试'); return rows[0]; });
  },
  updateRecord: function (r) {
    return unwrap(db('kp_records').update({ date: r.date, items: r.items, subject: r.subject, minutes: r.minutes, note: r.note }).eq('id', r.cid).select())
      .then(function (rows) { if (!rows || !rows.length) throw new Error('这条记录不存在或不属于当前账号'); return rows[0]; });
  },
  deleteRecord: function (cid) { return unwrap(db('kp_records').delete().eq('id', cid).select()); },
  insertRecords: function (rows) {
    var payload = rows.map(function (r) {
      return { date: r.date, items: [], subject: r.subject || '', minutes: r.minutes, note: '' };
    });
    return (async function () {
      var out = [];
      for (var i = 0; i < payload.length; i += 100) {
        var res = await db('kp_records')
          .upsert(payload.slice(i, i + 100), { onConflict: 'owner_id,date', ignoreDuplicates: true })
          .select();
        if (res && res.error) throw new Error(dbError(res.error));
        out = out.concat((res && res.data) || []);
      }
      return out;
    })();
  },
  insertReward: function (r) {
    var kind = normKind(r.kind);
    return unwrap(db('kp_rewards').insert({ name: r.name, cost: kind === 'daily' ? 0 : r.cost, kind: kind }).select())
      .then(function (rows) { if (!rows || !rows.length) throw new Error('保存失败，请重试'); return rows[0]; });
  },
  updateReward: function (r) {
    var kind = normKind(r.kind);
    return unwrap(db('kp_rewards').update({ name: r.name, cost: kind === 'daily' ? 0 : r.cost, kind: kind }).eq('id', r.cid).select())
      .then(function (rows) { if (!rows || !rows.length) throw new Error('这个奖励不存在或不属于当前账号'); return rows[0]; });
  },
  deleteReward: function (cid) { return unwrap(db('kp_rewards').delete().eq('id', cid).select()); },
  insertRedeem: function (r) {
    return unwrap(db('kp_redeems').insert({ name: r.name, cost: r.cost, redeem_date: r.date, reward_id: r.rewardCid || null, kind: normKind(r.kind) }).select())
      .then(function (rows) { if (!rows || !rows.length) throw new Error('保存失败，请重试'); return rows[0]; });
  },
  deleteRedeem: function (cid) { return unwrap(db('kp_redeems').delete().eq('id', cid).select()); },
  updateRedeem: function (r) {
    return unwrap(db('kp_redeems').update({ name: r.name, cost: r.cost }).eq('id', r.cid).select())
      .then(function (rows) { if (!rows || !rows.length) throw new Error('这条兑换记录不存在或不属于当前账号'); return rows[0]; });
  },
  deleteDailyRedeems: function (date) {
    return unwrap(db('kp_redeems').delete().eq('redeem_date', date).eq('kind', 'daily').select());
  },
  listBonuses: function () { return unwrap(db('kp_bonus').select('*').order('id', { ascending: true })); },
  insertBonus: function (b) {
    return unwrap(db('kp_bonus').insert({
      kind: b.kind, ref: b.ref, points: b.points || 0, xp: b.xp || 0,
      meta: b.meta || {}, happened_on: b.date || todayISO()
    }).select()).then(function (rows) { if (!rows || !rows.length) throw new Error('保存失败，请重试'); return rows[0]; });
  },
  insertBonuses: function (rows) {
    if (!rows.length) return Promise.resolve([]);
    var payload = rows.map(function (b) {
      return { kind: b.kind, ref: b.ref, points: b.points || 0, xp: b.xp || 0, meta: b.meta || {}, happened_on: b.date || todayISO() };
    });
    return unwrap(db('kp_bonus').insert(payload).select());
  },
  updateBonusMeta: function (cid, meta) {
    return unwrap(db('kp_bonus').update({ meta: meta }).eq('id', cid).select())
      .then(function (rows) { if (!rows || !rows.length) throw new Error('这条奖励记录不存在'); return rows[0]; });
  },
  deleteAllBonuses: function () { return unwrap(db('kp_bonus').delete().gte('id', 0)); },
  saveSettings: function (s) {
    function payloadOf(withNew) {
      var p = {
        pomodoro_min: s.pomodoroMin,
        points_per_pomodoro: s.pointsPerPomodoro,
        daily_goal: s.dailyGoal,
        updated_at: new Date().toISOString()
      };
      if (withNew) { p.daily_cap = s.dailyCap || 0; p.streak_bonus = s.streakBonus || 0; p.daily_budget = s.dailyBudget || 0; p.box_day_min = s.boxDay || 0; p.box_week_min = s.boxWeek || 0; p.box_month_min = s.boxMonth || 0; }
      return p;
    }
    function run(withNew) {
      return db('kp_settings').select('id').limit(1).then(function (res) {
        if (res.error) return res;
        var rows = res.data || [];
        return rows.length
          ? db('kp_settings').update(payloadOf(withNew)).eq('id', rows[0].id).select()
          : db('kp_settings').insert(payloadOf(withNew)).select();
      });
    }
    settingsDegraded = false;
    return run(true).then(function (res) {
      if (res && res.error && res.error.code === '42703') {
        return run(false).then(function (r2) {
          if (r2 && r2.error) throw new Error(dbError(r2.error));
          settingsDegraded = true;
          return r2 ? r2.data : null;
        });
      }
      if (res && res.error) throw new Error(dbError(res.error));
      return res ? res.data : null;
    });
  },
  clearAll: function () {
    return unwrap(db('kp_bonus').delete().gte('id', 0))
      .then(function () { return unwrap(db('kp_redeems').delete().gte('id', 0)); })
      .then(function () { return unwrap(db('kp_records').delete().gte('id', 0)); })
      .then(function () { return unwrap(db('kp_rewards').delete().gte('id', 0)); })
      .then(function () { return unwrap(db('kp_settings').delete().gte('id', 0)); })
      .then(function () { return null; });
  }
};
/* ---------- 本地模式仓储：不触网，只负责分配本地 id ---------- */
var localSeq = 0;
function nextLocalId() { localSeq += 1; return 'l' + Date.now().toString(36) + localSeq; }

var LocalRepo = {
  insertRecord: function () { return Promise.resolve({ id: nextLocalId(), cid: null }); },
  insertRecords: function (rows) {
    var now = Date.now();
    return Promise.resolve(rows.map(function (r, i) {
      return { id: nextLocalId(), cid: null, date: r.date, items: [], subject: r.subject || '', minutes: r.minutes, note: '', created: now + i };
    }));
  },
  updateRecord: function () { return Promise.resolve({}); },
  deleteRecord: function () { return Promise.resolve([]); },
  insertReward: function () { return Promise.resolve({ id: nextLocalId(), cid: null }); },
  updateReward: function () { return Promise.resolve({}); },
  deleteReward: function () { return Promise.resolve([]); },
  insertRedeem: function () { return Promise.resolve({ id: nextLocalId(), cid: null }); },
  deleteRedeem: function () { return Promise.resolve([]); },
  updateRedeem: function () { return Promise.resolve({}); },
  deleteDailyRedeems: function () { return Promise.resolve([]); },
  listBonuses: function () { return Promise.resolve([]); },
  insertBonus: function () { return Promise.resolve({ id: nextLocalId(), cid: null }); },
  insertBonuses: function (rows) { return Promise.resolve(rows.map(function () { return { id: nextLocalId(), cid: null }; })); },
  updateBonusMeta: function () { return Promise.resolve({}); },
  deleteAllBonuses: function () { return Promise.resolve([]); },
  saveSettings: function () { return Promise.resolve(); },
  clearAll: function () { return Promise.resolve(); }
};

function mapRecords(rows) {
  return (rows || []).map(function (r) {
    return {
      id: 'c' + r.id,
      cid: r.id,
      date: String(r.date).slice(0, 10),
      items: Array.isArray(r.items) ? r.items.map(String) : [],
      subject: r.subject || '',
      minutes: Number(r.minutes) || 0,
      note: r.note || '',
      created: r.created_at ? Date.parse(r.created_at) : 0
    };
  });
}
function mapRewards(rows) {
  return (rows || []).map(function (r) {
    var kind = normKind(r.kind);
    return { id: 'c' + r.id, cid: r.id, name: r.name, cost: kind === 'daily' ? 0 : (Number(r.cost) || 0), kind: kind };
  });
}
function mapRedeems(rows) {
  return (rows || []).map(function (r) {
    return {
      id: 'c' + r.id,
      cid: r.id,
      name: r.name,
      cost: Number(r.cost) || 0,
      date: String(r.redeem_date).slice(0, 10),
      rewardId: r.reward_id ? 'c' + r.reward_id : null,
      kind: normKind(r.kind)
    };
  });
}
function mapSettings(row) {
  return normSettings({
    pomodoroMin: row.pomodoro_min,
    pointsPerPomodoro: row.points_per_pomodoro,
    dailyGoal: row.daily_goal,
    dailyCap: row.daily_cap,
    streakBonus: row.streak_bonus,
    dailyBudget: row.daily_budget,
    boxDay: row.box_day_min,
    boxWeek: row.box_week_min,
    boxMonth: row.box_month_min
  });
}
function normBonus(b) {
  if (!b) return null;
  var kind = String(b.kind || '');
  if (['box', 'level', 'quest', 'pass', 'pass_buy', 'coupon', 'achv'].indexOf(kind) < 0) return null;
  var ref = String(b.ref || '');
  if (!ref) return null;
  var meta = b.meta;
  if (typeof meta === 'string') { try { meta = JSON.parse(meta); } catch (e) { meta = {}; } }
  if (!meta || typeof meta !== 'object') meta = {};
  if (kind === 'achv') {
    var aid = String(meta.achvId || '');
    if (!aid && ref.indexOf('achv:') === 0) aid = ref.slice(5);
    if (!aid || !/^[A-Za-z0-9_-]+$/.test(aid)) return null;
    meta.achvId = aid;
    if (ref.indexOf('achv:') !== 0) ref = 'achv:' + aid;
  }
  var cid = (b.cid != null && b.cid !== '') ? b.cid : null;
  return {
    id: cid ? 'c' + cid : safeId(b.id),
    cid: cid,
    kind: kind,
    ref: ref,
    points: Math.round(Number(b.points) || 0),
    xp: Math.max(0, Math.round(Number(b.xp) || 0)),
    meta: meta,
    date: /^\d{4}-\d{2}-\d{2}$/.test(String(b.date || '')) ? String(b.date) : todayISO(),
    at: Number(b.at) || Date.now()
  };
}
function mapBonuses(rows) {
  return (rows || []).map(function (r) {
    return normBonus({
      cid: r.id, kind: r.kind, ref: r.ref, points: r.points, xp: r.xp, meta: r.meta,
      date: String(r.happened_on || '').slice(0, 10),
      at: r.created_at ? Date.parse(r.created_at) : Date.now()
    });
  }).filter(Boolean);
}

var bonusUnavailable = false;
async function loadCloud() {
  var res = await Promise.all([
    Repo.listRecords(), Repo.listRewards(), Repo.listRedeems(), Repo.getSettings(),
    Repo.listBonuses().catch(function () { bonusUnavailable = true; return []; })
  ]);
  return { records: res[0] || [], rewards: res[1] || [], redeems: res[2] || [], settings: (res[3] || [])[0] || null, bonuses: res[4] || [] };
}

function applyCloud(data) {
  bumpRev();
  state.records = mapRecords(data.records);
  state.rewards = mapRewards(data.rewards);
  state.redeems = mapRedeems(data.redeems);
  state.bonuses = mapBonuses(data.bonuses);
  if (data.settings) state.settings = mapSettings(data.settings);
}

async function pushAll(data) {
  var idMap = {};
  for (var i = 0; i < data.rewards.length; i++) {
    var rw = await Repo.insertReward({ name: data.rewards[i].name, cost: data.rewards[i].cost, kind: data.rewards[i].kind });
    idMap[data.rewards[i].id] = rw.id;
  }
  var rows = data.records.map(function (r) {
    return { date: r.date, items: r.items || [], subject: r.subject || '', minutes: r.minutes || 0, note: r.note || '' };
  });
  for (var j = 0; j < rows.length; j += 100) {
    await unwrap(db('kp_records').insert(rows.slice(j, j + 100)).select());
  }
  for (var k = 0; k < data.redeems.length; k++) {
    var rd = data.redeems[k];
    await Repo.insertRedeem({
      name: rd.name,
      cost: rd.cost,
      date: rd.date,
      rewardCid: rd.rewardId ? (idMap[rd.rewardId] || null) : null,
      kind: rd.kind
    });
  }
  if (data.bonuses && data.bonuses.length) {
    for (var m = 0; m < data.bonuses.length; m += 100) {
      var chunk = data.bonuses.slice(m, m + 100).map(function (b) {
        return { kind: b.kind, ref: b.ref, points: b.points || 0, xp: b.xp || 0, meta: b.meta || {}, date: b.date };
      });
      await Repo.insertBonuses(chunk);
    }
  }
  await Repo.saveSettings(data.settings || DEFAULT_SETTINGS);
}

/* ---------- 同步状态 ---------- */
function markSync(s, msg) {
  var dot = $('#syncDot');
  if (!dot) return;
  dot.dataset.state = s;
  var tip = msg || (s === 'busy' ? '正在同步到云端' : s === 'error' ? '同步失败，请检查网络' : s === 'off' ? '未连接云端' : s === 'local' ? '本地模式，数据只存在这台设备' : '已同步到云端');
  var btn = dot.parentNode;
  if (btn) btn.title = '账号 · ' + tip;
  var bar = $('#topbar');
  if (bar) bar.classList.toggle('busy', s === 'busy');
  renderStatus();
}
async function withSync(fn) {
  markSync('busy');
  try {
    var out = await fn();
    markSync('idle');
    return out;
  } catch (e) {
    markSync('error');
    throw e;
  }
}

/* ---------- 登录网关 ---------- */
function gateShow() {
  var g = $('#gate');
  if (g) g.hidden = false;
  document.body.classList.add('lock');
}
function gateHide() {
  var g = $('#gate');
  if (g) g.hidden = true;
  document.body.classList.remove('lock');
}

function setGate(mode, msg) {
  auth.state = mode;
  var desc = $('#gateDesc');
  var btn = $('#gateLogin');
  var lbtn = $('#gateLocal');
  var err = $('#gateErr');
  if (lbtn) lbtn.hidden = (mode === 'boot');
  if (mode === 'boot') {
    if (desc) desc.textContent = '正在连接云服务…';
    if (btn) btn.hidden = true;
  } else if (mode === 'login') {
    if (desc) desc.textContent = '登录后，学习记录、积分与兑换台账会保存到云端，换设备也能接着记。';
    if (btn) { btn.hidden = false; btn.disabled = false; btn.textContent = '使用 WorkBuddy 登录'; }
  } else {
    if (desc) desc.textContent = '暂时连不上云服务。';
    if (btn) { btn.hidden = false; btn.disabled = false; btn.textContent = '重试'; }
  }
  if (err) { err.hidden = !msg; err.textContent = msg || ''; }
  gateShow();
  markSync(mode === 'ready' ? 'idle' : mode === 'boot' ? 'busy' : 'off');
}

function localPreferred() {
  try {
    var raw = localStorage.getItem(KEY);
    if (!raw) return false;
    var d = JSON.parse(raw);
    return !!d && d.mode === 'local';
  } catch (e) { return false; }
}
