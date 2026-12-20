'use strict';

/* ================= 批量补打卡 ================= */
function parseDateToken(tok) {
  if (!tok) return null;
  var t = String(tok).trim().replace(/年|月/g, '-').replace(/日/g, '-').replace(/\/|\./g, '-');
  t = t.replace(/-+$/, '');
  var m;
  var y, mo, d;
  if ((m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) {
    y = +m[1]; mo = +m[2]; d = +m[3];
  } else if ((m = t.match(/^(\d{4})(\d{2})(\d{2})$/))) {
    y = +m[1]; mo = +m[2]; d = +m[3];
  } else if ((m = t.match(/^(\d{1,2})-(\d{1,2})$/))) {
    mo = +m[1]; d = +m[2];
    y = new Date().getFullYear();
    var probe = y + '-' + pad2(mo) + '-' + pad2(d);
    if (dnum(probe) - dnum(todayISO()) > 30) y -= 1;
  } else {
    return null;
  }
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  var iso = y + '-' + pad2(mo) + '-' + pad2(d);
  var dt = new Date(iso + 'T00:00:00Z');
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() + 1 !== mo || dt.getUTCDate() !== d) return null;
  return iso;
}

function parseDuration(tok) {
  var t = String(tok == null ? '' : tok).trim().toLowerCase().replace(/\s+/g, '');
  if (!t) return null;
  var m;
  if ((m = t.match(/^(\d+(?:\.\d+)?)(?:h|小时)(?:(\d+)(?:m|分)?)?$/))) {
    return Math.round(parseFloat(m[1]) * 60) + (m[2] ? parseInt(m[2], 10) : 0);
  }
  if ((m = t.match(/^(\d{1,2}):(\d{1,2})$/))) {
    if (+m[2] > 59) return null;
    return (+m[1]) * 60 + (+m[2]);
  }
  if ((m = t.match(/^(\d+(?:\.\d+)?)(?:m|min|分钟|分)$/))) {
    return Math.round(parseFloat(m[1]));
  }
  if ((m = t.match(/^(\d+)$/))) return parseInt(m[1], 10);
  if ((m = t.match(/^(\d+(?:\.\d+)?)$/))) return Math.round(parseFloat(m[1]) * 60);
  return null;
}

function parseBatchLine(line) {
  var raw = String(line == null ? '' : line).trim();
  if (!raw || raw.charAt(0) === '#') return null;
  var parts = raw.split(/[\s,，;；|]+/).filter(Boolean);
  if (parts.length < 2) return { error: '缺少时长' };
  var date = parseDateToken(parts[0]);
  if (!date) return { error: '日期无法识别' };
  var minutes = parseDuration(parts[parts.length - 1]);
  if (minutes == null) return { error: '时长无法识别' };
  var subject = parts.length >= 3 ? parts.slice(1, parts.length - 1).join(' ') : '';
  return { date: date, subject: subject, minutes: minutes };
}

function batchRowsFromText(text) {
  var out = [];
  String(text || '').split(/\r?\n/).forEach(function (line, i) {
    var p = parseBatchLine(line);
    if (!p) return;
    out.push({ line: i + 1, date: p.date || null, subject: p.subject || '', minutes: p.minutes, error: p.error || '', raw: String(line).trim() });
  });
  return out;
}

function rangeRows() {
  var d = state.modal.draft;
  if (!d.from || !d.to) return [];
  var a = dnum(d.from), b = dnum(d.to);
  if (b < a) { var t = a; a = b; b = t; }
  var n = Math.min(b - a + 1, MAX_BATCH);
  var out = [];
  for (var i = 0; i < n; i++) {
    var date = fromDnum(a + i);
    var raw = (d.values || {})[date] || '';
    out.push({ line: i + 1, date: date, subject: '', minutes: raw ? parseDuration(raw) : null, error: '', raw: raw });
  }
  return out;
}

