# XFeHelper 2026.9.20 更新说明

对应构建产物（本次打包，版本号已升到 `2026.9.20`）：

| 目标 | 包 | 大小 |
| --- | --- | --- |
| Chrome | `output-chrome/xfehelper.zip` | 1,020,322 字节（约 1 MB） |
| Edge | `output-edge/xfehelper.zip` | 1,020,287 字节（约 1 MB） |
| Firefox | `output-firefox/xfehelper.xpi` | 936,125 字节（约 914 KB） |

> 版本号已从 `2026.9.13` 升到 `2026.9.20`（`package.json` 与 `apps/manifest.json` 一致，三端包内 manifest 已核对），
> 可直接满足商店"版本号需递增"的要求。

---

## 一、商店"更新说明"字段（可直接粘贴）

> 本版更新：
> 1. 品牌统一为 XFeHelper，图标与名称一并更新；
> 2. 新增「靛蓝」主题，支持浅色/深色，默认仍为经典绿主题，老用户视觉不变；
> 3. 已安装工具列表支持拖动排序，并记住你的排序（与弹窗共用同一份顺序）；
> 4. 已安装工具列表点击工具标题即可直接打开对应工具；
> 5. 弹窗去掉外层圆角，四角与浏览器窗口对齐；
> 6. UUID/ID 生成器记住上次的数量与输出格式；
> 7. 精简工具集，移除「脑图工具」与「开发者工具」；
> 8. 新增「字符串长度统计」工具，可统计 UTF-16/码点/字素/字节/显示宽度等多种长度口径与字数、句数、段落等；
> 9. 修复部分页面顶部色带裁切内容、以及设置页冗余版本卡片等问题。

## 二、English（AMO / 海外渠道可用）

> What's new in this release:
> 1. Rebranded to XFeHelper with matching name and icons.
> 2. New "Indigo" theme with light and dark variants; the classic green theme stays the default.
> 3. The installed-tools list can be reordered by drag and remembers your order, shared with the popup.
> 4. Click a tool title in the installed-tools list to open that tool directly.
> 5. The popup panel now has square corners.
> 6. The UUID/ID generator remembers your count and output format.
> 7. Removed the mind-map and devtools helpers.
> 8. Added a String Length Stats tool covering UTF-16 / code point / grapheme / byte / display-width measures plus word, sentence and paragraph counts.
> 9. Fixed content clipped by the top tint band on some pages, and removed the redundant version card in settings.

## 三、本版详情（按模块）

### 界面与主题
- 品牌层统一为 `XFeHelper`，恢复 XF 图标；内部标识未动，不影响已有配置与包名解析。
- 新增靛蓝主题（`indigo`），选项页 / 弹窗 / 工具页共用同一套主题系统，浅色与深色都有覆盖。
- `classic` 仍是默认主题，因此未主动切换的用户看到的外观与之前一致。
- 设置页移除版本信息卡片。

### 已安装工具列表
- 支持拖动排序：按住卡片左侧抓手拖动即可调整顺序，顺序保存到本地并记住。
- 已安装工具列表与弹窗共用同一份顺序（`tool_custom_order`）。
- 工具栏提供"恢复默认顺序"入口（仅在存在自定义顺序时出现）。
- 点击工具标题直接打开对应工具，打开动作与弹窗、右键菜单走同一条链路，
  因此同样遵循"是否复用已打开标签页"的设置，并计入最近使用。
- 截图、取色、栅格标尺、网页性能这类没有独立页面的工具，点击标题会提示到目标网页上使用。

### 弹窗
- 去掉面板外层圆角，四角与弹窗窗口对齐，去掉了原先四角漏底色的圆角描边。

### 工具调整
- 移除「脑图工具」（naotu）与「开发者工具」（devtools）。
- UUID/ID 生成器记住上次使用的数量与输出格式（存在本地 `uuidgen:` 前缀的键里）。
- 新增「字符串长度统计」（`string-stat`）：长度度量（UTF-16、码点、字素/可见字符、UTF-8/16 字节、显示宽度）、
  字符构成（中文字数、词数、字母、数字、空格、标点、Emoji）、文本结构（行、段落、句子、换行符）三类共 17 项，
  纯浏览器原生能力实现，零第三方依赖；右键菜单支持「统计选中内容」。

### 修复
- 修复部分页面顶部色带裁切标题内容的问题。
- 修复标题行 `overflow` 裁掉键盘焦点光环的问题（可点击标题的焦点态现在完整可见）。

---

## 四、发布前状态

- 测试：`npx vitest run` → 317 项通过（36 个文件）。
- 构建：`npm run build`、`npx gulp edge`、`npx gulp firefox` 均通过；三个包内容校验通过
  （`manifest.json` 位于压缩包根目录、版本一致、Firefox 包已剔除 8 个不兼容工具、无 `.DS_Store`/`.map`/`node_modules` 残留）。
- 冒烟：以 `output-chrome/apps` 加载扩展，选项页 33 张工具卡渲染正常、弹窗面板 `border-radius` 为 `0px`、控制台无 error/warning。
- 已知：仓库里 `apps/static/css/jh-theme.css`、`apps/static/js/theme-boot.js`、`apps/static/js/vue-csp.js`、
  `apps/options/tool-open.js`、`apps/options/tool-order.js`、`scripts/vue-precompile.js`、`apps/string-stat/`（新工具全部文件）、
  `test/string-stat.test.js` 仍是未纳入 git 的新文件，
  但它们都已被打进三个包；正式提交发布前建议一并 `git add`，否则干净检出后构建会缺文件。
