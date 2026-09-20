/**
 * XFeHelper 右键菜单管理
 * @type {{manage}}
 */

import Awesome from './awesome.js';
import toolMap from './tools.js';
import Settings from '../options/settings.js';

const ROOT_MENU_CONTEXTS = ['page', 'selection', 'editable', 'link', 'image'];
const ROOT_DOCUMENT_PATTERNS = ['http://*/*', 'https://*/*', 'file://*/*'];
const MENU_GROUP_THRESHOLD = 8;
const TOOL_MENU_GROUPS = [
    {
        id: 'text-code',
        title: '文本与代码',
        tools: ['json-format', 'json-diff', 'code-beautify', 'code-compress', 'regexp', 'html2markdown', 'string-stat']
    },
    {
        id: 'encode-convert',
        title: '编解码转换',
        tools: ['en-decode', 'timestamp', 'datetime-calc', 'trans-radix', 'trans-color', 'byte-unit', 'uuid-gen', 'totp-auth', 'jwt']
    },
    {
        id: 'page-debug',
        title: '页面与调试',
        tools: ['screenshot', 'color-picker', 'grid-ruler', 'page-timing', 'postman', 'websocket', 'page-monkey']
    },
    {
        id: 'image-qr',
        title: '二维码与图像',
        tools: ['qr-code', 'image-base64', 'svg-converter', 'chart-maker', 'poster-maker']
    },
    {
        id: 'efficiency-generate',
        title: '效率与生成',
        tools: ['sticky-notes', 'mock-data', 'password', 'crontab', 'loan-rate', 'excel2json']
    }
];

