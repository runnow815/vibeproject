'use strict';

async function doCommitDaily(daily, vals, sum, opts) {
  var today = todayISO();
  dailyCommitting = true;
  try {
    if (state.mode === 'local') {
      state.redeems = state.redeems.filter(function (rd) { return !(rd.date === today && redeemKind(rd) === 'daily'); });
      daily.forEach(function (rw) {
        var v = vals[rw.id] || 0;
        if (v > 0) state.redeems.push({ id: nextLocalId(), cid: null, name: rw.name, cost: v, date: today, rewardId: rw.id, kind: 'daily' });
      });
      resetDailyDraft(today);
      persist(); render();
      toast((opts && opts.msg) || ('已记入今天 ' + sum + ' 分'));
      return;
    }
    await withSync(async function () {
      for (var i = 0; i < daily.length; i++) {
        var rw = daily[i];
        var v = vals[rw.id] || 0;
        var recs = state.redeems.filter(function (rd) {
          return rd.date === today && redeemKind(rd) === 'daily' && redeemMatchesReward(rd, rw);
        });
        if (v <= 0) {
          for (var a = 0; a < recs.length; a++) await Repo.deleteRedeem(recs[a].cid);
        } else if (recs.length) {
          await Repo.updateRedeem({ cid: recs[0].cid, name: rw.name, cost: v });
          for (var b = 1; b < recs.length; b++) await Repo.deleteRedeem(recs[b].cid);
        } else {
          await Repo.insertRedeem({ name: rw.name, cost: v, date: today, rewardCid: rw.cid, kind: 'daily' });
        }
      }
    });
    applyCloud(await loadCloud());
    resetDailyDraft(today);
    persist(); render();
    toast((opts && opts.msg) || ('已记入今天 ' + sum + ' 分'));
  } catch (e) {
    try { applyCloud(await loadCloud()); persist(); render(); } catch (e2) { /* 忽略 */ }
    toast(e.message || '提交失败，请重试');
  } finally {
    dailyCommitting = false;
  }
}

/* 今日零花：只提示不拦截 */
function spendBarHtml(spent, budget, avg, split) {
  var pct = Math.min(100, Math.round(spent / budget * 100));
  var over = spent > budget;
  var sp = split || { daily: 0, extra: 0 };
  return '<div class="card spend-bar' + (over ? ' over' : '') + '">' +
    '<div class="sb-main">' + IC.wallet + '今日零花 <b>' + spent + '</b><span>/ ' + budget + ' 分</span></div>' +
    '<div class="sb-track"><i style="width:' + (spent ? Math.max(4, pct) : 0) + '%"></i></div>' +
    '<div class="sb-hint">' +
      '<span class="sb-split">日常 <b>' + sp.daily + '</b> + 额外 <b>' + sp.extra + '</b></span>' +
      (over ? '<span class="sb-warn">超建议 ' + (spent - budget) + ' 分，仍可兑换；想早点换大件就先收一收</span>' : '') +
      '<span class="sb-formula">建议上限 = ' + budgetBasis(avg) + '</span>' +
    '</div></div>';
}

/* ================= Toast ================= */
var toastTimer = null;
function toast(msg) {
  var el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2400);
}

/* ================= 弹窗 ================= */
function shell(title, body, foot, wide) {
  return '<div class="modal-mask" data-act="mask">' +
    '<div class="modal' + (wide ? ' wide' : '') + '" role="dialog" aria-modal="true">' +
    '<div class="modal-head"><h3>' + esc(title) + '</h3><button class="icon-btn sm" data-act="modal-close" aria-label="关闭">' + IC.x + '</button></div>' +
    '<div class="modal-body">' + body + '</div>' +
    (foot ? '<div class="modal-foot">' + foot + '</div>' : '') +
    '</div></div>';
}

function renderModal() {
  var root = $('#modalRoot');
  if (!state.modal) {
    root.innerHTML = '';
    document.body.classList.remove('lock');
    return;
  }
  document.body.classList.add('lock');
  var m = state.modal, html = '';
  var oldBody = root.querySelector('.modal-body');
  var oldTabs = root.querySelector('.achv-tabs');
  var keepBody = (m.type === 'achv' && oldBody) ? oldBody.scrollTop : 0;
  var keepTabs = (m.type === 'achv' && oldTabs) ? oldTabs.scrollLeft : 0;
  if (m.type === 'record') html = modalRecord();
  else if (m.type === 'reward') html = modalReward();
  else if (m.type === 'manual') html = modalManual();
  else if (m.type === 'settings') html = modalSettings();
  else if (m.type === 'account') html = modalAccount();
  else if (m.type === 'box') html = modalBox();
  else if (m.type === 'badges') html = modalBadges();
  else if (m.type === 'achv') html = modalAchv();
  else if (m.type === 'preset') html = modalPreset();
  else if (m.type === 'batch') html = modalBatch();
  else if (m.type === 'confirm') html = modalConfirm();
  root.innerHTML = html;
  var nb = root.querySelector('.modal-body');
  if (nb && keepBody) nb.scrollTop = keepBody;
  var nt = root.querySelector('.achv-tabs');
  if (nt) {
    var on = nt.querySelector('.chip-btn.on');
    if (on) nt.scrollLeft = Math.max(0, on.offsetLeft - 10);
    else if (keepTabs) nt.scrollLeft = keepTabs;
  }
  bindModal();
}

