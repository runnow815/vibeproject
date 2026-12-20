'use strict';

function modalAccount() {
  if (state.mode === 'local') {
    var lb = '<div class="acc-row"><span class="badge">本</span>' +
      '<div><b>本地模式</b><small>未登录，数据只保存在这台设备</small></div></div>' +
      '<div class="divider"></div>' +
      '<div class="acc-line"><span>存储位置</span><b>本机浏览器</b></div>' +
      '<div class="acc-line"><span>本地数据</span><b>' + state.records.length + ' 条记录 · ' + state.redeems.length + ' 次兑换</b></div>' +
      '<p class="tip">清理浏览器数据、换设备或换浏览器都会丢失。需要跨设备时登录云端，本地已有数据会上传到你的账号。</p>';
    return shell('账号',
      lb,
      '<button class="btn" type="button" data-act="modal-close">关闭</button>' +
      '<button class="btn primary" type="button" data-act="go-cloud">登录并同步到云端</button>');
  }
  var u = auth.user || {};
  var name = u.name || 'WorkBuddy 用户';
  var body = '<div class="acc-row"><span class="badge">' + esc(name.slice(0, 1)) + '</span>' +
    '<div><b>' + esc(name) + '</b><small>已使用 WorkBuddy 账号登录</small></div></div>' +
    '<div class="divider"></div>' +
    '<div class="acc-line"><span>同步状态</span><b>' + syncText() + '</b></div>' +
    '<div class="acc-line"><span>云端数据</span><b>' + state.records.length + ' 条记录 · ' + state.redeems.length + ' 次兑换</b></div>' +
    '<div class="acc-line"><span>存储位置</span><b>WorkBuddy 云服务</b></div>' +
    '<p class="tip">每次修改都会立即写入云端，换设备登录同一账号即可继续。导出 JSON 仍可作为本地备份。</p>';
  var foot = '<button class="btn" type="button" data-act="modal-close">关闭</button>' +
    '<button class="btn danger" type="button" data-act="signout">退出登录</button>';
  return shell('账号', body, foot);
}

function modalConfirm() {
  var m = state.modal;
  var body = '<div class="confirm-title">' + esc(m.title) + '</div><div class="confirm-msg">' + m.msg + '</div>';
  var foot = '<button class="btn" type="button" data-act="modal-close">取消</button>' +
    '<button class="btn ' + (m.danger ? 'danger' : 'primary') + '" type="button" data-act="confirm-ok">' + esc(m.okText || '确认') + '</button>';
  return shell('操作确认', body, foot);
}

/* ================= 弹窗绑定 ================= */
function bindModal() {
  var m = state.modal;
  if (!m) return;
  if (m.type === 'batch') bindBatch();
  else if (m.type === 'record') bindRecord();
  else if (m.type === 'reward') bindReward();
  else if (m.type === 'manual') bindManual();
  else if (m.type === 'settings') bindSettings();
}

function calcPreview() {
  var form = $('#recForm');
  if (!form) return;
  var fd = new FormData(form);
  var min = Math.round((Number(fd.get('hours')) || 0) * 60 + (Number(fd.get('mins')) || 0));
  var day = String(fd.get('date') || '');
  var editingId = state.modal ? state.modal.id : null;
  var mm = /^\d{4}-\d{2}-\d{2}$/.test(day) ? previewScore(day, min, editingId) : scoreOne({ minutes: min });
  var strip = $('#calcStrip');
  if (strip) {
    var extra = [];
    if (mm.bonus) extra.push('连击 +' + mm.bonus);
    if (mm.capped < mm.base) extra.push('已封顶（上限 ' + state.settings.dailyCap + ' 分）');
    strip.innerHTML = '总时长 <b>' + fmtHMShort(min) + '</b><i>·</i>番茄钟 <b>' + mm.pomo +
      '</b> 个<i>·</i>本日积分 <b>' + mm.points + '</b> 分' +
      (extra.length ? '<i>·</i><span class="muted">' + extra.join('，') + '</span>' : '');
  }
  var d = fd.get('date');
  if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
    var hint = $('#dowHint');
    if (hint) hint.textContent = '周' + weekday(d);
  }
}

