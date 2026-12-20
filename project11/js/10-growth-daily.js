'use strict';

function modalAchv() {
  var ev = achvEval();
  var cat = state.ui.achvCat || 'all';
  var items = ev.items.filter(function (x) { return cat === 'all' || x.def.cat === cat; });
  items.sort(achvSort);
  var pct = ev.total ? Math.round(ev.done / ev.total * 100) : 0;
  var tabs = '<div class="chips-group achv-tabs" role="group" aria-label="成就分类">' +
    '<button class="chip-btn' + (cat === 'all' ? ' on' : '') + '" data-act="achv-cat" data-id="all">全部 ' + ev.done + '/' + ev.total + '</button>' +
    ACHV_CATS.map(function (c) {
      var n = 0, t = 0;
      ev.items.forEach(function (x) { if (x.def.cat === c.id) { t++; if (x.done) n++; } });
      return '<button class="chip-btn' + (cat === c.id ? ' on' : '') + '" data-act="achv-cat" data-id="' + c.id + '">' + c.name + ' ' + n + '/' + t + '</button>';
    }).join('') + '</div>';
  var body = '<div class="achv-sum"><div class="as-num"><b>' + ev.done + '</b><span> / ' + ev.total + ' 已解锁</span></div>' +
    '<div class="as-bar"><i style="width:' + pct + '%"></i></div>' +
    '<span class="as-claim">可领取 ' + ev.claimable + '</span></div>' + tabs +
    '<div class="achv-wall">' + items.map(achvCardHtml).join('') + '</div>';
  var foot = '<button class="btn" type="button" data-act="modal-close">关闭</button>' +
    (ev.claimable
      ? '<button class="btn primary" type="button" data-act="achv-claim-all">一键领取 ' + ev.claimable + ' 项</button>'
      : '<button class="btn primary" type="button" disabled>暂无可领</button>');
  return shell('成就殿堂', body, foot, true);
}

