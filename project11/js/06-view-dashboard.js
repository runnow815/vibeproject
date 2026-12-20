'use strict';

/* ================= 视图：总览 ================= */
function statCard(o) {
  return '<div class="card stat' + (o.hl ? ' hl' : '') + (o.neg ? ' neg' : '') + '">' +
    '<div class="k">' + (o.icon || '') + esc(o.k) +
    (o.delta ? '<span class="delta ' + o.delta.dir + '">' + esc(o.delta.text) + '</span>' : '') + '</div>' +
    '<div class="v">' + o.v + (o.unit ? '<small>' + o.unit + '</small>' : '') + '</div>' +
    '<div class="sub">' + o.sub + '</div>' +
    (o.track != null ? '<div class="track' + (o.warm ? ' warm' : '') + '"><i style="width:' + clamp(o.track, 2, 100) + '%"></i></div>' : '') +
    '</div>';
}

/* ---------- 区间统计 / 本周节奏 / 热力图 ---------- */
function rangeStats(from, to) {
  var out = { minutes: 0, points: 0, pomo: 0, days: 0 };
  var seen = {};
  var a = dnum(from), b = dnum(to);
  state.records.forEach(function (r) {
    var n = dnum(r.date);
    if (n < a || n > b) return;
    var m = metrics(r);
    out.minutes += m.minutes; out.points += m.points; out.pomo += m.pomo;
    if (!seen[r.date]) { seen[r.date] = 1; out.days += 1; }
  });
  return out;
}
function pctDelta(cur, prev) {
  if (!prev) return { text: cur > 0 ? '本周新增' : '持平', dir: cur > 0 ? 'up' : 'flat' };
  var d = Math.round((cur - prev) / prev * 100);
  if (!d) return { text: '持平', dir: 'flat' };
  return { text: (d > 0 ? '+' : '') + d + '%', dir: d > 0 ? 'up' : 'down' };
}
function weekPulseHtml() {
  var today = todayISO();
  var kw = weekKeyOf(today), to = addDays(kw, 6);
  var elapsed = clamp(dnum(today) - dnum(kw) + 1, 1, 7);
  var cur = rangeStats(kw, to);
  var prev = rangeStats(addDays(kw, -7), addDays(kw, -8 + elapsed));
  var delta = pctDelta(cur.minutes, prev.minutes);
  var deltaTip = '与上周前 ' + elapsed + ' 天相比';
  var map = {};
  state.records.forEach(function (r) {
    var n = dnum(r.date);
    if (n < dnum(kw) || n > dnum(to)) return;
    map[r.date] = (map[r.date] || 0) + metrics(r).minutes;
  });
  var maxM = 60;
  for (var k in map) if (map[k] > maxM) maxM = map[k];
  var wd = ['一', '二', '三', '四', '五', '六', '日'];
  var rows = '';
  var firstFuture = -1;
  for (var i = 0; i < 7; i++) {
    var iso = addDays(kw, i);
    var mins = map[iso] || 0;
    var future = dnum(iso) > dnum(today);
    if (future && !mins && firstFuture < 0) firstFuture = i;
    var w = mins > 0 ? Math.max(4, Math.round(mins / maxM * 100)) : 0;
    var cls = 'wk-row' + (iso === today ? ' today' : '') + (future ? ' future' : '') + (!mins ? ' empty' : '');
    rows += '<div class="' + cls + '" title="' + fmtMD(iso) + ' 周' + weekday(iso) + ' · ' + (mins ? fmtHM(mins) : '未记录') + '">' +
      '<span class="wk-d"><b>周' + wd[i] + '</b><em>' + (+iso.slice(5, 7)) + '/' + iso.slice(8) + '</em>' +
      (iso === today ? '<i class="wk-tag">今</i>' : '') + '</span>' +
      '<div class="wk-track"><i style="width:' + w + '%"></i></div>' +
      '<span class="wk-v">' + (mins ? fmtHMShort(mins) : '—') + '</span></div>';
  }
  var futureNote = firstFuture >= 0 ? '<div class="wk-future">本周剩余 · 还没到</div>' : '';
  return '<section class="card week-strip">' +
    '<div class="wk-head"><div><div class="wk-eyebrow">本周节奏</div>' +
    '<div class="wk-range">' + fmtMD(kw) + ' — ' + fmtMD(to) + '<span>周一至周日</span></div></div>' +
    '<div class="wk-metrics">' +
    '<div class="wk-m"><span>学习时长</span><b>' + fmtHMShort(cur.minutes) + '</b><i class="delta ' + delta.dir + '" title="' + deltaTip + '">' + delta.text + '</i></div>' +
    '<div class="wk-m"><span>获得积分</span><b>' + cur.points + '<small>分</small></b></div>' +
    '<div class="wk-m"><span>打卡天数</span><b>' + cur.days + '<small>/ 7 天</small></b></div>' +
    '</div></div>' +
    '<div class="wk-list">' + rows + futureNote + '</div>' +
    '</section>';
}
var HEAT_BANDS = [120, 210, 300, 360];
var HEAT_BAND_TEXT = ['2h 以下', '2–3.5h', '3.5–5h', '5–6h', '6h 以上'];
function heatLevel(mins) {
  if (mins <= 0) return 0;
  for (var i = 0; i < HEAT_BANDS.length; i++) { if (mins < HEAT_BANDS[i]) return i + 1; }
  return HEAT_BANDS.length + 1;
}
function heatmapHtml() {
  var today = todayISO();
  var weeks = 52;
  var endKw = weekKeyOf(today);
  var start = addDays(endKw, -(weeks - 1) * 7);
  var map = {};
  state.records.forEach(function (r) {
    map[r.date] = (map[r.date] || 0) + metrics(r).minutes;
  });
  var cols = '', labels = [], lastMk = '', span = 0;
  for (var w = 0; w < weeks; w++) {
    var colStart = addDays(start, w * 7);
    var mk = addDays(colStart, 3).slice(0, 7);
    if (mk !== lastMk) {
      if (lastMk) labels.push({ mk: lastMk, span: span });
      lastMk = mk; span = 1;
    } else span += 1;
    var cells = '';
    for (var d = 0; d < 7; d++) {
      var iso = addDays(colStart, d);
      if (dnum(iso) > dnum(today)) { cells += '<i class="hcell blank"></i>'; continue; }
      var mins = map[iso] || 0;
      var lvl = heatLevel(mins);
      var title = fmtMD(iso) + ' 周' + weekday(iso) + ' · ' + (mins ? fmtHM(mins) : '没有记录');
      cells += '<i class="hcell l' + lvl + (iso === today ? ' today' : '') + '" title="' + title + '"></i>';
    }
    cols += '<div class="hcol">' + cells + '</div>';
  }
  labels.push({ mk: lastMk, span: span });
  var monthHtml = labels.map(function (x) {
    var m = +x.mk.slice(5);
    return '<span style="width:' + (x.span * 15 - 3) + 'px">' + (x.span >= 2 ? m + '月' : String(m)) + '</span>';
  }).join('');
  var active = 0, total = 0;
  for (var iso2 in map) { if (map[iso2] > 0) { active += 1; total += map[iso2]; } }
  var wdLabels = ['一', '', '三', '', '五', '', '日'].map(function (x) { return '<span>' + x + '</span>'; }).join('');
  var streak = streakInfo();
  var legend = '<i class="hcell l0" title="没有记录" style="width:10px;height:10px"></i>';
  for (var b = 1; b <= HEAT_BANDS.length + 1; b++) {
    legend += '<i class="hcell l' + b + '" title="' + HEAT_BAND_TEXT[b - 1] + '" style="width:10px;height:10px"></i>';
  }
  return '<section class="card heat-card" style="margin-top:16px">' +
    '<div class="card-h"><h2>学习热力图</h2><p>过去 52 周 · 颜色越亮，投入越多<span class="heat-swipe"> · 左右滑动</span></p></div>' +
    '<div class="heat-body">' +
    '<div class="heat-wrap"><div class="heat-days">' + wdLabels + '</div>' +
    '<div class="heat-main"><div class="heat-months">' + monthHtml + '</div><div class="heat">' + cols + '</div></div></div>' +
    '<div class="heat-side">' +
    '<div class="hs-item"><span>有记录天数</span><b>' + active + '<small>天</small></b></div>' +
    '<div class="hs-item"><span>当前连续</span><b>' + streak.cur + '<small>天</small></b></div>' +
    '<div class="hs-item"><span>日均投入</span><b>' + fmtHMShort(active ? total / active : 0) + '</b></div>' +
    '</div></div>' +
    '<div class="heat-foot"><div class="heat-legend">少' + legend +
    '多<span class="heat-ticks">2h · 3.5h · 5h · 6h+</span></div><div class="heat-note">累计 <b>' + fmtHMShort(total) + '</b> · 平均值按有记录的日子计算</div></div>' +
    '</section>';
}
function goalRingHtml(pomo, goal) {
  var pct = goal > 0 ? Math.min(100, pomo / goal * 100) : 0;
  var r = 34, c = 2 * Math.PI * r;
  return '<div class="goal-ring"><svg viewBox="0 0 80 80" aria-hidden="true">' +
    '<circle cx="40" cy="40" r="' + r + '" fill="none" stroke="#181530" stroke-width="7"/>' +
    '<circle cx="40" cy="40" r="' + r + '" fill="none" stroke="#22e6ff" stroke-width="7" stroke-linecap="round" ' +
    'stroke-dasharray="' + c.toFixed(1) + '" stroke-dashoffset="' + (c * (1 - pct / 100)).toFixed(1) + '" transform="rotate(-90 40 40)"/>' +
    '</svg><div class="rg-c"><b>' + pomo + '</b><small>/ ' + goal + ' 番茄</small></div></div>';
}

