# Contributing to AGY Gradient

欢迎提交 Issue、主题配色建议、新版本 Antigravity DOM 选择器适配和 Pull Request！

## 开发环境

- Node.js `>= 20`（零第三方运行时依赖，无需 `npm install`）
- 仓库采用纯原生 ESM（`"type": "module"`）

## 常用命令

```bash
npm run build        # 打包 dist/agy-gradient.css 与 dist/agy-gradient.js
npm test             # 构建并运行全部单元测试与架构不变量校验
npm run probe:host   # 只读探测当前运行的 Antigravity 原生 DOM 选择器健康度
npm run doctor       # 检查本地安装、构建产物与 CDP 调试端口状态
```

## 工程红线（CI 强制校验）

1. **零 `app.asar` 与零官方文件修改**：严禁新增任何解包/修补客户端或官方内置插件的逻辑。
2. **零外部网络请求**：Sidecar 与运行时均不得引入外网请求、自更新或远程资源拉取。
3. **纯 CSS 渐变，零内置图片壁纸**：保持包体轻量与版权完全清晰。
4. **纯 DOM 零 `innerHTML`**：`src/runtime/**` 与 `src/panel/**` 严禁使用 `innerHTML`、`outerHTML`、`insertAdjacentHTML`、`document.write`。
5. **CSS 性能与可读性红线**：
   - 严禁使用 `:has()` 或 `100dvh`；
   - `!important` 严格限定在 `src/styles/host-overrides.css`；
   - `html[data-ag-grad-platform="win32"]` 保持零 `backdrop-filter` 与零全屏高斯模糊；
   - 强调色与浅/深色正文对比度须满足 WCAG 2.1 AA（`>= 4.5:1`）。
6. **提交规范**：遵循 Conventional Commits（例如 `feat(styles): ...`、`fix(footer): ...`）。
