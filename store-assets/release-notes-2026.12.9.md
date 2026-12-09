# XFeHelper 2026.12.9 更新说明（合并发布）

对应构建产物（本次打包，版本号已升到 `2026.12.9`）：

| 目标 | 包 | 大小 | 相对上版 |
| --- | --- | --- | --- |
| Chrome | `output-chrome/xfehelper.zip` | 1,016,356 字节（约 993 KB） | +2,513 字节 |
| Edge | `output-edge/xfehelper.zip` | 1,016,322 字节（约 993 KB） | +2,512 字节 |
| Firefox | `output-firefox/xfehelper.xpi` | 933,204 字节（约 911 KB） | +2,511 字节 |

> 版本号 `2026.12.9`（`package.json` 与 `apps/manifest.json` 一致，三端包根目录的
> `manifest.json` 已逐一核对）。文件数 Chrome/Edge 260、Firefox 227，各比 2026.12.8.1 +1。
> 本版把两条并行开发线合到一起：另一台机器上的 `2026.11.2` 线，与这台机器上的
> `2026.12.8` / `2026.12.8.1` 线（合并提交 `8e95a48`）。商店里 11.2 之后一直没有包含
> 12.8 线的改动，这次一次补齐，版本号直接跳到 2026.12.9。

---

## 一、商店"更新说明"字段（可直接粘贴）

> 本版更新：
> 1. 图标弹窗搜索支持拼音与首字母：youhou / yh 找到「网页油猴工具」，sjc 找到时间类工具；
>    Lite 模式下也保留搜索框，不再因为默认 Lite 而没有搜索入口。
> 2. 图标弹窗 Lite 列表支持拖动排序，Shift+↑↓ 是等价的键盘操作，顺序与设置页共用同一份
>    `tool_custom_order`，拖动后底部状态栏提示「顺序已保存」。
> 3. 「随机密码生成」重做：结果区给出熵值、强度分级、字符池、组合数量级与离线爆破估算，
>    支持批量生成、逐条复制与本次历史；生成选项（四个字符集、排除易混淆、每种至少一次、
>    长度、数量）会被记住，卡片头提供「恢复默认」。
> 4. JWT 解码器：打开即空白，示例 Token 只在点按钮时载入；新增「粘贴」「清空」，清空同时
>    清掉 Token、密钥与解析结果。新增 `clipboardRead` 权限，仅在点击「粘贴」时读取一次剪贴板。
> 5. 设置页工具卡片新增「打开」按钮，与点击标题一样直接进入工具页。
> 6. 可读性继续收口：文本/JSON Diff 的深色差异高亮、浅色主题下 CodeMirror 的选区与语法色、
>    深色主题残留的白底控件与过亮强调色文字一并修正。

## 二、English

> Merged release. Two parallel lines are now combined: 2026.11.2 (popup pinyin search, drag
> reordering, options "open" buttons, clipboardRead for the JWT paste action, legibility
> fixes) and 2026.12.8 / 2026.12.8.1 (rebuilt password generator with remembered options,
> JWT empty start plus paste/clear, JSON diff dark highlighting, CodeMirror light-theme
> selection colors, popup search restored in Lite).
>
> In this build:
> 1. Popup search understands pinyin and initials and is available in Lite mode too.
> 2. Lite list rows can be reordered by dragging; Shift+Up/Down is the keyboard equivalent and
>    the order is shared with the options page through `tool_custom_order`.
> 3. The password generator is rebuilt: entropy, strength rating, charset size, combination
>    counts, offline brute-force estimate, batch generation, per-row copy, session history, and
>    remembered generation options with a reset action.
> 4. The JWT decoder starts empty, loads the sample only on demand, and ships paste and clear
>    actions. `clipboardRead` is declared and used only for the paste action.
> 5. Options tool cards gain an explicit "Open" button.
> 6. Further legibility fixes across dark and light themes.

## 三、本版包含哪些改动（按来源）

### 来自 2026.11.2 线（另一台机器）

- `apps/static/js/jh-pinyin.js`：按中文名生成全拼与首字母索引，`油猴 → youhou / yh`、
  `二维码 → erweima / ewm`、`率 → lv`；原有英文名/别名/说明子串通道保留。
- popup 拖动排序：仅在 Lite + 空搜索 + 已安装工具多于一个时开放；落点用强调色描边与 tint
  标记，底部 `role="status"` 播报；与 `Shift+↑↓` 写同一份 `tool_custom_order`。
- `apps/static/js/jh-tool-order.js`：顺序计算从 `apps/options/tool-order.js` 提升为共享模块，
  popup 与 options 共用。
- 设置页工具卡片新增「打开」按钮。
- 新增 `clipboardRead` 权限（仅 JWT「粘贴」使用），隐私页与权限说明同步更新。
- 深色主题白底控件、浅色过亮强调文字、深色终端空状态文字的可读性修正。

### 来自 2026.12.8 / 2026.12.8.1 线（这台机器）

- 「随机密码生成」整页重做 + 记住上次 8 项生成选项（`password:options`，200ms 防抖、
  `pagehide` 补写、脏数据回落、全默认删 key）+ 恢复默认入口。
- JWT 解码器默认空输入，补齐「粘贴」「清空」。
- 文本/JSON Diff 高亮改类名驱动，深色主题可读；浅色 CodeMirror 选区与语法配色修正。
- popup 在 Lite 模式恢复搜索框（合并后与 11.2 的拼音搜索共用一套匹配）。
- 两页接入 2026.11.1 的语义令牌层，焦点/强调色改用令牌档位。

## 四、发布前状态

- 测试：`npm test` → **390 项通过（45 个文件）**，包含 11.2 带来的
  `test/popup-tool-search.test.js`、`test/popup-tool-reorder.test.js`，以及 12.8.1 的
  `test/popup-search-pinyin.test.js`、`test/password-options-memory.test.js`。
- 构建：`npx gulp`、`npx gulp edge`、`npx gulp firefox` 均通过；三端 manifest 版本一致，
  含 `clipboardRead`。
- 产物冒烟（`output-chrome/apps` + chrome API 桩）：popup Lite 搜索框存在、34 条工具、
  `draggable="true"`；`sjc` 过滤出 2 条时间类工具，搜索中不可拖动；把首行拖到第三行后
  顺序变为「文本/JSON Diff、二维码/解码、Json美化工具…」，底部提示「顺序已保存」；
  JWT 输入为空且「粘贴」「清空」存在；密码生成器结果、长度 20、恢复默认入口正常。
- 未覆盖：真实扩展环境下的剪贴板授权流程（`clipboardRead` 首次点击「粘贴」时由浏览器授权），
  商店包上传后建议点一次确认。
