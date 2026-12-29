<p align="center">
  <img src="assets/logo.svg" width="88" alt="AGY Gradient Logo" />
</p>

<h1 align="center">AGY Gradient</h1>

<p align="center">
  面向 <strong>Google Antigravity Desktop</strong> 的轻量级棱镜液态玻璃（Prism Liquid Glass）与纯 CSS 极光渐变美化插件。<br />
  <strong>零改包（不碰 <code>app.asar</code>）· 零外网请求 · 零图片壁纸包体 · 原生侧栏实时调色 · 单行融合输入栏</strong>
</p>

---

## 核心特性

- **棱镜流光液态玻璃（Prism Liquid Glass）**：四层光学 `inset` 折射高光与冷中性浅/深色表面，自动随 Antigravity 原生浅色 / 深色主题联动，正文与强调色均满足 WCAG 2.1 AA 对比度（`>= 4.5:1`）。
- **纯 CSS 渐变引擎 + 本机自定义壁纸（零内置图片、零渐变模糊）**：
  - 内置 **12 款**浅/深双模式自适应渐变（极光霓彩、冰川蔚蓝、暮霞柔紫、薄荷晨露、星曜深海、落日橘海、樱吹雪雾、森屿秘境、流金琥珀、赛博霓虹、蔚蓝海岸、水墨微光）；
  - 支持 **2–3 色自定义渐变工坊**（弥散 `mesh` / 线性 `linear` / 径向 `radial`、`0–360°` 角度、透明度与阅读压暗滑块）；
  - 支持用户**上传本地自定义壁纸**（PNG / JPEG / WebP，最大 `8 MiB`，经文件头魔数校验后仅存放在本机 Sidecar 数据目录，绝不打包自带图片、绝不联网上传；壁纸模式额外提供 `0–32px` 背景模糊滑块）；
  - Windows 下保持**零 `backdrop-filter`**，纯 CSS 渐变零全屏模糊，兼顾 60/120/165Hz 高刷滚动流畅度。
- **全套 Antigravity 原生界面统一棱镜玻璃化**：覆盖原生欢迎页、顶部栏与面包屑、虚拟化侧栏与粘性分组头、对话气泡与代码块、消息底部操作按钮（复制 / Fork / 赞 / 踩 / 撤销，保留原生时间戳）、原生模型选择器、原生上下文占用指示器、原生右侧分屏/概览面板（含最大化与小屏悬浮防透字重叠修复）、原生设置页内部全套控件（分段开关、下拉胶囊、色值输入框、侧栏搜索框）与插件页、以及各类浮层菜单。
- **单行融合液态玻璃输入栏（可独立开关）**：零修改 React DOM，将「`+ 添加上下文`」「模型选择」「权限档位（极速）」「上下文环」「语音/发送」排成清爽单行，并随窗口宽度分 4 档自动平滑压缩不换行。
- **原生「设置 → 外观」内嵌卡片 + 侧栏双向同步**：直接在 Antigravity 原生 **设置 → 外观** 页面嵌入「AGY Gradient · 背景与液态玻璃」功能块（切换纯色 / 12 款渐变 / 自定义渐变 / 自定义壁纸、滑块、强调色、圆角、单行输入栏等），同时保留右侧 **AGY Gradient** 侧栏面板，两处修改通过本地回环桥接实时同步持久化；禁用或卸载插件时自动无损撤回所有样式。

---

## 安全与克制承诺

| 维度 | AGY Gradient 的做法 |
| :--- | :--- |
| **修改客户端本体** | **绝对不改** `Antigravity.exe`、`Antigravity.app`、`app.asar`、`config.json` 或官方内置插件 |
| **网络与遥测** | **完全离线**：无联网更新、无远程下载、无遥测上报 |
| **隐私与数据读取** | **绝不读取**对话记录、SQLite 数据库或登录凭据，仅在本机数据目录读写外观偏好 JSON 及你主动选择的本地壁纸 |
| **本地调试端口** | 仅连接 `127.0.0.1` 并严格校验冻结的 `window.electronNative` 宿主身份，绝不触碰外部网页 |
| **快捷方式与共存** | 安装仅新建独立快捷方式（绝不覆写官方原快捷方式、绝不强杀进程）；检测到 AGY Studio 运行时自动安全礼让 |

详见 [SECURITY.md](SECURITY.md)。

