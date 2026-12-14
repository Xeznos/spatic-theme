# 同源部署与回退

目标环境为 Linux、Docker Compose v2 和已在本机 127.0.0.1:8080 运行的 Sub2API。主题服务单独监听 127.0.0.1:4180。对外 TLS 由现有入口提供。请在可信入口覆盖转发头，只向可信同源发布经过审查的文件。

## 先试运行

在单独的版本目录内执行以下命令。源码用户先在仓库根目录执行 `node build.mjs`，跳过前两行。使用发行包时先从同一 Release 下载校验文件和压缩包。

~~~sh
sha256sum -c SHA256SUMS
tar -xzf spatic-theme.tar.gz
docker compose -p spatic-theme -f deploy/compose.yaml up -d --wait
curl -fsS http://127.0.0.1:4180/spatic/ | grep '<title>'
curl -fsS http://127.0.0.1:4180/api/v1/settings/public | jq '.data.version'
~~~

可以通过 SSH 本地转发预览 4180 上的 /spatic/。网关其他路径访问真实业务服务，测试时避免提交业务操作。默认两个开关均为 0。仅在独立预览入口设置 SPATIC_PREVIEW_HOME=1 时，访问根路径会临时重定向到 /spatic/。

## 启用首页

1. 在现有域名的 Cloudflare Tunnel 规则中，将路径正则 `^/spatic(/.*)?$` 放在默认规则之前，目标为 `http://127.0.0.1:4180`。原默认目标 8080 保持不变。
2. 从公网打开 /spatic/，确认首页、字体和 WebGL 正常。确认父页面允许同源 frame，子页面返回 SAMEORIGIN，文档和工作台均在顶层打开。先记录原有首页内容。
3. 在 Sub2API 的自定义首页内容 home_content 填写本站完整 HTTPS 地址，例如 `https://example.org/spatic/`，保留末尾斜线。验证主页和未登录跳转。严禁在路径分流生效前设置该地址，以免递归嵌入。

## 可选全站样式

只有将业务网页也送到 4180 时，网关才有机会在 HTML 中插入样式。执行 `SPATIC_INJECT_CSS=1 docker compose -p spatic-theme -f deploy/compose.yaml up -d --wait`，并在隔离入口验证登录、管理页面、支付回调、SSE 和 WebSocket。优先让 API 继续直连 8080。需要切换默认入口时，先保留原规则以便恢复。不要把预览重定向用于正式入口。

## 更新与恢复

新版本解压到新目录，在该目录沿用相同项目名和开关执行 up -d --force-recreate --wait。先前版本目录保留，在旧目录执行相同命令即可恢复。网关重建可能断开活动连接，安排在低峰期。

完全停用时先恢复 home_content，再把默认入口恢复到 8080，确认访问原站后移除 /spatic/ 规则。最后运行 `docker compose -p spatic-theme -f deploy/compose.yaml down`。无需重建 Sub2API，也无需修改其数据库或镜像。若应用内升级后容器标签与运行版本不同，单独安排备份和上游升级。