function annotateBatch(rows) {
  var existing = Object.create(null);
  state.records.forEach(function (r) { existing[r.date] = 1; });
  var seen = Object.create(null);
  rows.forEach(function (row) {
    if (row.error) { row.status = 'error'; row.label = row.error; return; }
    if (row.minutes == null || row.minutes === 0) {
      row.status = row.raw === '' ? 'idle' : 'error';
      row.label = row.raw === '' ? '待填' : '时长无法识别';
      return;
    }
    if (row.minutes < 0) { row.status = 'error'; row.label = '时长需大于 0'; return; }
    if (row.minutes > 1440) { row.status = 'error'; row.label = '超过 24 小时'; return; }
    if (existing[row.date]) { row.status = 'skip'; row.label = '已有记录 · 跳过'; return; }
    if (seen[row.date]) { row.status = 'skip'; row.label = '与第 ' + seen[row.date] + ' 行重复'; return; }
    seen[row.date] = row.line;
    row.status = 'new'; row.label = '新增';
  });
  return rows;
}

function batchScoreMap(rows) {
  var news = rows.filter(function (r) { return r.status === 'new'; });
  var map = Object.create(null);
  if (!news.length) return map;
  var list = state.records.map(function (r) { return { id: r.id, date: r.date, minutes: r.minutes, created: r.created }; });
  news.forEach(function (r, i) {
    r._pid = '__b' + i;
    list.push({ id: r._pid, date: r.date, minutes: r.minutes, created: Number.MAX_SAFE_INTEGER - 100000 + i });
  });
  var sc = scoreAll(list, state.settings);
  news.forEach(function (r) { map[r._pid] = sc[r._pid] || scoreOne({ minutes: r.minutes }); });
  return map;
}

function bstatClass(st) { return st === 'new' ? 'ok' : st === 'skip' ? 'skip' : st === 'error' ? 'err' : ''; }

function updateBatchSum(rows, sc) {
  var nw = rows.filter(function (r) { return r.status === 'new'; });
  var sk = rows.filter(function (r) { return r.status === 'skip'; });
  var er = rows.filter(function (r) { return r.status === 'error'; });
  var pts = nw.reduce(function (a, r) { var v = sc[r._pid]; return a + (v ? v.points : 0); }, 0);
  var sum = $('#batchSum');
  if (sum) {
    sum.innerHTML = '新增 <b>' + nw.length + '</b> 天 · 跳过 <b>' + sk.length + '</b> 天 · 错误 <b>' + er.length +
      '</b> 行 · 预计 <b>+' + pts + '</b> 分';
  }
  var btn = $('#batchApply');
  if (btn) {
    btn.disabled = !nw.length;
    btn.textContent = nw.length ? '导入 ' + nw.length + ' 天' : '没有可导入的记录';
  }
}

function renderBatchPreview() {
  if (!state.modal || state.modal.type !== 'batch') return;
  var host = $('#batchPreview');
  if (!host) return;
  var d = state.modal.draft;

  if (d.mode === 'paste') {
    var text = d.text || '';
    if (text.split(/\r?\n/).filter(function (l) { return l.trim() && l.trim().charAt(0) !== '#'; }).length > MAX_BATCH) {
      host.innerHTML = '<div class="empty" style="padding:24px 12px"><p>一次最多 ' + MAX_BATCH + ' 天</p><small>请分批导入</small></div>';
      updateBatchSum([], {});
      return;
    }
    var rows = annotateBatch(batchRowsFromText(text));
    var sc = batchScoreMap(rows);
    host.innerHTML = rows.length ? rows.map(function (r) {
      var s = sc[r._pid];
      var meta = r.status === 'error'
        ? esc(r.raw || '')
        : (r.date ? fmtHMShort(r.minutes) + ' · ' + (s ? s.pomo : 0) + ' 番茄 · +' + (s ? s.points : 0) + ' 分' : esc(r.raw || ''));
      return '<div class="brow">' +
        '<span class="bdate">' + (r.date ? fmtMD(r.date) + '<span>周' + weekday(r.date) + '</span>' : '第 ' + r.line + ' 行') + '</span>' +
        '<span class="bmeta">' + (r.subject ? esc(r.subject) + ' · ' : '') + meta + '</span>' +
        '<span class="bstat ' + bstatClass(r.status) + '">' + r.label + '</span></div>';
    }).join('') : '<div class="empty" style="padding:24px 12px"><p>还没有可识别的内容</p><small>每行一条：日期 时长，例如 2026-11-01 90</small></div>';
    updateBatchSum(rows, sc);
    return;
  }

  var rrows = rangeRows();
  annotateBatch(rrows);
  var rsc = batchScoreMap(rrows);
  var pmin = state.settings.pomodoroMin || 30;
  host.innerHTML = rrows.map(function (r) {
    var s = rsc[r._pid];
    var meta = s ? (s.pomo + ' 番茄 · +' + s.points + ' 分') : '如 90';
    return '<div class="brow">' +
      '<span class="bdate">' + fmtMD(r.date) + '<span>周' + weekday(r.date) + '</span></span>' +
      '<input class="binput" type="text" inputmode="decimal" data-date="' + r.date + '" value="' + esc(r.raw) + '" placeholder="' + meta + '">' +
      '<span class="bstat ' + bstatClass(r.status) + '" data-date="' + r.date + '">' + r.label + '</span></div>';
  }).join('');
  updateBatchSum(rrows, rsc);
}