function setSaving(on, text) {
  var btn = $('.modal-foot .btn.primary');
  if (!btn) return;
  if (on) {
    if (!btn.dataset.label) btn.dataset.label = btn.textContent;
    btn.disabled = true;
    btn.textContent = text || '保存中…';
  } else {
    btn.disabled = false;
    if (btn.dataset.label) btn.textContent = btn.dataset.label;
  }
}

function bindRecord() {
  var form = $('#recForm');
  if (!form) return;
  form.addEventListener('input', calcPreview);
  form.addEventListener('change', calcPreview);
  form.addEventListener('click', function (e) {
    var add = e.target.closest('[data-item-add]');
    if (add) {
      var list = $('#itemList');
      list.insertAdjacentHTML('beforeend', itemRow(''));
      var last = list.lastElementChild.querySelector('input');
      if (last) last.focus();
      calcPreview();
      return;
    }
    var del = e.target.closest('[data-item-del]');
    if (del) {
      var row = del.closest('.item-row');
      var rows = $$('#itemList .item-row');
      if (rows.length > 1) row.remove();
      else row.querySelector('input').value = '';
      calcPreview();
    }
  });
  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    var fd = new FormData(form);
    var date = String(fd.get('date') || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { toast('请选择正确的日期'); return; }
    var editingId = state.modal.id;
    var dup = null;
    state.records.forEach(function (r) { if (r.date === date && r.id !== editingId) dup = r; });
    if (dup) { toast('该日期已有记录，请直接编辑 ' + fmtMD(date) + ' 那一条'); return; }
    var minutes = Math.round((Number(fd.get('hours')) || 0) * 60 + (Number(fd.get('mins')) || 0));
    if (minutes > 1440) { toast('单日时长不能超过 24 小时'); return; }
    var items = $$('#itemList input').map(function (i) { return i.value.trim(); }).filter(Boolean);
    var subject = String(fd.get('subject') || '').trim();
    var note = String(fd.get('note') || '').trim();
    setSaving(true);
    try {
      if (editingId) {
        var rec = null;
        state.records.forEach(function (r) { if (r.id === editingId) rec = r; });
        if (!rec) throw new Error('这条记录已不存在，请刷新页面');
        var cid = rec.cid;
        if (!cid && state.mode !== 'local') {
          try {
            applyCloud(await loadCloud());
            var match = null;
            state.records.forEach(function (r) { if (r.date === rec.date) match = r; });
            if (match) { rec = match; cid = match.cid; }
          } catch (e) { /* 拉不到就降级为插入 */ }
        }
        if (cid) {
          await withSync(function () {
            return Repo.updateRecord({ cid: cid, date: date, items: items, subject: subject, minutes: minutes, note: note });
          });
          rec.date = date; rec.items = items; rec.subject = subject; rec.minutes = minutes; rec.note = note;
        } else {
          var createdFix = await withSync(function () {
            return Repo.insertRecord({ date: date, items: items, subject: subject, minutes: minutes, note: note });
          });
          var idx = state.records.indexOf(rec);
          var fixed = { id: 'c' + createdFix.id, cid: createdFix.id, date: date, items: items, subject: subject, minutes: minutes, note: note, created: Date.now() };
          if (idx >= 0) state.records[idx] = fixed; else state.records.push(fixed);
        }
      } else {
        var created = await withSync(function () {
          return Repo.insertRecord({ date: date, items: items, subject: subject, minutes: minutes, note: note });
        });
        state.records.push({ id: 'c' + created.id, cid: created.id, date: date, items: items, subject: subject, minutes: minutes, note: note, created: Date.now() });
      }
      persist();
      closeModal();
      render();
      toast(editingId ? '记录已更新' : '已添加 ' + fmtMD(date) + ' 的记录');
    } catch (err) {
      setSaving(false);
      toast(err.message || '保存失败，请重试');
    }
  });
  calcPreview();
}

