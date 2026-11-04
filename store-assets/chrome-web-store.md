# XFeHelper Chrome Web Store 发布资料

这份资料对应当前构建包 `output-chrome/xfehelper.zip`。在 Chrome Web Store 开发者信息中心创建或编辑商品后，切换到“隐私权规范”标签页，逐项粘贴下面的说明，最后点击“保存草稿”。

## 商品信息

- 名称：`XFeHelper`
- 语言：`简体中文`
- 类别：`开发者工具`
- 图标：[../apps/static/img/fe-128.png](../apps/static/img/fe-128.png)
- 截图：
  - [screenshots/xfehelper-console-omni.png](screenshots/xfehelper-console-omni.png)
  - [screenshots/xfehelper-json-format.png](screenshots/xfehelper-json-format.png)

详细说明（简体中文，商品主语言）：

> XFeHelper 是一款面向前端开发者的浏览器工具箱。所有功能随扩展内置并在本地运行，安装后离线即可使用，帮你把日常开发里反复出现的琐事一次解决。
>
> 主要功能：
> • 数据格式化：JSON 查看、编辑、排序与对比
> • 编码与解码：Base64、URL、Unicode 及常见哈希
> • 生成与转换：二维码、UUID、时间戳、Excel 转 JSON、Mock 数据
> • 代码助手：HTML/CSS/JS/SQL 美化与压缩、正则表达式测试
> • 解析工具：JWT 解码、图表制作、图片转 Base64
> • 网页与页面：取色器、油猴脚本、页面调试、便签
>
> 特点：
> • 全部功能默认启用，开箱即用
> • 输入内容只在浏览器本地处理，不上传任何数据
> • 支持导入或编写自定义工具，按自己的习惯扩展

简短说明（简体中文，132 字符以内）：

> 面向前端开发者的本地工具箱：JSON 处理、编码解码、代码美化、页面调试等 30 余款离线工具，开箱即用。

详细说明（English，如商店添加了英文语言）：

> XFeHelper is a browser toolbox for front-end developers. Every feature ships with the extension and runs locally, so you can use it offline and keep your data in your own browser.
>
> Highlights:
> • JSON: view, edit, sort and diff
> • Encode and decode: Base64, URL, Unicode and common hashes
> • Generate and convert: QR code, UUID, timestamp, Excel to JSON, mock data
> • Code: beautify or minify HTML/CSS/JS/SQL, test regular expressions
> • Inspect: JWT decoder, chart maker, image to Base64
> • Pages: color picker, user scripts, sticky notes
>
> All features are enabled out of the box, and you can import or write your own tools to extend it.

简短说明（English，132 字符以内）：

> A local toolbox for front-end developers: JSON, encoding, code and page utilities — 30+ offline features, ready out of the box.

单一用途说明：

> XFeHelper 的单一用途是帮助开发者和测试人员在浏览器中完成日常开发辅助任务：查看与转换数据格式、处理代码、调试页面。所有内置功能都围绕这一用途设计，不用于广告、跟踪或收集用户浏览数据。

### 2026-09-16 被拒原因与本次修改（Yellow Argon：产品说明关键词过多）

上一次草稿的说明形如“>5 tools = JSON formatting, …, JSON formatting and comparison, …”，同一批关键词被罗列两遍，被判定为关键词堆砌。本次已整体重写，注意：

- 不要再用“>N tools = 关键词1, 关键词2, …”这类逗号罗列格式。
- 每个功能词在整段说明里只出现一次，中英文两个语言版本各自独立，不叠加。
- 说明保持自然语句加少量分组列表，不出现与产品无关的热词（如 best、top、热门等）。

## 权限说明

远程代码理由：

> 扩展不从第三方网页远程加载内置功能代码。为支持用户主动导入或创建的自定义开发工具、油猴脚本和开发者工具补丁，扩展会在用户明确触发后读取用户提供的脚本，并在隔离沙盒或目标页面上下文中执行。这些脚本由用户选择或配置，不用于广告、跟踪或隐藏下载。

主机权限理由：

> 网页工具、网页油猴以及 JSON 格式化、截图等功能需要在用户当前打开的 http、https 或 file 页面读取选中内容、访问 DOM、注入工具脚本和样式；权限仅用于用户主动使用相应功能。

`activeTab` 权限理由：

> 用户点击扩展按钮、工具或右键菜单后，临时访问当前标签页，用于读取选中内容、注入用户选择的工具、执行页面格式化或截图等操作。

`alarms` 权限理由：

> 用于每天触发一次后台更新检查，检查内置工具和扩展版本相关信息，并在需要时通知用户；不用于广告或用户行为跟踪。

`clipboardRead` 权限理由：

> 仅用于 JWT 解码器中的「粘贴」按钮：用户点击后读取一次当前剪贴板文本，填入 Token 输入框以便本地解析。扩展不会在后台或页面加载时静默读取剪贴板，不监听剪贴板变化，不保存、不上传剪贴板内容，也不将其用于广告、跟踪或其他用途。

`contextMenus` 权限理由：

> 提供右键菜单入口，让用户对当前页面或选中文本直接调用 JSON 格式化、编解码、页面工具等功能。

`downloads` 权限理由：

> 用于用户点击导出或下载时保存 JSON、图片、截图、代码或其他工具结果；仅在用户发起下载时调用。

`notifications` 权限理由：

> 用于显示用户发起的下载、更新检查、导入、工具安装和操作结果提示，不推送广告。

`scripting` 权限理由：

> 用于在用户主动调用工具、右键菜单或网页油猴功能时，将扩展内置的工具脚本和样式注入当前页面或执行页面操作。

`storage` 权限理由：

> 用于保存用户的工具设置、主题、收藏、已安装自定义工具、便签和工作状态，使其在扩展页面和浏览器重启后保持。

`tabs` 权限理由：

> 用于识别用户当前活动标签页、打开工具页面、读取页面地址或标题，并将用户发起的工具操作应用到正确标签页；不用于后台监控浏览历史。

`unlimitedStorage` 权限理由：

> 自定义工具、便签、日志和用户保存的配置可能超过普通扩展存储额度，因此需要更大的本地存储空间；数据只保存在用户浏览器本地。

`webNavigation` 权限理由：

> 网页油猴功能需要在页面提交、加载和历史状态变化等导航节点触发用户已配置的脚本；仅处理用户启用的脚本，不记录或上传浏览历史。

## 隐私权规范页

按当前实现填写：

- 用户数据：不出售、不转移给第三方、不用于广告、不用于信用评估或贷款资格判断。
- 数据收集：扩展不收集或上传用户输入、网页内容、浏览历史、身份信息、财务信息或健康信息；工具输入和设置只在本地浏览器处理或保存。
- 剪贴板：仅在用户点击 JWT 解码器的「粘贴」按钮时读取一次当前剪贴板文本，填入输入框供本地解析；不静默读取、不保存、不上传。
- 隐私权政策网址：`https://jshelper.com/privacy-policy.html`
- 勾选“确认数据使用情况符合开发者计划政策”。

## 发布前检查

1. 上传 `output-chrome/xfehelper.zip`，不要上传源码目录。
2. 确认商品图标使用 128×128 的 `apps/static/img/fe-128.png`。
3. 上传至少一张 1280×800 截图；当前资料已准备两张。
4. 选择简体中文和“开发者工具”。
5. 填完隐私权规范页后点击“保存草稿”，再重新运行发布检查。
