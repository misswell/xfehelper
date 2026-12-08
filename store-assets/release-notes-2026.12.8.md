# XFeHelper 2026.12.8 更新说明

对应构建产物（本次打包，版本号已升到 `2026.12.8`）：

| 目标 | 包 | 大小 | 相对上版 |
| --- | --- | --- | --- |
| Chrome | `output-chrome/xfehelper.zip` | 1,012,836 字节（约 989 KB） | +5,235 字节 |
| Edge | `output-edge/xfehelper.zip` | 1,012,803 字节（约 989 KB） | +5,237 字节 |
| Firefox | `output-firefox/xfehelper.xpi` | 929,685 字节（约 908 KB） | +5,246 字节 |

> 版本号从 `2026.11.1` 升到 `2026.12.8`（`package.json` 与 `apps/manifest.json` 一致，
> 三端包根目录的 `manifest.json` 已逐一核对）。文件数 Chrome/Edge 258、Firefox 225，
> 与上版一致；本版是两处功能与体验更新，包体增加约 5 KB。

---

## 一、商店"更新说明"字段（可直接粘贴）

> 本版更新：
> 1. 「随机密码生成」整页重做：结果区直接给出熵值、强度分级、字符池大小、组合数量级与
>    离线爆破估算；长度支持滑块与输入框同步，字符集改为可点的卡片，特殊符号集合可自行
>    编辑并一键恢复默认，支持一次生成多条并逐条复制，右侧保留本次历史。
> 2. 密码生成器现在会记住上次的生成选项：数字/小写字母/大写字母/符号四个开关、排除易
>    混淆字符、每种所选字符至少出现一次、密码长度、生成数量，下次打开沿用；卡片头新增
>    「恢复默认」。生成的密码本身不进存储，历史仍只保留在当前页面。
> 3. 「JWT 解码器」打开即为空白输入，示例 Token 只在点「示例 Token」时载入；新增「粘贴」
>    与「清空」，清空会同时清掉 Token、密钥与解析结果，空页面点击也会给出反馈。
> 4. 两个页面接入 2026.11.1 引入的语义令牌层：焦点描边改用焦点色档位，浅色主题下的强调
>    文字与按钮文字改用可读档位。

## 二、English（AMO / 海外渠道可用）

> What's new in this release:
> 1. The password generator has been rebuilt: the result panel now shows entropy, a
>    strength rating, charset size, combination counts and an offline brute-force estimate.
>    Length works with a slider and a number field, charsets are clickable cards, the special
>    character set is editable with a one-click reset, you can generate several passwords at
>    once and copy each one, and a per-session history is kept on the right.
> 2. The generator now remembers your last options: the four charset switches, exclude
>    ambiguous characters, require at least one character per selected type, length and count.
>    A "reset to defaults" action sits in the panel header. Generated passwords are never
>    stored, and the history still lives only in the current page.
> 3. The JWT decoder now starts empty, and the sample token is loaded only when you press the
>    sample button. New paste and clear actions were added; clear also wipes the key and the
>    parsed result, and clicking clear on an empty page still gives feedback.
> 4. Both pages now use the semantic token layer introduced in 2026.11.1: focus rings use the
>    focus tokens, and accent text and button labels use the readable token steps in light mode.

## 三、本版详情（按模块）

### 重做：随机密码生成（`apps/password/`）

旧版只有四个勾选框、长度、数量和一段结果文本，看不出密码强度，也没有批量与历史。新版把
生成过程拆成可以逐项检查的面板：

| 区域 | 内容 |
| --- | --- |
| 结果卡片 | 密码本体、显示/隐藏、换一个、复制；熵值 bit、字符池大小、离线爆破估算、强度进度条 |
| 生成选项 | 长度 4–128（滑块 + 数字框）、四个字符集卡片、特殊符号集合编辑与恢复默认、两个开关、生成数量 1–20 |
| 强度评估 | 字符池、组合数量级、按每秒 100 亿次离线猜测估算的耗时、强度分级 |
| 本次历史 | 最近 8 条，逐条复制，可清空，只存在当前页面 |
| 批量结果 | 数量大于 1 时列出全部结果，逐条复制，隐藏状态下按长度打码 |

强度分级按熵值分档：< 28 bit 很弱、28–40 偏弱、40–60 一般、60–80 强、80–100 很强、
≥ 100 极强。

### 新增：记住上次的生成选项

- 存储位置：`localStorage['password:options']`，一个 JSON 对象；特殊符号集合沿用
  既有的 `password:special-chars`，旧数据继续有效。