function itemRow(v) {
  return '<div class="item-row"><input type="text" value="' + esc(v || '') + '" placeholder="如：精读一篇阅读 / 数据结构第三章">' +
    '<button type="button" class="icon-btn sm danger" data-item-del aria-label="删除这条">' + IC.minus + '</button></div>';
}
function hPart(min) { return Math.floor((min || 0) / 60); }
function mPart(min) { return (min || 0) % 60; }

function modalRecord() {
  var m = state.modal;
  var d = m.draft;
  var items = (d.items && d.items.length) ? d.items : [''];
  var body = '<form id="recForm" novalidate>' +
    '<div class="grid2">' +
    '<label class="field"><span>日期 <em class="hint" id="dowHint">周' + weekday(d.date) + '</em></span><input type="date" name="date" value="' + d.date + '" required></label>' +
    '<label class="field"><span>科目分类</span><input type="text" name="subject" value="' + esc(d.subject || '') + '" list="subjectOpts" placeholder="数学 / 英语 / 专业课…"></label>' +
    '</div>' +
    '<datalist id="subjectOpts">' + subjectList(true).map(function (s) { return '<option value="' + esc(s) + '"></option>'; }).join('') + '</datalist>' +
    '<div class="field" style="margin-bottom:14px"><span>学习内容 <em>可添加多条</em></span>' +
    '<div id="itemList">' + items.map(itemRow).join('') + '</div>' +
    '<button type="button" class="add-item" data-item-add>' + IC.plus + '添加一条</button></div>' +
    '<div class="grid2 hm">' +
    '<label class="field"><span>时长（小时）</span><input type="number" name="hours" min="0" max="24" step="0.5" value="' + hPart(d.minutes) + '"></label>' +
    '<label class="field"><span>时长（分钟）</span><input type="number" name="mins" min="0" max="59" step="1" value="' + mPart(d.minutes) + '"></label>' +
    '</div>' +
    '<div class="calc" id="calcStrip"></div>' +
    '<label class="field"><span>备注</span><textarea name="note" rows="2" placeholder="今天的状态、卡点、明天计划…">' + esc(d.note || '') + '</textarea></label>' +
    '</form>';
  var foot = '<button class="btn" type="button" data-act="modal-close">取消</button>' +
    '<button class="btn primary" type="submit" form="recForm">保存记录</button>';
  return shell(m.id ? '编辑记录' : '新增记录', body, foot);
}

function modalBox() {
  var m = state.modal;
  var draw = m.draw || {};
  var label = m.period === 'week' ? '本周' : m.period === 'month' ? '本月' : '今日';
  var body;
  if (m.phase === 'shake') {
    body = '<div class="box-stage"><div class="box-gift shake">' + IC.gift + '</div><p class="box-stage-tip">开启中…</p></div>';
  } else if (m.phase === 'error') {
    body = '<div class="box-stage"><div class="box-gift">' + IC.gift + '</div><p class="box-stage-tip">' + esc(m.err || '开箱失败') + '</p></div>';
  } else {
    var row = m.row || {};
    var meta = row.meta || {};
    var extras = [];
    if (meta.badgeId) extras.push('徽章「' + badgeMeta(meta.badgeId).name + '」' + (meta.badgeDup ? '（重复折算 +5 分）' : ''));
    if (meta.coupon) extras.push('8 折券 ×1 · 下次额外奖励可用');
    body = '<div class="box-stage">' +
      '<div class="box-rarity ' + (meta.rarity || 'common') + '">' + (draw.name || '普通') + '</div>' +
      '<div class="box-gain">+' + (row.points || 0) + '<small>分</small></div>' +
      (extras.length ? '<div class="box-extra">' + extras.map(esc).join('<br>') + '</div>' : '') +
      '<p class="box-stage-tip">' + (m.foreign ? '这个盒子已经开过，以下是原结果' : '已记入奖励账本') + '</p>' +
      '</div>';
  }
  var foot = '';
  if (m.phase === 'error') foot = '<button class="btn" data-act="modal-close">关闭</button><button class="btn primary" data-act="box-retry">重试</button>';
  else if (m.phase === 'reveal') foot = '<button class="btn primary" data-act="modal-close">收下</button>';
  return shell('学习盲盒 · ' + label, body, foot);
}