function refreshRangeStatuses() {
  var rows = rangeRows();
  annotateBatch(rows);
  var sc = batchScoreMap(rows);
  rows.forEach(function (r) {
    var cell = document.querySelector('.bstat[data-date="' + r.date + '"]');
    if (cell) { cell.className = 'bstat ' + bstatClass(r.status); cell.textContent = r.label; }
  });
  updateBatchSum(rows, sc);
}

function modalBatch() {
  var d = state.modal.draft;
  var body = '<div class="seg">' +
    '<button type="button" class="' + (d.mode === 'paste' ? 'on' : '') + '" data-act="batch-mode" data-id="paste">粘贴文本</button>' +
    '<button type="button" class="' + (d.mode === 'range' ? 'on' : '') + '" data-act="batch-mode" data-id="range">按日期范围</button>' +
    '</div>';
  if (d.mode === 'paste') {
    body += '<label class="field"><span>每行一条 <em>日期 时长，可带科目</em></span>' +
      '<textarea id="batchText" rows="6" placeholder="2026-11-01 90&#10;2026/11/2 英语 1.5h&#10;11-03 数学 1:30">' + esc(d.text || '') + '</textarea></label>';
  } else {
    body += '<div class="grid2"><label class="field"><span>起始日期</span><input type="date" id="batchFrom" value="' + d.from + '"></label>' +
      '<label class="field"><span>结束日期</span><input type="date" id="batchTo" value="' + d.to + '"></label></div>' +
      '<p class="tip">只填需要补的天，空着的自动跳过；已有记录的日期不会被覆盖。</p>';
  }
  body += '<div class="batch-pv" id="batchPreview"></div><div class="batch-sum" id="batchSum"></div>';
  var foot = '<button class="btn" type="button" data-act="modal-close">取消</button>' +
    '<button class="btn primary" type="button" data-act="batch-apply" id="batchApply" disabled>没有可导入的记录</button>';
  return shell('批量补打卡', body, foot, true);
}

var batchTimer = null;
function bindBatch() {
  var d = state.modal.draft;
  var ta = $('#batchText');
  if (ta) {
    ta.addEventListener('input', function () {
      d.text = ta.value;
      clearTimeout(batchTimer);
      batchTimer = setTimeout(renderBatchPreview, 200);
    });
  }
  var fromEl = $('#batchFrom'), toEl = $('#batchTo');
  if (fromEl) fromEl.addEventListener('change', function () { d.from = fromEl.value; renderBatchPreview(); });
  if (toEl) toEl.addEventListener('change', function () { d.to = toEl.value; renderBatchPreview(); });
  var prev = $('#batchPreview');
  if (prev) {
    prev.addEventListener('input', function (e) {
      var inp = e.target.closest('.binput');
      if (!inp) return;
      d.values[inp.dataset.date] = inp.value;
      refreshRangeStatuses();
    });
  }
  renderBatchPreview();
}

