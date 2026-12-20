'use strict';

/* ================= 视图：成长 ================= */
function boxRewardText(row) {
  if (!row) return '';
  var m = row.meta || {};
  var r = m.rarity || 'common';
  var label = r === 'rare' ? '稀有 · 双倍' : r === 'epic' ? '史诗' : r === 'legend' ? '传说 · 三倍' : '普通';
  var extra = '';
  if (m.badgeId) extra += ' · 徽章「' + badgeMeta(m.badgeId).name + '」';
  if (m.badgeDup) extra += ' · 重复徽章 +5';
  if (m.coupon) extra += ' · 8 折券';
  return label + extra + ' ' + (Number(row.points) || 0) + ' 分';
}
function boxCellHtml(st, label) {
  var cls = st.disabled ? ' off' : st.opened ? ' opened' : st.ready ? ' ready' : '';
  var hint, btn = '';
  if (st.disabled) hint = '未启用';
  else if (st.opened) hint = boxRewardText(st.row);
  else if (st.ready) hint = '可以开启';
  else hint = '还差 ' + fmtHMShort(st.gap);
  if (!st.disabled && !st.opened) {
    btn = '<button class="btn primary sm" data-act="box-open" data-period="' + st.period + '" data-key="' + st.key + '"' + (st.ready ? '' : ' disabled') + '>' + (st.ready ? '开启' : '未达标') + '</button>';
  }
  return '<div class="boxcell' + cls + '">' +
    '<div class="box-head"><span class="box-name">' + label + '</span><span class="box-min">' + (st.disabled ? '已关闭' : fmtHMShort(st.minutes) + ' / ' + fmtHMShort(st.threshold)) + '</span></div>' +
    '<div class="rw-track' + (st.pct >= 100 ? ' full' : '') + '"><i style="width:' + st.pct + '%"></i></div>' +
    '<div class="box-foot"><span class="box-hint' + (st.ready ? ' good' : st.opened ? '' : '') + '">' + esc(hint) + '</span>' + btn + '</div>' +
    '</div>';
}
function badgeStripHtml() {
  var owned = ownedBadges();
  var n = 0;
  var chips = BOX_BADGES.map(function (b) {
    var on = !!owned[b.id];
    if (on) n += 1;
    return '<span class="bchip' + (on ? ' on' : '') + '" style="' + (on ? 'background:' + b.color + ';border-color:' + b.color : '') + '" title="' + esc(b.name) + (on ? ' · 已获得' : ' · 未获得') + '">' + (on ? b.ch : '?') + '</span>';
  }).join('');
  return '<div class="box-badges"><span class="bb-title">徽章 ' + n + '/' + BOX_BADGES.length + '</span>' + chips +
    '<button class="bb-more" data-act="box-badges">查看 ›</button></div>';
}
function levelRoadHtml(lv) {
  var start = Math.max(1, lv.level);
  var items = '';
  for (var n = start; n < start + 4; n++) {
    var now = n === lv.level;
    var need = now ? Math.max(0, lv.next - lv.xp) : levelNeed(n);
    items += '<div class="lv-step' + (now ? ' now' : '') + '">' +
      '<span class="dot"></span><span class="n">' + (now ? '当前等级' : 'Lv.' + n) + '</span>' +
      '<b>Lv.' + n + '</b>' +
      '<small>' + (now ? '还差 ' + need.toLocaleString() + ' XP 升级' : '升级需 ' + need.toLocaleString() + ' XP') +
      '<br>本级奖励 +' + levelReward(n) + ' 分</small></div>';
  }
  return '<div class="lv-road-wrap"><div class="lv-road">' + items + '</div></div>';
}
function badgeGalleryHtml() {
  var owned = ownedBadges(), n = 0;
  var tiles = BOX_BADGES.map(function (b) {
    var on = !!owned[b.id];
    if (on) n += 1;
    return '<div class="bg-tile' + (on ? ' on' : '') + '" title="' + esc(b.name) + (on ? ' · 已获得' : ' · 未获得') + '">' +
      '<span class="ch" style="' + (on ? 'background:' + b.color + ';border-color:' + b.color : '') + '">' + (on ? b.ch : '?') + '</span>' +
      '<b>' + esc(b.name) + '</b><small>' + (on ? '已获得' : '未获得') + '</small></div>';
  }).join('');
  var pity = boxPity();
  var rar = BOX_RARITY.map(function (r) {
    return '<span class="rar"><i class="r-' + r.id + '"></i>' + r.name + ' ' + r.weight + '%</span>';
  }).join('');
  return '<div class="bg-grid2">' + tiles + '</div>' +
    '<div class="hintline">已收集 <b>' + n + ' / ' + BOX_BADGES.length + '</b> 枚 · 重复徽章返还 ' + BOX_DUP_BONUS + ' 分</div>' +
    '<div class="rarity">' + rar + '</div>' +
    '<div class="pity"><span>史诗保底</span><div class="pity-track"><i style="width:' + (pity / BOX_PITY_LIMIT * 100) + '%"></i></div><b>' + pity + ' / ' + BOX_PITY_LIMIT + '</b></div>';
}
function passWeekHtml() {
  var today = todayISO(), cells = '';
  for (var i = 6; i >= 0; i--) {
    var iso = addDays(today, -i);
    var claimed = !!bonusOf('pass', iso);
    cells += '<span class="pw-day' + (claimed ? ' on' : '') + (iso === today ? ' today' : '') + '" title="' +
      fmtMD(iso) + ' 周' + weekday(iso) + ' · ' + (claimed ? '已领取' : '未领取') + '">' + weekday(iso) + '</span>';
  }
  var n = state.bonuses.filter(function (b) { return b.kind === 'pass'; }).length;
  return '<div class="pw"><span class="pw-label">近 7 天</span><div class="pw-days">' + cells + '</div></div>' +
    '<div class="hintline">累计签到 <b>' + n + '</b> 天 · 每天学习满 ' + PASS_MIN_MINUTES + ' 分钟可领 +' + PASS_DAILY_POINTS + ' 分</div>';
}
function bonusLabel(b) {
  var m = b.meta || {};
  if (b.kind === 'box') {
    var p = m.period === 'day' ? '今日盒' : m.period === 'week' ? '本周盒' : '本月盒';
    return { icon: '盒', cls: 'box', name: '学习盲盒 · ' + p, sub: (BOX_RARITY.filter(function (r) { return r.id === (m.rarity || 'common'); })[0] || BOX_RARITY[0]).name + (m.badgeId ? ' · 徽章' : '') };
  }
  if (b.kind === 'level') return { icon: '级', cls: 'level', name: '等级奖励 · Lv.' + (m.level || b.ref), sub: '升级奖励' };
  if (b.kind === 'quest') return { icon: '任', cls: 'quest', name: '每日任务' + (m.task === 'all' ? ' · 全完成' : ''), sub: '任务经验' };
  if (b.kind === 'pass') return { icon: '卡', cls: 'pass', name: '学习月卡 · 今日签到', sub: '每日奖励' };
  if (b.kind === 'pass_buy') return { icon: '卡', cls: 'pass', name: '开通学习月卡', sub: PASS_DAYS + ' 天有效期' };
  if (b.kind === 'achv') {
    var ad = achvDef((m && m.achvId) || String(b.ref || '').replace(/^achv:/, ''));
    return { icon: '奖', cls: 'achv', name: ad ? ad.name : '成就', sub: '成就奖励' };
  }
  return { icon: '券', cls: 'coupon', name: '8 折券', sub: '兑换优惠' };
}
function bonusHistoryHtml(limit) {
  var rows = state.bonuses.slice().sort(function (a, b) {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return (b.at || 0) - (a.at || 0);
  }).slice(0, limit || 6);
  if (!rows.length) return emptyBlock('还没有成长记录', '开盲盒、完成每日任务或开通月卡后会记录在这里');
  return '<div class="bh-list">' + rows.map(function (b) {
    var l = bonusLabel(b);
    var pts = Number(b.points) || 0;
    return '<div class="bh-row"><span class="bh-ic ' + l.cls + '">' + l.icon + '</span>' +
      '<div class="bh-main"><b>' + esc(l.name) + '</b><small>' + fmtMD(b.date) + ' · ' + esc(l.sub) + '</small></div>' +
      '<span class="bh-pts' + (pts < 0 ? ' neg' : '') + '">' + (pts > 0 ? '+' : '') + pts + '<small>' + (b.xp ? '+' + b.xp + ' XP' : '—') + '</small></span></div>';
  }).join('') + '</div>';
}