function modalBadges() {
  var owned = ownedBadges();
  var counts = {};
  state.bonuses.forEach(function (b) {
    if (b.kind === 'box' && b.meta && b.meta.badgeId) counts[b.meta.badgeId] = (counts[b.meta.badgeId] || 0) + 1;
  });
  var grid = BOX_BADGES.map(function (b) {
    var n = counts[b.id] || 0;
    return '<div class="bg-item' + (n ? ' on' : '') + '">' +
      '<span class="bchip' + (n ? ' on' : '') + '" style="' + (n ? 'background:' + b.color + ';border-color:' + b.color : '') + ';width:40px;height:40px;font-size:var(--fs-3)">' + (n ? b.ch : '?') + '</span>' +
      '<b>' + esc(b.name) + '</b><small>' + (n ? '已获得 ' + n + ' 次' : '未获得') + '</small></div>';
  }).join('');
  var recent = state.bonuses.filter(function (b) { return b.kind === 'box'; })
    .sort(function (a, b) { return (b.at || 0) - (a.at || 0); }).slice(0, 10);
  var list = recent.length ? '<div class="bg-recent">' + recent.map(function (b) {
    return '<div class="bg-row"><span>' + fmtMD(b.date) + '</span><span>' + (b.meta && b.meta.period === 'week' ? '周盒' : b.meta && b.meta.period === 'month' ? '月盒' : '日盒') +
      '</span><b>+' + (b.points || 0) + '</b></div>';
  }).join('') + '</div>' : '<p class="tip">还没有开过盲盒。</p>';
  var body = '<div class="bg-grid">' + grid + '</div><div class="divider"></div>' +
    '<div style="font-size:var(--fs-1);font-weight:600;color:var(--ink-2);margin-bottom:8px">最近开箱</div>' + list;
  return shell('盲盒徽章', body, '<button class="btn" data-act="modal-close">关闭</button>', true);
}

function modalReward() {
  var m = state.modal, d = m.draft;
  var kind = normKind(d.kind);
  var body = '<form id="rwForm" novalidate>' +
    '<div class="seg" id="rwSeg">' +
    '<button type="button" data-act="rw-kind" data-id="daily" class="' + (kind === 'daily' ? 'on' : '') + '">日常奖励</button>' +
    '<button type="button" data-act="rw-kind" data-id="extra" class="' + (kind === 'extra' ? 'on' : '') + '">额外奖励</button>' +
    '</div>' +
    '<label class="field" style="margin-bottom:14px"><span>奖励名称</span><input type="text" name="name" value="' + esc(d.name || '') + '" placeholder="如：游戏 / 奶茶一杯" maxlength="20"></label>' +
    '<div id="rwExtraBlock"' + (kind === 'daily' ? ' hidden' : '') + '>' +
    '<label class="field"><span>所需积分</span><input type="number" name="cost" id="rwCost" min="1" step="1" value="' + (d.cost != null ? d.cost : 80) + '"></label>' +
    '<div class="grid2" style="margin-top:14px">' +
    '<label class="field"><span>期望攒几天 <em class="hint">从 0 算</em></span><input type="number" id="rwDays" min="0.5" max="99" step="0.5" placeholder="如 3"></label>' +
    '<label class="field"><span>每天固定花 <em class="hint">分，默认日常总开销</em></span><input type="number" id="rwFixed" min="0" max="9999" step="1" value="' + Math.round(dailyOverhead()) + '"></label>' +
    '</div>' +
    '<button type="button" class="btn block" data-act="suggest-cost" style="margin-top:10px">按天数定价</button>' +
    '<p class="tip" id="rwHint">日常总开销 ' + Math.round(dailyOverhead()) + ' 分，毛日均 ' + one(avgEarn()) + ' 分；填天数后实时预览。</p>' +
    '<p class="tip">攒够所需积分即可兑换一次，会立即写入台账。</p>' +
    '</div>' +
    '<p class="tip" id="rwDailyNote"' + (kind === 'daily' ? '' : ' hidden') + '>日常奖励不设单价，直接填分；每天在价目页填好，点一次「记入今天」。</p>' +
    '</form>';
  var foot = '<button class="btn" type="button" data-act="modal-close">取消</button>' +
    '<button class="btn primary" type="submit" form="rwForm">保存</button>';
  return shell(m.id ? '编辑奖励项目' : '新增奖励项目', body, foot);
}

