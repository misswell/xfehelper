# XFeHelper 2026.12.8.1 更新说明（热修）

对应构建产物（本次打包，版本号已升到 `2026.12.8.1`）：

| 目标 | 包 | 大小 | 相对 2026.12.8 |
| --- | --- | --- | --- |
| Chrome | `output-chrome/xfehelper.zip` | 1,013,843 字节（约 990 KB） | +1,007 字节 |
| Edge | `output-edge/xfehelper.zip` | 1,013,810 字节（约 990 KB） | +1,007 字节 |
| Firefox | `output-firefox/xfehelper.xpi` | 930,693 字节（约 909 KB） | +1,008 字节 |

> 版本号 `2026.12.8.1`（`package.json` 与 `apps/manifest.json` 一致，三端包根目录的
> `manifest.json` 已逐一核对）。文件数 Chrome/Edge 259、Firefox 226，各比上版 +1，
> 即新增的 `static/js/pinyin-index.js`。

---

## 一、本版修的是什么

2026.12.8 打包时，本仓库 `origin/main` 的最新提交是 `2026.11.1`，而已安装包是
`2026.11.2`。`2026.11.2` 的源码不在这份仓库里（远端既没有对应提交，也没有 `v2026.11.2`
标签），于是 12.8 以 11.1 为基线重建，popup 随之退回 11.1 的形态：

- **Lite 模式下没有搜索框**（11.1 的模板写的是 `v-if="uiMode !== 'lite'"`），而默认就是 Lite；
- **搜索不支持拼音与首字母**，只能匹配工具名与英文别名。

本版把这两件事补回来，并让工具库（options 控制台）用同一套索引：

1. popup 搜索框在 Lite 与 Omni 下都显示，Lite 下用紧凑尺寸（34px 高、6px 边距、12px 字号），
   不额外挤压列表；`/` 快捷键在两种模式下都能聚焦搜索框，`Esc` 先清空再关闭。
2. 新增 `apps/static/js/pinyin-index.js`：把中文工具名转成「全拼（带空格）+ 全拼（连写）+
   首字母」三段检索串，popup 与工具库共用。`sjc`、`shijianchuo`、`shi jian` 都能命中
   「时间(戳)转换」，`meihua` 命中「Json美化工具 / 代码美化工具」，`mima` 命中「随机密码生成」。
3. popup 搜索占位改为「搜索工具、拼音或首字母」，与能力一致。
4. 工具库搜索同样接入拼音索引，`sjc`、`meihua` 在 34 个工具里直接过滤。

## 二、English

> Hotfix for 2026.12.8. The repository's `origin/main` was still at 2026.11.1 while the
> previously installed build was 2026.11.2, whose source is not in this repository. Building
> 2026.12.8 from the 11.1 baseline brought back the older popup: no search box in Lite mode
> (the default) and no pinyin or initials matching.
>
> This build restores both: the popup search box is shown in Lite and Omni, sized down to
> 34px in Lite so the list keeps its space; the `/` shortcut focuses it in both modes. A new
> shared `pinyin-index.js` maps each Chinese tool name to full pinyin, joined pinyin and
> initials, so `sjc`, `shijianchuo` or `shi jian` all find the timestamp tools, `meihua` finds
> the beautify tools, and `mima` finds the password generator. The tool library (options
> console) uses the same index.

## 三、验证

- 测试：`npm test` → **365 项通过（43 个文件）**，新增 `test/popup-search-pinyin.test.js`
  4 项（拼音索引三形态、popup Lite 搜索框、工具库共用、34 个工具名的汉字全覆盖）。
  `test/json-format-settings.test.js` 里原来钉住「Lite 隐藏搜索框」的断言已改为钉住新行为。
- 构建：`npx gulp`、`npx gulp edge`、`npx gulp firefox` 均通过；三端 manifest 版本一致。
- 产物冒烟（`output-chrome/apps` + chrome API 桩，内存型 storage 让工具正常装载）：
  - popup Lite：搜索框存在，34 条工具；`sjc` → 时间(戳)转换、时间戳计算器；`meihua` → 2 条；
    `mima` → 随机密码生成；`/` 聚焦 `.jh-search-input`；切到 Omni 后搜索框仍在，分组恢复。
  - 工具库：搜索框存在，34 条工具；`sjc` → 2 条时间类；`meihua` → 2 条美化类。
- 截图：popup Lite 带搜索框与过滤结果（`/tmp/popup-lite-search.png`）。

## 四、待办

`2026.11.2` 的其他改动仍未回到这份仓库。若那份源码在另一台机器上，需要先把它推到
`origin`（或合并进 `main`），否则下一次发版会再次以 11.1 为基线，把它们覆盖掉。