function openBatch() {
  var t = todayISO();
  openModal({
    type: 'batch',
    draft: { mode: 'paste', text: '', from: addDays(t, -6), to: t, values: {} }
  });
}

function batchCollect() {
  var d = state.modal.draft;
  var rows = d.mode === 'paste' ? annotateBatch(batchRowsFromText(d.text || '')) : annotateBatch(rangeRows());
  return rows;
}

async function doBatchImport() {
  var rows = batchCollect();
  var news = rows.filter(function (r) { return r.status === 'new'; });
  var skips = rows.filter(function (r) { return r.status === 'skip'; }).length;
  if (!news.length) { toast('没有可导入的新记录'); return; }
  setSaving(true, '导入中…');
  try {
    if (state.mode === 'local') {
      var added = await Repo.insertRecords(news);
      state.records = state.records.concat(added);
      persist();
      closeModal(); render();
      toast('已补录 ' + news.length + ' 天' + (skips ? '，跳过 ' + skips + ' 天' : ''));
      return;
    }
    await withSync(function () { return Repo.insertRecords(news); });
    applyCloud(await loadCloud());
    persist();
    closeModal(); render();
    toast('已补录 ' + news.length + ' 天' + (skips ? '，跳过 ' + skips + ' 天' : ''));
  } catch (e) {
    setSaving(false);
    if (state.mode !== 'local') {
      try { applyCloud(await loadCloud()); persist(); } catch (e2) { /* 忽略 */ }
    }
    toast(e.message || '导入失败，请重试');
  }
}

function presetFor(name) {
  for (var i = 0; i < PRESET_REWARDS.length; i++) {
    if (PRESET_REWARDS[i].name === name) return PRESET_REWARDS[i];
  }
  return null;
}
function daysFor(cost, avg) {
  if (!avg) return 0;
  return Math.round((cost / avg) * 10) / 10;
}
function presetProjection() {
  var cur = sumScores(scores());
  var next = sumScores(scoreAll(state.records, PRESET));
  var spent = state.redeems.reduce(function (a, r) { return a + (Number(r.cost) || 0); }, 0);
  var avgNext = next.days ? next.points / next.days : 0;
  var avgCur = cur.days ? cur.points / cur.days : 0;
  return { cur: cur, next: next, spent: spent, avgNext: avgNext, avgCur: avgCur };
}

