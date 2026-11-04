# XFeHelper 2026.11.1 更新说明

对应构建产物（本次打包，版本号已升到 `2026.11.1`）：

| 目标 | 包 | 大小 | 相对上版 |
| --- | --- | --- | --- |
| Chrome | `output-chrome/xfehelper.zip` | 1,007,601 字节（约 984 KB） | -1,391 字节 |
| Edge | `output-edge/xfehelper.zip` | 1,007,566 字节（约 984 KB） | -1,392 字节 |
| Firefox | `output-firefox/xfehelper.xpi` | 924,439 字节（约 903 KB） | -1,242 字节 |

> 版本号从 `2026.9.22` 升到 `2026.11.1`（`package.json` 与 `apps/manifest.json` 一致，
> 三端包根目录的 `manifest.json` 已逐一核对）。本版是界面专项整改：新增一层全局颜色令牌，
> 把 35 个工具页的配色统一交给它供给。文件数 Chrome/Edge 258、Firefox 225（各比上版 +1，
> 即新增的 `static/css/jh-tokens.css`）；删掉的旧深色方言与硬编码比新增的多，所以包体反而变小。

---

## 一、商店"更新说明"字段（可直接粘贴）

> 本版更新：
> 1. 深色主题现已覆盖全部 35 款工具：此前部分页面在深色下仍出现白底卡片、白底白字或半深半浅，
>    现已统一；
> 2. 文字与控件的清晰度整体提升：正文、次要文字、占位提示达到 WCAG AA（4.5:1），
>    输入框与按钮边界达到非文本对比要求（3:1），浅色与深色两个主题都达标；
> 3. 键盘操作更明确：文本框、数字框、下拉框与主操作按钮在 Tab 焦点下都有清晰可见的焦点框
>    （此前个别页面按 Tab 完全看不见焦点在哪）；
> 4. 编辑器（JSON 格式化、代码压缩、文本/JSON 对比、正则等）的语法高亮、行号与选中文字
>    在深色主题下全部可读；
> 5. 深色模式改为跟随扩展自己的主题开关，不再跟随系统深色设置，避免出现"系统深色 +
>    应用浅色"时页面一半深一半浅；
> 6. 「海报制作」「图表工坊」里由你自己选择的配色不再被主题改写。

## 二、English（AMO / 海外渠道可用）

> Changed in this release:
> 1. Dark mode now covers all 35 tools. Some pages still showed white cards, white-on-white
>    text, or a half-light/half-dark mix under dark mode.
> 2. Legibility improved across the board: body text, secondary text and placeholders meet
>    WCAG AA (4.5:1), and input and button borders meet the 3:1 non-text requirement — in both
>    light and dark themes.
> 3. Keyboard focus is now clearly visible on the text boxes, number inputs, dropdowns and
>    primary buttons of every tool; a few pages previously showed no focus indicator at all.
> 4. Editor surfaces (JSON formatter, code compressor, text/JSON diff, regular expressions and
>    friends) keep readable syntax colors, line numbers and selection in dark mode.
> 5. Dark mode now follows the extension's own theme switch instead of the OS setting, so the
>    pages can no longer end up half dark and half light.
> 6. Colours you choose yourself in Poster Maker and Chart Maker are no longer repainted by
>    the theme.

---

## 三、本版详情（按模块）

### 架构：新增唯一的全局令牌层
`apps/static/css/jh-tokens.css` 按 **文本 / 面 / 边框 / 强调 / 状态** 五个维度取值，作用域为
`:root` × 深色三写法（`[dark-mode="on"]`、`[data-theme="dark"]`、`.theme-dark` 等）。
35 个工具页、`options`、`popup` 都在页面 `<head>` 里真正加载它——这是本版能被逐页整改的前提：
此前多个页面引用了 `var(--jh-*)` 却没有加载定义这些变量的样式表，令牌在页面里取空值，
颜色实际由兜底的写死值决定，主题开关于是"切了但没换色"。

页面侧只允许保留**业务语义色**（图表数据色、海报模板底色等），不再自行声明语义令牌。
这条约束由测试钉住（见下）。

### 深色调色方言归一（2 页，共 241 行）
`apps/mock-data/index.css` 与 `apps/excel2json/index.css` 各带一整套
`@media (prefers-color-scheme: dark)`。这等于第三套调色方言：**系统深色 + 应用浅色**时页面
只有一半变深色（实测 excel2json 里那颗 SQL 按钮单独翻深）。两套媒体查询块整体删除，改写成
`body.theme-dark` 下的令牌规则。现在深色态只跟随应用内主题开关。

### 页面别名劫持（`apps/page-monkey/index.css`）
该页在令牌层之后重新定义了 `--primary`、`--tag-bg`、`--bg-grad-1/2` 等**共享别名**，
于是共享组件在这一页被换成另一套颜色。全部改名为页面前缀（`--pm-primary`、`--pm-tag-bg`、
`--pm-bg-grad-1/2` 等，41 处），共享层不再被反向覆盖。

### 用户作品容器留出逃生口（`apps/static/css/js-helper.css`）
共享层用 `body.jh-modern h1…h5 / label / .preview-panel h2` 这类裸元素选择器统一标题正文色。
对应用 UI 是对的，但它越过了「海报画布」这条边界：模板的白色标题本是从容器继承来的，
规则一命中就切断继承、把用户选的纯白刷成主题近白，压在海报玫红底上只剩 **2.67:1**。
现在这些规则一律带 `:not(.jh-content-surface *)`，`#poster-preview` 标记为内容容器。