function rwPreview(fill) {
  var dEl = $('#rwDays'), fEl = $('#rwFixed'), cEl = $('#rwCost'), hint = $('#rwHint');
  if (!dEl || !hint) return null;
  var dv = Number(dEl.value) || 0;
  var fv = fEl ? Math.max(0, Number(fEl.value) || 0) : 0;
  var avg = avgEarn();
  var net = Math.max(0, avg - fv);
  var oldCost = Math.max(1, Math.round(dv * avg));
  var newCost = Math.max(1, Math.round(net * dv));
  var html;
  if (dv <= 0) html = '日常总开销 ' + Math.round(dailyOverhead()) + ' 分，毛日均 ' + one(avg) + ' 分；填天数后实时预览。';
  else if (net <= 0) html = '日均 ' + one(avg) + ' 分已被固定开销 ' + fv + ' 分吃掉，先把固定花降到 ' + Math.floor(avg) + ' 分以下，或加长天数。';
  else if (fv > 0) html = '（日均 ' + one(avg) + ' − 固定 ' + fv + '）× ' + dv + ' 天 ≈ <b>' + newCost + '</b> 分；不扣固定开销为 ' + oldCost + ' 分（多 ' + (oldCost - newCost) + ' 分）。';
  else html = '日均 ' + one(avg) + ' × ' + dv + ' 天 ≈ <b>' + oldCost + '</b> 分。';
  hint.innerHTML = html;
  if (fill && dv > 0 && net > 0 && cEl) { cEl.value = newCost; hint.innerHTML += ' 已填入。'; }
  return { days: dv, fixed: fv, net: net, cost: newCost };
}

function bindReward() {
  var form = $('#rwForm');
  if (!form) return;
  ['#rwDays', '#rwFixed'].forEach(function (sel) {
    var el = $(sel);
    if (el) el.addEventListener('input', function () { rwPreview(false); });
  });
  rwPreview(false);
  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    var fd = new FormData(form);
    var name = String(fd.get('name') || '').trim();
    var cost = Math.round(Number(fd.get('cost')) || 0);
    var kind = normKind(state.modal.draft.kind);
    if (!name) { toast('请填写奖励名称'); return; }
    if (kind === 'extra' && cost < 1) { toast('所需积分需大于 0'); return; }
    var payloadCost = kind === 'daily' ? 0 : cost;
    var id = state.modal.id;
    setSaving(true);
    try {
      if (id) {
        var rw = null;
        state.rewards.forEach(function (r) { if (r.id === id) rw = r; });
        if (!rw) throw new Error('这个奖励已不存在，请刷新页面');
        await withSync(function () { return Repo.updateReward({ cid: rw.cid, name: name, cost: payloadCost, kind: kind }); });
        rw.name = name; rw.cost = payloadCost; rw.kind = kind;
      } else {
        var createdRw = await withSync(function () { return Repo.insertReward({ name: name, cost: payloadCost, kind: kind }); });
        state.rewards.push({ id: 'c' + createdRw.id, cid: createdRw.id, name: name, cost: payloadCost, kind: kind });
      }
      persist(); closeModal(); render();
      toast(id ? '奖励项目已更新' : (kind === 'daily' ? '已添加日常项' : '已添加奖励项目'));
    } catch (err) {
      setSaving(false);
      toast(err.message || '保存失败，请重试');
    }
  });
}

function bindManual() {
  var form = $('#manForm');
  if (!form) return;
  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    var fd = new FormData(form);
    var name = String(fd.get('name') || '').trim();
    var cost = Math.round(Number(fd.get('cost')) || 0);
    var date = String(fd.get('date') || todayISO());
    if (!name) { toast('请填写物品名称'); return; }
    if (cost < 1) { toast('消耗积分需大于 0'); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { toast('请选择兑换日期'); return; }
    setSaving(true);
    try {
      var createdRd = await withSync(function () {
        return Repo.insertRedeem({ name: name, cost: cost, date: date, rewardCid: null, kind: 'extra' });
      });
      state.redeems.push({ id: 'c' + createdRd.id, cid: createdRd.id, name: name, cost: cost, date: date, rewardId: null, kind: 'extra' });
      persist(); closeModal(); render();
      toast('已记录兑换：' + name);
    } catch (err) {
      setSaving(false);
      toast(err.message || '保存失败，请重试');
    }
  });
}

