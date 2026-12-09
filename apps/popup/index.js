/**
 * XFeHelper Popup Menu
 */

import Awesome from '../background/awesome.js'
import MSG_TYPE from '../static/js/common.js';
import { matchPinyin } from '../static/js/jh-pinyin.js';
import { moveToolInOrder } from '../static/js/jh-tool-order.js';
import { buildPinyinIndex } from '../static/js/pinyin-index.js';

const POPUP_RECENT_TOOLS = 'popup_recent_tools';
const USER_USAGE_DATA_KEY = 'JH_USER_USAGE_DATA';
const JH_UI_MODE = 'JH_UI_MODE';
const JH_POPUP_UI_MODE = 'JH_POPUP_UI_MODE';
const MAC_OPTION_DIGITS = {
    '¡': 1,
    '™': 2,
    '£': 3,
    '¢': 4,
    '∞': 5,
    '§': 6,
    '¶': 7,
    '•': 8,
    'ª': 9
};

const TOOL_BADGES = {
    'json-format': '{}',
    'json-diff': 'DI',
    'qr-code': 'QR',
    'image-base64': '64',
    'en-decode': 'EN',
    'code-beautify': 'JS',
    'code-compress': 'ZIP',
    'timestamp': 'TS',
    'password': 'PW',
    'totp-auth': '2FA',
    'jwt': 'JWT',
    'uuid-gen': 'ID',
    'sticky-notes': 'NT',
    'html2markdown': 'MD',
    'postman': 'API',
    'websocket': 'WS',
    'regexp': 'RE',
    'trans-radix': '36',
    'trans-color': 'RGB',
    'crontab': 'CR',
    'loan-rate': '%',
    'page-monkey': 'PM',
    'screenshot': 'SC',
    'mock-data': 'MO',
    'color-picker': 'CP',
    'grid-ruler': 'PX',
    'page-timing': 'WPO',
    'excel2json': 'XLS',
    'chart-maker': 'CH',
    'svg-converter': 'SVG',
    'poster-maker': 'PS',
    'datetime-calc': 'DT',
    'string-stat': 'LEN'
};

const TOOL_ALIASES = {
    'json-format': 'json formatter format pretty parse',
    'json-diff': 'json diff compare text 文本 比对 对比 diffcheck markdown log',
    'qr-code': 'qrcode qr decode encode',
    'image-base64': 'image base64',
    'en-decode': 'encode decode url unicode md5 gzip hex base64',
    'code-beautify': 'beautify format js css html sql xml',
    'code-compress': 'minify compress js css html',
    'timestamp': 'time date datetime unix',
    'password': 'password random',
    'totp-auth': '2fa totp otp authenticator authentication mfa code 动态口令 验证码 认证器',
    'jwt': 'jwt json web token bearer decode 解码 令牌 解析 鉴权 token解析',
    'uuid-gen': 'uuid nanoid snowflake id',
    'html2markdown': 'markdown md html',
    'postman': 'api request http',
    'websocket': 'ws socket',
    'regexp': 'regex regexp regular expression',
    'trans-radix': 'binary hex radix base conversion',
    'trans-color': 'color hex rgb',
    'crontab': 'cron schedule',
    'loan-rate': 'loan rate interest',
    'page-monkey': 'userscript hack script',
    'screenshot': 'screen capture shot',
    'mock-data': 'mock fake data',
    'color-picker': 'picker eyedropper color',
    'grid-ruler': 'ruler grid pixel',
    'page-timing': 'performance timing web vitals',
    'excel2json': 'excel csv json xls',
    'chart-maker': 'chart data visualization',
    'svg-converter': 'svg png jpg webp',
    'poster-maker': 'poster image design',
    'datetime-calc': 'datetime date time timezone',
    'string-stat': 'string length count 字符串 长度 字数 统计 字符数 字节 utf8 utf16 码点 字素 全角 半角 emoji word count'
};