function viewGrowth() {
  var lv = levelInfo();
  var q = questState();
  var pass = passInfo();
  var boxes = boxStates();
  var carries = boxCarryStates();
  var claim = levelClaimable();
  var claimPts = claim.reduce(function (a, n) { return a + levelReward(n); }, 0);
  var h = '';

  /* 等级 */
  h += '<div class="card pad growth-hero">' +
    '<div class="gh-row">' +
    '<div class="lv-chip">Lv.<b>' + lv.level + '</b></div>' +
    '<div class="gh-main"><div class="gh-title">学习等级</div>' +
    '<div class="gh-sub">' + lv.xp.toLocaleString() + ' / ' + lv.next.toLocaleString() + ' 经验 · 还差 ' +
    Math.max(0, lv.next - lv.xp).toLocaleString() + ' 升到 ' + (lv.level + 1) + ' 级</div></div>' +
    (claim.length ? '<button class="btn primary" data-act="level-claim">领取 ' + claim.length + ' 级奖励 +' + claimPts + '</button>' : '') +
    '</div>' +
    '<div class="rw-track" style="margin-top:14px"><i style="width:' + lv.pct.toFixed(1) + '%"></i></div>' +
    '<div class="gh-foot">经验 = 学习分钟 + 任务/月卡奖励；等级无上限，升级奖励手动领取。</div>' +
    levelRoadHtml(lv) +
    '</div>';

  h += growthAchvCardHtml();

  /* 月卡 */
  var passTag = pass.active ? '<span class="pass-tag">生效中 · 剩 ' + pass.daysLeft + ' 天</span>' : '<span class="pass-tag off">未开通</span>';
  var passMsg, passBtn;
  if (!pass.active) {
    passMsg = '花 ' + PASS_PRICE + ' 分买 ' + PASS_DAYS + ' 天，每天学习满 ' + PASS_MIN_MINUTES + ' 分钟领 +' + PASS_DAILY_POINTS + ' 分 +' + PASS_DAILY_XP + ' 经验，满勤最多回 ' + (PASS_DAILY_POINTS * PASS_DAYS) + ' 分。';
    passBtn = '<button class="btn primary" data-act="pass-buy">' + PASS_PRICE + ' 分开通</button>';
  } else if (pass.claimed) {
    passMsg = '今天已领 +' + PASS_DAILY_POINTS + ' 分 +' + PASS_DAILY_XP + ' 经验，明天再来。';
    passBtn = '<button class="btn" disabled>今日已领</button>';
  } else if (pass.canClaim) {
    passMsg = '今天已学习 ' + fmtHMShort(pass.minutes) + '，可以领取 +' + PASS_DAILY_POINTS + ' 分 +' + PASS_DAILY_XP + ' 经验。';
    passBtn = '<button class="btn primary" data-act="pass-claim">领取今日</button>';
  } else {
    passMsg = '今天还差 ' + fmtHMShort(PASS_MIN_MINUTES - pass.minutes) + ' 才可领取，漏签不补。';
    passBtn = '<button class="btn" disabled>还差 ' + fmtHMShort(PASS_MIN_MINUTES - pass.minutes) + '</button>';
  }

  /* 每日任务 */
  var qRows = QUEST_TASKS.map(function (tk) {
    var done = !!q.done[tk.id], claimed = !!q.claimed[tk.id];
    var prog = tk.id === 't1' ? (q.minutes + ' / 60 分钟') : tk.id === 't2' ? (q.pomo + ' / 4 个番茄') : (done ? '已记录' : '还没有内容');
    return '<div class="qrow' + (done ? ' done' : '') + (claimed ? ' claimed' : '') + '">' +
      '<span class="qcheck">✓</span>' +
      '<div><div class="qname">' + tk.name + '</div><div class="qhint">' + prog + '</div></div>' +
      '<span class="qxp">' + (claimed ? '已领' : '+' + QUEST_XP + ' XP') + '</span></div>';
  }).join('');
  var doneCount = QUEST_TASKS.filter(function (tk) { return q.done[tk.id]; }).length;
  var taskCard = '<div class="card pad">' +
    '<div class="card-h"><h2>每日任务</h2><p>' + doneCount + '/3 · 全完成 +' + QUEST_ALL_POINTS + ' 分</p></div>' +
    '<div class="qlist">' + qRows + '</div>' +
    '<div class="qfoot"><span class="sum">' + (q.allDone ? '三项已完成，可领取全完成奖励' : '每天 0 点重置，漏一天不补') + '</span>' +
    '<button class="btn primary" data-act="quest-claim"' + (q.claimable ? '' : ' disabled') + '>' + (q.claimable ? '领取今日奖励' : '暂无可领') + '</button></div>' +
    '</div>';
  var passCard = '<div class="card pad">' +
    '<div class="card-h"><h2>学习月卡</h2><p>' + PASS_PRICE + ' 分 / ' + PASS_DAYS + ' 天</p></div>' +
    '<div class="pass-row">' + passTag + '<div class="pass-status">' + passMsg + '</div>' + passBtn + '</div>' +
    passWeekHtml() +
    '<div class="hintline">月卡按自然日生效，漏签不补；每日奖励与任务、盲盒互不冲突。</div>' +
    '</div>';

  h += '<div class="dash-grid even" style="margin-top:16px">' + taskCard + passCard + '</div>';

  /* 盲盒 */
  h += '<div class="card pad box-panel">' +
    '<div class="card-h"><h2>学习盲盒</h2><p>日 / 周 / 月独立，达标可开</p></div>' +
    '<div class="boxgrid">' +
    boxCellHtml(boxes[0], '今日') + boxCellHtml(boxes[1], '本周') + boxCellHtml(boxes[2], '本月') +
    '</div>';
  if (carries.length) {
    h += carries.map(function (st) {
      var label = st.period === 'week' ? '上周' : '上月';
      var btn = st.ready
        ? '<button class="btn primary sm" data-act="box-open" data-period="' + st.period + '" data-key="' + st.key + '">补开</button>'
        : '<button class="btn sm" disabled>还差 ' + fmtHMShort(st.gap) + '</button>';
      return '<div class="box-carry"><span>' + label + '盒' + (st.ready ? '可补开' : '未达标') + ' · ' +
        fmtHMShort(st.minutes) + ' / ' + fmtHMShort(st.threshold) + '</span>' + btn + '</div>';
    }).join('');
  }
  if (couponOf()) {
    h += '<div class="box-carry"><span>有 1 张 8 折券 · 下次额外奖励最多减 ' + COUPON_CAP + ' 分</span><span class="muted">自动用券</span></div>';
  }
  h += badgeStripHtml();
  h += '</div>';

/* 徽章 + 记录 */
  h += '<div class="dash-grid even" style="margin-top:16px">' +
    '<div class="card pad"><div class="card-h"><h2>徽章收藏</h2><p>开盒随机掉落</p></div>' + badgeGalleryHtml() + '</div>' +
    '<div class="card pad"><div class="card-h"><h2>最近成长记录</h2></div>' + bonusHistoryHtml(6) + '</div>' +
    '</div>';

  return h;
}

