# Spatic 黑白主题 · Sub2API 2.29.4（兼容 2.27.0）

适配 [ranxi2001/sub2api 固定提交](https://github.com/ranxi2001/sub2api/tree/e76addf4c913ce55be0996c3ec7e359e93d7984e/frontend)。在本目录使用 Node.js 20+，无需 npm 安装。

## 本机预览

```sh
node preview.mjs 4177
```

仅监听 `127.0.0.1`。浅色入口为 `http://127.0.0.1:4177/`，深色入口为 `/dark`。端口可改，填 `0` 自动分配。修改文件后重启，按 Ctrl+C 停止。

样例取自上游 `frontend/src/views/HomeView.vue` 的 Compact Home Page 分支，保留模板结构、主要类名和默认文案。`logo.svg` 使用上游 `frontend/public/logo.svg` 的路径并改为单色。`layout.css` 仅模拟该页所需的 Tailwind 布局。省略动态配置和语言菜单，主题切换使用本机链接，登录按钮无动作。服务只读提供固定资源，无脚本、代理、接口或登录转发。

## 在本地源码中使用

仅将 `spatic.css` 复制到本地测试项目的 `frontend/src/`，在 `main.ts` 的 `import './style.css'` 后添加 `import './spatic.css'`。沿用 Vue 控制的 `html.dark`，无需修改路由、组件或接口。移除该导入即可恢复。状态、支付和图表保留语义颜色。静态样例不覆盖后台交互、定制首页或 iframe 内部内容。

## 检查

```sh
node check.mjs
node check.mjs --frontend /path/to/sub2api/frontend
node check.mjs --github
```

首条离线检查主题变量、括号、配色对比度和临时回环服务的访问限制。后两条额外核验 16 个类名、暗色开关和模板标记，分别读取本地源码或通过系统 curl 匿名读取固定提交的公开文件，覆盖路由、公开设置、首页嵌入和主题初始化。默认锁定 2.29.4，可用 `node check.mjs --github v2.27.0` 检查旧版。可按需设置 `HTTPS_PROXY=http://127.0.0.1:8902`。检查失败返回非零退出码。静态检查无法验证 CSS 层叠后的全部视觉效果。
