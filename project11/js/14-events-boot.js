'use strict';

/* ================= 事件 ================= */
function goTab(id) {
  state.ui.tab = id;
  state.ui.page = 1;
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function handleAct(act, id, el, ev) {
  switch (act) {
    case 'tab': goTab(id); break;
    case 'settings': openModal({ type: 'settings' }); break;
    case 'account': openModal({ type: 'account' }); break;
    case 'go-cloud': closeModal(); startLogin(); break;
    case 'preset-open': openModal({ type: 'preset' }); break;
    case 'batch-open': openBatch(); break;
    case 'batch-mode': {
      if (!state.modal || state.modal.type !== 'batch') break;
      if (state.modal.draft.mode === id) break;
      state.modal.draft.mode = id;
      renderModal();
      break;
    }
    case 'batch-apply': doBatchImport(); break;
    case 'suggest-cost': {
      if (state.modal && normKind(state.modal.draft.kind) === 'daily') break;
      var pv = rwPreview(true);
      if (!pv) break;
      if (pv.days <= 0) { toast('先填一个天数，比如 3'); break; }
      if (pv.net <= 0) { toast('固定开销已吃掉全部日均收入，先调低它'); break; }
      break;
    }
    case 'preset-backup': exportJSON(); break;
    case 'preset-apply': applyPreset(); break;
    case 'signout': {
      closeModal();
      withSync(function () { return cloud.auth.signOut(); }).then(function () {
        auth.user = null;
        state.records = []; state.rewards = []; state.redeems = []; state.bonuses = [];
        state.settings = Object.assign({}, DEFAULT_SETTINGS);
        try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
        render();
        setGate('login');
      }).catch(function (err) { toast(err.message || '退出失败，请重试'); });
      break;
    }
    case 'modal-close': closeModal(); break;
    case 'mask':
      if (ev.target === el) {
        if (state.modal && state.modal.type === 'box' && state.modal.phase !== 'reveal') break;
        closeModal();
      }
      break;
    case 'confirm-ok': {
      if (!state.modal) break;
      var cb = state.modal.onOk;
      closeModal();
      if (cb) cb();
      break;
    }
    case 'rec-new': openRecord(null, el.dataset.date || null); break;
    case 'rec-edit': openRecord(id, null); break;
    case 'rec-del': {
      var rec = null;
      state.records.forEach(function (r) { if (r.id === id) rec = r; });
      if (!rec) break;
      var m = metrics(rec);
      confirmAction({
        title: '删除这条记录？',
        msg: '将删除 <b>' + fmtMD(rec.date) + ' 周' + weekday(rec.date) + '</b> 的学习记录（' + fmtHM(m.minutes) + ' · ' + m.points + ' 分）。删除后累计积分与余额会自动回退，此操作不可撤销。',
        okText: '删除',
        danger: true,
        onOk: function () {
          var targetDate = rec.date;
          var targetId = rec.id;
          (async function () {
            var cid = rec.cid;
            if (!cid && state.mode !== 'local') {
              try {
                applyCloud(await loadCloud());
                var match = null;
                state.records.forEach(function (r) { if (r.date === targetDate) match = r; });
                if (match) cid = match.cid;
              } catch (e) { /* 忽略 */ }
            }
            if (cid) await withSync(function () { return Repo.deleteRecord(cid); });
            state.records = state.records.filter(function (r) {
              return state.mode === 'local' ? r.id !== targetId : r.date !== targetDate;
            });
            persist(); render(); toast('记录已删除');
          })().catch(function (err) { toast(err.message || '删除失败'); });
        }
      });
      break;
    }
    case 'range': {
      var t = todayISO();
      if (id === 'all') { state.ui.from = ''; state.ui.to = ''; }
      else if (id === '7') { state.ui.from = addDays(t, -6); state.ui.to = t; }
      else { state.ui.from = addDays(t, -29); state.ui.to = t; }
      state.ui.page = 1;
      render();
      break;
    }
    case 'clear-filter':
      state.ui.q = ''; state.ui.subject = 'all'; state.ui.from = ''; state.ui.to = ''; state.ui.page = 1;
      render();
      break;
    case 'page': {
      var p = parseInt(id, 10);
      if (!isNaN(p)) { state.ui.page = p; renderRows(); }
      break;
    }
    case 'reward-new': {
      var nk = normKind(el && el.dataset ? el.dataset.kind : 'extra');
      openModal({ type: 'reward', id: null, draft: { name: '', cost: nk === 'daily' ? 0 : 80, kind: nk } });
      break;
    }
    case 'reward-edit': {
      var rw = null;
      state.rewards.forEach(function (r) { if (r.id === id) rw = r; });
      if (rw) openModal({ type: 'reward', id: rw.id, draft: { name: rw.name, cost: rw.cost, kind: normKind(rw.kind) } });
      break;
    }
    case 'rw-kind': {
      if (!state.modal || state.modal.type !== 'reward') break;
      var k = normKind(id);
      state.modal.draft.kind = k;
      Array.prototype.forEach.call(document.querySelectorAll('#rwSeg button'), function (b) {
        b.classList.toggle('on', b.dataset.id === k);
      });
      var box = $('#rwExtraBlock'), note = $('#rwDailyNote');
      if (box) box.hidden = (k === 'daily');
      if (note) note.hidden = (k !== 'daily');
      var cEl = $('#rwCost');
      if (k === 'extra' && cEl && (Number(cEl.value) || 0) < 1) cEl.value = 80;
      break;
    }
    case 'daily-commit': commitDaily(); break;
    case 'box-open': {
      var bp = el && el.dataset ? el.dataset.period : '';
      var bk = el && el.dataset ? el.dataset.key : '';
      if (bp && bk) openBox(bp, bk);
      break;
    }
    case 'box-retry': retryBox(); break;
    case 'box-badges': openModal({ type: 'badges' }); break;
    case 'achv-open': state.ui.achvCat = id || 'all'; openModal({ type: 'achv' }); break;
    case 'achv-cat': state.ui.achvCat = id || 'all'; renderModal(); var achvBody = document.querySelector('.modal-body'); if (achvBody) achvBody.scrollTop = 0; break;
    case 'achv-claim': claimAchv(id); break;
    case 'achv-claim-all': claimAllAchv(); break;
    case 'growth-claim-all': claimAllGrowth(); break;
    case 'level-claim': claimLevels(); break;
    case 'quest-claim': claimQuests(); break;
    case 'pass-buy': buyPass(); break;
    case 'pass-claim': claimPass(); break;
    case 'reward-del': {
      var target = null;
      state.rewards.forEach(function (r) { if (r.id === id) target = r; });
      if (!target) break;
      var tDaily = isDailyReward(target);
      confirmAction({
        title: tDaily ? '删除日常项？' : '删除奖励项目？',
        msg: tDaily
          ? '将删除「<b>' + esc(target.name) + '</b>」（日常项）。今天已记的分值会保留在台账，可在账户页删除，或用「清空今日日常」一并移除。'
          : '将删除「<b>' + esc(target.name) + '</b>」（' + target.cost + ' 积分）。已产生的兑换台账不会受影响。',
        okText: '删除',
        danger: true,
        onOk: function () {
          withSync(function () { return Repo.deleteReward(target.cid); }).then(function () {
            state.rewards = state.rewards.filter(function (r) { return r.id !== id; });
            persist(); render(); toast('奖励项目已删除');
          }).catch(function (err) { toast(err.message || '删除失败'); });
        }
      });
      break;
    }
    case 'redeem': {
      var item = null;
      state.rewards.forEach(function (r) { if (r.id === id) item = r; });
      if (!item) break;
      var s = summary();
      var cp = couponPay(item.cost);
      var pay = cp.pay;
      if (s.balance < pay) { toast('余额不足，还差 ' + (pay - s.balance) + ' 分'); break; }
      confirmAction({
        title: '确认兑换',
        msg: '用 <b>' + pay + ' 积分</b> 兑换「' + esc(item.name) + '」？' +
          (cp.saved ? '已使用 8 折券，减 ' + cp.saved + ' 分；' : '') +
          '兑换后可用余额为 ' + (s.balance - pay) + ' 分，记录会写入兑换台账。',
        okText: '确认兑换',
        onOk: function () {
          var day = todayISO();
          withSync(function () {
            return Repo.insertRedeem({ name: item.name, cost: pay, date: day, rewardCid: item.cid, kind: 'extra' });
          }).then(function (created) {
            state.redeems.push({ id: 'c' + created.id, cid: created.id, name: item.name, cost: pay, date: day, rewardId: item.id, kind: 'extra' });
            if (cp.coupon) markCouponUsed(cp.coupon);
            persist(); render(); toast('兑换成功，已扣减 ' + pay + ' 分' + (cp.saved ? '（券减 ' + cp.saved + '）' : ''));
          }).catch(function (err) { toast(err.message || '兑换失败'); });
        }
      });
      break;
    }
    case 'redeem-new': openModal({ type: 'manual', draft: { name: '', cost: 80, date: todayISO() } }); break;
    case 'redeem-del': {
      var d = null;
      state.redeems.forEach(function (r) { if (r.id === id) d = r; });
      if (!d) break;
      confirmAction({
        title: '删除兑换记录？',
        msg: '删除「' + esc(d.name) + '」（-' + d.cost + ' 分），积分会退回可用余额。',
        okText: '删除并退回',
        danger: true,
        onOk: function () {
          withSync(function () { return Repo.deleteRedeem(d.cid); }).then(function () {
            state.redeems = state.redeems.filter(function (r) { return r.id !== id; });
            persist(); render(); toast('已删除，退回 ' + d.cost + ' 分');
          }).catch(function (err) { toast(err.message || '删除失败'); });
        }
      });
      break;
    }
    case 'export-json': exportJSON(); break;
    case 'export-csv': exportCSV(); break;
    case 'import-json': {
      var input = $('#importFile');
      input.value = '';
      input.click();
      break;
    }
    case 'reset-seed':
      confirmAction({
        title: '恢复初始数据？',
        msg: '将用表格中的 <b>57 天原始记录</b>、5 个奖励项目覆盖当前全部数据，你新增的内容会丢失。',
        okText: '恢复初始数据',
        danger: true,
        onOk: function () {
          if (state.mode === 'local') {
            seedAll(); persist(); render(); toast('已恢复表格初始数据');
            return;
          }
          withSync(async function () {
            await Repo.clearAll();
            await pushAll(seedData());
          }).then(function () { return loadCloud(); }).then(function (data) {
            applyCloud(data); persist(); render(); toast('已恢复表格初始数据');
          }).catch(function (err) { toast(err.message || '恢复失败'); });
        }
      });
      break;
    case 'clear-all':
      confirmAction({
        title: '清空全部数据？',
        msg: '将删除所有学习记录、奖励项目、兑换台账与成就领取记录，且无法恢复。建议先导出 JSON 备份。',
        okText: '清空全部',
        danger: true,
        onOk: function () {
          if (state.mode === 'local') {
            state.records = []; state.rewards = []; state.redeems = []; state.bonuses = [];
            state.settings = Object.assign({}, DEFAULT_SETTINGS);
            persist(); render(); toast('数据已清空');
            return;
          }
          withSync(function () { return Repo.clearAll(); }).then(function () {
            state.records = []; state.rewards = []; state.redeems = []; state.bonuses = [];
            state.settings = Object.assign({}, DEFAULT_SETTINGS);
            persist(); render(); toast('数据已清空');
          }).catch(function (err) { toast(err.message || '清空失败'); });
        }
      });
      break;
  }
}

document.addEventListener('click', function (e) {
  var el = e.target.closest('[data-act]');
  if (!el) return;
  if (el.tagName === 'BUTTON' && !el.getAttribute('type')) el.setAttribute('type', 'button');
  handleAct(el.dataset.act, el.dataset.id, el, e);
});

document.addEventListener('change', function (e) {
  var el = e.target;
  if (el.dataset && el.dataset.daily) {
    var dn = clamp(Math.round(Number(el.value) || 0), 0, 99999);
    el.value = dn ? String(dn) : '';
    refreshDailyUI();
    return;
  }
  if (el.id === 'fSubject') { state.ui.subject = el.value; state.ui.page = 1; renderRows(); }
  else if (el.id === 'fFrom') { state.ui.from = el.value; state.ui.page = 1; syncRangeChips(); renderRows(); }
  else if (el.id === 'fTo') { state.ui.to = el.value; state.ui.page = 1; syncRangeChips(); renderRows(); }
  else if (el.id === 'fSort') { state.ui.sort = el.value; state.ui.page = 1; renderRows(); }
});

var qTimer = null;
document.addEventListener('input', function (e) {
  if (e.target.dataset && e.target.dataset.daily) {
    refreshDailyUI();
    return;
  }
  if (e.target.id === 'q') {
    var v = e.target.value;
    clearTimeout(qTimer);
    qTimer = setTimeout(function () {
      state.ui.q = v;
      state.ui.page = 1;
      renderRows();
    }, 200);
  }
});

function syncRangeChips() {
  var t = todayISO();
  var chips = $$('.chip-btn');
  var is7 = state.ui.from === addDays(t, -6) && state.ui.to === t;
  var is30 = state.ui.from === addDays(t, -29) && state.ui.to === t;
  var isAll = !state.ui.from && !state.ui.to;
  chips.forEach(function (c) {
    var id = c.dataset.id;
    c.classList.toggle('on', (id === '7' && is7) || (id === '30' && is30) || (id === 'all' && isAll));
  });
}

document.addEventListener('keydown', function (e) {
  if (e.key === 'Escape' && state.modal) closeModal();
});

var resizeTimer = null;
window.addEventListener('resize', function () {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(function () {
    if (state.ui.tab === 'dash' || state.ui.tab === 'growth') render();
  }, 180);
});

/* 跨天检查：盲盒 / 任务 / 月卡按自然日刷新 */
var lastPeriodDay = periodKey('day');
function tickPeriod() {
  var t = periodKey('day');
  if (t === lastPeriodDay) return;
  lastPeriodDay = t;
  bumpRev();
  if (state.modal && state.modal.type === 'box' && state.modal.phase !== 'reveal') closeModal();
  render();
  toast('新的一天，盲盒与任务已刷新');
}
setInterval(tickPeriod, 60000);
document.addEventListener('visibilitychange', function () { if (!document.hidden) tickPeriod(); });

$('#importFile').addEventListener('change', function (e) {
  var file = e.target.files && e.target.files[0];
  if (!file) return;
  var reader = new FileReader();
  reader.onload = function () {
    var data;
    try {
      data = JSON.parse(String(reader.result));
      if (!data || !Array.isArray(data.records)) throw new Error('bad');
    } catch (err) {
      toast('导入失败：文件格式不正确');
      return;
    }
    var records = data.records.map(normRecord).filter(Boolean);
    confirmAction({
      title: '导入备份数据？',
      msg: '将用备份中的 <b>' + records.length + ' 条记录</b>、' + ((data.rewards || []).length) + ' 个奖励项目覆盖当前数据。',
      okText: '覆盖导入',
      danger: true,
      onOk: function () {
        var payload = {
          records: records,
          rewards: (Array.isArray(data.rewards) ? data.rewards : []).filter(function (r) { return r && r.name; }).map(function (r) {
            var kind = normKind(r.kind);
            return { id: safeId(r.id), name: String(r.name), cost: kind === 'daily' ? 0 : clamp(Math.round(Number(r.cost) || 0), 1, 99999), kind: kind };
          }),
          redeems: (Array.isArray(data.redeems) ? data.redeems : []).filter(function (r) { return r && r.date; }).map(function (r) {
            return { id: safeId(r.id), name: String(r.name || '兑换'), cost: clamp(Math.round(Number(r.cost) || 0), 0, 99999), date: String(r.date), rewardId: r.rewardId ? safeId(r.rewardId) : null, kind: normKind(r.kind) };
          }),
          bonuses: (Array.isArray(data.bonuses) ? data.bonuses : []).map(normBonus).filter(Boolean),
          settings: data.settings ? normSettings(data.settings) : Object.assign({}, DEFAULT_SETTINGS)
        };
        if (state.mode === 'local') {
          state.records = payload.records;
          state.rewards = payload.rewards;
          state.redeems = payload.redeems;
          state.bonuses = payload.bonuses;
          state.settings = payload.settings;
          persist(); render();
          toast('导入成功，共 ' + records.length + ' 条记录');
          return;
        }
        withSync(async function () {
          await Repo.clearAll();
          await pushAll(payload);
        }).then(function () { return loadCloud(); }).then(function (cloudData) {
          applyCloud(cloudData); persist(); render();
          toast('导入成功，共 ' + records.length + ' 条记录');
        }).catch(function (err) { toast(err.message || '导入失败'); });
      }
    });
  };
  reader.readAsText(file, 'utf-8');
});

/* ================= 启动 ================= */
function start() {
  initCloud();
  load();
  renderTop();
  renderTabs();
  render();
  var btn = $('#gateLogin');
  if (btn) {
    btn.addEventListener('click', function () {
      if (auth.state === 'error') { initCloud(); boot(); }
      else startLogin();
    });
  }
  var lbtn = $('#gateLocal');
  if (lbtn) lbtn.addEventListener('click', enterLocalMode);
  if (localPreferred()) {
    enterLocalMode();
    return;
  }
  setGate('boot');
  boot();
}
start();