function viewRules() {
  var s = summary();
  var avg = avgEarn(s);
  var spend = recentSpendPerDay();
  var netRaw = avg - spend;
  var net = Math.max(1, netRaw);
  var budget = dailyBudget(avg);
  var split = todaySpendByKind();
  var netTxt = netRaw < 0 ? '-' + one(-netRaw) : '≈' + one(netRaw);
  var netCls = netRaw < 0 ? ' neg' : '';
  var daily = state.rewards.filter(isDailyReward);
  var extra = state.rewards.filter(function (rw) { return !isDailyReward(rw); });
  var h = '';

  h += '<div class="card rules-hero"><div class="lh' + (s.balance < 0 ? ' neg' : '') + '"><b>' + s.balance + '</b><span>当前可用积分<br>日常 ' + daily.length + ' 项 · 额外 ' + extra.length + ' 项</span></div>' +
    '<div class="rh-metrics">' +
    '<div class="rh-m"><span>日均收入</span><b>' + one(avg) + '<small>分</small></b></div>' +
    '<div class="rh-m"><span>近 7 天日均花费</span><b>' + one(spend) + '<small>分</small></b></div>' +
    '<div class="rh-m hl' + netCls + '"><span>每天净存</span><b>' + netTxt + '<small>分</small></b></div>' +
    '</div>' +
    '<button class="btn primary" data-act="reward-new" data-kind="extra">' + IC.plus + '新增奖励</button></div>';

  h += spendBarHtml(split.daily + split.extra, budget, avg, split);
  h += dailyPanelHtml(daily);

  h += '<div class="sec-h"><h2>额外奖励</h2><span>固定单价，点一下兑换</span>' +
    '<button class="btn sm" data-act="reward-new" data-kind="extra">' + IC.plus + '新增</button></div>';

  if (!extra.length) {
    h += '<div class="card">' + emptyBlock('还没有额外奖励', '奶茶、电影、大件这类攒够再换的放这里') + '</div>';
    return h;
  }

  h += '<div class="rewards">';
  h += extra.map(function (rw) {
    var cp = couponPay(rw.cost);
    var eff = cp.pay;
    var can = eff > 0 ? Math.floor(s.balance / eff) : 0;
    var pct = eff > 0 ? Math.min(100, Math.round(s.balance / eff * 100)) : 0;
    var mine = state.redeems.filter(function (x) {
      return redeemKind(x) !== 'daily' && redeemMatchesReward(x, rw);
    });
    var last = mine.slice().sort(function (a, b) { return dnum(b.date) - dnum(a.date); })[0];
    var gap = Math.max(0, eff - s.balance);
    var eta = daysToAfford(eff, s.balance, net);
    var meta;
    if (can >= 1) meta = mine.length ? '可兑换 ' + can + ' 次' : '已攒够，还没兑换过';
    else if (!(avg > 0)) meta = '还差 ' + gap + ' 分 · 暂无节奏数据';
    else if (netRaw <= 0) meta = '还差 ' + gap + ' 分 · 日开销已超过收入';
    else meta = '还差 ' + gap + ' 分 · ≈' + fmtEta(eta);
    var tip = '每天净存 ' + netTxt + ' 分（日均 ' + one(avg) + ' − 近 7 天日均兑换 ' + one(spend) + '）';
    return '<div class="card reward" data-rw="' + esc(rw.id) + '">' +
      '<div class="rw-top"><span class="badge cool">' + esc(rw.name.slice(0, 1)) + '</span>' +
      '<div class="rw-name"><b title="' + esc(rw.name) + '">' + esc(rw.name) + '</b><small>' + rw.cost + ' 积分' + (cp.saved ? ' · 券后 ' + eff : '') + '</small></div>' +
      '<div class="rw-ops"><button class="icon-btn sm" data-act="reward-edit" data-id="' + rw.id + '" title="编辑">' + IC.edit + '</button>' +
      '<button class="icon-btn sm danger" data-act="reward-del" data-id="' + rw.id + '" title="删除">' + IC.trash + '</button></div></div>' +
      '<div class="rw-track' + (pct >= 100 ? ' full' : '') + '"><i style="width:' + pct + '%"></i></div>' +
      '<div class="rw-meta" title="' + esc(tip) + '">' + meta + '</div>' +
      '<div class="rw-foot"><span class="rw-last">' +
        (mine.length ? '上次 ' + fmtMD(last.date) + ' · 共 ' + mine.length + ' 次' : '尚未兑换') +
      '</span><button class="btn primary sm" data-act="redeem" data-id="' + rw.id + '"' + (can < 1 ? ' disabled' : '') + '>兑换</button></div>' +
      '</div>';
  }).join('');
  h += '</div>';
  return h;
}

