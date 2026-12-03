# Uiverse 组件台账（3 个自研二次封装组件）

> 范围：本插件遵守「无第三方 UI 依赖」约束——React 由宿主提供，不引入 Tailwind / 组件库。
> 决策 D5：Uiverse 只选 Button / Input / Toast 三个组件做二次封装，不做大面积换肤。
> 本文档是这些组件的许可与维护台账（U15 治理项）。最后更新：2026-12-04（v1.76.0 批次）。

## 1. 结论先行

- 三个组件（Button / Input / Toast）**目前都是自研实现**（命名空间 `dsh-ui-*`，内联 CSS 由 `client-src/boot.js` 注入），**没有直接复制 Uiverse 作品代码**，因此不产生第三方许可义务，也没有需要随包分发的作者署名。
- 风格参考 Uiverse / HeroUI 的公共设计语言（圆角、柔和阴影、主色 #006FEE、Inter 字体）；只取"思路"，实现全部为本项目代码。
- 若后续把某个组件替换成具体的 Uiverse 作品，必须先在本文档登记：作品 URL、作者、许可（MIT/CC0 等）、改动说明，再把样式改写成 `dsh-ui-*` 命名空间；未登记不得合入。

## 2. 组件清单

| 组件 | 选择器 | 用途 | 变体/状态 | 关键 token |
|---|---|---|---|---|
| Button | `.dsh-ui-btn` | 全部主/次操作按钮 | `--primary`、`--danger`（如使用）、hover / focus-visible / active / disabled | `--hero-primary`、`--hero-border`、`--hero-on-primary` |
| Input | `.dsh-ui-input` | 搜索、表单、筛选输入 | 默认 / focus / `aria-invalid="true"` 错误态 | `--hero-border`、`--hero-primary`、`--dsw-alias-state-error-primary` |
| Toast | `.dsh-ui-toasts` / `.dsh-ui-toast` | 操作反馈（成功/失败/提醒） | `--success` / `--error` / `--warn`，带 action 与关闭按钮；`role="status"`、`aria-live="polite"` | `--dsw-alias-state-success-primary`、`--dsw-alias-state-error-primary`、`--dsw-alias-state-warn-primary`、`--hero-primary` |

补充：Modal / Drawer / 命令面板为自研组件，不占 Uiverse 三个名额（见总方案 0.7 节）。

## 3. 许可与来源

| 组件 | 来源 | 作者 | 许可 | 是否复制第三方代码 |
|---|---|---|---|---|
| Button（`.dsh-ui-btn`） | 自研（Uiverse 风格参考） | 本项目 | MIT（随插件） | 否 |
| Input（`.dsh-ui-input`） | 自研（Uiverse 风格参考） | 本项目 | MIT（随插件） | 否 |
| Toast（`.dsh-ui-toast`） | 自研（Uiverse 风格参考） | 本项目 | MIT（随插件） | 否 |

参考站点：<https://uiverse.io/>（仅作设计风格参考，未取用具体作品）。

## 4. 实现约定

1. **命名空间隔离**：组件样式全部以 `.dsh-ui-` 前缀 + `dsh-study-root` 作用域，禁止写全局标签选择器（已遵守）。
2. **跟随宿主主题**：颜色/圆角/边框只读宿主 token（`--hero-*` → `--dsw-alias-*`），浅色/深色切换不需要改组件代码。
3. **可访问性**：按钮禁用态 `disabled`；焦点可见 `focus-visible` 描边；Toast 容器 `role="status"` + `aria-live="polite"`；错误输入用 `aria-invalid`。
4. **无依赖**：不新增 npm 依赖、不引入 Tailwind/CSS-in-JS 库；样式字符串在 `client.js` 构建产物中，构建脚本校验 `client.js` 与 `client-src` 一致。
5. **变更流程**：改这三个组件的样式/交互 → 同步更新本表（变体、token、来源）→ `npm run build:client` + `node scripts/check-client-build.mjs` → 桌面浅色/深色各验一次。

## 5. 待办 / 观察项

- [x] 三组件与 token 映射登记（本文件）
- [x] 命名空间与主题跟随检查（2026-12-04 自查：无全局标签样式）
- [ ] 若用户要求"更 Uiverse"的视觉，再按本文档第 1 节流程登记具体作品后替换（当前不做大面积换肤）
