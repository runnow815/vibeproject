'use strict';

/* ================= 视图：每日流水 ================= */
function viewLedger() {
  var u = state.ui;
  var today = todayISO();
  var is7 = u.from === addDays(today, -6) && u.to === today;
  var is30 = u.from === addDays(today, -29) && u.to === today;
  var isAll = !u.from && !u.to;
  var subs = subjectList();

  var h = '';
  h += '<div class="card toolbar">';
  h += '<div class="tb-row">';
  h += '<div class="search">' + IC.search + '<input type="text" id="q" placeholder="搜索学习内容 / 科目 / 备注" value="' + esc(u.q) + '"></div>';
  h += '<button class="btn ghost" data-act="batch-open">批量补记</button>';
  h += '<button class="btn primary" data-act="rec-new">' + IC.plus + '新增记录</button>';
  h += '</div>';
  h += '<div class="tb-row">';
  h += '<select class="sel" id="fSubject" aria-label="科目筛选"><option value="all">全部科目</option>' +
    subs.map(function (s) { return '<option value="' + esc(s) + '"' + (u.subject === s ? ' selected' : '') + '>' + esc(s) + '</option>'; }).join('') +
    '<option value="__none"' + (u.subject === '__none' ? ' selected' : '') + '>未分类</option></select>';
  h += '<div class="chips-group" role="group" aria-label="快捷区间">' +
    '<button class="chip-btn' + (is7 ? ' on' : '') + '" data-act="range" data-id="7">近 7 天</button>' +
    '<button class="chip-btn' + (is30 ? ' on' : '') + '" data-act="range" data-id="30">近 30 天</button>' +
    '<button class="chip-btn' + (isAll ? ' on' : '') + '" data-act="range" data-id="all">全部</button></div>';
  h += '<div class="date-range"><input type="date" id="fFrom" value="' + u.from + '" aria-label="起始日期"><span class="rv">至</span><input type="date" id="fTo" value="' + u.to + '" aria-label="结束日期"></div>';
  h += '<select class="sel" id="fSort" aria-label="排序">' +
    [['date-desc', '日期 · 新→旧'], ['date-asc', '日期 · 旧→新'], ['points-desc', '积分 · 高→低'], ['minutes-desc', '时长 · 长→短'], ['pomo-desc', '番茄 · 多→少']]
      .map(function (o) { return '<option value="' + o[0] + '"' + (u.sort === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') +
    '</select>';
  h += '</div>';
  h += '</div>';
  h += '<div class="card"><div id="ledgerList"></div></div>';
  return h;
}

function filteredList() {
  var u = state.ui;
  var q = u.q.trim().toLowerCase();
  var list = state.records.filter(function (r) {
    if (u.subject === '__none') { if ((r.subject || '').trim()) return false; }
    else if (u.subject !== 'all') { if ((r.subject || '').trim() !== u.subject) return false; }
    if (u.from && dnum(r.date) < dnum(u.from)) return false;
    if (u.to && dnum(r.date) > dnum(u.to)) return false;
    if (q) {
      var hay = (r.items || []).join(' ') + ' ' + (r.subject || '') + ' ' + (r.note || '') + ' ' + r.date;
      if (hay.toLowerCase().indexOf(q) < 0) return false;
    }
    return true;
  });
  var parts = u.sort.split('-');
  var key = parts[0], dir = parts[1];
  var sm = scores();
  var val = {
    date: function (r) { return dnum(r.date); },
    points: function (r) { return (sm[r.id] || metrics(r)).points; },
    minutes: function (r) { return (sm[r.id] || metrics(r)).minutes; },
    pomo: function (r) { return (sm[r.id] || metrics(r)).pomo; }
  }[key];
  list.sort(function (a, b) {
    var d = val(a) - val(b);
    if (d !== 0) return dir === 'asc' ? d : -d;
    return dnum(a.date) - dnum(b.date);
  });
  return list;
}

function itemsHTML(r) {
  if (!r.items || !r.items.length) return '<span class="muted">—</span>';
  return '<div class="chips">' + r.items.map(function (t) { return '<span class="chip">' + esc(t) + '</span>'; }).join('') + '</div>';
}

function renderRows() {
  var host = $('#ledgerList');
  if (!host) return;
  var all = filteredList();
  var total = all.length;
  var size = state.ui.pageSize;
  var pages = Math.max(1, Math.ceil(total / size));
  if (state.ui.page > pages) state.ui.page = pages;
  var page = state.ui.page;
  var start = (page - 1) * size;
  var rows = all.slice(start, start + size);
  var cmap = cumulativeMap();
  var tMin = 0, tPts = 0, tPomo = 0;
  all.forEach(function (r) { var m = metrics(r); tMin += m.minutes; tPts += m.points; tPomo += m.pomo; });
  var filtered = !!(state.ui.q || state.ui.subject !== 'all' || state.ui.from || state.ui.to);
  var sumHtml = '<div class="list-sum">' +
    '<span><b>' + total + '</b>条记录</span>' +
    '<span><b>' + fmtHMShort(tMin) + '</b>总时长</span>' +
    '<span><b class="br">' + tPts + '</b>积分</span>' +
    '<span><b>' + tPomo + '</b>个番茄</span>' +
    '<span class="ls-note">' + (filtered ? '当前筛选结果' : '全部记录') + ' · 日均 <em>' + fmtHMShort(total ? tMin / total : 0) + '</em></span>' +
    '</div>';

  if (!total) {
    if (!state.records.length) {
      host.innerHTML = emptyBlock('还没有学习记录', '从今天开始，记录第一条学习时长') +
        '<div style="text-align:center;padding-bottom:36px"><button class="btn primary" data-act="rec-new">' + IC.plus + '新增第一条记录</button></div>';
    } else {
      host.innerHTML = emptyBlock('没有符合条件的记录', '试试调整筛选条件或直接新增一条') +
        '<div style="text-align:center;padding-bottom:36px"><button class="btn" data-act="clear-filter">清除筛选条件</button></div>';
    }
    return;
  }

  var table = '<div class="table-wrap only-desktop"><table class="tbl"><thead><tr>' +
    '<th>日期</th><th>学习内容</th><th>科目</th><th class="num">番茄</th><th class="num">本日积分</th><th class="num">累计</th><th class="num">时长</th><th>备注</th><th style="text-align:right">操作</th>' +
    '</tr></thead><tbody>';
  table += rows.map(function (r) {
    var m = metrics(r);
    return '<tr>' +
      '<td class="c-date"><b>' + fmtMD(r.date) + '</b><span class="dow">周' + weekday(r.date) + '</span></td>' +
      '<td>' + itemsHTML(r) + '</td>' +
      '<td>' + (r.subject ? '<span class="tag">' + esc(r.subject) + '</span>' : '<span class="muted">—</span>') + '</td>' +
      '<td class="num">' + m.pomo + '</td>' +
      '<td class="num pts">' + m.points + '</td>' +
      '<td class="num cum">' + cmap[r.id] + '</td>' +
      '<td class="num">' + fmtHMShort(m.minutes) + '</td>' +
      '<td class="note" title="' + esc(r.note) + '">' + (r.note ? esc(r.note) : '<span class="muted">—</span>') + '</td>' +
      '<td class="ops"><button class="icon-btn sm" data-act="rec-edit" data-id="' + r.id + '" title="编辑">' + IC.edit + '</button>' +
      '<button class="icon-btn sm danger" data-act="rec-del" data-id="' + r.id + '" title="删除">' + IC.trash + '</button></td>' +
      '</tr>';
  }).join('');
  table += '</tbody></table></div>';

  var cards = '<div class="rec-list only-mobile">' + rows.map(function (r) {
    var m = metrics(r);
    return '<div class="rec">' +
      '<div class="rec-h"><div class="rec-date">' + fmtMD(r.date) + '<span>周' + weekday(r.date) + '</span></div>' +
      '<div class="ops"><button class="icon-btn sm" data-act="rec-edit" data-id="' + r.id + '" title="编辑">' + IC.edit + '</button>' +
      '<button class="icon-btn sm danger" data-act="rec-del" data-id="' + r.id + '" title="删除">' + IC.trash + '</button></div></div>' +
      (r.items.length ? '<div class="rec-chips">' + r.items.map(function (t) { return '<span class="chip">' + esc(t) + '</span>'; }).join('') + '</div>' : '') +
      '<div class="rec-metrics">' +
      '<div>番茄<b>' + m.pomo + '</b></div>' +
      '<div>积分<b class="p">' + m.points + '</b></div>' +
      '<div>累计<b>' + cmap[r.id] + '</b></div>' +
      '<div>时长<b>' + fmtHMShort(m.minutes) + '</b></div>' +
      '</div>' +
      (r.subject ? '<div class="rec-note">科目：' + esc(r.subject) + '</div>' : '') +
      (r.note ? '<div class="rec-note">' + esc(r.note) + '</div>' : '') +
      '</div>';
  }).join('') + '</div>';

  var nums = '';
  var from = Math.max(1, page - 2), to = Math.min(pages, from + 4);
  from = Math.max(1, Math.min(from, to - 4));
  for (var p = from; p <= to; p++) {
    nums += '<button class="pg' + (p === page ? ' on' : '') + '" data-act="page" data-id="' + p + '">' + p + '</button>';
  }
  var pager = '<div class="pager"><span class="pager-info">共 ' + total + ' 条 · 第 ' + page + '/' + pages + ' 页 · 每页 ' + size + ' 条</span>' +
    '<div class="pager-btns">' +
    '<button class="pg" data-act="page" data-id="' + (page - 1) + '"' + (page <= 1 ? ' disabled' : '') + '>上一页</button>' +
    nums +
    '<button class="pg" data-act="page" data-id="' + (page + 1) + '"' + (page >= pages ? ' disabled' : '') + '>下一页</button>' +
    '</div></div>';

  host.innerHTML = sumHtml + table + cards + pager;
}

/* ================= 视图：积分账户 ================= */
function donutHtml(learn, grow, total, spent) {
  var r = 54, c = 2 * Math.PI * r;
  var pa = total > 0 ? learn / total : 0;
  var arcs = '';
  if (total > 0) {
    arcs += '<circle cx="67" cy="67" r="' + r + '" fill="none" stroke="#22e6ff" stroke-width="14" stroke-linecap="butt" ' +
      'stroke-dasharray="' + (c * pa).toFixed(1) + ' ' + (c * (1 - pa)).toFixed(1) + '"/>';
    if (grow > 0) {
      arcs += '<circle cx="67" cy="67" r="' + r + '" fill="none" stroke="#f5e642" stroke-width="14" stroke-linecap="butt" ' +
        'stroke-dasharray="' + (c * (1 - pa)).toFixed(1) + ' ' + (c * pa).toFixed(1) + '" stroke-dashoffset="' + (-c * pa).toFixed(1) + '"/>';
    }
  }
  var lp = total > 0 ? Math.round(learn / total * 100) : 0;
  var gp = total > 0 ? 100 - lp : 0;
  return '<div class="split-wrap"><div class="donut"><svg viewBox="0 0 134 134" aria-hidden="true">' +
    '<circle cx="67" cy="67" r="' + r + '" fill="none" stroke="#181530" stroke-width="14"/>' + arcs + '</svg>' +
    '<div class="d-c"><b>' + total + '</b><small>总赚取积分</small></div></div>' +
    '<div class="split-legend">' +
    '<div class="sl-row"><i style="background:#22e6ff"></i><span>学习积分</span><b>' + lp + '%<small>' + learn + ' 分</small></b></div>' +
    '<div class="sl-row"><i style="background:#f5e642"></i><span>成长奖励</span><b>' + gp + '%<small>' + grow + ' 分</small></b></div>' +
    '<div class="sl-row sep"><i style="background:#241f45"></i><span>已兑换 / 赚取</span><b>' + (total > 0 ? Math.min(100, Math.round((spent / total) * 100)) : 0) + '%<small>' + spent + ' 分</small></b></div>' +
    '</div></div>';
}
function spendingTopHtml() {
  var map = {};
  state.redeems.forEach(function (r) {
    var k = (redeemKind(r) === 'daily' ? '日常 · ' : '') + String(r.name || '兑换');
    var o = map[k] || { name: k, cost: 0, n: 0 };
    o.cost += Number(r.cost) || 0; o.n += 1; map[k] = o;
  });
  state.bonuses.forEach(function (b) {
    var p = Number(b.points) || 0;
    if (p >= 0) return;
    var o = map['学习月卡'] || { name: '学习月卡', cost: 0, n: 0 };
    o.cost += -p; o.n += 1; map['学习月卡'] = o;
  });
  var list = Object.keys(map).map(function (k) { return map[k]; })
    .sort(function (a, b) { return b.cost - a.cost; }).slice(0, 5);
  var total = 0;
  Object.keys(map).forEach(function (k) { total += map[k].cost; });
  var max = Math.max.apply(null, list.map(function (x) { return x.cost; }).concat([1]));
  var body = list.length
    ? '<div class="sp-list">' + list.map(function (x) {
      return '<div class="sp-row"><span class="n" title="' + esc(x.name) + '">' + esc(x.name) + '<em>×' + x.n + '</em></span>' +
        '<b>-' + x.cost + '</b><div class="sp-bar"><i style="width:' + Math.max(4, Math.round(x.cost / max * 100)) + '%"></i></div></div>';
    }).join('') + '</div>'
    : '<div class="empty" style="padding:26px 10px"><p>还没有支出</p><small>兑换奖励后会在这里按去向汇总</small></div>';
  return '<div class="card pad"><div class="card-h"><h2>支出去向</h2><p>共 ' + total + ' 分 · 按物品汇总</p></div>' + body + '</div>';
}

function viewAccount() {
  var s = summary();
  var totalEarned = s.earned + s.bonusIn;
  var pct = totalEarned ? Math.min(100, Math.round(s.spent / totalEarned * 100)) : 0;
  var redeems = state.redeems.slice().sort(function (a, b) { return dnum(b.date) - dnum(a.date); });
  var dailyCount = state.redeems.filter(function (r) { return redeemKind(r) === 'daily'; }).length;

  var h = '';
  h += '<section class="stats three">';
  h += statCard({ k: '总赚取积分', icon: IC.target, v: totalEarned, unit: '分', sub: '学习 ' + s.earned + ' · 成长奖励 ' + s.bonusIn });
  h += statCard({ k: '已兑换积分', icon: IC.gift, v: s.spent, unit: '分', sub: '共 ' + state.redeems.length + ' 笔支出 · 日常 ' + dailyCount + ' / 额外 ' + (state.redeems.length - dailyCount) });
  h += statCard({ k: '可用余额', icon: IC.wallet, v: s.balance, unit: '分', hl: true, neg: s.balance < 0, sub: s.earned ? '兑换率 ' + pct + '%' : '还没有积分收入' , track: pct });
  h += '</section>';

  h += '<div class="card pad" style="margin-bottom:16px">';
  h += '<div class="card-h"><h2>积分收支</h2><p>总赚取 ' + totalEarned + ' 分</p></div>';
  h += '<div class="big-track"><i class="used" style="width:' + pct + '%"></i><i class="left" style="width:' + (100 - pct) + '%"></i></div>';
  h += '<div class="legend-row"><span><i style="background:#f5e642"></i>已兑换 ' + s.spent + ' 分</span><span><i style="background:#64f0ff"></i>可用余额 ' + s.balance + ' 分</span></div>';
  h += '<div class="hintline">计算口径：总赚取 = 学习积分 + 盲盒/等级/任务/月卡收入 · 已兑换 = 兑换台账 + 月卡支出 · 可用余额 = 总赚取 − 已兑换</div>';
  h += '</div>';

  h += '<div class="dash-grid even" style="margin-bottom:16px">';
  h += '<div class="card pad"><div class="card-h"><h2>收入构成</h2></div>' +
    donutHtml(s.earned, s.bonusIn, totalEarned, s.spent) + '</div>';
  h += spendingTopHtml();
  h += '</div>';

  h += '<div class="card">';
  h += '<div class="card-head"><div><h2>兑换台账</h2><div class="sub">每次兑换都会从余额中扣减，删除记录会自动退回积分</div></div>' +
    '<button class="btn" data-act="redeem-new">' + IC.plus + '补录兑换</button></div>';
  if (!redeems.length) {
    h += emptyBlock('还没有兑换记录', '去「兑换价目」用积分换点奖励吧');
  } else {
    var balanceOf = {};
    var acc = totalEarned;
    redeems.slice().sort(function (a, b) { return dnum(a.date) - dnum(b.date); }).forEach(function (r) {
      balanceOf[r.id] = { before: acc, after: acc - (Number(r.cost) || 0) };
      acc -= (Number(r.cost) || 0);
    });
    h += '<div class="table-wrap only-desktop"><table class="tbl" style="min-width:560px"><thead><tr>' +
      '<th>兑换日期</th><th>物品</th><th class="num">消耗积分</th><th class="num">余额变化</th><th style="text-align:right">操作</th></tr></thead><tbody>';
    h += redeems.map(function (r) {
      var b = balanceOf[r.id] || { before: 0, after: 0 };
      var rk = redeemKind(r) === 'daily' ? '日常 · ' : '';
      return '<tr><td class="c-date"><b>' + fmtMD(r.date) + '</b><span class="dow">周' + weekday(r.date) + '</span></td>' +
        '<td><span class="tag">' + rk + esc(r.name) + '</span></td>' +
        '<td class="num" style="color:var(--accent);font-weight:650">-' + (Number(r.cost) || 0) + '</td>' +
        '<td class="num muted">' + b.before + ' → ' + b.after + '</td>' +
        '<td class="ops"><button class="icon-btn sm danger" data-act="redeem-del" data-id="' + r.id + '" title="删除并退回积分">' + IC.trash + '</button></td></tr>';
    }).join('');
    h += '</tbody></table></div>';
    h += '<div class="rec-list tight only-mobile">' + redeems.map(function (r) {
      var b = balanceOf[r.id] || { before: 0, after: 0 };
      return '<div class="rec"><div class="rec-h"><div class="rec-date">' + fmtMD(r.date) + '<span>周' + weekday(r.date) + '</span></div>' +
        '<div class="ops"><button class="icon-btn sm danger" data-act="redeem-del" data-id="' + r.id + '" title="删除并退回积分">' + IC.trash + '</button></div></div>' +
        '<div class="rec-metrics two"><div>物品<b>' + (redeemKind(r) === 'daily' ? '日常 · ' : '') + esc(r.name) + '</b></div><div>消耗积分<b class="spend">-' + (Number(r.cost) || 0) + '</b></div></div>' +
        '<div class="rec-note">余额 ' + b.before + ' → ' + b.after + '</div></div>';
    }).join('') + '</div>';
  }
  h += '</div>';
  return h;
}
