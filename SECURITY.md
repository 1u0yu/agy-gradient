# Security Policy · 安全策略

## 安全边界与透明声明

`agy-gradient` 坚持**零修改客户端本体、零外网请求、零对话读取**的设计红线：

1. **绝不修改 Antigravity 安装包**：不修改 `Antigravity.exe`、`Antigravity.app`、`app.asar`、`~/.gemini/config/config.json` 或官方内置插件（如 `swarm`）。
2. **仅使用本机回环（`127.0.0.1`）**：Sidecar HTTP 服务与 CDP 附着均严格限制在 `127.0.0.1`，绝不绑定 `0.0.0.0` 或监听局域网端口。
3. **严格宿主身份核验**：附着前校验 Antigravity 渲染进程的不可配置冻结 `window.electronNative` 对象，绝不向外部网页、DevTools 或无关进程注入脚本。
4. **纯 DOM 零 `innerHTML`**：主窗口运行时与侧栏面板均不使用 `innerHTML`、`outerHTML`、`insertAdjacentHTML` 或动态代码执行。
5. **零外联、零自更新、零遥测**：不联网检查更新、不下载远程资源、不读取 SQLite 或会话记录，仅在本机 Sidecar 数据目录持久化你的外观偏好 `prefs.json` 及你主动上传的本地自定义壁纸（严格限制 PNG / JPEG / WebP、文件头魔数校验、`<= 8 MiB`）。

### 关于 `--remote-debugging-port=0` 的说明

为了在**不改写 `app.asar`** 的前提下向 Antigravity 主窗口注入棱镜液态玻璃 CSS 与单行输入栏布局，Antigravity 需要带 `--remote-debugging-port=0` 启动（随机本机回环端口）。

- 该端口仅监听在 `127.0.0.1`，局域网与公网无法直接访问；
- 本机同一系统用户下的其他本地程序理论上可以连接该端口，请仅在可信个人设备上启用；
- 安装脚本仅创建一个独立的 `Antigravity (AGY Gradient)` 启动快捷方式，绝不覆写官方原快捷方式，也绝不在后台静默强杀或重启你的 Antigravity；用官方原快捷方式启动即可立即关闭调试端口。

## 支持的版本

仅最新发布的版本会收到安全与兼容性修复。

## 报告安全问题

如果你发现任何安全漏洞（例如越权访问、跨站脚本、路径穿越或错误目标注入），请**不要**在公开 Issue 中披露细节。

请通过 GitHub 仓库的 **Security → Report a vulnerability** 私下报告，或联系维护者，并提供：

- 受影响的版本与操作系统
- 问题影响与复现步骤（如有 PoC 更佳）

我们会在确认后尽快修复并发布说明。
