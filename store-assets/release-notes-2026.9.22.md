# XFeHelper 2026.9.22 更新说明

对应构建产物（本次打包，版本号已升到 `2026.9.22`）：

| 目标 | 包 | 大小 | 相对上版 |
| --- | --- | --- | --- |
| Chrome | `output-chrome/xfehelper.zip` | 1,008,992 字节（约 985 KB） | -31 字节 |
| Edge | `output-edge/xfehelper.zip` | 1,008,958 字节（约 985 KB） | -30 字节 |
| Firefox | `output-firefox/xfehelper.xpi` | 925,681 字节（约 904 KB） | -30 字节 |

> 版本号已从 `2026.9.21` 升到 `2026.9.22`（`package.json` 与 `apps/manifest.json` 一致，
> 三端包根目录的 `manifest.json` 已逐一核对），满足商店"版本号需递增"的要求。
> 本版为纯界面缺陷修复，无功能新增、无依赖变动，因此包体基本持平。

---

## 一、商店"更新说明"字段（可直接粘贴）

> 本版更新：
> 1. 修复「文本/JSON Diff」：两个编辑框此前会塌成一行、下方全是空白，且标题区出现
>    黑底文字与多余的一行"：文本/JSON Diff"，现已全部修正，编辑区恢复占满页面；
> 2. 修复比对结果看不清的问题：文本比对的红/蓝差异行高亮被编辑器自己的底色盖住、
>    空编辑框里的"在这里粘贴 JSON 代码"提示也不显示，两者均已恢复；
>    同样受影响的 JSON 格式化、HTML转Markdown、代码压缩 一并修好；
> 3. 修复 16 款工具顶部"XFeHelper"品牌字被渲染成黑底白字的问题；
> 4. 修复「字符串长度统计」输入框：输入内容后高度会突然变矮、右下角拖拽手柄失效，
>    现在高度保持稳定且可垂直拖拽调整。

## 二、English（AMO / 海外渠道可用）

> Fixed in this release:
> 1. Text/JSON Diff: both editors could collapse to a single line with a large empty area
>    below them, and the header showed a black brand chip plus a stray title line. The editing
>    area now fills the page again.
> 2. Diff results are readable again: the red/blue changed-line highlighting was painted over
>    by the editor's own line background, and the "paste JSON here" hint in an empty editor was
>    invisible. JSON formatter, HTML-to-Markdown and code compressor benefited from the same fix.
> 3. The "XFeHelper" brand text in the header of 16 tools was rendered as white-on-black.
> 4. String length counter: the input box shrank as soon as you typed and its resize grip did
>    nothing. Height is now stable and vertical resizing works.

## 三、本版详情（按模块）

### 修复：文本/JSON Diff 页面塌陷（`apps/json-diff/`、`apps/static/css/`）
一张截图上是四个互不相干的根因，逐个定位后分别修在正确的层：

| 现象 | 根因 | 落点 |
| --- | --- | --- |
| 两个编辑器各只剩一行高，下方大片空白 | 共享层把 `.CodeMirror-scroll` 强制成 `height:auto !important`，而 CodeMirror 的可视区依赖它自带的 `height:100%` | `js-helper.css:2658` 拆回 `height:100% !important`，编辑器 `60px → 778px` |
| 编辑器里每一行是一个带描边的圆角胶囊 | indigo 主题的"代码块 = 浅灰底 + 细描边"命中了 CodeMirror 每行的 `<pre class="CodeMirror-line">` | `jh-theme.css:484,489`、`js-helper.css:2077` 排除编辑器行与提示元素 |
| 页头多出一行"：文本/JSON Diff"，且换行成 106px | 页面仍是旧 `panel-heading` 模板；且页头 `display:flex` 只挂在 `.jh-unified-header` 上 —— 该类由 `tool-shell` 运行时补，Vue 重渲染页头时被抹掉 | 页面迁到 `.main-navbar`（与 string-stat 等已迁移页一致），`js-helper.css:623` 让 flex 不再依赖运行时补的类，页头 `106px → 76px` 单行 |
| 「XFeHelper」黑底白字 | indigo 主题把旧页头品牌字 `.x-a-high` 当成主按钮刷了 `--jh-ink` | `jh-theme.css:404` 从该选择器移除，改后全量扫描 35 个页面，黑底品牌字 **0 页** |

同时删掉 `apps/json-diff/index.css` 里靠猜页头高度的死代码：`.wp-json .mod-json` 的绝对定位、
`calc(100% - 58px)`、`.CodeMirror-scroll{min-height:550px}`，以及全仓从未被赋值的
`body[browser-extension]` 选择器 —— 页头高度由共享 shell 统一控制，页面不再重复猜。

### 修复：共享样式盖掉 CodeMirror 的差异高亮与空行提示（影响 5 个编辑器页面）
`body.jh-modern pre` 与 indigo 主题的 `pre` 规则会给"代码块"刷不透明底色，但 CodeMirror 把
**每一行**（`<pre class="CodeMirror-line">`）和**空行提示**（`<pre class="CodeMirror-placeholder">`）
也渲染成 `<pre>`：

