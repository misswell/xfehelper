# XFeHelper 2026.11.2 更新说明

对应构建产物（本次打包，版本号已升到 `2026.11.2`）：

| 目标 | 包 | 大小 | 相对上版 |
| --- | --- | --- | --- |
| Chrome | `output-chrome/xfehelper.zip` | 1,010,949 字节（约 987 KB） | +3,348 字节 |
| Edge | `output-edge/xfehelper.zip` | 1,010,915 字节（约 987 KB） | +3,349 字节 |
| Firefox | `output-firefox/xfehelper.xpi` | 927,789 字节（约 906 KB） | +3,350 字节 |

> 版本号从 `2026.11.1` 升到 `2026.11.2`（`package.json` 与 `apps/manifest.json` 一致，
> 三端包根目录的 `manifest.json` 已逐一核对）。
> 文件数 Chrome/Edge 259、Firefox 226，与上版一致；本版新增 `clipboardRead` 权限，
> 仅服务于 JWT 解码器的「粘贴」按钮。

---

## 一、商店"更新说明"字段（可直接粘贴）

> 本版更新：
> 1. 图标弹窗支持拼音搜索：输入全拼（youhou）或首字母（yh）即可找到「网页油猴工具」等工具；
> 2. 图标弹窗支持拖动排序：Lite 模式下列表可拖动调整顺序，Shift+↑↓ 为等价键盘操作，
>    顺序与设置页共用；
> 3. 设置页工具卡片新增「打开」按钮，和点击标题一样直接进入工具页；
> 4. JWT 解码器新增「粘贴」与「清空」：一键用剪贴板内容覆盖 Token，一键复位输入与解析结果；
> 5. 可读性继续收口：深色主题下残留的白底控件、浅色主题下过亮的强调色文字、
>    深色终端区里的空状态文字全部修正；
> 6. 权限说明：新增 `clipboardRead`，只在点击 JWT 的「粘贴」时读取一次当前剪贴板，
>    不静默读取、不保存剪贴板内容。

## 二、English（AMO / 海外渠道可用）

> Changed in this release:
> 1. Popup search now understands pinyin, both full syllables (youhou) and initials (yh).
> 2. Popup rows can be reordered by dragging in Lite mode; Shift+Up/Down is the keyboard
>    equivalent, and the order is shared with the options page.
> 3. Tool cards on the options page gain an explicit "Open" button alongside the clickable title.
> 4. The JWT decoder gains "Paste" (overwrites the token from the clipboard) and "Clear"
>    (resets token, key and parsed results).
> 5. Further legibility fixes: leftover light slabs in dark mode, overly bright accent text in
>    light mode, and the empty state inside the dark terminal surface.
> 6. Permissions: `clipboardRead` is now declared. It is only used when you click "Paste" in the
>    JWT decoder; the clipboard is never read silently and never stored.

---

## 三、本版详情（按模块）

### popup：拼音 / 首字母搜索
新增共享模块 `apps/static/js/jh-pinyin.js`，按工具的**中文名**生成全拼与首字母索引：
`油猴 → youhou / yh`、`二维码 → erweima / ewm`、`动态口令 → dtkl`，多音字 `率 → lv` 也覆盖。
原有「原始子串」通道保留，继续命中英文名、别名与说明文字；拼音只是补上「记不住英文名」的输入方式。
Lite 与 Omni 两种视图共用同一套匹配，弹窗高度仍受列表上限约束。

### popup：拖动排序
只有 **Lite + 空搜索** 且已安装工具多于一个时开放拖动——Omni 把工具切成最近使用 / 收藏 / 全部三组，
在分组视图里拖动会挪动别处的顺序，因此不开放。落点使用强调色描边与 tint 背景标记，
底部状态栏用 `role="status"` / `aria-live="polite"` 播报「顺序已保存 / 保存排序失败」。
拖动与 `Shift+↑↓` 写同一份 `tool_custom_order`，与设置页互通。

### options：显式「打开」入口
工具卡片操作区新增主操作「打开」，与标题点击复用同一个 `openToolFromList`：
后台按既有规则决定复用或新开标签页，并记录使用记录。无独立页面的工具（截图 / 取色 / 标尺 / 性能）
仍会提示「直接在网页上运行」。

### JWT 解码器：粘贴与清空
- **粘贴**：读取一次剪贴板并**覆盖**当前 Token，随即重新解析、刷新 Header / Payload、
  更新算法标签并把焦点放回输入框。剪贴板为空、读取被拒绝或 API 不可用时，按钮短暂显示原因，
  不弹窗、不覆盖原内容。
- **清空**：同时清空 Token 与校验密钥，取消待执行的渲染 / 校验定时器，结果区回到占位状态，
  「清空」在无内容时保持禁用。
- **权限**：`manifest.json` 新增 `clipboardRead`。设置页与官网隐私政策同步改为
  「仅点击粘贴时按需读取一次，不静默读取、不保存」；商店安装提示会新增剪贴板读取一项。

### 主题与可读性收口
- 在真实扩展里给四态扫描器补了**文字/底色对比度**检查，初扫 19 处，修完后归零。
- `--jh-accent-dark` 不再转发到 hover，而是 ink 级 `--jh-accent-text`：经典浅色下
  `#3ecf95` 变 `#087150`，options / popup 图标、json-format 排序标签、统计数字、链接等一并转正。
- mock-data 的空状态位于刻意保留的深色终端面上，改用终端墨色而不是主题墨色；
  indigo 侧同步换中性墨。
- 深色主题下的浅底控件：svg-converter 上传/转换/重置按钮、html2markdown 状态切换与工具栏、
  image-base64 尺寸标签、password 字符集、json-diff 动作按钮、page-monkey 统计块全部令牌化。
- sticky-notes 选中行的计数与操作链接改为继承该行的 on-accent 墨色。
- 清掉 datetime-calc、chart-maker、regexp、mock-data 里残留的 `background: white` 面板与
  `#475569 / #334155 / #600` 等硬编码字色；海报模板与图表数据色按业务色保留。

### 工程与验证
- 新增 `test/popup-tool-reorder.test.js`、`test/popup-tool-search.test.js`；
  `test/jwt-tool.test.js` 增加粘贴 / 清空用例；`test/options-tool-open.test.js` 增加显式打开入口用例。
- `npx vitest run` → **372 项通过（43 个文件）**（上版 360 项 / 42 个文件）。
- `npm run build`、`npx gulp edge`、`npx gulp firefox` 均通过。
- 三端包内 `manifest.json` 版本均为 `2026.11.2`，`clipboardRead` 均已声明；
  无 `.DS_Store` / `.map` / 旧 `options/tool-order.js`。
- 真实扩展四态扫描：35 个页面 × 4 状态全绿（含令牌渗色、同色无边界嵌套、低对比文字三项）。
- 真实扩展交互实测：popup 拼音搜索与拖动排序、Shift+↑↓、JWT 粘贴覆盖与清空均按预期落盘/复位。

---

## 四、已知缺口（本版未处理）

1. `!important` 仍有约 1200 处，集中在 `js-helper.css`、`json-format/index.css`、`jh-theme.css`，
   收敛需要逐页视觉复核，未做批量删除。
2. `jh-theme.css` 的三层拆分（令牌 / 组件 / 适配）仍未完成。
3. 页面内仍有装饰渐变端点与彩色填充上的 `#ffffff` 字面量，深色态实测均已达标，但未全部收敛到令牌。
4. 本版未上传任何商店后台；上传后建议在商店页面确认 `clipboardRead` 的权限提示文案。