---

## 快速安装

需要 **Node.js >= 20**（零第三方 npm 依赖，无需 `npm install`）。

### Windows（PowerShell）

```powershell
git clone <仓库地址> agy-gradient
cd agy-gradient
powershell -ExecutionPolicy Bypass -File .\scripts\install.ps1
```

安装脚本会：
1. 打包生成 `dist/agy-gradient.css` 与 `dist/agy-gradient.js`；
2. 将插件安装到 `%USERPROFILE%\.gemini\config\plugins\agy-gradient`；
3. 在桌面创建一个**独立启动快捷方式** `Antigravity (AGY Gradient).lnk`（参数仅含 `--remote-debugging-port=0`，不会改动官方快捷方式；如不想创建可加 `-NoShortcut`）。

### macOS / Linux

```bash
git clone <仓库地址> agy-gradient
cd agy-gradient
bash ./scripts/install.sh
```

脚本会将插件安装到 `~/.gemini/config/plugins/agy-gradient`，并可选生成 `~/.local/bin/agy-gradient-launch` 独立启动包装命令（传入 `--no-shortcut` 可跳过）。

### 启用与使用

1. 使用新创建的 `Antigravity (AGY Gradient)` 快捷方式（或带 `--remote-debugging-port=0` 参数）启动 Antigravity；
2. 在 Antigravity **插件 / Customizations** 中启用 **AGY Gradient**；
3. 打开原生 **设置 → 外观**（直接操作内嵌的「AGY Gradient · 背景与液态玻璃」卡片）或右侧 **AGY Gradient** 侧栏面板，实时切换渐变、自定义配色、上传本地壁纸、调整强调色、圆角或单行融合输入栏。

---

## 常用命令与彻底卸载

```bash
node bin/agy-gradient.mjs status     # 查看安装、产物与本地 CDP 连接状态
node bin/agy-gradient.mjs doctor     # 完整环境自检
node bin/agy-gradient.mjs shortcut   # 单独创建独立启动快捷方式
npm run probe:host                   # Antigravity 升级后一键检测原生 DOM 选择器健康度
```

**无损卸载（Windows）：**
```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\uninstall.ps1
```
如需连同本机偏好配置一并清理，追加 `-PurgeData`（macOS/Linux 运行 `bash ./scripts/uninstall.sh --purge-data`）。禁用或卸载后，用官方原快捷方式启动即可 100% 回到原生界面。

---

## 目录结构

```text
agy-gradient/
├── plugin.json                     # Antigravity 标准插件清单
├── sidecars/gradient_studio/       # 官方 Aux Pane Sidecar 配置与入口
├── src/
│   ├── shared/                     # L0 纯逻辑：12+自定义渐变引擎、偏好规范、常量
│   ├── styles/                     # 棱镜液态玻璃、全窗渐变、原生组件与单行输入栏 CSS
│   ├── runtime/                    # 纯 DOM 主窗口运行时（零 innerHTML、零框架依赖）
│   ├── cdp/                        # 127.0.0.1 回环探测、宿主身份核验与热注入管理器
│   ├── sidecar/                    # 零依赖本地 HTTP 服务与原子偏好存储
│   └── panel/                      # 原生右侧 Aux Pane 外观设置界面（中英双语）
├── bin/agy-gradient.mjs            # CLI 管理与自检工具
├── scripts/                        # 零依赖构建、双端安装卸载、选择器健康探测
└── test/                           # 单元测试与安全/性能不变量门禁
```

---

## 免责声明

- 本项目为社区开源的**纯本地前端 UI 美化插件**，与 Google 或 Google Antigravity 官方无任何隶属、授权或背书关系。
- 本项目不修改客户端安装包、不触碰 OAuth 登录凭据或后端 API 请求，但需通过独立快捷方式启用本机 `--remote-debugging-port=0` 回环端口以在渲染层动态应用样式。请在个人可信设备上自愿使用并自行评估兼容性与服务条款变化；随时可卸载插件并改回官方原快捷方式以 100% 恢复原生状态。

---

## 致谢与协议

- 本项目基于 **MIT License** 开源，详见 [LICENSE](LICENSE)。
- 棱镜液态玻璃色板与部分 CSS 架构灵感源自 [AGY Studio / Anti-Claude](LICENSE)（MIT License）。
