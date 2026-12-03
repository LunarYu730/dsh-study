# 交接文档：继续 dsh-study 全面升级

> 用途：新会话直接输入「继续 dsh-study」时，先读本文件 + 总方案，即可无缝接上。
> 时间：2026-12-03 15:20（Asia/Shanghai）
> 项目：`C:\Users\a3093\Desktop\edu\dsh-study`（DSH bundle 插件）
> 当前版本：**v1.83.0（交付终态）**；宿主：`http://127.0.0.1:59757`
> 验收汇总：`doc/验收-v1.76-v1.83.md`（8 批次矩阵、已知限制、下一步选项）；回归：`npm test` 52 项、`scripts/acceptance.mjs` 22/22
> 档案：`author`（真实档案，402 题，**禁止破坏性测试**）

---

## 一、一句话状态

**Phase 1A/1B/2/3/4 已全部完成**（设计底座、命令面板、今天工作台、导入中心+三闭环、批量/专注/响应式，v1.64–1.74）；`npm test` 全绿（52 项），桌面实测通过。**Phase 5 已完成（2026-12-03）**：`doc/验收-Phase5.md`（47 项离线自检 0 failed、22/22 接口回归、桌面抽查）；无未完成功能。后续维护见该报告第 6 节。

---

## 二、必读文件（按顺序）

1. 本文件：`doc/交接-继续dsh-study.md`
2. 总方案：`doc/dsh-study-全面升级实施总方案.md`（含「零、已确认决策与落地口径」）
3. 当前代码：`client-src/boot.js`（样式/组件/token）、`client-src/parts/study-page.js`（导航/布局）
4. 进度：`整改进度-2026-12-01.md`、`CHANGELOG.md`

---

## 三、已确认的五项决策（必须遵守）

| # | 决策 | 落地口径 |
|---|---|---|
| D1 | 首页改为「今天」 | 新增「今天」默认页；总览/推荐/冲刺保留为二级页（阶段 2） |
| D2 | 先轻量导入中心，完整收件箱 P1 | 统一入口/识别/预览/失败重试；架构预留 adapter/inbox（阶段 3） |
| D3 | 暗色跟随宿主 Token | `--hero-*` → `--dsw-alias-*`；不做独立主题开关（阶段 1A） |
| D4 | 批量首批只做题库/错题/资料 | 多选/批量删除/归档/标记/导出；词表后置（阶段 4） |
| D5 | Uiverse 只选 3 个组件 | **Button / Input / Toast**；二次封装 + 许可台账（阶段 1A） |

补充确认：全局 Undo 不做，只做少量可逆动作撤销；模拟考试严格模式后置 P1；验收用自动测试 + 桌面 E2E + 步骤对比。

---

## 四、当前代码状态（非常重要）

### 4.1 未提交改动

工作区干净：v1.64.0 已提交（含 client.js 重建产物）。本轮只改客户端（`client-src/boot.js`、`parts/settings.js`、`parts/study-page.js`、`parts/practice.js`、`parts/papers.js`、`parts/feed.js`、`parts/profile-bar.js`）与版本号（`package.json`、`lib/service.js`、`boot.js`、README）；服务端业务逻辑未改。

### 4.2 Phase 1A-1 已完成内容（boot.js）

1. `styles.shell` 改为宿主 token：
   - `--hero-primary` → `--dsw-alias-brand-primary`
   - `--hero-content` → `--dsw-alias-bg-layer-1`
   - `--hero-surface` → `--dsw-alias-bg-layer-2`
   - `--hero-border` → `--dsw-alias-border-l1`
   - `--hero-text` → `--dsw-alias-label-primary`
   - `--hero-muted` → `--dsw-alias-label-secondary`
   - `--hero-primary-soft` → `color-mix(... 12%, transparent)`
   - 增加 `colorScheme: 'light dark'`
2. 常用样式去硬编码：button 文字色、primary、td 边框、empty 边框、error/danger 状态色、表格 hover、focus outline、滚动条。
3. `PAGE_CSS` 新增组件样式（**只有 CSS，还没有 JS 组件**）：
   - `.dsh-ui-btn` / `--primary` / `--danger` / `--ghost` / `:disabled` / `:focus-visible`
   - `.dsh-ui-spinner`
   - `.dsh-ui-input` / `:focus` / `[aria-invalid="true"]`
   - `.dsh-ui-toasts` / `.dsh-ui-toast` / `--success|--error|--warn` / `__text|__action|__close`
   - `prefers-reduced-motion` 降级
4. `npm run build:client` + `check-client-build` + `node --check client.js` 已通过。

### 4.3 Phase 1A-2 完成情况

- [x] `boot.js` 新增 `Button`、`Input`、`notify`/`dismissToast`/`ToastHost`。
- [x] `study-page.js` 挂载 `<ToastHost/>`。
- [x] `settings.js` 用 `Button`/`Input` 替换控件，保存/备份调用 `notify`。
- [x] `study-page.js` 导航分组（今日/学习/题目/测试/系统），保留键盘方向键。
- [x] 构建 + `npm test`：通过（failed 0）。
- [x] 桌面截图（暗色宿主）+ 确认无「半暗半亮」：`doc/screenshots/phase1a2-dark.png`。
- [x] 更新总方案「实施状态」、CHANGELOG、版本号 v1.64.0，reload 宿主（build `v1.64.0-2026-12-03`）。
- [x] commit + push。
- [x] 补充：页签激活态/复选框/看板卡/详情遮罩/练习材料/试卷预览/快讯弹层去硬编码浅色（暗色实测发现后修）。
- [x] 剩余：浅色宿主截图（宿主当前为暗色；token 映射下浅色走 fallback，后续切换主题时补拍）。