function trendSVG(days) {
  var compact = (window.innerWidth || 1024) < 720;
  var W = compact ? 384 : 660, H = compact ? 190 : 208;
  var PL = compact ? 30 : 38, PR = compact ? 4 : 10, PT = compact ? 12 : 14, PB = compact ? 24 : 30;
  var fs = 12;
  var ticks = compact ? 3 : 5;
  var labelStep = compact ? 7 : 5;
  var iw = W - PL - PR, ih = H - PT - PB;
  var lastIdx = days.length - 1;
  var gapOK = (lastIdx - Math.floor(lastIdx / labelStep) * labelStep) >= (compact ? 4 : 3);
  var maxP = Math.max(2, Math.max.apply(null, days.map(function (d) { return d.points; })));
  var nice = Math.max(4, Math.ceil(maxP / 4) * 4);
  var y = function (v) { return PT + ih - (v / nice) * ih; };
  var bw = iw / days.length;
  var barW = Math.max(3, Math.min(compact ? 10 : 18, bw * 0.62));
  var out = '';
  for (var i = 0; i < ticks; i++) {
    var v = nice * i / (ticks - 1), yy = y(v);
    out += '<line x1="' + PL + '" y1="' + yy.toFixed(1) + '" x2="' + (W - PR) + '" y2="' + yy.toFixed(1) + '" stroke="#181530" stroke-width="1"/>';
    out += '<text x="' + (PL - 6) + '" y="' + (yy + 3.5).toFixed(1) + '" text-anchor="end" font-size="' + fs + '" fill="#7c85b8">' + Math.round(v) + '</text>';
  }
  days.forEach(function (d, i) {
    var cx = PL + bw * i + bw / 2;
    var h = (d.points / nice) * ih;
    var yy = PT + ih - h;
    out += '<rect x="' + (cx - barW / 2).toFixed(1) + '" y="' + yy.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + Math.max(h, 1).toFixed(1) + '" rx="' + Math.min(3, barW / 2).toFixed(1) + '" fill="' + (d.points ? '#22e6ff' : '#241f45') + '"><title>' + fmtMD(d.date) + ' 周' + weekday(d.date) + ' · ' + d.points + ' 分 · ' + fmtHMShort(d.minutes) + '</title></rect>';
    if (i % labelStep === 0 || (i === lastIdx && gapOK)) {
      out += '<text x="' + cx.toFixed(1) + '" y="' + (H - 7) + '" text-anchor="middle" font-size="' + fs + '" fill="#7c85b8">' + fmtMD(d.date) + '</text>';
    }
  });
  var pts = days.map(function (d, i) {
    var seg = days.slice(Math.max(0, i - 6), i + 1);
    var avg = seg.reduce(function (a, b) { return a + b.points; }, 0) / seg.length;
    return (PL + bw * i + bw / 2).toFixed(1) + ',' + y(avg).toFixed(1);
  }).join(' ');
  out += '<polyline points="' + pts + '" fill="none" stroke="#f5e642" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round" opacity=".85"/>';
  return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="近 30 天积分趋势">' + out + '</svg>';
}

