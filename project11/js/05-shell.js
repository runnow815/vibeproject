'use strict';

/* ================= 渲染：外壳 ================= */
var TABS = [
  { id: 'dash', label: '总览', icon: IC.grid },
  { id: 'growth', label: '成长', icon: IC.spark },
  { id: 'ledger', label: '每日流水', icon: IC.list },
  { id: 'account', label: '积分账户', icon: IC.wallet },
  { id: 'rules', label: '兑换价目', icon: IC.gift }
];

var TAB_HEAD = {
  dash: '学习总览',
  growth: '成长体系',
  ledger: '每日流水',
  account: '积分账户',
  rules: '兑换价目'
};

function headStats(tab) {
  var s = summary();
  var out = [];
  try {
    if (tab === 'dash') {
      var wk = rangeStats(weekKeyOf(todayISO()), addDays(weekKeyOf(todayISO()), 6));
      out = [
        { k: '连续打卡', v: streakInfo().cur, u: '天' },
        { k: '本周学习', v: fmtHMShort(wk.minutes) },
        { k: '可用积分', v: s.balance, u: '分', hl: true, neg: s.balance < 0 }
      ];
    } else if (tab === 'growth') {
      var lv = levelInfo();
      out = [
        { k: '当前等级', v: 'Lv.' + lv.level },
        { k: '累计经验', v: lv.xp.toLocaleString(), u: 'XP' },
        { k: '可领取', v: growthActionable(), u: '项', hl: true, act: 'growth-claim-all' }
      ];
    } else if (tab === 'ledger') {
      var lmk = todayISO().slice(0, 7), mc = 0, mm = 0;
      state.records.forEach(function (r) {
        if (r.date.slice(0, 7) !== lmk) return;
        mc += 1; mm += metrics(r).minutes;
      });
      out = [
        { k: '本月记录', v: mc, u: '条' },
        { k: '本月时长', v: fmtHMShort(mm) },
        { k: '科目', v: subjectList().length, u: '个', hl: true }
      ];
    } else if (tab === 'account') {
      var mk = todayISO().slice(0, 7);
      var mIn = 0, mOut = 0;
      state.records.forEach(function (r) { if (r.date.slice(0, 7) === mk) mIn += metrics(r).points; });
      state.bonuses.forEach(function (b) {
        if (String(b.date).slice(0, 7) !== mk) return;
        var p = Number(b.points) || 0;
        if (p > 0) mIn += p; else mOut += -p;
      });
      state.redeems.forEach(function (r) { if (String(r.date).slice(0, 7) === mk) mOut += Number(r.cost) || 0; });
      out = [
        { k: '本月收入', v: mIn, u: '分' },
        { k: '本月支出', v: mOut, u: '分' },
        { k: '本月净存', v: (mIn - mOut > 0 ? '+' : '') + (mIn - mOut), u: '分', hl: true, neg: mIn - mOut < 0 }
      ];
    } else {
      var dailyN = state.rewards.filter(isDailyReward).length;
      var canN = state.rewards.filter(function (rw) {
        if (isDailyReward(rw)) return false;
        var pay = couponPay(rw.cost).pay;
        return pay > 0 && s.balance >= pay;
      }).length;
      out = [
        { k: '日常项', v: dailyN, u: '项' },
        { k: '可兑换', v: canN, u: '项', hl: true },
        { k: '连续打卡', v: streakInfo().cur, u: '天' }
      ];
    }
  } catch (e) {
    out = [{ k: '可用积分', v: s.balance, u: '分', hl: true }];
  }
  return out;
}

function pageHead() {
  var t = state.ui.tab;
  var title = TAB_HEAD[t] || TAB_HEAD.dash;
  var chips = headStats(t).map(function (x) {
    var inner = '<span>' + esc(x.k) + '</span><b>' + esc(x.v) + (x.u ? '<small>' + esc(x.u) + '</small>' : '') + '</b>';
    if (x.act && Number(x.v) > 0) {
      return '<button type="button" class="ph-stat hl ph-act" data-act="' + esc(x.act) + '" title="一键领取全部可领奖励">' +
        inner + '<em class="ph-go">一键领取 ›</em></button>';
    }
    return '<div class="ph-stat' + (x.hl ? ' hl' : '') + (x.neg ? ' neg' : '') + '">' + inner + '</div>';
  }).join('');
  return '<header class="page-head">' +
    '<div class="ph-copy"><h1>' + esc(title) + '</h1></div>' +
    '<div class="ph-meta">' + chips + '</div>' +
    '</header>';
}