> 注意：`client-src/boot.js` 是**模板**，单独 `node --check` 会报「Unexpected end of input」是正常的（PART 标记由 build 注入）；请检查 `client.js`。

---

## 五、阶段路线（确认版）

| 阶段 | 主题 | 关键交付 | 状态 |
|---|---|---|---|
| 0 | 基线 | 5 任务步骤实测、试点确认 | 静态基线已完成，实测待补 |
| 1A | 设计底座 | Token/暗色、Button/Input/Toast、导航分组、设置分组 | ✅ 完成（v1.64.0） |
| 1B | 全局效率 | 命令面板、`/search`、Modal/Drawer、题库精简列/抽屉 | ✅ 完成（v1.65.0 + v1.66.0） |
| 2 | 今天工作台 | `/today`、今天页、快捷动作、渐进表单（测评/资料/错题） | ✅ 完成（v1.67.0 + v1.68.0） |
| 3 | 导入中心 + 闭环 | 4 类导入、失败重试；测评补救；错题复测；资料→练习 | ✅ 完成（v1.69–1.71） |
| 4 | 批量/专注/响应式 | 题库/错题/资料批量；专注模式；1024/768 | ✅ 完成（v1.72–1.74） |
| 5 | 全量验收 | E2E 22 项、回归、报告、文档 | 未开始 |

详细范围/风险/验收见总方案第 0、四、七、九节。

---

## 六、运行与验证命令

```bash
cd C:/Users/a3093/Desktop/edu/dsh-study

# 构建（改 client-src 后必须）
npm run build:client
node scripts/check-client-build.mjs
node --check client.js

# 全量测试（39 项，0 failed 为基线）
npm test

# 隐私 / 基准（可选）
npm run privacy:check
npm run bench

# 重载宿主（当前端口 55319；build 字符串按实际版本改）
DSH_WEB_URL=http://127.0.0.1:55319 node scripts/reload.mjs "$USERPROFILE/.dsh/profiles/desktop" v1.74.0-2026-12-03

# 健康检查
curl -s http://127.0.0.1:55319/dsh-study/api/health
```

桌面验证：
- DSH 窗口标题 `DeepSeek Harness`；左侧「学习」进入插件。
- 页签坐标会变，优先用 OCR 文本点击（`desktop_click {text:"错题"}`）或 UIA（PowerShell 有时超时，失败就换 OCR/坐标）。
- 截图保存到 `audit/` 或 `doc/screenshots/`，文件名带阶段号。

---

## 七、安全与约束

1. **不改数据结构语义**；新增字段必须可空、有默认；涉及迁移先备份并说明。
2. **不破坏现有功能**：来源核验/内容审核/质量闸门/历史卷快照/备份恢复/离线模式必须保留。
3. **真实档案 author 只读验证**；破坏性测试用独立档案（`acceptance-e2e.mjs` 会创建并删除 `e2e-accept-*`）。
4. 不删除 13 个页签；「今天」是新增组合页。
5. Uiverse 不直接复制；记录 URL/作者/许可到 `docs/uiverse-ledger.md`。
6. 不引入第三方 UI 依赖；样式命名空间 `.dsh-ui-*` / `.dsh-study-*`。
7. 每阶段结束：变更清单 + 截图 + 测试 + 遗留问题，经用户确认后再进下一阶段。

---

## 八、新会话开场建议

用户会输入「继续 dsh-study」。新会话第一步：

1. 读本文件 + 总方案「零、已确认决策」。
2. `cd` 到项目，`git status` 确认 WIP；`npm run build:client && npm test` 确认基线。
3. 从 **Phase 5** 开始：按验收清单逐项回归（13 页签、批量、导入、闭环、专注、响应式、暗色对比度），补截图与发布说明。Phase 1A–4 已完成，勿重做。
4. 每阶段完成给用户：改动文件、截图、测试结果、遗留问题；确认后再进下一阶段。

---


---

## 十、v1.64.1 暗色回归修复（2026-12-03 15:5x）

用户暗色截图发现 4 类问题，已全部修复并逐页实测：

1. **主按钮白底白字**：宿主暗色 `--dsw-alias-brand-primary` 是白色，`#fff` 文字不可见 → 新增 `--hero-on-primary`（= `--dsw-alias-bg-base`）。
2. **今日任务卡片白底**：`#fbfcfd/#eef1f5` → `--hero-surface`/`--hero-border`。
3. **指标口径不可读**：`--hero-fg` 不存在 → `--hero-text`；说明 78% 混合。
4. **全站标签色偏暗**：17 个视图统一到 `--hero-success/warn/danger/primary` + color-mix；补 `--hero-success/warn/danger/on-primary` 四个 token。

验证：`npm test` 39/0；暗色逐页（总览/冲刺/计划/错题/题库/单词/练习/推荐/设置）；截图 `doc/screenshots/v1.64.1-dark-overview.png`、`-sprint`、`-mistakes`。宿主 build `v1.64.1-2026-12-03`。

> 注意：暗色下主按钮是「白底+深字」（宿主品牌色为白），这是有意的对比反转，不是 bug。

## 九、已知工具/环境问题

- DSH Web GUI 端口已从 58197 变为 **55319**（宿主重启）。
- PowerShell UIA 偶尔 `ETIMEDOUT`；优先 `desktop_click {text}` / `desktop_read` OCR / 坐标；`desktop_capture` 正常。
- `desktop_capture` 的图片对当前模型是「附件 + 哈希」，需要靠 OCR/控件树核对界面文本（历史经验）。
- `npm test` 直接 `node scripts/test.mjs` 输出 JSON：`{ results: [...39], failed: 0 }`。
- 重载脚本可能报 `NOT_RELOADED` 但健康检查已是新 build（轮询竞态），以 `/health` 为准。
