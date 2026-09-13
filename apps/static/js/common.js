/**
 * JsHelper 公共常量
 *
 * 集中定义运行时消息类型与工具 slug，后台、弹窗、工具页共用，
 * 避免散落的字符串字面量造成协议漂移。
 */
export let MSG_TYPE = {

    // JSON 格式化工具
    JSON_FORMAT: 'json-format',

    // 本地动态工具加载器
    DYNAMIC_TOOL: 'dynamic',

    // 在新标签页打开工具页面
    OPEN_DYNAMIC_TOOL: 'open-dynamic-tool',
    OPEN_PAGE: 'open-page',

    // 工具安装 / 卸载后同步弹窗与右键菜单
    DYNAMIC_TOOL_INSTALL_OR_OFFLOAD: 'dynamic-tool-install-or-offload',

    // 工具页与后台之间的通用请求通道
    DYNAMIC_ANY_THING: 'jh-dynamic-any-thing',

    // 捕获当前标签页可视区域
    CAPTURE_VISIBLE_PAGE: 'capture-visible-page'
};

export default MSG_TYPE;