/* 日常奖励面板：逐行填分，一次记入今天 */
function dailyPanelHtml(daily) {
  var existing = 0, recMap = {};
  daily.forEach(function (rw) { var v = dailyRecordedFor(rw); recMap[rw.id] = v; existing += v; });
  var avail = summary().balance + existing;
  var d = dailyDraftState();
  var h = '<div class="card daily-panel" id="dailyPanel" data-existing="' + existing + '" data-avail="' + avail + '">';
  h += '<div class="card-head"><div><h2>日常奖励</h2><div class="sub">每天自动沿用上次的分，可随时改</div></div>' +
    '<button class="btn" data-act="reward-new" data-kind="daily">' + IC.plus + '新增日常项</button></div>';
  if (!daily.length) {
    h += emptyBlock('还没有日常奖励', '把每天固定要做的小事建在这里，比如游戏、零食');
    h += '</div>';
    return h;
  }
  h += '<div class="daily-list">';
  daily.forEach(function (rw) {
    var pre = dailyPresetOf(rw);
    var val = d.vals[rw.id] != null ? d.vals[rw.id] : (recMap[rw.id] || pre || '');
    h += '<div class="drow" data-rw="' + esc(rw.id) + '">' +
      '<span class="badge">' + esc(rw.name.slice(0, 1)) + '</span>' +
      '<div class="dname"><b title="' + esc(rw.name) + '">' + esc(rw.name) + '</b><small>' + (recMap[rw.id] ? '今日已记 ' + recMap[rw.id] + ' 分' : (pre ? '自动 ' + pre + ' 分 · 可改' : '日常项 · 直接填分')) + '</small></div>' +
      '<label class="dinput-wrap"><input class="dinput" type="number" inputmode="numeric" min="0" max="99999" step="1" data-daily="' + esc(rw.id) + '" value="' + esc(val === 0 ? '' : val) + '" placeholder="0"><span>分</span></label>' +
      '<div class="dops"><button class="icon-btn sm" data-act="reward-edit" data-id="' + rw.id + '" title="编辑">' + IC.edit + '</button>' +
      '<button class="icon-btn sm danger" data-act="reward-del" data-id="' + rw.id + '" title="删除">' + IC.trash + '</button></div>' +
      '</div>';
  });
  h += '</div>';
  h += '<div class="daily-foot"><span class="sum">本次小计 <b id="dailySum">0</b> 分</span>' +
    '<span class="dhint" id="dailyHint"></span>' +
    '<button class="btn primary" id="dailyCommit" data-act="daily-commit">记入今天</button></div>';
  h += '</div>';
  return h;
}

