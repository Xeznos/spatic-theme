# Spatic Theme

独立维护的 Sub2API 主题，基于 [Polaris-the-hacker/spatic-theme](https://github.com/Polaris-the-hacker/spatic-theme)。生产首页保留 WebGL 引力透镜，登录、工作台、模型广场、账户权限、支付与后台菜单由上游管理。主题无需修改 Sub2API 镜像。

## 构建与预览

使用 Node.js 22 和系统 curl。在仓库根目录运行以下命令。

```sh
node build.mjs
node --test tests/*.mjs
node upstream/check.mjs --github
node preview-production.mjs
```

打开[本地预览](http://127.0.0.1:4174/)。该服务用模拟公开配置和同源 iframe 验证跳转目标，不连接真实账户。生产环境仅部署构建后的 `dist/`。旧版演示站、示例价格和访客工作台均不打包。Linux 上的安装和恢复步骤见[部署说明](deploy/README.md)。

- `landing/` 读取同源公开设置，只有明确对访客开放的模型广场和有效的 HTTP(S) 文档地址才显示。工作台始终在顶层打开 `/dashboard`。上游新增的页面沿用原版导航，独立首页不会自动生成未知入口。
- `flow.js`、`space.css` 和字体文件供首页与演示共用。明暗模式按访客保存的 `theme`、站点默认设置、操作系统偏好的顺序生效。
- `upstream/spatic.css` 提供可选的原生界面样式。兼容检查默认使用 Sub2API 2.29.4，参见[源码检查说明](upstream/README.md)。源码标记通过仍需在隔离实例实测真实登录与账单。

## 自动检查与发布

公开 Fork 使用 GitHub 标准 Ubuntu 运行器。主分支推送与 PR 执行构建、单元测试、上游固定版本校验、Docker 网关测试和 Chrome 布局测试。每周二 UTC 02:17 及手动运行时另查最新稳定版。工作流刻意跳过私有仓库，不上传 Actions 构建产物，不存放服务器密钥。若公开仓库长期无活动，GitHub 可能暂停定时任务。

在通过审核的提交上推送 `theme-vX.Y.Z` 标签会在 GitHub Releases 发布压缩包和 SHA-256 校验文件。发布不自动部署。可运行 `bash deploy/smoke.sh` 在隔离的 Docker 网络命名空间检查网关。浏览器测试需要 Chrome 和 `npm install --no-save --no-package-lock playwright-core@1.66.0`，再运行 `node browser.mjs`。

## 资源与授权

`type.css` 与 `serif.css` 内附各字体的 SIL OFL 授权。`serif.css` 采用 Adobe 思源宋体简体中文子集，新文案应核对字形覆盖范围。`upstream/home.html` 与 `upstream/logo.svg` 于 2026-12-13 从 [Sub2API 对应版本](https://github.com/ranxi2001/sub2api/tree/e51db71ff7dceea1b343ad39bf48e84c0fb1ce95) 改编为静态样例与单色图标，沿用上游 LGPL v3，见 [许可正文](upstream/COPYING.LESSER) 和 [GPL v3](upstream/COPYING)。

## 旧版演示站

使用 Node.js 20+，在本目录运行 `node preview.mjs`，然后访问 [首页](http://127.0.0.1:4173/) 或 [控制台](http://127.0.0.1:4173/dashboard.html)。按 Ctrl+C 停止服务。也可以直接双击 `index.html`，部分浏览器对本地文件的剪贴板和主题存储有限制。

首页提供可暂停的 WebGL 2 引力透镜动效（不支持时使用静态背景）、模型筛选、接入示例和演示入口。控制台可查看示例趋势、筛选每日明细、导出 CSV、增删或停用本地模拟密钥。示例模型、价格、用量和余额均不代表实际服务，真实密钥不应输入页面。浏览器本地仅保存主题选择与演示密钥列表。代码示例需另行配置真实服务和授权后才可调用。