function modalManual() {
  var m = state.modal, d = m.draft;
  var body = '<form id="manForm" novalidate>' +
    '<label class="field" style="margin-bottom:14px"><span>物品 / 事项</span><input type="text" name="name" value="' + esc(d.name || '') + '" placeholder="如：奶茶一杯"></label>' +
    '<div class="grid2">' +
    '<label class="field"><span>消耗积分</span><input type="number" name="cost" min="1" step="1" value="' + (d.cost || 80) + '"></label>' +
    '<label class="field"><span>兑换日期</span><input type="date" name="date" value="' + (d.date || todayISO()) + '"></label>' +
    '</div>' +
    '<p class="tip">补录会直接从可用余额中扣减；删除台账记录可退回积分。</p>' +
    '</form>';
  var foot = '<button class="btn" type="button" data-act="modal-close">取消</button>' +
    '<button class="btn primary" type="submit" form="manForm">记录兑换</button>';
  return shell('补录兑换记录', body, foot);
}

function modalSettings() {
  var s = state.settings;
  var body = '<form id="setForm" novalidate>' +
    '<div class="grid3">' +
    '<label class="field"><span>番茄时长 <em class="hint">分钟</em></span><input type="number" name="pomodoroMin" min="5" max="120" step="1" value="' + s.pomodoroMin + '"></label>' +
    '<label class="field"><span>每番茄积分 <em class="hint">分</em></span><input type="number" name="pointsPerPomodoro" min="0.5" max="20" step="0.5" value="' + s.pointsPerPomodoro + '"></label>' +
    '<label class="field"><span>每日目标 <em class="hint">个</em></span><input type="number" name="dailyGoal" min="1" max="60" step="1" value="' + s.dailyGoal + '"></label>' +
    '</div>' +
    '<div class="grid2">' +
    '<label class="field"><span>每日积分上限 <em class="hint">分，0 = 不限</em></span><input type="number" name="dailyCap" min="0" max="999" step="5" value="' + s.dailyCap + '"></label>' +
    '<label class="field"><span>连击加成 <em class="hint">分/档/天</em></span><input type="number" name="streakBonus" min="0" max="10" step="1" value="' + s.streakBonus + '"></label>' +
    '</div>' +
    '<label class="field" style="margin-top:14px"><span>建议每日零花 <em class="hint">分；留空 = 日均 35%（现在 ' + dailyBudget() + ' 分）</em></span>' +
    '<input type="number" name="dailyBudget" min="0" max="9999" step="1" value="' + (Number(s.dailyBudget) > 0 ? s.dailyBudget : '') + '" placeholder="' + dailyBudget() + '"></label>' +
    '<div class="grid3" style="margin-top:14px">' +
    '<label class="field"><span>日盒阈值 <em class="hint">分钟，0 = 关</em></span><input type="number" name="boxDay" min="0" max="1440" step="10" value="' + s.boxDay + '"></label>' +
    '<label class="field"><span>周盒阈值 <em class="hint">分钟，0 = 关</em></span><input type="number" name="boxWeek" min="0" max="10080" step="60" value="' + s.boxWeek + '"></label>' +
    '<label class="field"><span>月盒阈值 <em class="hint">分钟，0 = 关</em></span><input type="number" name="boxMonth" min="0" max="44640" step="120" value="' + s.boxMonth + '"></label>' +
    '</div>' +
    '<button type="button" class="btn" data-act="preset-open" style="margin-bottom:2px;margin-top:14px">一键推荐配置</button>' +
    '<p class="tip">番茄钟 = ROUND(时长 ÷ 番茄时长)；本日积分 = 番茄 × 每番茄积分，受每日上限约束；连续打卡额外加成（3 / 7 / 14 天 → +1 / +2 / +3 档）。改动后历史积分会立即重算。</p>' +
    '</form>' +
    '<div class="divider"></div>' +
    '<div style="font-size:var(--fs-1);font-weight:600;color:var(--ink-2);margin-bottom:10px">数据管理</div>' +
    '<div class="data-actions">' +
    '<button class="btn" data-act="export-json">导出 JSON</button>' +
    '<button class="btn" data-act="export-csv">导出 CSV</button>' +
    '<button class="btn" data-act="import-json">导入 JSON</button>' +
    '<button class="btn" data-act="reset-seed">恢复初始数据</button>' +
    '<button class="btn danger" data-act="clear-all">清空全部</button>' +
    '</div>' +
    '<p class="tip">云端模式下数据存在你的账号里；本地模式只存在这台浏览器。CSV 导出列与原始表格一致，可直接用 Excel 打开。</p>';
  var foot = '<button class="btn" type="button" data-act="modal-close">关闭</button>' +
    '<button class="btn primary" type="submit" form="setForm">保存设置</button>';
  return shell('设置与数据', body, foot, true);
}

function syncText() {
  var d = $('#syncDot');
  var st = d ? d.dataset.state : 'idle';
  return st === 'busy' ? '同步中…' : st === 'error' ? '同步失败' : st === 'off' ? '未连接' : '已同步';
}