function viewDash() {
  var s = summary();
  var st = streakInfo();
  var days = trendDays(30);
  var daysPts = days.reduce(function (a, d) { return a + d.points; }, 0);
  var today = todayISO();
  var todayRec = null;
  state.records.forEach(function (r) { if (r.date === today) todayRec = r; });
  var tm = todayRec ? metrics(todayRec) : null;
  var perDay = s.days ? s.minutes / s.days : 0;
  var totalEarned = s.earned + s.bonusIn;
  var spentPct = totalEarned ? Math.min(100, Math.round(s.spent / totalEarned * 100)) : 0;
  var kw = weekKeyOf(today);
  var wkCur = rangeStats(kw, addDays(kw, 6));

  var html = '';

  html += '<section class="stats">';
  html += statCard({
    k: '可用积分', icon: IC.wallet, v: s.balance, unit: '分', hl: true, neg: s.balance < 0,
    sub: '学习 ' + s.earned + ' · 成长 ' + s.bonusIn + ' · <span class="nw">已兑换 ' + s.spent + '</span>',
    delta: wkCur.points > 0 ? { text: '本周 +' + wkCur.points, dir: 'up' } : { text: '本周待记录', dir: 'flat' },
    track: spentPct
  });
  html += statCard({
    k: '累计学习时长', icon: IC.clock, v: Math.floor(s.minutes / 60), unit: '小时',
    sub: s.days + ' 天有记录 · 日均 ' + fmtHMShort(perDay) + ' · 共 ' + s.minutes + ' 分钟',
    delta: { text: '本周 ' + fmtHMShort(wkCur.minutes), dir: 'flat' }
  });
  html += statCard({
    k: '总番茄钟', icon: IC.target, v: s.pomodoros, unit: '个',
    sub: '每日目标 ' + state.settings.dailyGoal + ' 个' + (tm ? ' · 今日 ' + tm.pomo + ' 个' : ''),
    track: tm ? Math.round(tm.pomo / state.settings.dailyGoal * 100) : 0, warm: true
  });
  html += statCard({
    k: '连续打卡', icon: IC.flame, v: st.cur, unit: '天',
    sub: '历史最长 ' + st.best + ' 天 · 共 ' + s.days + ' 天',
    track: st.best ? st.cur / st.best * 100 : 0, warm: true
  });
  html += '</section>';

  html += weekPulseHtml();

  /* 趋势 + 今日 */
  html += '<div class="dash-grid">';
  html += '<div class="card pad">';
  html += '<div class="card-h"><h2>近 30 天积分趋势</h2><p>合计 ' + daysPts + ' 分 · 柱为每日积分</p></div>';
  html += trendSVG(days);
  html += '<div class="legend"><span><i style="background:#22e6ff"></i>每日积分</span><span><i style="background:#f5e642"></i>7 日均线</span><span><i style="background:#241f45"></i>未打卡</span></div>';
  html += '</div>';

  html += '<div class="card pad quick">';
  html += '<div class="card-h"><h2>今日速记</h2><p>' + fmtMD(today) + ' · 周' + weekday(today) + '</p></div>';
  if (todayRec) {
    html += '<div class="today-box">' + goalRingHtml(tm.pomo, state.settings.dailyGoal) +
      '<div class="today-meta">' +
      '<div class="tm-line"><b class="tm-pts">' + tm.points + '</b><span>今日积分</span></div>' +
      '<div class="tm-sub">已学 ' + fmtHM(tm.minutes) + ' · 完成 ' + tm.pomo + ' 个番茄</div>' +
      (todayRec.items.length ? '<div class="chips">' + todayRec.items.map(function (x) { return '<span class="chip">' + esc(x) + '</span>'; }).join('') + '</div>' : '') +
      '</div></div>';
    html += '<div class="quick-actions"><button class="btn primary" data-act="rec-edit" data-id="' + todayRec.id + '">' + IC.edit + '编辑今日</button><button class="btn ghost" data-act="rec-new">补记其他日期</button></div>';
  } else {
    html += '<div class="today-empty">' + goalRingHtml(0, state.settings.dailyGoal) +
      '<div><p>今天还没有记录</p><small>添加学习时长，系统会自动折算番茄与积分</small></div></div>';
    html += '<button class="btn primary block" data-act="rec-new" data-date="' + today + '">' + IC.plus + '立即打卡</button>';
  }
  var recent = sortedRecords().filter(function (r) { return r.date !== today; }).reverse().slice(0, 3);
  if (recent.length) {
    html += '<div class="recent"><div class="recent-h">最近记录</div>' + recent.map(function (r) {
      var m = metrics(r);
      return '<div class="recent-row"><span class="d">' + fmtMD(r.date) + ' 周' + weekday(r.date) + '</span><span class="m">' + m.points + ' 分<span>' + fmtHMShort(m.minutes) + '</span></span></div>';
    }).join('') + '</div>';
  }
  html += '</div>';
  html += '</div>';

  /* 月度 + 科目 */
  var ms = monthlyStats().slice(0, 5);
  var maxM = Math.max.apply(null, ms.map(function (m) { return m.minutes; }).concat([1]));
  html += '<div class="dash-grid even">';
  html += '<div class="card pad"><div class="card-h"><h2>月度对比</h2><p>按学习时长</p></div>';
  if (!ms.length) html += emptyBlock('还没有月度数据', '记录第一条学习后即可看到');
  else {
    html += ms.map(function (m) {
      return '<div class="mrow"><span class="mo">' + fmtYM(m.key) + '</span>' +
        '<span class="bar"><i style="width:' + Math.max(3, m.minutes / maxM * 100) + '%"></i></span>' +
        '<span class="val">' + fmtHMShort(m.minutes) + '<small>' + m.days + ' 天 · ' + m.points + ' 分</small></span></div>';
    }).join('');
    html += '<div class="hintline">日均 <b>' + fmtHMShort(ms.reduce(function (a, m) { return a + m.minutes; }, 0) / Math.max(1, ms.reduce(function (a, m) { return a + m.days; }, 0))) + '</b> · 数据按自然月汇总</div>';
  }
  html += '</div>';

  var subs = subjectStats();
  var maxS = Math.max.apply(null, subs.map(function (x) { return x.minutes; }).concat([1]));
  html += '<div class="card pad"><div class="card-h"><h2>科目分布</h2><p>按学习时长</p></div>';
  if (!subs.length) html += emptyBlock('还没有科目数据', '记录时选择科目即可统计');
  else {
    html += subs.slice(0, 6).map(function (x) {
      return '<div class="srow"><span class="nm" title="' + esc(x.name) + '">' + esc(x.name) + '</span>' +
        '<span class="bar"><i style="width:' + Math.max(3, x.minutes / maxS * 100) + '%"></i></span>' +
        '<span class="val">' + fmtHMShort(x.minutes) + '</span></div>';
    }).join('');
    if (subs.length === 1 && subs[0].name === '未分类') {
      html += '<div class="hintline">全部记录尚未设置科目分类。在「每日流水」里编辑任意一条并填写<b>科目分类</b>，这里会自动按科目拆分。</div>';
    }
  }
  html += '</div>';
  html += '</div>';

  html += heatmapHtml();

  return html;
}

function emptyBlock(title, sub) {
  return '<div class="empty"><div class="ring">' + IC.empty + '</div><p>' + esc(title) + '</p><small>' + esc(sub) + '</small></div>';
}
