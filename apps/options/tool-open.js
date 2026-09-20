/**
 * 工具列表「点击标题打开工具」的纯逻辑。
 *
 * 真正的打开动作交给后台（MSG_TYPE.OPEN_DYNAMIC_TOOL），和 popup、
 * 右键菜单共用同一条链路：后台按 FORBID_OPEN_IN_NEW_TAB 决定复用还是新开
 * 标签页、记录使用记录、noPage 工具注入当前网页。
 * 这里只判断"这个工具能不能打开"，以及拼出请求参数，方便单测。
 */

// 已安装（含系统预装）的工具才有可打开的页面
export const isToolOpenable = tool => !!tool && (tool.installed === true || tool.systemInstalled === true);

// 截图 / 取色 / 栅格标尺 / 性能这类工具没有独立页面，直接在网页上运行
export const isInPageTool = tool => !!tool && tool.noPage === true;

/**
 * @returns {null|{type: string, page: string, noPage: boolean, query?: string}}
 */
export const buildToolOpenRequest = (tool, messageType) => {
    if (!isToolOpenable(tool) || !tool.key || isInPageTool(tool)) {
        return null;
    }

    const request = {
        type: messageType,
        page: tool.key,
        noPage: false
    };

    // 工具市场安装的动态工具没有独立页面，统一走 dynamic 页面
    if (tool._devTool) {
        request.page = 'dynamic';
        request.query = `tool=${tool.key}`;
    }

    return request;
};