function bindSettings() {
  var form = $('#setForm');
  if (!form) return;
  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    var fd = new FormData(form);
    var next = normSettings({
      pomodoroMin: fd.get('pomodoroMin'),
      pointsPerPomodoro: fd.get('pointsPerPomodoro'),
      dailyGoal: fd.get('dailyGoal'),
      dailyCap: fd.get('dailyCap'),
      streakBonus: fd.get('streakBonus'),
      dailyBudget: fd.get('dailyBudget'),
      boxDay: fd.get('boxDay'),
      boxWeek: fd.get('boxWeek'),
      boxMonth: fd.get('boxMonth')
    });
    setSaving(true);
    try {
      await withSync(function () { return Repo.saveSettings(next); });
      state.settings = next;
      persist(); closeModal(); render();
      toast(settingsDegraded ? '云端暂不支持新规则字段，已保存基础设置' : '设置已保存，积分已按新规则重算');
    } catch (err) {
      setSaving(false);
      toast(err.message || '保存失败，请重试');
    }
  });
}

/* ================= 弹窗开关 ================= */
function openModal(cfg) { state.modal = cfg; renderModal(); }
function closeModal() { state.modal = null; renderModal(); }

function openRecord(id, presetDate) {
  var draft;
  if (id) {
    var rec = null;
    state.records.forEach(function (r) { if (r.id === id) rec = r; });
    if (!rec) { toast('记录不存在'); return; }
    draft = { date: rec.date, items: rec.items.slice(), subject: rec.subject, minutes: rec.minutes, note: rec.note };
  } else {
    draft = { date: presetDate || todayISO(), items: [''], subject: '', minutes: 0, note: '' };
  }
  openModal({ type: 'record', id: id || null, draft: draft });
}

function confirmAction(o) {
  openModal({ type: 'confirm', title: o.title || '确认操作', msg: o.msg, okText: o.okText, danger: !!o.danger, onOk: o.onOk });
}

/* ================= 数据动作 ================= */
function download(filename, content, mime) {
  var blob = new Blob([content], { type: mime });
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 120);
}

function exportJSON() {
  var data = {
    v: 1,
    exportedAt: new Date().toISOString(),
    records: state.records,
    rewards: state.rewards,
    redeems: state.redeems,
    bonuses: state.bonuses,
    settings: state.settings
  };
  download('积分系统_备份_' + todayISO() + '.json', JSON.stringify(data, null, 2), 'application/json');
  toast('已导出 JSON 备份');
}

function exportCSV() {
  var cmap = cumulativeMap();
  var head = ['日期', '星期', '学习内容1', '学习内容2', '学习内容3', '学习内容4', '科目分类', '番茄钟数(' + state.settings.pomodoroMin + 'min)', '本日积分', '累计总积分', '备注', '时长(min)', 'h', 'min'];
  var body = sortedRecords().map(function (r) {
    var m = metrics(r);
    var items = r.items.slice();
    while (items.length < 4) items.push('');
    return [r.date, '周' + weekday(r.date)].concat(items.slice(0, 4), [
      r.subject || '', m.pomo, m.points, cmap[r.id], r.note || '', m.minutes, Math.floor(m.minutes / 60), m.minutes % 60
    ]);
  });
  var csv = '\uFEFF' + [head].concat(body).map(function (row) {
    return row.map(function (v) {
      var s = String(v == null ? '' : v);
      return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    }).join(',');
  }).join('\r\n');
  download('积分系统_' + todayISO() + '.csv', csv, 'text/csv;charset=utf-8');
  toast('已导出 CSV，可直接用 Excel 打开');
}