function dailySetBtn(btn, disabled, label, danger) {
  btn.disabled = !!disabled;
  btn.textContent = label;
  btn.classList.toggle('danger', !!danger);
  btn.classList.toggle('primary', !danger);
}

/* 输入变化只局部更新，不整页重绘（避免失焦） */
function refreshDailyUI() {
  var panel = $('#dailyPanel');
  if (!panel) return;
  var daily = state.rewards.filter(isDailyReward);
  var r = readDailyInputs(), vals = r.vals, sum = r.sum;
  dailyDraftState().vals = vals;
  var sumEl = $('#dailySum');
  if (sumEl) sumEl.textContent = String(sum);
  var existing = Number(panel.dataset.existing) || 0;
  var avail = Number(panel.dataset.avail) || 0;
  var btn = $('#dailyCommit'), hint = $('#dailyHint');
  if (!btn) return;
  var same = dailyValsSame(daily, vals, existing);
  if (sum > avail) {
    dailySetBtn(btn, true, '记入今天');
    if (hint) hint.innerHTML = '<span class="warn">超出可用余额 ' + (sum - avail) + ' 分</span>';
  } else if (sum === 0 && existing > 0) {
    dailySetBtn(btn, false, '清空今日日常', true);
    if (hint) hint.textContent = '今天已记 ' + existing + ' 分';
  } else if (sum === 0) {
    dailySetBtn(btn, true, '记入今天');
    if (hint) hint.textContent = '填分后记入今天';
  } else if (same) {
    dailySetBtn(btn, true, '已记入今天');
    if (hint) hint.textContent = '与今日记录一致';
  } else {
    dailySetBtn(btn, false, existing > 0 ? '更新今日记录' : '记入今天');
    if (hint) hint.textContent = existing > 0 ? '今天已记 ' + existing + ' 分，提交后按 ' + sum + ' 分更新' : '本次将记入 ' + sum + ' 分';
  }
}

var dailyCommitting = false;
function readDailyInputs() {
  var vals = {}, sum = 0;
  Array.prototype.forEach.call(document.querySelectorAll('.dinput'), function (el) {
    var n = clamp(Math.round(Number(el.value) || 0), 0, 99999);
    vals[el.dataset.daily] = n;
    sum += n;
  });
  return { vals: vals, sum: sum };
}

function commitDaily() {
  if (dailyCommitting) return;
  var daily = state.rewards.filter(isDailyReward);
  if (!daily.length) return;
  var r = readDailyInputs(), vals = r.vals, sum = r.sum;
  var existing = 0;
  daily.forEach(function (rw) { existing += dailyRecordedFor(rw); });
  var avail = summary().balance + existing;
  if (sum > avail) { toast('余额不足，还差 ' + (sum - avail) + ' 分'); return; }
  if (sum === 0 && existing === 0) { toast('先填今天的分'); return; }

  if (sum === 0) {
    confirmAction({
      title: '清空今日日常',
      msg: '将移除今天已记的 <b>' + existing + ' 分</b>日常记录，积分退回余额。',
      okText: '清空',
      danger: true,
      onOk: clearDailyToday
    });
    return;
  }

  var same = dailyValsSame(daily, vals, existing);
  if (same) { toast('今日日常没有变化'); return; }
  doCommitDaily(daily, vals, sum);
}

function clearDailyToday() {
  var today = todayISO();
  if (state.mode === 'local') {
    state.redeems = state.redeems.filter(function (rd) { return !(rd.date === today && redeemKind(rd) === 'daily'); });
    resetDailyDraft(today);
    persist(); render();
    toast('已清空今日日常');
    return;
  }
  withSync(function () { return Repo.deleteDailyRedeems(today); })
    .then(function () { return loadCloud(); })
    .then(function (data) {
      applyCloud(data);
      resetDailyDraft(today);
      persist(); render();
      toast('已清空今日日常');
    })
    .catch(function (err) { toast(err.message || '清空失败，请重试'); });
}