function achvSort(a, b) {
  if (a.claimable !== b.claimable) return a.claimable ? -1 : 1;
  if (a.claimed !== b.claimed) return a.claimed ? 1 : -1;
  return b.pct - a.pct;
}
function achvCardHtml(x) {
  var d = x.def, c = catMeta(d.cat);
  var hiddenLocked = !!(d.hidden && !x.done);
  var name = hiddenLocked ? '???' : d.name;
  var desc = hiddenLocked ? '隐藏成就，达成后揭晓' : d.desc;
  var cls = 'achv-item ' + (x.claimed ? 'is-claimed' : x.claimable ? 'is-claimable' : 'is-locked');
  var style = '--ac:' + c.color + ';--acs:' + c.soft;
  var reward = '';
  if (!hiddenLocked) {
    if (d.reward.points) reward += '<span>+' + d.reward.points + ' 分</span>';
    if (d.reward.xp) reward += '<span class="xp">+' + d.reward.xp + ' XP</span>';
  }
  var prog = '';
  if (!hiddenLocked) {
    prog = '<div class="achv-prog"><div class="p-txt"><span>' + achvProgText(x) + '</span><span>' + x.pct + '%</span></div>' +
      '<div class="track"><i style="width:' + x.pct + '%"></i></div></div>';
  }
  var state;
  if (x.claimed) state = '<span class="achv-state is-claimed">已领取</span>';
  else if (x.claimable) state = '<button class="btn primary sm" type="button" data-act="achv-claim" data-id="' + d.id + '">领取</button>';
  else state = '<span class="achv-state">未达成</span>';
  return '<div class="' + cls + '" style="' + style + '">' +
    (hiddenLocked ? '<span class="achv-lock">隐藏</span>' : '') +
    '<div class="achv-top"><span class="achv-medal">' + (hiddenLocked ? '?' : (IC[c.icon] || IC.spark)) + '</span>' +
    '<div class="achv-main"><div class="achv-name">' + esc(name) + '</div><div class="achv-desc">' + esc(desc) + '</div></div></div>' +
    prog + '<div class="achv-reward">' + reward + '</div>' + state + '</div>';
}
function achvStripHtml() {
  var ev = achvEval();
  var picked = ev.items.filter(function (x) { return x.claimable; });
  if (picked.length < 4) {
    picked = picked.concat(ev.items.filter(function (x) { return x.claimed; }).slice(0, 4 - picked.length));
  }
  if (picked.length < 4) {
    picked = picked.concat(ev.items.filter(function (x) { return !x.done; })
      .sort(function (a, b) { return b.pct - a.pct; }).slice(0, 4 - picked.length));
  }
  return '<div class="achv-strip">' + picked.slice(0, 4).map(function (x) {
    var c = catMeta(x.def.cat);
    var hidden = !!(x.def.hidden && !x.done);
    var status = x.claimed ? '已领取' : x.claimable ? '可领取' : (hidden ? '未达成' : x.pct + '%');
    var cls = 'achv-chip' + (x.claimable ? ' is-claimable' : '') + (x.claimed ? ' is-claimed' : '');
    return '<button class="' + cls + '" type="button" data-act="achv-open" data-id="' + x.def.cat + '" style="--ac:' + c.color + ';--acs:' + c.soft + '">' +
      '<span class="achv-medal">' + (hidden ? '?' : (IC[c.icon] || IC.spark)) + '</span>' +
      '<span class="ac-txt"><b>' + (hidden ? '???' : esc(x.def.name)) + '</b><small>' + status + '</small></span></button>';
  }).join('') + '</div>';
}
function growthAchvCardHtml() {
  var ev = achvEval();
  var pct = ev.total ? Math.round(ev.done / ev.total * 100) : 0;
  var claimPts = 0;
  ev.items.forEach(function (x) { if (x.claimable) claimPts += Number(x.def.reward.points) || 0; });
  var claimLabel = claimPts > 0 ? '一键领取 +' + claimPts + ' 分' : '一键领取 ' + ev.claimable + ' 项';
  return '<div class="card pad achv-hero" style="margin-top:16px">' +
    '<div class="card-h"><h2>成就殿堂</h2><p>已解锁 ' + ev.done + ' / ' + ev.total + ' · 可领取 ' + ev.claimable + '</p></div>' +
    '<div class="rw-track achv-total"><i style="width:' + pct + '%"></i></div>' +
    achvStripHtml() +
    '<div class="achv-actions"><button class="btn" type="button" data-act="achv-open">查看成就墙</button>' +
    (ev.claimable ? '<button class="btn primary" type="button" data-act="achv-claim-all">' + claimLabel + '</button>' : '') +
    '</div></div>';
}
function achvRow(d) {
  return {
    kind: 'achv', ref: 'achv:' + d.id,
    points: d.reward.points || 0, xp: d.reward.xp || 0,
    date: todayISO(),
    meta: { achvId: d.id, cat: d.cat, claimedAt: new Date().toISOString() }
  };
}
function renderAllKeepScroll() {
  var body = document.querySelector('.modal-body');
  var top = body ? body.scrollTop : 0;
  renderAll();
  var nb = document.querySelector('.modal-body');
  if (nb) nb.scrollTop = top;
}
function claimAchv(id) {
  if (achvBusy.all || achvBusy.ids[id]) return;
  var item = null;
  achvEval().items.forEach(function (x) { if (x.def.id === id) item = x; });
  if (!item) { toast('成就不存在'); return; }
  if (item.claimed) { toast('这项成就已经领取过了'); return; }
  if (!item.done) { toast('还没有达成'); return; }
  var d = item.def;
  achvBusy.ids[id] = true;
  function done() { delete achvBusy.ids[id]; }
  addBonuses([achvRow(d)]).then(function () {
    var parts = [];
    if (d.reward.points) parts.push('+' + d.reward.points + ' 分');
    if (d.reward.xp) parts.push('+' + d.reward.xp + ' XP');
    renderAllKeepScroll();
    toast('已领取 · ' + d.name + (parts.length ? ' ' + parts.join(' · ') : ''));
    done();
  }).catch(function (err) {
    if (state.mode !== 'local') {
      loadCloud().then(function (data) { applyCloud(data); persist(); renderAllKeepScroll(); }).catch(function () {});
    }
    toast(err.message || '领取失败，请重试');
    done();
  });
}
async function claimAllAchv() {
  if (achvBusy.all || growthBusy) return;
  achvBusy.all = true;
  try {
    var total = 0, guard = 0;
    while (guard++ < 5) {
      var list = achvClaimable();
      if (!list.length) break;
      for (var i = 0; i < list.length && total < 40; i++) {
        try {
          await addBonuses([achvRow(list[i].def)]);
          total += 1;
        } catch (err) {
          if (state.mode !== 'local') {
            try { applyCloud(await loadCloud()); persist(); } catch (e2) { /* 忽略 */ }
          }
          renderAllKeepScroll();
          toast(err.message || '领取失败，请重试');
          return;
        }
      }
    }
    if (!total) { toast('暂无可领取的成就'); return; }
    renderAllKeepScroll();
    toast('已领取 ' + total + ' 项成就');
  } finally {
    achvBusy.all = false;
  }
}
var growthBusy = false;
async function claimAllGrowth() {
  if (growthBusy || achvBusy.all) return;
  if (!growthActionable()) { toast('暂无可领取的奖励'); return; }
  growthBusy = true;
  var stat = { count: 0, pts: 0, xp: 0 };
  function acc(pts, xp, n) {
    stat.count += n || 1;
    stat.pts += Number(pts) || 0;
    stat.xp += Number(xp) || 0;
  }
  try {
    /* 多轮领取：领取奖励会增加经验/积分，可能连锁解锁新等级奖励与成就 */
    var guard = 0;
    while (guard++ < 6) {
      var beforeCount = stat.count;
      /* 等级奖励 */
      var levels = levelClaimable();
      if (levels.length) {
        var lrows = levels.map(function (n) {
          return { kind: 'level', ref: String(n), points: levelReward(n), xp: 0, date: todayISO(), meta: { level: n } };
        });
        await addBonuses(lrows);
        lrows.forEach(function (r) { acc(r.points, 0); });
      }
      /* 每日任务 */
      var q = questState();
      if (q.claimable) {
        var qrows = [];
        QUEST_TASKS.forEach(function (tk) {
          if (q.done[tk.id] && !q.claimed[tk.id]) {
            qrows.push({ kind: 'quest', ref: q.date + ':' + tk.id, points: 0, xp: QUEST_XP, date: q.date, meta: { task: tk.id } });
          }
        });
        if (q.allDone && !q.allClaimed) {
          qrows.push({ kind: 'quest', ref: q.date + ':all', points: QUEST_ALL_POINTS, xp: QUEST_ALL_XP, date: q.date, meta: { task: 'all' } });
        }
        if (qrows.length) {
          await addBonuses(qrows);
          var qpts = 0, qxp = 0;
          qrows.forEach(function (r) { qpts += Number(r.points) || 0; qxp += Number(r.xp) || 0; });
          acc(qpts, qxp, 1);
        }
      }
      /* 月卡今日 */
      var pi = passInfo();
      if (pi.canClaim) {
        var prow = { kind: 'pass', ref: todayISO(), points: PASS_DAILY_POINTS, xp: PASS_DAILY_XP, date: todayISO(), meta: { until: pi.until } };
        await addBonuses([prow]);
        acc(prow.points, prow.xp);
      }
      /* 成就 */
      var alist = achvClaimable();
      if (alist.length) {
        achvBusy.all = true;
        try {
          var arows = alist.map(function (x) { return achvRow(x.def); });
          await addBonuses(arows);
          arows.forEach(function (r) { acc(r.points, r.xp); });
        } finally {
          achvBusy.all = false;
        }
      }
      /* 盲盒：今日 / 本周 / 本月 + 可补开 */
      var boxes = [];
      boxStates().forEach(function (st) { if (st.ready) boxes.push(st); });
      boxCarryStates().forEach(function (st) { if (st.ready) boxes.push(st); });
      for (var i = 0; i < boxes.length; i++) {
        var st = boxes[i];
        if (boxOf(st.period, st.key)) continue;
        var draw = boxRoll(st.period);
        var brow = {
          kind: 'box', ref: st.period + ':' + st.key, points: draw.points, xp: 0, date: todayISO(),
          meta: {
            period: st.period, rarity: draw.rarity, badgeId: draw.badgeId, badgeDup: draw.badgeDup, coupon: draw.coupon,
            base: draw.base, minutes: st.minutes, threshold: st.threshold
          }
        };
        await commitBox(brow, st.period, st.key);
        acc(brow.points, 0);
      }
      if (stat.count === beforeCount) break;
    }
    if (!stat.count) { toast('暂无可领取的奖励'); return; }
    renderAll();
    var parts = [];
    if (stat.pts) parts.push('+' + stat.pts + ' 分');
    if (stat.xp) parts.push('+' + stat.xp + ' XP');
    toast('已一键领取 ' + stat.count + ' 项' + (parts.length ? ' · ' + parts.join(' · ') : ''));
  } catch (err) {
    if (state.mode !== 'local') {
      try { applyCloud(await loadCloud()); persist(); } catch (e2) { /* 忽略 */ }
    }
    renderAll();
    var p2 = [];
    if (stat.pts) p2.push('+' + stat.pts + ' 分');
    if (stat.xp) p2.push('+' + stat.xp + ' XP');
    if (stat.count) toast('已领取 ' + stat.count + ' 项' + (p2.length ? ' · ' + p2.join(' · ') : '') + '，其余失败：' + (err.message || '请重试'));
    else toast(err.message || '领取失败，请重试');
  } finally {
    growthBusy = false;
  }
}