### 焦点指示器不再借用强调色的实心填充
强调色的**填充档**（薄荷绿 `#4edd9d`）压在浅色页面底（`#edf2ec`）上只有 **1.07:1**——
把它当描边用等于没有焦点。焦点描边与焦点环改用 `--jh-border-focus` / `--jh-ring`，
覆盖 `json-format`、`jwt` 等页面共 19 处。

### 深色页面上的"白卡"（13 页 124 处）
一批浅色面填充（`#f8fafc`、`#f7f7fa`、`#f0f0f0` 等）写死在页面里，深色主题翻转了文字色，
底却不翻转，结果是深色页上浮着一张张白卡。按属性族分流令牌：背景走表面档、文字走文本档、
边框/描边/阴影走边框档（避免把 `#0c7a54` 这类"当背景用的深色"错映射成会翻转的文本令牌）。

### 量化结果
- 非 vendor 样式表中的颜色字面量：**3283 → 1806**（-1477，约 -45%）。
  单页示例：`apps/json-format/index.css` 180 → 67。
- `!important`：**1282 → 1224**。本版做了令牌化收敛，但没有批量删除 `!important`——
  它们绑在消费声明上，删一条就是一次真实的层叠变更，需要逐页目视复核，盲删风险高于收益
  （已列入待办，见"四、已知缺口"）。

### 工程：把这一类回归钉住
新增 `test/color-contrast.test.js`（16 项）。它按各页面 `index.html` 里**真实的样式表加载顺序**
做一次轻量级联模拟，解析出每个主题状态下的令牌取值，再按 WCAG 2.1 计算实际对比度：

- 正文 / 次要 / 辅助 / placeholder ≥ 4.5:1；可交互控件边界 ≥ 3:1；禁用态允许低于 4.5:1 但不低于 3:1；
- 状态色的文字与 tint 背景**成对**检查；按钮四个角色各自可读，且不允许塌缩成同一颗实心按钮；
- 每个界面在 `classic/indigo × light/dark` 四个状态下都必须定义完整的语义令牌集合；
- 令牌副本（内容脚本注入用）必须与全局层逐值一致；页面样式表不得重新定义语义令牌，只做别名转发；
- 焦点指示必须用焦点色，不得借用强调色的实心填充；
- 编辑器语法色、焦点边界与选区在四个状态下都可读。

半透明 tint 会先压到它**实际的承托色**再计算，深色主题下承托色是近黑卡片，一律按白底合成会高估对比度。
上述每一条都用注入回归验证过非空洞（改坏源码 → 断言必须失败）。

---

## 四、发布前状态

- 测试：`npx vitest run` → **347 项通过（41 个文件）**（上版 330 项 / 40 个文件）。
- 构建：`npm run build`、`npx gulp edge`、`npx gulp firefox` 均通过。
- 包内容校验：三端 `manifest.json` 位于压缩包根目录且版本一致（`2026.11.1`）；
  文件数 Chrome/Edge 258、Firefox 225（新增 `static/css/jh-tokens.css`）；
  包内无 `.DS_Store`/`.map`/`node_modules`；三端包均已确认 `jh-tokens.css` 在包内。

### 浏览器实测（本版补齐上版缺口）
上版说明里写着"本版未做：真实浏览器扩展环境下的加载验证"。**本版已做**：
用 Chrome for Testing 以解包扩展方式加载 `output-chrome/apps`（即商店包本体，扩展 id
`bpgjnllfbcinlhfedndeghkhmadmnkfj`），经 CDP 逐页切换到
`classic/indigo × light/dark` 四个状态，读取**渲染后的计算样式**逐项判定，
而不是本地静态站截图：35 个页面 × 4 状态 = **140 行全绿**，
判定项为文字对比度、控件边界、焦点指示器、选中态、作品面主题独立性。

- 焦点指示器分四条通道量：元素描边换色、`box-shadow` 焦点环、`outline`、以及
  **包裹层**信号（覆盖式编辑器把信号画在 `:focus-within` 的外壳上，只量元素自身会把
  用户看得见的焦点误报成看不见）。后两条通道用同样阈值（Δ≥24 且 ≥3:1，环再加 spread≥2），
  是补全测量而非放宽标准。
- 作品面主题独立性：同一元素在四个状态下若算出不同颜色，即判定共享层把用户作品刷了色。
  这条检查用注入回归验证过——从构建产物里删掉逃生口后，它准确报出
  `h1|限时优惠 → classic/light=rgb(22,34,24) classic/dark=rgb(239,244,233) …`。
- 失败项轨迹：**49 → 8 → 0**。

### 已知缺口（本版未处理，已定位）
1. `!important` 仍有 1224 处（`js-helper.css` 541、`json-format/index.css` 179、`jh-theme.css` 109）。
   收敛需要逐页视觉复核，未做批量删除。
2. 页面内残留颜色字面量集中在 6 个页面：`json-format` 64、`json-diff` 45、`html2markdown` 47、
   `datetime-calc` 46、`sticky-notes` 35、`page-monkey` 29（另有 25 处令牌定义）。多为装饰渐变端点
   与彩色填充上的 `#ffffff`，深色态实测均已达标，但仍未收敛到令牌。
3. `jh-theme.css` 只完成了"令牌层"抽离，组件层与适配层仍与主题装饰混写（三层拆分未完成）。
4. 有意保留的例外：`apps/html2markdown/editor.css` 作为浅色文档书写面不随主题翻转；
   `chart-maker` / `poster-maker` 的数据色按业务色保留。

### 建议商店包上传后目视一次
「深色主题 + 海报制作」：确认画布内是你自己选的配色、未被主题改写；
「深色主题 + 油猴脚本 / Mock 数据」：确认没有残留白卡；
「任意输入框按 Tab」：确认焦点框可见。