export default (function () {

    let menuState = {
        contextMenuId:"jhm_main",
        menuClickHandlers: {}
    };

    // 右键菜单的系统级配置项
    let defaultMenuOptions = {
        'setting': {
            icon: 'SET',
            text: 'XFeHelper 设置',
            onClick: function (info, tab) {
                chrome.runtime.openOptionsPage();
            }
        }
    };

    // 初始化菜单配置
    let _initMenuOptions = (() => {

        Object.keys(toolMap).forEach(tool => {
            // context-menu
            switch (tool) {
                case 'json-format':
                    toolMap[tool].menuConfig[0].onClick = function (info, tab) {
                        chrome.scripting.executeScript({
                            target: {tabId:tab.id,allFrames:false},
                            args: [info.selectionText || ''],
                            func: (text) => text
                        }, resp => {
                            if (chrome.runtime.lastError || !resp || !resp[0]) return;
                            globalThis.JsHelperBg.DynamicToolRunner({
                                tool, withContent: resp[0].result
                            });
                        });
                    };
                    break;

                case 'code-beautify':
                case 'en-decode':
                case 'datetime-calc':
                case 'string-stat':
                    toolMap[tool].menuConfig[0].onClick = function (info, tab) {
                        chrome.scripting.executeScript({
                            target: {tabId:tab.id,allFrames:false},
                            args: [info.linkUrl || info.srcUrl || info.selectionText || info.pageUrl || ''],
                            func: (text) => text
                        }, resp => {
                            if (chrome.runtime.lastError || !resp || !resp[0]) return;
                            globalThis.JsHelperBg.DynamicToolRunner({
                                tool, withContent: resp[0].result
                            });
                        });
                    };
                    break;

                case 'qr-code':
                    toolMap[tool].menuConfig[0].onClick = function (info, tab) {
                        chrome.scripting.executeScript({
                            target: {tabId:tab.id,allFrames:false},
                            args: [info.linkUrl || info.srcUrl || info.selectionText || info.pageUrl || tab.url || ''],
                            func: (text) => text
                        }, resp => {
                            if (chrome.runtime.lastError || !resp || !resp[0]) return;
                            globalThis.JsHelperBg.DynamicToolRunner({
                                tool, withContent: resp[0].result
                            });
                        });
                    };
                    toolMap[tool].menuConfig[1].onClick = function (info, tab) {
                        // 先确保 qr-code 的 content-script.js 已注入到当前页面（ISOLATED world，
                        // 因为它需要 chrome.runtime.sendMessage 上报解码结果），再触发解码逻辑，
                        // 避免 SW 重启或新标签页里 window.qrcodeContentScript 未就绪。
                        chrome.scripting.executeScript({
                            target: {tabId: tab.id, allFrames: false},
                            files: ['qr-code/content-script.js'],
                            injectImmediately: true
                        }).then(() => {
                            chrome.scripting.executeScript({
                                target: {tabId: tab.id, allFrames: false},
                                args: [info.srcUrl || ''],
                                func: (text) => {
                                    try {
                                        if (typeof window.qrcodeContentScript === 'function') {
                                            let qrcode = window.qrcodeContentScript();
                                            if (typeof qrcode.decode === 'function') {
                                                qrcode.decode(text);
                                                return 1;
                                            }
                                        }
                                        return 0;
                                    } catch (e) {
                                        return 0;
                                    }
                                }
                            }).catch(() => {});
                        }).catch(() => {});
                    };
                    break;

                default:
                    toolMap[tool].menuConfig[0].onClick = function (info, tab) {
                        let runnerConfig = {
                            tool, withContent: tool === 'image-base64' ? info.srcUrl : ''
                        };
                        if (toolMap[tool].noPage) {
                            runnerConfig.noPage = true;
                        }
                        globalThis.JsHelperBg.DynamicToolRunner(runnerConfig);
                    };
                    break;
            }
        });
    })();

    // MV3: 单一全局监听器，通过 handler map 分发点击事件（避免 SW 重启后监听器丢失）
    chrome.contextMenus.onClicked.addListener((info, tab) => {
        let handler = menuState.menuClickHandlers[info.menuItemId];
        if (handler) {
            handler(info, tab);
        }
    });

    /**
     * 创建一个menu 菜单
     * @param toolName
     * @param menuList
     * @param parentId
     * @returns {boolean}
     * @private
     */
    let _createItem = (toolName, menuList, parentId) => {
        menuList && menuList.forEach && menuList.forEach(menu => {

            let menuItemId = 'jhm_c' + escape(menu.text).replace(/\W/g,'') + Date.now() + Math.floor(Math.random() * 1000);

            chrome.contextMenus.create({
                id: menuItemId,
                title: menu.text,
                contexts: menu.contexts || ['all'],
                parentId: parentId || menuState.contextMenuId
            }, () => {
                if (chrome.runtime.lastError) return;
                menuState.menuClickHandlers[menuItemId] = menu.onClick || (() => {
                    globalThis.JsHelperBg.DynamicToolRunner({ tool: toolName });
                });
            });
        });
    };

    let _ensureToolMenuConfig = (tool, toolInfo) => {
        if(!toolInfo.menuConfig) {
            toolInfo.menuConfig = [{
                icon: toolInfo.icon,
                text: toolInfo.name,
                onClick: (info, tab) => {
                    globalThis.JsHelperBg.DynamicToolRunner({
                        page: 'dynamic',
                        noPage: !!toolInfo.noPage,
                        query: `tool=${tool}`
                    });
                    if (toolInfo.noPage && typeof self !== 'undefined' && typeof self.close === 'function') {
                        setTimeout(() => self.close(), 200);
                    }
                }
            }];
        }
        return toolInfo.menuConfig;
    };

    let _createGroup = (groupId, title) => {
        chrome.contextMenus.create({
            id: groupId,
            title: title,
            contexts: ROOT_MENU_CONTEXTS,
            parentId: menuState.contextMenuId
        }, () => { chrome.runtime.lastError; });
    };

    /**
     * 绘制一条分割线
     * @param parentId
     * @private
     */
    let _createSeparator = function (parentId) {
        chrome.contextMenus.create({
            id: 'jhm_s' + Math.ceil(Math.random()*10e9),
            type: 'separator',
            parentId: parentId || menuState.contextMenuId
        }, () => { chrome.runtime.lastError; });
    };

    /**
     * 创建扩展专属的右键菜单（debounce 防并发）
     */
    let _initMenusTimer = null;
    let _initMenus = function () {
        clearTimeout(_initMenusTimer);
        _initMenusTimer = setTimeout(_doInitMenus, 80);
    };

    let _doInitMenus = function () {
        menuState.menuClickHandlers = {};
        _removeContextMenu(() => {
            chrome.contextMenus.create({
                id: menuState.contextMenuId,
                title: "XFeHelper",
                contexts: ROOT_MENU_CONTEXTS,
                documentUrlPatterns: ROOT_DOCUMENT_PATTERNS
            }, () => {
                if (chrome.runtime.lastError) return;
                _buildChildMenus();
            });
        });
    };

    let _buildChildMenus = function () {
        let sysMenu = ['setting'];
        let arrPromises = [Awesome.getInstalledTools()].concat(sysMenu.map(menu => Awesome.menuMgr(menu, 'get')));

        Promise.all(arrPromises).then(values => {
            let tools = values[0] || {};
            let createdToolItems = _buildToolMenus(tools);
            _buildSystemMenus(values.slice(1), createdToolItems > 0);
        });
    };

    let _buildToolMenus = function (tools) {
        let allMenus = Object.keys(tools).filter(tool => tools[tool].installed && tools[tool].menu);
        allMenus.forEach(tool => _ensureToolMenuConfig(tool, tools[tool]));

        if (_getMenuItemCount(tools, allMenus) > MENU_GROUP_THRESHOLD) {
            return _buildGroupedToolMenus(tools, allMenus);
        }

        // 动态安装的工具（_devTool）单独排在最后，与内置工具用分隔线隔开
        let isDynamicTool = tool => Object.prototype.hasOwnProperty.call(tools[tool], '_devTool');
        let onlineTools = allMenus.filter(tool => !isDynamicTool(tool));
        let devTools = allMenus.filter(isDynamicTool);
        let itemCount = 0;

        onlineTools.forEach(tool => {
            itemCount += tools[tool].menuConfig.length;
            _createItem(tool, tools[tool].menuConfig);
        });

        devTools.length && onlineTools.length && _createSeparator();
        devTools.forEach(tool => {
            itemCount += tools[tool].menuConfig.length;
            _createItem(tool, tools[tool].menuConfig);
        });

        return itemCount;
    };

    let _getMenuItemCount = function (tools, toolNames) {
        return toolNames.reduce((count, tool) => count + (tools[tool].menuConfig ? tools[tool].menuConfig.length : 0), 0);
    };

    let _buildGroupedToolMenus = function (tools, allMenus) {
        let groupedTools = new Set();
        let itemCount = 0;

        TOOL_MENU_GROUPS.forEach(group => {
            let groupTools = group.tools.filter(tool => allMenus.includes(tool));
            if (!groupTools.length) return;

            let groupId = `jhm_g_${group.id}`;
            _createGroup(groupId, group.title);
            groupTools.forEach(tool => {
                groupedTools.add(tool);
                itemCount += tools[tool].menuConfig.length;
                _createItem(tool, tools[tool].menuConfig, groupId);
            });
        });

        let otherTools = allMenus.filter(tool => !groupedTools.has(tool));
        if (otherTools.length) {
            let groupId = 'jhm_g_other';
            _createGroup(groupId, '其他工具');
            otherTools.forEach(tool => {
                itemCount += tools[tool].menuConfig.length;
                _createItem(tool, tools[tool].menuConfig, groupId);
            });
        }

        return itemCount;
    };

    let _buildSystemMenus = function (values, hasToolItems) {
        let sysMenuItems = [];
        String(values[0]) !== '0' && sysMenuItems.push(defaultMenuOptions['setting']);

        if (sysMenuItems.length) {
            hasToolItems && _createSeparator();
            sysMenuItems.forEach(menu => _createItem(menu.text, [menu]));
        }
    };

    /**
     * 移除扩展专属的右键菜单
     */
    let _removeContextMenu = function (callback) {
        chrome.contextMenus.removeAll(callback);
    };

    /**
     * 创建或移除扩展专属的右键菜单
     */
    let _createOrRemoveContextMenu = function () {
        Settings.getOptions((opts) => {
            if (String(opts['OPT_ITEM_CONTEXTMENUS']) !== 'false') {
                _initMenus();
            } else {
                _removeContextMenu();
            }
        });
    };

    return {
        rebuild: _createOrRemoveContextMenu
    };
})();