function renderTop() {
  var s = summary();
  $('#topBal').textContent = s.balance;
  var pill = $('#topBal').parentNode;
  if (pill) pill.classList.toggle('neg', s.balance < 0);
  var t = todayISO();
  $('#topSub').textContent = fmtFull(t) + ' 周' + weekday(t) + ' · 已连续 ' + streakInfo().cur + ' 天';
  var chip = $('#userInitial');
  if (chip) {
    var nm = (auth.user && auth.user.name) || '';
    if (state.mode === 'local') {
      chip.textContent = '本';
    } else {
      chip.textContent = nm ? nm.slice(0, 1) : '我';
    }
    var btn = $('#userChip');
    if (btn) {
      btn.title = state.mode === 'local'
        ? '本地模式 · 数据只存这台设备'
        : '账号' + (nm ? ' · ' + nm : '') + ' · ' + syncText();
    }
  }
  renderStatus();
}
function syncState() {
  var d = $('#syncDot');
  return d ? (d.dataset.state || 'idle') : 'idle';
}
function statusText() {
  if (state.mode === 'local') return '本地模式';
  var st = syncState();
  return st === 'busy' ? '同步中…' : st === 'error' ? '同步失败' : st === 'off' ? '未连接云端' : '云端已同步';
}
function renderStatus() {
  var txt = statusText(), st = syncState();
  var chip = $('#syncChip');
  if (chip) {
    chip.dataset.state = state.mode === 'local' ? 'local' : st;
    var sp = chip.querySelector('span');
    if (sp) sp.textContent = txt;
  }
  var fm = $('#footMode');
  if (fm) fm.textContent = txt;
  var fd = $('#footDot');
  if (fd) fd.className = (state.mode === 'local' || st === 'off' || st === 'error') ? 'off' : '';
  var ft = $('#footTime');
  if (ft) {
    var d = new Date();
    ft.textContent = pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
}
function growthActionable() {
  try {
    return boxReadyCount() + boxCarryStates().filter(function (st) { return st.ready; }).length + levelClaimable().length +
      (questState().claimable ? 1 : 0) + (passInfo().canClaim ? 1 : 0) + achvClaimable().length;
  } catch (e) { return 0; }
}
function renderTabs() {
  var dot = growthActionable() > 0;
  $('#tabs').innerHTML = TABS.map(function (t) {
    var d = (t.id === 'growth' && dot) ? '<i class="tab-dot"></i>' : '';
    return '<button class="tab' + (state.ui.tab === t.id ? ' on' : '') + '" data-act="tab" data-id="' + t.id + '"' +
      (state.ui.tab === t.id ? ' aria-current="page"' : '') + '>' + t.icon + '<span>' + t.label + '</span>' + d + '</button>';
  }).join('');
  $('#tabbar').innerHTML = TABS.map(function (t) {
    var d = (t.id === 'growth' && dot) ? '<i class="tab-dot"></i>' : '';
    return '<button class="tb' + (state.ui.tab === t.id ? ' on' : '') + '" data-act="tab" data-id="' + t.id + '"' +
      (state.ui.tab === t.id ? ' aria-current="page"' : '') + '>' + t.icon + '<span>' + t.label + '</span>' + d + '</button>';
  }).join('');
}
function render() {
  renderTop();
  renderTabs();
  var main = $('#main');
  var body;
  if (state.ui.tab === 'dash') body = viewDash();
  else if (state.ui.tab === 'growth') body = viewGrowth();
  else if (state.ui.tab === 'ledger') body = viewLedger();
  else if (state.ui.tab === 'account') body = viewAccount();
  else body = viewRules();
  main.innerHTML = pageHead() + body;
  if (state.ui.tab === 'ledger') renderRows();
  if (state.ui.tab === 'rules') refreshDailyUI();
  var heatEl = main.querySelector('.heat-main');
  if (heatEl && heatEl.scrollWidth > heatEl.clientWidth + 4) heatEl.scrollLeft = heatEl.scrollWidth;
  try { checkAchvUnlock(); } catch (e) { /* 成就提示失败不影响页面 */ }
  try { setTimeout(autoSettleDaily, 700); } catch (e) { /* 自动记日常失败不影响页面 */ }
}
function renderAll() { render(); if (state.modal) renderModal(); }
var lastDaySeen = todayISO();
document.addEventListener('visibilitychange', function () {
  if (document.hidden) return;
  var t = todayISO();
  if (t === lastDaySeen) return;
  lastDaySeen = t;
  renderAll();
});