function triggerScreenshot() {
    chrome.tabs.query({active: true, currentWindow: true}, tabs => {
        if (!tabs || !tabs.length || !tabs[0].id) return;

        const tabId = tabs[0].id;

        chrome.tabs.sendMessage(tabId, {
            type: 'jh-screenshot-start'
        }).then(() => {
            window.close();
        }).catch(() => {
            chrome.runtime.sendMessage({
                type: 'jh-dynamic-any-thing',
                thing: 'trigger-screenshot',
                tabId: tabId
            });
            window.close();
        });
    });
}

new Vue({
    el: '#pageContainer',
    data: {
        manifest: {},
        toolsById: {},
        favorites: [],
        recentUsed: [],
        activeToolKey: '',
        searchKey: '',
        isLoading: true,
        uiMode: 'lite',
        draggedToolKey: '',
        dropTargetKey: '',
        reorderHint: '',
        reorderHintOk: true,
        reorderHintTimer: 0
    },

    computed: {
        installedTools() {
            return Object.keys(this.toolsById)
                .filter(toolName => this.toolsById[toolName] && this.toolsById[toolName].installed)
                .map(toolName => this.toToolViewModel(toolName));
        },

        installedToolsCount() {
            return this.installedTools.length;
        },

        canReorderRows() {
            // 只有 Lite 的空搜索态是一列完整的已安装工具序列，拖动才和存储顺序一一对应。
            // Omni 把同一批工具切成最近使用/收藏/全部三组，搜索又是子集：
            // 在那种视图里拖动一处会挪动别处的位置，看着像在排序、其实排序错了东西，
            // 所以宁可不开放（和 options 的 canReorderTools 同一个立场）。
            return this.uiMode === 'lite'
                && !this.normalizedSearchKey
                && this.installedTools.length > 1;
        },

        normalizedSearchKey() {
            return this.normalizeText(this.searchKey);
        },

        filteredTools() {
            const keyword = this.normalizedSearchKey;
            if (!keyword) return this.installedTools;

            return this.installedTools.filter(tool => {
                // 原始子串覆盖中文、英文名与别名；拼音通道只补「记不住英文名、
                // 只记得工具叫什么」那种输入（油猴脚本 → youhou / yhjb）。
                return tool.searchText.indexOf(keyword) !== -1
                    || matchPinyin(keyword, tool.name);
            });
        },

        visibleGroups() {
            if (this.normalizedSearchKey) {
                return this.filterVisibleGroups([{
                    key: 'search',
                    title: '搜索结果',
                    countLabel: String(this.filteredTools.length),
                    tools: this.filteredTools
                }]);
            }

            if (this.uiMode === 'lite') {
                return this.filterVisibleGroups([{
                    key: 'lite',
                    title: '',
                    countLabel: '',
                    tools: this.installedTools
                }]);
            }

            const recentTools = this.toolsByKeys(this.recentUsed).slice(0, 4);
            const recentKeys = this.keyMap(recentTools);

            const favoriteTools = this.installedTools
                .filter(tool => tool.favorite && !recentKeys[tool.key])
                .slice(0, 5);
            const shownKeys = this.keyMap(recentTools.concat(favoriteTools));

            const allTools = this.installedTools.filter(tool => !shownKeys[tool.key]);

            return this.filterVisibleGroups([{
                key: 'recent',
                title: '最近使用',
                countLabel: recentTools.length ? String(recentTools.length) : '自动记录',
                tools: recentTools.length ? recentTools : this.installedTools.slice(0, 4)
            }, {
                key: 'favorite',
                title: '收藏',
                countLabel: String(favoriteTools.length),
                tools: favoriteTools
            }, {
                key: 'all',
                title: '全部工具',
                countLabel: String(allTools.length),
                tools: allTools
            }]);
        },

        flatVisibleTools() {
            return this.visibleGroups.reduce((tools, group) => {
                return tools.concat(group.tools || []);
            }, []);
        }
    },

    watch: {
        searchKey() {
            this.syncActiveTool();
        },

        toolsById() {
            this.syncActiveTool();
        },

        recentUsed() {
            this.syncActiveTool();
        },

        favorites() {
            this.syncActiveTool();
        }
    },

    created: function () {
        this.manifest = chrome.runtime.getManifest();

        this.loadTools();
    },

    mounted: function () {
        this.panelKeydownHandler = event => this.handlePanelKeydown(event);
        document.addEventListener('keydown', this.panelKeydownHandler, true);
        this.applyUiModeToDocument();

        this.$nextTick(() => {
            setTimeout(() => {
                if (typeof DarkModeMgr !== 'undefined' && DarkModeMgr.watchAutoDarkMode) {
                    DarkModeMgr.watchAutoDarkMode(enabled => {
                        document.documentElement.setAttribute('dark-mode', enabled ? 'on' : 'off');
                        document.documentElement.setAttribute('data-theme', enabled ? 'dark' : 'light');
                    }, {applyFilter: false});
                } else if (typeof DarkModeMgr !== 'undefined') {
                    DarkModeMgr.turnLightAuto();
                }

                if (this.$refs.searchInput) {
                    this.$refs.searchInput.focus();
                }

                this.deferNonCriticalStartup();
            }, 50);
        });
    },

    beforeDestroy: function () {
        if (this.panelKeydownHandler) {
            document.removeEventListener('keydown', this.panelKeydownHandler, true);
        }
        clearTimeout(this.reorderHintTimer);
    },

    methods: {
        deferTask(callback, timeout = 250) {
            const runner = () => {
                try {
                    callback();
                } catch (e) {}
            };
            if (window.requestIdleCallback) {
                window.requestIdleCallback(runner, {timeout});
                return;
            }
            setTimeout(runner, timeout);
        },

        deferNonCriticalStartup() {
            this.deferTask(() => this.notifyPopupOpened(), 120);
        },

        notifyPopupOpened() {
            try {
                const wakeup = chrome.runtime.sendMessage({ type: 'jh-popup-opened' });
                if (wakeup && typeof wakeup.catch === 'function') {
                    wakeup.catch(() => {});
                }
            } catch (e) {
            }
        },

        getLayoutClasses() {
            const classes = [];
            const installedCount = this.installedToolsCount;

            if (installedCount <= 1) {
                classes.push('very-few-tools');
            } else if (installedCount <= 3) {
                classes.push('few-tools');
            }
            if (this.normalizedSearchKey) {
                classes.push('is-searching');
            }
            classes.push(this.uiMode === 'omni' ? 'is-omni-mode' : 'is-lite-mode');

            return classes;
        },

        applyUiModeToDocument() {
            const isLiteMode = this.uiMode === 'lite';
            document.documentElement.classList.toggle('jh-popup-lite-mode', isLiteMode);
            document.body.classList.toggle('jh-popup-lite-mode', isLiteMode);
        },

        async loadTools() {
            try {
                const [tools, customOrder, meta] = await Promise.all([
                    Awesome.getInstalledTools(),
                    this.storageGet('tool_custom_order'),
                    this.storageGet(['favorites', POPUP_RECENT_TOOLS, USER_USAGE_DATA_KEY, JH_POPUP_UI_MODE, JH_UI_MODE])
                ]);
                const savedOrder = customOrder.tool_custom_order ? this.safeParseJson(customOrder.tool_custom_order, null) : null;

                if (savedOrder && Array.isArray(savedOrder)) {
                    const orderedTools = {};
                    const unorderedTools = Object.assign({}, tools);

                    savedOrder.forEach(toolKey => {
                        if (unorderedTools[toolKey]) {
                            orderedTools[toolKey] = unorderedTools[toolKey];
                            delete unorderedTools[toolKey];
                        }
                    });

                    Object.assign(orderedTools, unorderedTools);
                    this.toolsById = orderedTools;
                } else {
                    this.toolsById = tools;
                }

                this.applyPopupMeta(meta);
                this.isLoading = false;
                this.syncActiveTool();
            } catch (error) {
                console.error('加载工具列表失败:', error);
                this.toolsById = {};
                this.isLoading = false;
            }
        },

        async loadPopupMeta() {
            const meta = await this.storageGet(['favorites', POPUP_RECENT_TOOLS, USER_USAGE_DATA_KEY, JH_POPUP_UI_MODE, JH_UI_MODE]);
            this.applyPopupMeta(meta);
        },

        applyPopupMeta(meta) {
            meta = meta || {};
            const favorites = Array.isArray(meta.favorites) ? meta.favorites : [];
            const popupRecent = Array.isArray(meta[POPUP_RECENT_TOOLS]) ? meta[POPUP_RECENT_TOOLS] : [];
            const usageRecent = this.readRecentUsedTools(meta[USER_USAGE_DATA_KEY]);

            this.favorites = this.uniqueKeys(favorites);
            this.recentUsed = this.uniqueKeys(popupRecent.concat(usageRecent)).slice(0, 10);
            this.uiMode = String(meta[JH_POPUP_UI_MODE] || meta[JH_UI_MODE] || '').toLowerCase() === 'omni' ? 'omni' : 'lite';
            this.applyUiModeToDocument();
        },

        async setUiMode(mode) {
            const nextMode = mode === 'omni' ? 'omni' : 'lite';
            if (this.uiMode === nextMode) return;
            this.uiMode = nextMode;
            this.applyUiModeToDocument();
            await this.storageSet({
                [JH_POPUP_UI_MODE]: nextMode
            });
            this.syncActiveTool();
        },

        storageGet(keys) {
            return new Promise(resolve => {
                try {
                    const result = chrome.storage.local.get(keys, data => {
                        resolve(data || {});
                    });
                    if (result && typeof result.then === 'function') {
                        result.then(data => resolve(data || {})).catch(() => resolve({}));
                    }
                } catch (e) {
                    resolve({});
                }
            });
        },

        storageSet(items) {
            return new Promise(resolve => {
                try {
                    const result = chrome.storage.local.set(items, () => resolve());
                    if (result && typeof result.then === 'function') {
                        result.then(() => resolve()).catch(() => resolve());
                    }
                } catch (e) {
                    resolve();
                }
            });
        },

        safeParseJson(value, fallback) {
            try {
                return typeof value === 'string' ? JSON.parse(value) : value;
            } catch (e) {
                return fallback;
            }
        },

        readRecentUsedTools(rawUsageData) {
            const usageData = this.safeParseJson(rawUsageData, {});
            const dailyUsage = usageData && usageData.dailyUsage ? usageData.dailyUsage : {};
            const recentKeys = [];

            Object.keys(dailyUsage).sort().reverse().forEach(date => {
                const tools = dailyUsage[date] && dailyUsage[date].tools ? dailyUsage[date].tools : {};
                Object.keys(tools).forEach(toolKey => {
                    recentKeys.push(toolKey);
                });
            });

            return this.uniqueKeys(recentKeys);
        },

        uniqueKeys(keys) {
            const seen = {};
            return (keys || []).filter(key => {
                if (!key || seen[key]) return false;
                seen[key] = true;
                return true;
            });
        },

        keyMap(tools) {
            return (tools || []).reduce((map, tool) => {
                if (tool && tool.key) {
                    map[tool.key] = true;
                }
                return map;
            }, {});
        },

        filterVisibleGroups(groups) {
            return (groups || []).filter(group => group && group.tools && group.tools.length);
        },

        toolsByKeys(keys) {
            return this.uniqueKeys(keys).map(key => {
                const tool = this.toolsById[key];
                return tool && tool.installed ? this.toToolViewModel(key) : null;
            }).filter(Boolean);
        },

        toToolViewModel(toolName) {
            const tool = this.toolsById[toolName] || {};
            const menuConfig = Array.isArray(tool.menuConfig) ? tool.menuConfig : [];
            const menuText = menuConfig.map(item => item && item.text ? item.text : '').join(' ');
            const tips = this.cleanText(tool.tips || menuText || tool.name || toolName);

            return {
                key: toolName,
                name: tool.name || toolName,
                shortTips: this.shortenText(tips, 38),
                badge: TOOL_BADGES[toolName] || this.makeBadge(toolName, tool.name),
                favorite: this.favorites.indexOf(toolName) !== -1,
                searchText: this.normalizeText([
                    toolName,
                    tool.name,
                    tips,
                    menuText,
                    TOOL_ALIASES[toolName],
                    buildPinyinIndex(tool.name)
                ].join(' '))
            };
        },

        makeBadge(toolName, toolLabel) {
            const letters = String(toolName || toolLabel || 'JH')
                .split(/[-_\s]+/)
                .filter(Boolean)
                .map(part => part.charAt(0))
                .join('')
                .slice(0, 3)
                .toUpperCase();

            return letters || 'JH';
        },

        cleanText(text) {
            return String(text || '')
                .replace(/<[^>]+>/g, '')
                .replace(/\s+/g, ' ')
                .trim();
        },

        shortenText(text, maxLength) {
            const normalized = this.cleanText(text);
            if (normalized.length <= maxLength) return normalized;
            return normalized.slice(0, maxLength - 3) + '...';
        },

        normalizeText(text) {
            return String(text || '').trim().toLowerCase();
        },

        syncActiveTool() {
            this.$nextTick(() => {
                const tools = this.flatVisibleTools;
                if (!tools.length) {
                    this.activeToolKey = '';
                    return;
                }

                const stillVisible = tools.some(tool => tool.key === this.activeToolKey);
                if (!stillVisible) {
                    this.activeToolKey = tools[0].key;
                }
            });
        },

        setActiveTool(toolKey) {
            this.activeToolKey = toolKey;
        },

        handleToolHover(toolKey) {
            if (this.uiMode === 'lite') {
                return;
            }
            this.setActiveTool(toolKey);
        },

        getShortcut(toolKey) {
            const index = this.flatVisibleTools.findIndex(tool => tool.key === toolKey);
            if (index < 0 || index > 8) return '';
            return `⌥${index + 1}`;
        },

        getShortcutTitle(toolKey) {
            const index = this.flatVisibleTools.findIndex(tool => tool.key === toolKey);
            if (index < 0 || index > 8) return '';
            return `Option/Alt + ${index + 1}`;
        },

        getShortcutDigitFromEvent(event) {
            const code = event.code || '';
            const codeMatch = /^(Digit|Numpad)([1-9])$/.exec(code);
            if (codeMatch) return Number(codeMatch[2]);

            const key = String(event.key || '');
            if (/^[1-9]$/.test(key)) return Number(key);
            if (MAC_OPTION_DIGITS[key]) return MAC_OPTION_DIGITS[key];

            const keyCode = Number(event.keyCode || event.which || 0);
            if (keyCode >= 49 && keyCode <= 57) return keyCode - 48;
            if (keyCode >= 97 && keyCode <= 105) return keyCode - 96;

            return 0;
        },

        getShortcutToolFromEvent(event) {
            if (!event || event.ctrlKey || event.metaKey || event.shiftKey) {
                return null;
            }

            const digit = this.getShortcutDigitFromEvent(event);
            const isOptionDigit = !!event.altKey && !!digit;
            const isMacOptionSymbol = !!MAC_OPTION_DIGITS[String(event.key || '')];

            if (!isOptionDigit && !isMacOptionSymbol) return null;
            return this.flatVisibleTools[digit - 1] || null;
        },

        handlePanelKeydown(event) {
            if (event.__fhPopupHandled) return;

            const target = event.target || {};
            const tagName = target.tagName ? target.tagName.toLowerCase() : '';
            const isSearchInput = tagName === 'input';
            const isTextArea = tagName === 'textarea';
            const isToolButton = target.classList && target.classList.contains('jh-tool-row');
            const isOtherCommand = !isToolButton && (tagName === 'button' || tagName === 'a');

            const shortcutTool = isTextArea ? null : this.getShortcutToolFromEvent(event);
            if (shortcutTool) {
                event.__fhPopupHandled = true;
                event.preventDefault();
                event.stopPropagation && event.stopPropagation();
                event.stopImmediatePropagation && event.stopImmediatePropagation();
                this.activeToolKey = shortcutTool.key;
                this.runHelper(shortcutTool.key);
                return;
            }

            if (isOtherCommand) return;
            if (isTextArea) return;

            if (event.key === '/' && !isSearchInput) {
                event.__fhPopupHandled = true;
                event.preventDefault();
                if (this.$refs.searchInput) {
                    this.$refs.searchInput.focus();
                }
                return;
            }

            if (event.key === 'Escape') {
                event.__fhPopupHandled = true;
                event.preventDefault();
                if (this.searchKey) {
                    this.searchKey = '';
                    this.syncActiveTool();
                } else {
                    window.close();
                }
                return;
            }

            if (event.key === 'ArrowDown') {
                event.__fhPopupHandled = true;
                event.preventDefault();
                if (event.shiftKey && this.canReorderRows) {
                    this.moveActiveTool(1);
                    return;
                }
                this.selectRelativeTool(1);
                return;
            }

            if (event.key === 'ArrowUp') {
                event.__fhPopupHandled = true;
                event.preventDefault();
                if (event.shiftKey && this.canReorderRows) {
                    this.moveActiveTool(-1);
                    return;
                }
                this.selectRelativeTool(-1);
                return;
            }

            if (event.key === 'Enter') {
                if (!this.activeToolKey) return;
                event.__fhPopupHandled = true;
                event.preventDefault();
                this.runHelper(this.activeToolKey);
            }
        },

        selectRelativeTool(step) {
            const tools = this.flatVisibleTools;
            if (!tools.length) return;

            const currentIndex = tools.findIndex(tool => tool.key === this.activeToolKey);
            const nextIndex = currentIndex === -1
                ? 0
                : (currentIndex + step + tools.length) % tools.length;

            this.activeToolKey = tools[nextIndex].key;
            this.$nextTick(() => {
                const activeRow = document.querySelector('.jh-tool-row.is-active');
                if (activeRow && activeRow.scrollIntoView) {
                    activeRow.scrollIntoView({ block: 'nearest' });
                }
            });
        },

        currentInstalledOrder() {
            return this.installedTools.map(tool => tool.key);
        },

        handleRowDragStart(event, toolKey) {
            if (!this.canReorderRows) {
                event.preventDefault();
                return;
            }

            this.draggedToolKey = toolKey;
            this.dropTargetKey = '';
            if (event.dataTransfer) {
                event.dataTransfer.effectAllowed = 'move';
                // 不给 data 就没人愿意把这块内容丢进来：Firefox 尤其认这一条
                event.dataTransfer.setData('text/plain', toolKey);
            }
        },

        handleRowDragOver(event, toolKey) {
            if (!this.canReorderRows || !this.draggedToolKey || toolKey === this.draggedToolKey) {
                return;
            }
            // 不 preventDefault 就不会有 drop
            event.preventDefault();
            if (event.dataTransfer) {
                event.dataTransfer.dropEffect = 'move';
            }
            this.dropTargetKey = toolKey;
        },

        handleRowDrop(event, toolKey) {
            event.preventDefault();

            const draggedKey = this.draggedToolKey;
            this.clearRowDragState();

            if (!this.canReorderRows || !draggedKey || draggedKey === toolKey) {
                return;
            }

            const current = this.currentInstalledOrder();
            const next = moveToolInOrder(current, draggedKey, toolKey);
            if (next === current) return;

            this.persistToolOrder(next);
        },

        handleRowDragEnd() {
            this.clearRowDragState();
        },

        clearRowDragState() {
            this.draggedToolKey = '';
            this.dropTargetKey = '';
        },

        // 键盘等价路径：Shift+↑↓ 把当前行上下挪一格，和鼠标拖动写同一份顺序
        moveActiveTool(step) {
            const keys = this.currentInstalledOrder();
            const index = keys.indexOf(this.activeToolKey);
            const targetIndex = index + step;

            if (index === -1 || targetIndex < 0 || targetIndex >= keys.length) {
                return;
            }

            this.persistToolOrder(moveToolInOrder(keys, keys[index], keys[targetIndex]));
        },

        async persistToolOrder(order) {
            // 先落本地状态，行立刻按新顺序排好，不等存储回调
            const nextTools = {};
            order.forEach(toolKey => {
                if (this.toolsById[toolKey]) {
                    nextTools[toolKey] = this.toolsById[toolKey];
                }
            });
            Object.keys(this.toolsById).forEach(toolKey => {
                if (!nextTools[toolKey]) {
                    nextTools[toolKey] = this.toolsById[toolKey];
                }
            });
            this.toolsById = nextTools;

            try {
                // 键名和 options 的工具库共用，这里只写已安装工具：
                // options 那边会把保存顺序套回它自己的默认序，多余的 key 补在末尾，不会丢工具。
                await chrome.storage.local.set({ tool_custom_order: JSON.stringify(order) });
                this.showReorderHint('顺序已保存', true);
            } catch (error) {
                console.error('保存工具顺序失败:', error);
                this.showReorderHint('保存排序失败', false);
            }
        },

        showReorderHint(message, ok) {
            clearTimeout(this.reorderHintTimer);
            this.reorderHint = message;
            this.reorderHintOk = ok;
            this.reorderHintTimer = setTimeout(() => {
                this.reorderHint = '';
            }, 1800);
        },

        async rememberTool(toolName) {
            const recentUsed = this.uniqueKeys([toolName].concat(this.recentUsed)).slice(0, 10);
            this.recentUsed = recentUsed;
            await this.storageSet({
                [POPUP_RECENT_TOOLS]: recentUsed
            });
        },

        runHelper: async function (toolName, options = {}) {
            if (!toolName || !this.toolsById[toolName]) return;

            this.rememberTool(toolName).catch(error => {
                console.warn('记录最近使用工具失败:', error);
            });

            if (toolName === 'screenshot') {
                triggerScreenshot();
                return;
            }

            let tool = this.toolsById[toolName];
            let request = {
                type: MSG_TYPE.OPEN_DYNAMIC_TOOL,
                page: toolName,
                noPage: !!tool.noPage
            };
            if (options.query) {
                request.query = options.query;
            }
            if (options.withContent) {
                request.withContent = options.withContent;
            }
            if (tool._devTool) {
                request.page = 'dynamic';
                request.query = options.query
                    ? `tool=${toolName}&${options.query}`
                    : `tool=${toolName}`;
            }
            try {
                const response = await chrome.runtime.sendMessage(request);
                if (response && response.ok === false) {
                    throw new Error(response.error || '后台未能打开工具页面');
                }
                !!tool.noPage && setTimeout(window.close, 200);
            } catch (e) {
                try {
                    await chrome.tabs.create({
                        url: `/${toolName}/index.html` + (request.query ? `?${request.query}` : ''),
                        active: true
                    });
                } catch (fallbackError) {
                    console.error('工具页面打开失败:', e, fallbackError);
                }
            }
        },

        openOptionsPage() {
            chrome.runtime.openOptionsPage();
        },

        openUrl(event) {
            event.preventDefault();
            chrome.tabs.create({url: event.currentTarget.href});
            return false;
        }
    }
});
