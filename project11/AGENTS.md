# project11 · 考研积分系统（kaoyan）

纯静态学习打卡积分页，入口 `kaoyan.html`。无构建步骤；本地模式零网络，登录后走 WorkBuddy 云服务同步。图标用 Lucide 内联路径，视觉规范见 `DESIGN.md`。

## 文件与加载顺序

- `kaoyan.html`：外壳 HTML，按顺序 `<link>` 6 个 CSS、`<script>` 14 个 JS。
- `css/01-base.css` → `02-views.css` → `03-panels.css` → `04-widgets.css` → `05-terminal.css` → `06-cyber-glow.css`（05 是响应式补丁 + 极客皮肤，06 是赛博朋克光晕，顺序不能乱）。
- `js/01-core-state.js` 工具/日期/种子/状态 → `02-cloud.js` 云 Repo/登录 → `03-sync-calc.js` 持久化/积分引擎 → `04-growth-achv-model.js` 成长与成就模型 → `05-shell.js` 页头/外壳 → `06`~`10` 各视图 → `11-toast-modals.js` → `12-batch.js` → `13-modal-binding-actions.js` → `14-events-boot.js`。
- 这些 JS 是**经典脚本**（非 IIFE、非 ES Module），按顺序共享全局作用域；顶层 `var`/`function` 直接跨文件引用。改文件名/顺序要同步改 HTML。
- `.git/hooks/pre-commit` 拒绝 `project11/` 下 >20000 字节的暂存文件；提交被钩子拒了，照报错拆文件再提交。
- 写新函数、新规则前，先搜项目里有没有现成的。

## 数据与云端约束

- localStorage：本地模式 `kaoyan.points.v1`；云端缓存 `kaoyan.points.cloud.v1`（两套互不覆盖）；`kaoyan.daily.auto` 记录已自动记日常的日期。
- 云表：`kp_records / kp_rewards / kp_redeems / kp_bonus / kp_settings`，RLS 按 `owner_id`。
- **坑**：`kp_bonus.kind` 白名单在代码 `normBonus` 与数据库 CHECK 约束 `kp_bonus_kind_chk` 各一份（7 类：`box/level/quest/pass/pass_buy/coupon/achv`）。新增 kind 必须两处同时改，否则本地正常、线上领取报 constraint 错。唯一键 `(owner_id, kind, ref)` 保证幂等。
- 奖励分 `daily`（日常，直接填分）与 `extra`（额外，固定单价）；匹配记录统一走 `redeemMatchesReward()`，不要另写一份判断。
- 今日数值以 `summary()`/`scores()`（缓存随 `dataRev` 失效）为准；本地/云端写入都 await 成功再改内存，失败提示不改 UI。

## 关键业务规则（各只有一处）

- 积分：`scoreAll/scoreOne`（番茄 = round(分钟 / pomodoroMin)，日上限按 created 顺序吃配额，连击加成挂当天第一条）。
- 成长可领：`growthActionable()` 汇总等级/任务/月卡/盲盒/成就；`claimAllGrowth()` 多轮一键领取（含连锁解锁），与 `claimAllAchv()` 用 `growthBusy`/`achvBusy.all` 互斥。
- 成就：36 条在 `ACHV_DEFS`，达成实时算、不落库；领取写 `kind:'achv', ref:'achv:<id>'`。`checkAchvUnlock()` 首次只建基线，之后延迟 1.3s toast。
- 日常自动扣：`autoSettleDaily()` 仅在 `auth.state` 为 `local` 或 `ready` 时跑（否则启动早期 `Repo` 为 null 会炸）；`dailyPresetOf()` 取今天之前最近一次 >0 的日常记录；输入解析统一 `readDailyInputs()`，无变化判断 `dailyValsSame()`，草稿重置 `resetDailyDraft()`。
- 热力图：深色主题下越亮投入越多，青蓝色阶空 `#1b1838` → `#103461/#155c9b/#1a88c6/#26bdec/#6ff2ff`，`HEAT_BANDS=[120,210,300,360]`。

## 验证

- 本地：`python -m http.server 8765` 后开 `http://127.0.0.1:8765/kaoyan.html`；点登录网关「本地模式」用种子数据。
- 语法：`for f in js/*.js; do node --check "$f"; done`。无其他自动测试。
- 无头 Edge 用 CDP 注入 `localStorage` 种子验证；移动端若窗口被系统最小宽度夹住，用 CDP `Emulation.setDeviceMetricsOverride`（或 iframe）。
- 回归重点：5 个 tab 无横向溢出/控制台无错、一键领取、日常自动/改分、成就墙一键领取。

## 发布

WorkBuddy sites 应用 `wbapp_fQwlxcyd4Gf2LjEv4z1sjQ`，线上 `https://kaoyan-points-52669.app.workbuddy.host/?sharecode=VNOVZ6V2TS`。发布/上线需用户明确指令，沿用同一应用与链接；多文件（html/css/js/sdk）需随入口一起托管。