- 记住的字段：`number`、`lowerLetter`、`upperLetter`、`specialChar`、`excludeAmbiguous`、
  `requireEach`、`length`、`count`。
- 写入时机：改动后 200ms 防抖落盘；`pagehide` 与 `beforeDestroy` 各补一次，改完立刻关页
  也不会丢。
- 校验规则：布尔项必须是布尔，`length` 落在 4–128、`count` 落在 1–20，半截输入、越界值、
  损坏的 JSON 全部回落默认值，同批合法字段照常生效。
- 不沿用坏状态：四个字符集全关时字符池为空，这种状态不恢复，打开时回落默认勾选。
- 全部回到默认时直接删掉这个 key，存储不留冗余。
- 不落盘：生成出来的密码明文、显示/隐藏状态、本次历史。
- 卡片头新增「恢复默认」，一次还原全部选项与特殊符号集合。

### 修复：JWT 解码器默认空输入，补齐粘贴与清空（`apps/jwt/`）

- `init()` 不再把示例 Token 填进输入框，示例只在点「示例 Token」时载入（已有内容时仍会先确认）。
- 顶部新增「粘贴」「清空」，与「示例 Token」并排；「清空」是真实 `<button>` 并接上点击逻辑，
  清空 Token、密钥、错误提示、校验状态与结果卡片，焦点回到输入框。
- 「粘贴」优先调用 `navigator.clipboard.readText()`；扩展未声明 `clipboardRead` 时浏览器会直接
  拒绝，此时聚焦输入框并在面板副标题提示「请按 ⌘V / Ctrl+V 粘贴」，不静默失败。
- 提示复用 `.jwt-pane-sub` 作临时提示位（2.6s 后恢复原文），新增 `[data-hint="1"]` 强调色，
  不新增 DOM 节点。
- 新增 `.jwt-quiet-button` 样式：无边框、muted 文字、hover 变强调文字色、active 下沉 1px；
  顶部动作区允许换行，窄屏不挤爆。

### 适配：语义令牌层（2026.11.1 引入）

两个页面此前没有加载 `static/css/jh-tokens.css`，本版补齐（跟随 2026.11.1 的全仓整改）：

- 焦点描边从 `--jh-primary` 改为 `--jh-border-focus` + `--jh-ring`，与 `test/color-contrast.test.js`
  的门禁一致（强调色是填充档，压在浅色页面上只有 1.07:1）；
- 浅色主题下的强调文字（强度数字、区块链接、hover 文字）改用 `--jh-accent-text`；
- 主按钮文字改用 `--jh-text-on-accent`，删掉只针对深色写死的 `#08110d`。

### 测试

- 新增 `test/password-options-memory.test.js`：12 项，用真实 `index.js` 的 Vue 配置跑，
  覆盖默认值、防抖落盘、恢复后首次生成、脏数据回落、四字符集全关、全默认删 key、恢复默认、
  `pagehide` 与 `beforeDestroy` 补写、明文不落盘。
- `test/jwt-tool.test.js` 增加 3 项：默认不预填示例、粘贴/清空已接线、清空同时清密钥。

## 四、发布前状态

- 测试：`npm test` → **361 项通过（42 个文件）**，含 `test/color-contrast.test.js` 的 16 项对比度门禁。
- 构建：`npx gulp`、`npx gulp edge`、`npx gulp firefox` 均通过。
- 包内容校验：三端 `manifest.json` 位于压缩包根目录且版本一致（`2026.12.8`）；
  文件数 Chrome/Edge 258、Firefox 225；包内无 `.DS_Store`/`.map`/`node_modules`。
- 产物冒烟（直接跑 `output-chrome/apps`，静态服务 + 浏览器）：密码生成器选项恢复为默认勾选、
  长度 20、结果正常生成、卡片头「恢复默认」存在、`jh-tokens.css` 已加载；JWT 输入框为空、
  粘贴/清空按钮存在、无脚本错误。
- 目视核对：密码生成器在经典主题浅色/深色、靛蓝主题深色下渲染正常；浅色下强调数字与主按钮
  文字改为深色档位后可读；JWT 浅色下顶部三个动作与输入区正常。
- 已知缺口：粘贴按钮依赖 Clipboard API，扩展当前未声明 `clipboardRead`，实际点击走的是
  「提示快捷键 + 聚焦输入框」分支；本地扩展环境未做一次真机点击验证，商店包上传后建议目视一次。

---

## 五、复现本次打包

```bash
npx vitest run
npx gulp && npx gulp edge && npx gulp firefox
unzip -p output-chrome/xfehelper.zip manifest.json | grep version
```
