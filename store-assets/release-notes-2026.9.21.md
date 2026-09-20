# XFeHelper 2026.9.21 更新说明

对应构建产物（本次打包，版本号已升到 `2026.9.21`）：

| 目标 | 包 | 大小 | 相对上版 |
| --- | --- | --- | --- |
| Chrome | `output-chrome/xfehelper.zip` | 1,009,023 字节（约 985 KB） | -11,299 字节 |
| Edge | `output-edge/xfehelper.zip` | 1,008,988 字节（约 985 KB） | -11,299 字节 |
| Firefox | `output-firefox/xfehelper.xpi` | 925,711 字节（约 904 KB） | -10,414 字节 |

> 版本号已从 `2026.9.20` 升到 `2026.9.21`（`package.json` 与 `apps/manifest.json` 一致，
> 三端包内 `manifest.json` 已核对），满足商店"版本号需递增"的要求。

---

## 一、商店"更新说明"字段（可直接粘贴）

> 本版更新：
> 1. 修复「简易Postman」：自 2026.7.29 起点击"发送请求"会因页面缺少 jQuery 依赖而报错、
>    看不到响应结果，本版已修复；接口返回 JS 对象字面量（键未加引号或使用单引号）时也能正常格式化；
> 2. 安全加固：扩展页面彻底移除动态代码求值路径，符合 Manifest V3「不加载远程代码」的要求；
> 3. 体积优化：「Markdown转换」的分享链接改用包内已有的压缩库，安装体积下降约 11 KB，
>    历史分享链接照常可打开。

## 二、English（AMO / 海外渠道可用）

> What's new in this release:
> 1. Fixed the HTTP client: since 2026.7.29 pressing "发送请求" threw a missing-dependency error and
>    showed no response. Responses written as JavaScript object literals (unquoted or single-quoted
>    keys) now format correctly as well.
> 2. Security hardening: removed every dynamic code-evaluation path from extension pages, keeping the
>    extension strictly free of remote code under Manifest V3.
> 3. Size: the HTML-to-Markdown share link now uses the compression library already bundled in the
>    package, cutting about 11 KB from the installed size. Previously shared links still open.

## 三、本版详情（按模块）

### 修复：简易Postman 自 2026.7.29 起无法使用（`apps/postman/`）
- 提交 `2d2a9e2`（rebuild 时的体积清理）删掉了页面里的 jQuery 与 jQuery-UI 脚本标签，但
  `apps/postman/index.js` 仍有 13 处使用全局 `$`（读取自定义请求头、排序选项、工具栏显示、示例填充），
  `../json-format/format-lib.js` 同样依赖全局 `$`。结果是点击"发送请求"直接
  `ReferenceError: $ is not defined`，请求发不出去也看不到结果 —— 静默坏了约一个月，构建期毫无告警。
- 现恢复 `jquery-3.3.1.min.js` 标签（放在业务脚本之前，与 json-format 页一致）。jQuery 本来就在包内
  并被 26 个页面共用，因此包体只增加 21 字节；被删的 jQuery-UI 与它的 css 确实没有任何代码用到，不恢复。
- 同一方法里的宽松 JSON 兜底原来走 `new Function`，在扩展页 CSP（`script-src 'self'`）下必定抛
  `EvalError`，所以接口返回 JS 字面量时用户看到的是一句和输入无关的 CSP 报错。改为复用
  `json-auto-utils.js` 的 `parseLooseJSValue`（纯手写解析器，无求值），与 JSON 工具表现一致。
- 新增 `test/page-script-deps.test.js` 守住这类"删标签不报错"的依赖：页面加载的本地脚本必须存在；
  使用全局 `$` 且没有自定义局部 `$` 的页面必须加载 jQuery 并排在前面。该测试在修复前的 postman 上会失败，
  jwt（自定义 `const $ = id => ...`）、Chart.js、被注释掉的 a-color-picker 均不误报。

