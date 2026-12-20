# 四象限任务簿

按 **重要 / 紧急** 两个维度整理待办的纯前端单文件应用。零依赖、无构建、可离线，数据只存在你自己的浏览器里。

`quadrant.html` 双击即用，也可以直接访问线上地址。

## 这个版本解决了什么

原始版本（`To do艾森豪威尔四象限v2.html`）能跑，但有几处会实际出错的地方，这次做了根治：

| 原实现 | 问题 | 现在 |
|---|---|---|
| `b.id.localeCompare(a.id)` 排序 | id 是「时间戳 36 进制 + 随机串」，字典序不可靠，同批任务顺序随机 | 引入数值 `order`（步长 1024）作为唯一排序依据 |
| `createdAt` / `completedAt` 存 `toLocaleString()` 字符串 | 历史按字符串倒序，遇到「上午/下午」或带不带秒就排错，也无法算相对时间 | 全部存 epoch 毫秒，格式化只在渲染时做一次 |
| 改存储 key 就丢数据 | 升级即清零 | 只读旧 key `four_quadrant_tasks_v2` 自动迁移，并留 `quad.backup.v1` 原始快照 |
| 每次操作 `innerHTML` 全量重建 | 输入框失焦、输入法被打断、无过渡 | `reconcile()` 节点复用 + `patchRow()` 局部更新，编辑中的行有锁 |
| 模板字符串拼 HTML、id 直接进 `onclick` | 注入面 | `<template>` + `cloneNode` + `data-*` 事件委托 |
| `confirm()` / `alert()` | 阻塞、不可撤销、样式割裂 | 行内删除 + 6 秒撤销条；空输入用 `aria-invalid` + 抖动 |
| 统计条与象限计数重复 | 信息冗余 | 只保留象限计数 + 左栏完成率环 |
| `#a0aec0` 时间戳 ≈ 2.4:1 | 对比度不达标 | 全部文字 ≥ 4.5:1，`:focus-visible` 双环 |
| 单一 768px 断点 | 手机上三个操作按钮挤爆任务行 | 三档布局，手机行内只留勾选 + 标题 + ⋯ |

## 功能

- **四象限矩阵**：列头「紧急 / 不紧急」+ 行标「重要 / 不重要」，每格自带编号、行动建议（优先处理 / 计划投入 / 委托他人 / 尽量舍弃）与坐标说明
- **快速录入**：回车添加，坐标开关实时提示「将归入 Q2 · 重要不紧急」；每格底部还有「＋ 加到这一格」直接定位
- **拖拽跨象限**：手动排序且无搜索时可用，拖动时有插入指示线；手机与键盘走「行操作面板」，能力完全等价
- **行内编辑**：双击标题或按 `e`，`Enter` 存、`Esc` 撤，空标题不落库
- **撤销**：删除与清空已完成都有 6 秒撤销条（悬停暂停），`Ctrl+Z` 等价
- **搜索**：NFKC 归一化、多关键词 AND、命中片段高亮，无结果时给出「没有匹配的任务」
- **排序**：手动 / 最新 / 标题（中文按 `Intl.Collator`，`第2章` 排在 `第10章` 前）
- **筛选**：全部 / Q1–Q4 / 已完成，芯片数字只受搜索影响
- **导入导出**：JSON 备份，导入支持「合并」与「覆盖」，字段白名单重建，天然免疫原型污染
- **双主题**：浅色 / 深色 / 跟随系统，首帧前写入 `data-theme`，不会闪白
- **多标签页同步**：另一个标签页改动后自动刷新并播报
- **无障碍**：跳转链接、地标、`aria-live` 统一播报、`<dialog>` 原生焦点管理、44px 触控热区、`prefers-reduced-motion`

## 快捷键

| 键 | 行为 |
|---|---|
| `/` 或 `Ctrl/⌘ + K` | 聚焦搜索 |
| `n` | 聚焦新增输入 |
| `x` | 完成 / 恢复焦点所在任务 |
| `e` | 重命名 |
| `Delete` | 删除（可撤销） |
| `Alt + 1…4` | 移到 Q1…Q4 |
| `Alt + ↑ / ↓` | 象限内上移 / 下移 |
| `Ctrl/⌘ + Z` | 撤销删除 / 清空 |
| `t` | 切换主题 |
| `?` | 快捷键面板 |
| `Esc` | 关闭弹层 / 取消编辑 / 清空搜索 |

## 数据

全部在 `localStorage`，不上传服务器：

| 键 | 用途 |
|---|---|
| `quad.tasks.v2` | 任务信封 `{ app, schemaVersion, savedAt, tasks[] }` |
| `four_quadrant_tasks_v2` | 旧版数据，**只读不删** |
| `quad.backup.v1` | 迁移前的旧数据原文快照 |
| `quad.view.v1` | 排序与筛选偏好 |
| `quad.theme.v1` | 主题偏好 |

任务对象：`{ v, id, title, urgent, important, completed, createdAt, completedAt, updatedAt, order }`。
时间一律是 epoch 毫秒；`order` 是整数，值越小越靠前。

## 校验

```bash
node tools/verify-square.js            # 全量 232 项
node tools/verify-square.js --core-only # 只跑逻辑层
```

脚本从 `quadrant.html` 按 `/* @core:begin */ … /* @core:end */` 提取纯函数层，在 Node 里断言，并顺带用 `new Function()` 编译 UI 块作语法门禁。覆盖：象限判定、排序确定性（200 次打乱）、统计不变量、相对时间边界、迁移幂等与 12 组时间格式、导入白名单与原型污染、移动重编号、500 步随机操作不变量。

## 结构

```
project12/
├── quadrant.html          ← 唯一产物（3 个内联脚本：theme-boot / core / ui）
├── tools/
│   └── verify-square.js   ← 逻辑层无头校验
└── docs/
    └── 上线流程.md         ← 发布与回滚清单
```

`#theme-boot` 在 `<head>` 首帧前写 `data-theme`；`#core` 是不碰 DOM 与存储的纯函数层，浏览器挂 `window.QuadCore`，Node 侧 `module.exports`；`#ui` 是单个 IIFE，持有集中式 `state`。

## 浏览器

Chrome / Edge 105+、Safari 15.4+、Firefox 121+（依赖 `<dialog>`、`dvh`、`conic-gradient`）。IE 不支持。