function modalPreset() {
  var s = state.settings;
  var p = presetProjection();
  var rows = [
    ['番茄时长', s.pomodoroMin + ' 分钟', PRESET.pomodoroMin + ' 分钟'],
    ['每番茄积分', s.pointsPerPomodoro + ' 分', PRESET.pointsPerPomodoro + ' 分'],
    ['每日目标', s.dailyGoal + ' 个', PRESET.dailyGoal + ' 个'],
    ['每日积分上限', s.dailyCap ? s.dailyCap + ' 分' : '不限', PRESET.dailyCap + ' 分'],
    ['连击加成', s.streakBonus ? s.streakBonus + ' 分/档' : '关闭', PRESET.streakBonus + ' 分/档（+1/+2/+3）']
  ];
  var body = '<div class="preset-tbl-wrap"><table class="preset-tbl"><thead><tr><th>规则</th><th class="num">现在</th><th class="num">推荐</th></tr></thead><tbody>';
  rows.forEach(function (r) {
    body += '<tr><td>' + r[0] + '</td><td class="num">' + r[1] + '</td><td class="num strong">' + r[2] + '</td></tr>';
  });
  body += '</tbody></table></div>';

  body += '<div class="hintline">按现有 ' + p.cur.days + ' 天记录测算：总积分 <b>' + p.cur.points + ' → ' + p.next.points +
    '</b>（其中连击 +' + p.next.bonus + '，番茄 ' + p.cur.pomo + ' → ' + p.next.pomo + '），可用余额 <b>' +
    (p.cur.points + summary().bonusIn - p.spent) + ' → ' + (p.next.points + summary().bonusIn - p.spent) + '</b>。</div>';

  body += '<label class="chk"><input type="checkbox" id="presetReprice"> 同时按推荐配置覆盖同名奖励价格（会改现价）</label>';
  body += '<div class="preset-tbl-wrap"><table class="preset-tbl"><thead><tr><th>奖励</th><th class="num">现价</th><th class="num">新价</th><th class="num">现需</th><th class="num">新需</th></tr></thead><tbody>';
  state.rewards.forEach(function (rw) {
    if (isDailyReward(rw)) {
      body += '<tr><td>' + esc(rw.name) + '</td><td class="num">0</td><td class="num muted">日常项</td><td class="num muted">—</td><td class="num muted">—</td></tr>';
      return;
    }
    var pr = presetFor(rw.name);
    if (!pr) {
      body += '<tr><td>' + esc(rw.name) + '</td><td class="num">' + rw.cost + '</td><td class="num muted">不调整</td><td class="num">' +
        daysFor(rw.cost, p.avgCur) + ' 天</td><td class="num">' + daysFor(rw.cost, p.avgNext) + ' 天</td></tr>';
      return;
    }
    body += '<tr><td>' + esc(rw.name) + '</td><td class="num">' + rw.cost + '</td><td class="num strong">' + pr.cost +
      '</td><td class="num muted">' + daysFor(rw.cost, p.avgCur) + ' 天</td><td class="num">' + daysFor(pr.cost, p.avgNext) + ' 天</td></tr>';
  });
  body += '</tbody></table></div>';
  body += '<p class="tip">积分是派生值，把参数改回旧值即可完全恢复；奖励价格会写入数据，需要手动改回（上表已列现价）。</p>';

  var foot = '<button class="btn" type="button" data-act="modal-close">取消</button>' +
    '<button class="btn" type="button" data-act="preset-backup">先导出备份</button>' +
    '<button class="btn primary" type="button" data-act="preset-apply">应用推荐配置</button>';
  return shell('推荐配置', body, foot, true);
}

function applyRepriceLocal() {
  state.rewards = state.rewards.map(function (rw) {
    if (isDailyReward(rw)) return rw;
    var pr = presetFor(rw.name);
    return pr ? Object.assign({}, rw, { cost: pr.cost }) : rw;
  });
}

async function applyPreset() {
  var box = $('#presetReprice');
  var reprice = box ? box.checked : false;
  var btn = $('.modal-foot .btn.primary');
  if (btn) { btn.disabled = true; btn.textContent = '应用中…'; }
  try {
    if (state.mode === 'local') {
      state.settings = Object.assign({}, PRESET, {
        dailyBudget: state.settings.dailyBudget || 0,
        boxDay: state.settings.boxDay, boxWeek: state.settings.boxWeek, boxMonth: state.settings.boxMonth
      });
      if (reprice) applyRepriceLocal();
      markSeen30();
      persist(); closeModal(); render();
      toast('已应用推荐配置');
      return;
    }
    await withSync(async function () {
      await Repo.saveSettings(Object.assign({}, PRESET, {
        dailyBudget: state.settings.dailyBudget || 0,
        boxDay: state.settings.boxDay, boxWeek: state.settings.boxWeek, boxMonth: state.settings.boxMonth
      }));
      if (!reprice) return;
      for (var i = 0; i < state.rewards.length; i++) {
        var rw = state.rewards[i];
        if (isDailyReward(rw)) continue;
        var pr = presetFor(rw.name);
        if (pr && rw.cid != null) await Repo.updateReward({ cid: rw.cid, name: rw.name, cost: pr.cost, kind: rw.kind });
      }
    });
    applyCloud(await loadCloud());
    markSeen30();
    persist(); closeModal(); render();
    toast(settingsDegraded ? '配置已应用，但云端未存储上限/连击字段' : '已应用推荐配置');
  } catch (e) {
    if (btn) { btn.disabled = false; btn.textContent = '应用推荐配置'; }
    toast(e.message || '应用失败，请重试');
  }
}