### 安全加固：删除从未生效的远程补丁通道
- 30 个工具页/后台各自复制了一份 `loadPatchHotfix()`，从 `chrome.storage` 读取补丁字符串后用
  `new Function` 执行。两个前提都不成立：键 `JH_PATCH_HOTFIX_${version}` 在全仓库没有任何写入方；
  即使有，扩展页 CSP 也会拒绝求值。
- 已删除这 30 处定义与调用，以及后台里唯一读它的 `jh-get-tool-patch` 分支（`apps/background/background.js`）。
- `test/extension-update-safety.test.js` 补了不变量：除内容脚本注入器 `apps/background/inject-tools.js`
  （运行在被注入页面，不受扩展页 CSP 约束）外，任何扩展页源码出现 `new Function(` 即失败；
  同时钉住 postman 兜底脚本的加载顺序，避免将来静默退化。

### 体积：Markdown转换 换掉自带压缩实现（commit `154059c`）
- 原先随包携带 2009 年的 rawdeflate/rawinflate 两份实现；包内本就有 fflate，两者产出同一种
  RFC1951 raw DEFLATE 流。编解码收敛为 `apps/html2markdown/hash-payload.js`。
- 兼容性用真实数据校验：旧库生成的历史 hash（含 `#view:` 前缀那条路径）逐字节解码通过，
  中文 + emoji 的长文档往返一致。

### 工程与打包
- 新增发布包体积分析器：`npm run analyze:size`（可 `--json` 存基线、`--baseline` 对比），
  按 core / shared / vendor / tool 归类给出压缩后占比，后续优化以实测而非估计决策。
- `zipPackage` 增加 `-x "*.DS_Store"`：`zip -r` 会把访达在输出目录里生成的 `.DS_Store` 扫进包里
  （本次构建时输出目录里就出现了 4 个），排除后包内容只由源码决定，同版本重复打包体积不再漂移。

## 四、发布前状态

- 测试：`npm test` → 326 项通过（38 个文件）。
- 构建：`npm run build`、`npx gulp edge`、`npx gulp firefox` 均通过。
- 包内容校验：三端 `manifest.json` 位于压缩包根目录且版本一致（2026.9.21）；文件数 Chrome/Edge 257、
  Firefox 224；Firefox 包已剔除 8 个不兼容工具；包内无 `.DS_Store`/`.map`/`node_modules`；
  `html2markdown/libs/` 仅剩 `marked.js`，`hash-payload.js` 与 `static/vendor/fflate/fflate.min.js` 均在位。
- CSP 复查（针对打好的包，非源码）：解包后 `new Function(` 只剩三处 —— `background/inject-tools.js`
  （内容脚本注入器，允许）、`static/vendor/vue/vue.js`（Vue 完整版编译器，构建期已用
  `scripts/vue-precompile.js` 预编译模板 + 注入 `vue-csp.js` 绕开）、`jquery.qrcode.min.js`
  （webpack 的 global 垫片，包在 `try/catch` 里，CSP 下抛错即回退到 `window`，不影响功能）。
- 浏览器实测（加载 `output-chrome/apps` 到 Chrome for Testing 152，headless + 截图确认）：
  - 后台 service worker 正常注册，两个页面控制台均无 error/warning。
  - 「简易Postman」向本地 mock 接口真实发一次 GET，响应体为
    `{code: 0, msg: '接口正常', items: [{id:1},{id:2}]}`：状态 `200 OK`、错误信息为空、
    结果区输出缩进后的 JSON（中文未乱码）。修复前同一操作抛 `ReferenceError: $ is not defined`。
  - 「Markdown转换」直接打开旧版 rawdeflate 产出的历史链接，预览区渲染出
    `标题`(h1) 与 `混合 HTML 与 emoji 😀`(p>b)，`body.class` 为 `view`；编辑器新内容写回地址栏后
    再取回解码一致。
