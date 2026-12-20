# 考研积分系统 · 每日学习打卡

纯静态的学习打卡积分页：把每天的学习记成流水，按规则折算成积分，用积分推进等级、任务、月卡、盲盒与成就，再到「兑换价目」里花积分换奖励。本地模式完全离线，登录后走 WorkBuddy 云服务跨设备同步。

**入口：** `kaoyan.html`　·　无构建、无框架、无第三方依赖

## 快速开始

```bash
cd project11
python -m http.server 8765
# 打开 http://127.0.0.1:8765/kaoyan.html
```

首次进入是登录网关：点「本地模式」用本机种子数据试用，不联网也不需要账号；登录后走云端同步。

## 视图

| 页签 | 内容 |
| --- | --- |
| 学习总览 | 今日与累计投入、热力图（颜色越亮投入越多）、科目分布 |
| 成长体系 | 等级、任务、月卡、盲盒、成就墙（36 条），支持一键领取 |
| 每日流水 | 按天记学习记录（科目分类、分钟数、备注）；日常可自动记入 |
| 积分账户 | 可用积分、收支明细、兑换记录 |
| 兑换价目 | 奖励价目与兑换 |

## 规则要点

- **积分**：番茄数 = `round(分钟 / pomodoroMin)`；每日有积分上限，按记录时间顺序消耗配额；连击加成挂在当天第一条上
- **成长可领**：`growthActionable()` 汇总等级/任务/月卡/盲盒/成就，`claimAllGrowth()` 多轮一键领取（含连锁解锁）
- **成就**：36 条在 `ACHV_DEFS`，达成实时计算、不落库；领取写 `kind:'achv'`
- **日常自动扣**：`autoSettleDaily()` 只在认证状态为 `local` 或 `ready` 时运行；`dailyPresetOf()` 取今天之前最近一次大于 0 的日常记录
- **服务端约束成对存在**：`kp_bonus.kind` 的白名单在 `normBonus` 与数据库 CHECK 约束 `kp_bonus_kind_chk` 各有一份，新增类型必须两处同时改，否则本地正常、线上领取报错

规则各自只有一处实现，改动前先搜现成函数。完整约束见 `AGENTS.md`。

## 数据

| 位置 | 名称 |
| --- | --- |
| localStorage | `kaoyan.points.v1`（本地模式）、`kaoyan.points.cloud.v1`（云端缓存）、`kaoyan.daily.auto`（已自动记日常的日期） |
| 云表 | `kp_records` / `kp_rewards` / `kp_redeems` / `kp_bonus` / `kp_settings`，RLS 按 `owner_id` 隔离 |

本地与云端两套 localStorage 互不覆盖；写入都先 await 成功再改内存，失败提示且不改界面。

## 结构

```
project11/
├── kaoyan.html                  # 外壳：按顺序 link 6 个 CSS、script 14 个 JS
├── css/
│   ├── 01-base.css              # 令牌与基础
│   ├── 02-views.css             # 各视图
│   ├── 03-panels.css            # 面板
│   ├── 04-widgets.css           # 控件
│   ├── 05-terminal.css          # 响应式补丁 + 极客皮肤
│   └── 06-cyber-glow.css        # 赛博朋克光晕（唯一装饰层）
├── js/
│   ├── 01-core-state.js         # 工具 / 日期 / 种子 / 状态
│   ├── 02-cloud.js              # 云 Repo / 登录
│   ├── 03-sync-calc.js          # 持久化 / 积分引擎
│   ├── 04-growth-achv-model.js  # 成长与成就模型
│   ├── 05-shell.js              # 页头 / 外壳
│   ├── 06~10                    # 五个视图（总览 / 流水 / 账户 / 价目 / 成长）
│   ├── 11-toast-modals.js       # toast 与弹窗
│   ├── 12-batch.js              # 批量操作
│   ├── 13-modal-binding-actions.js
│   └── 14-events-boot.js        # 事件与启动
├── workbuddy-cloud-sdk.global.js # 云服务 SDK（运行时按需加载）
├── AGENTS.md                    # 维护须知：加载顺序、业务规则、云端约束
├── DESIGN.md                    # 视觉与文案规范
└── README.md
```

- JS 是**经典脚本**（非 IIFE、非 ES Module），按顺序共享全局作用域；改文件名或顺序要同步改 `kaoyan.html`
- 依赖链固定：`01 → 02 → 03 → 04 → 05 → 06…10 → 11 → 12 → 13 → 14`，CSS 同理
- 仓库 pre-commit 钩子要求 `project11/` 下单文件不超过 20KB，超出请按功能拆分

## 验证

```bash
for f in js/*.js; do node --check "$f"; done     # 语法检查
```

没有自动测试套件。手工回归重点：5 个页签无横向溢出、控制台无报错、一键领取、日常自动记与改分、成就墙一键领取。无头 Edge 可用 CDP 注入 `localStorage` 种子验证；移动端用 `Emulation.setDeviceMetricsOverride` 模拟。

## 设计规范

赛博朋克配色：深蓝紫底 `#07060f`、霓虹青主色 `#22e6ff`、荧光黄强调 `#f5e642`、紫成长 `#c56bff`、玫红危险 `#ff4d6d`。字号只有 12 / 13 / 16 / 24 四档，圆角 2px 与 1px，无渐变无毛玻璃，图标全部是 Lucide 内联路径。细则与用户纠正记录见 `DESIGN.md`。

## 上线

WorkBuddy 静态托管，应用名 `kaoyan-points`，入口 `kaoyan.html`。

https://kaoyan-points-52669.app.workbuddy.host/?sharecode=VNOVZ6V2TS