- 行自己带上不透明底色后，会盖住位于其下方的 `.CodeMirror-linebackground`，
  「任意文本」比对结果的红/蓝差异行**整条看不见**；
- 提示元素被压成 2px 高的描边胶囊，"在这里粘贴 JSON 代码"**完全不显示**。

排除这两个类后，在同一页面注入旧规则做 A/B 像素对比（`/tmp/jh-mark-old.png` vs
`/tmp/jh-mark-new.png`）：旧 = 灰底无高亮，新 = 红色差异行清晰可见。
构建产物实测：`json-format`、`html2markdown`、`code-compress`、`json-diff` 四页
`.CodeMirror-line` 背景均为 `rgba(0, 0, 0, 0)`、提示色回到 CodeMirror 自带的 `#999`，
而真正的代码块（如 json-format 的结果 `pre`）仍保留 `1px` 描边，样式意图未削弱。

### 修复：字符串长度统计输入框（`apps/string-stat/index.css:115`）
`.jh-str-textarea` 原本是 `flex:1` + `min-height:220px`、没有自己的 `height`：
输入内容后 flex 把它压回内容高度（框子肉眼可见地变矮），且没有 `overflow` 时浏览器
不给它画 resize 手柄（右下角拖不动）。改为 `flex:0 0 auto` + `height:340px`，
并给出 `min/max-height` 与 `overflow:auto`。

### 工程：把这三类回归钉住
- 新增 `test/codemirror-surface.test.js`：守住共享层不再刷编辑器行/提示，同时保证真正的
  代码块仍有浅底面板样式。
- 新增 `test/string-stat-layout.test.js`：钉住 `flex:0 0 auto` + 显式 `height`、
  `resize:vertical` + `overflow`。
- 改写 `test/issue-594-596-regressions.test.js:40`：原断言把 `height: calc(100% - 58px)`
  当成正确值钉住（正是本次要删掉的猜测式布局），改为断言"页面不再写死页头高度 +
  `.CodeMirror-scroll` 保持 `height:100%`"。
- 三条断言都在 `git show HEAD:` 的旧版本上验证过会失败，再确认修复后通过。

---

## 四、发布前状态

- 测试：`npm test` → **330 项通过（40 个文件）**（上版 326 项 / 38 个文件）。
- 构建：`npm run build`、`npx gulp edge`、`npx gulp firefox` 均通过。
- 包内容校验：三端 `manifest.json` 位于压缩包根目录且版本一致（`2026.9.22`）；
  文件数 Chrome/Edge 257、Firefox 224（与上版相同）；包内无 `.DS_Store`/`.map`/`node_modules`。
- 浏览器实测（headless Chrome 153 + CDP，直接跑打好的 `output-chrome/apps`，
  1600×1000、indigo 与 classic 两主题、浅色配色）：
  - 「文本/JSON Diff」空编辑框：页头 `76px` 单行、无"："、品牌字
    `background: rgba(0,0,0,0)`、`.CodeMirror-scroll` `778px`、
    `.CodeMirror-line` 边框/圆角 `0px/0px`、提示色 `rgb(153,153,153)` 且文字可见。
  - 同页切到「任意文本」比对 `a/b/c` 与 `a/B/c`：提示"共有 1 行不一致"，
    差异行标记 2 个、`.jh-diff-line-left` 背景 `rgba(221, 68, 68, 0.16)` 实际可见。
  - 同页 JSON 模式比对两份对象：提示"共有 4 处不一致"，结构化差异面板列出
    删除 `/keep`、修改 `/version`、修改 `/name`、新增 `/added`。
  - 「字符串长度统计」：输入 60 行前后高度均为 `340px`（不再变矮），
    拖住右下角手柄下移 120px 后高度变为 `460px`（拖拽恢复生效），统计值同步为 469 码点。
  - 全量页头扫描 35 个页面：黑底品牌字 0 页、页头换行(>90px) 0 页。
- 已知缺口（本版未处理，已定位待决策）：仍有 **16 个页面**保留旧 `panel-heading` 模板，
  标题里带一个多余的"：xxx"前缀 ——
  `code-beautify, code-compress, en-decode, html2markdown, loan-rate, page-monkey, page-timing,
  password, postman, screenshot, sticky-notes, svg-converter, timestamp, trans-color, trans-radix,
  websocket`。黑底品牌字与页头换行这两项已在共享层修好，只剩冒号本身。
  两条路线：改 `tool-shell.normalizeToolHeader()` 让清洗在 Vue 重渲染后仍生效（一处覆盖 16 页），
  或逐页迁移到 `.main-navbar`（仓库长期方向，但 16 个模板需逐页回归）。
  对照组：`crontab/datetime-calc/regexp` 不重渲染页头，运行时清洗得以保留、无冒号。
- 本版未做：真实浏览器扩展环境（`chrome-extension://`）下的加载验证。测试用
  `python3 -m http.server` 提供构建产物并桩掉 `chrome.*`，属于本地补充 harness；
  改动均为 CSS/模板层、不触及扩展 API，但仍建议商店包上传后在 Chrome 里目视一次
  「文本/JSON Diff」与「字符串长度统计」。
