import Awesome from '../background/awesome.js'
import MSG_TYPE from '../static/js/common.js';
import Settings from './settings.js';
import Usage from '../background/usage.js';
import { moveToolInOrder, applySavedToolOrder, parseSavedToolOrder } from './tool-order.js';
import { isToolOpenable as toolIsOpenable, isInPageTool as toolRunsInPage, buildToolOpenRequest } from './tool-open.js';

const JH_UI_MODE = 'JH_UI_MODE';
const JH_OPTIONS_UI_MODE = 'JH_OPTIONS_UI_MODE';
const JH_THEME = 'JH_THEME';
const DEFAULT_THEME_STYLE = 'classic';
const JSON_FORMAT_KEY_LIMIT = 'MAX_JSON_KEYS_NUMBER';
const DEFAULT_JSON_KEY_LIMIT = 10000;

// 工具分类定义
const TOOL_CATEGORIES = [
    { key: 'dev', name: '开发工具类', tools: ['json-format', 'json-diff', 'code-beautify', 'code-compress', 'postman', 'websocket', 'regexp', 'string-stat', 'page-timing'] },
    { key: 'encode', name: '编解码转换类', tools: ['en-decode', 'trans-radix', 'timestamp', 'trans-color', 'jwt'] },
    { key: 'image', name: '图像处理类', tools: ['qr-code', 'image-base64', 'svg-converter', 'chart-maker', 'poster-maker' ,'screenshot', 'color-picker'] },
    { key: 'productivity', name: '效率工具类', tools: ['sticky-notes', 'html2markdown', 'page-monkey'] },
    { key: 'calculator', name: '计算工具类', tools: ['crontab', 'loan-rate', 'password', 'uuid-gen', 'totp-auth'] },
    { key: 'other', name: '其他工具', tools: [] }
];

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

// Vue实例
new Vue({
    el: '#marketContainer',
    data: {
        manifest: { version: '0.0.0' },
        searchKey: '',
        uiMode: 'lite',
        currentCategory: '',
        sortType: 'default',
        viewMode: 'list', // 默认网格视图
        categories: TOOL_CATEGORIES,
        favorites: new Set(),
        recentUsed: [],
        loading: true,
        originalTools: {}, // 保存原始工具数据
        currentView: 'all', // 当前视图类型（all/installed/favorites/recent）
        activeTools: {}, // 当前显示的工具列表
        installedCount: 0, // 已安装工具数量
        
        // 设置相关
        showSettingsModal: false,
        defaultKey: 'Alt+Shift+J', // 默认快捷键
        countDown: 0, // 夜间模式倒计时
        selectedOpts: [], // 选中的选项
        themeStyle: 'classic', // 主题风格（视觉语言）：classic | indigo
        menuJsHelperSetting: false, // 菜单-XFeHelper设置
        jsonFormatKeyLimit: DEFAULT_JSON_KEY_LIMIT,
        isFirefox: false, // 是否Firefox浏览器

        // 确认对话框
        confirmDialog: {
            show: false,
            title: '操作确认',
            message: '',
            callback: null,
            data: null
        },

        // 工具排序相关
        sortableTools: [], // 可排序的工具列表
        draggedIndex: -1, // 拖拽的工具索引（设置弹窗内的排序列表）
        draggedToolKey: '', // 正在拖拽的工具 key（已安装工具列表）
        customToolOrder: [], // 用户自定义的工具顺序（key 数组）
        hasCustomToolOrder: false, // 是否已保存过自定义顺序

        recentCount: 0,
        // 推荐卡片配置，后续可从服务端获取
        recommendationCards: [
            {
                toolKey: 'qr-code',
                icon: 'QR',
                title: '二维码工具',
                desc: '快速生成和识别二维码，支持自定义样式',
                tag: '必装',
                tagClass: 'must-tag',
                isAd: false
            },
            {
                toolKey: 'chart-maker',
                icon: 'CH',
                title: '图表制作工具',
                desc: '支持多种数据可视化图表，快速生成专业图表',
                tag: '最新',
                tagClass: 'new-tag',
                isAd: false
            },
            {
                toolKey: 'mock-data',
                icon: 'MO',
                title: '数据Mock工具',
                desc: '快速生成各种测试数据，支持快速模板一键生成',
                tag: '推荐',
                tagClass: 'recommend-tag',
                isAd: false
            },
            {
                icon: 'AD',
                title: '推广位',
                desc: '广告位招租，欢迎流量主联系，开放合作，流量主请到github联系',
                tag: '广告',
                tagClass: 'ad-tag',
                isAd: true,
                url: 'https://github.com/misswell/xfehelper'
            }
        ],
    },

    async created() {
        // 1. 读取URL中的query参数并赋值给searchKey
        try {
            const urlParams = new URLSearchParams(window.location.search);
            const query = urlParams.get('query');
            if (query) {
                this.searchKey = query;
            }
        } catch (e) {
            // 忽略异常
        }
        // 2. 初始化数据
        await this.initData();
        this.recentCount = (await Usage.getRecentUsedTools(10)).length;
        // 初始化后更新已安装工具数量
        this.updateInstalledCount();
        // 恢复用户的视图模式设置
        this.loadViewMode();
        // 恢复用户拖拽排序保存的工具顺序（必须早于首屏渲染，否则记不住顺序）
        await this.loadToolOrderSetting();
        // 加载设置项
        this.loadSettings();
        // 检查浏览器类型
        this.checkBrowserType();
        // 加载远程推荐卡片配置
        this.loadRemoteRecommendationCards();

        // 页面加载时自动获取并注入options页面的补丁
        this.loadPatchHotfix();

        this.applyUiModeToDocument();
    },

    computed: {
        filteredTools() {
            if (this.loading) {
                return [];
            }

            // 获取当前工具列表
            let result = Object.values(this.activeTools).map(tool => ({
                ...tool,
                favorite: this.favorites.has(tool.key)
            }));

            // 搜索过滤
            if (this.searchKey) {
                const key = this.searchKey.toLowerCase();
                result = result.filter(tool => 
                    (tool.name || '').toLowerCase().includes(key) || 
                    (tool.tips || '').toLowerCase().includes(key)
                );
            }

            // 分类过滤，在所有视图下生效
            if (this.currentCategory) {
                const category = TOOL_CATEGORIES.find(c => c.key === this.currentCategory);
                const categoryTools = category ? category.tools : [];
                result = result.filter(tool => categoryTools.includes(tool.key));
            }

            // 排序
            switch (this.sortType) {
                case 'name':
                    result.sort((a, b) => {
                        const nameA = String(a.name || a.key || '');
                        const nameB = String(b.name || b.key || '');
                        return nameA.localeCompare(nameB, 'zh-Hans-CN');
                    });
                    break;
                default: {
                    // 用户拖拽排过序就按用户的顺序展示，否则沿用按分类的默认顺序
                    if (this.hasCustomToolOrder) {
                        const orderIndex = new Map();
                        this.customToolOrder.forEach((key, index) => {
                            if (!orderIndex.has(key)) {
                                orderIndex.set(key, index);
                            }
                        });
                        // 不在自定义顺序里的（新装/未排序）排到最后，并按 key 稳定排序
                        result.sort((a, b) => {
                            const indexA = orderIndex.has(a.key) ? orderIndex.get(a.key) : Infinity;
                            const indexB = orderIndex.has(b.key) ? orderIndex.get(b.key) : Infinity;
                            if (indexA !== indexB) {
                                return indexA - indexB;
                            }
                            return String(a.key).localeCompare(String(b.key));
                        });
                        break;
                    }

                    const allTools = TOOL_CATEGORIES.reduce((acc, category) => {
                        acc.push(...category.tools);
                        return acc;
                    }, []);
                    
                    result.sort((a, b) => {
                        const indexA = allTools.indexOf(a.key);
                        const indexB = allTools.indexOf(b.key);
                        
                        // 如果工具不在任何类别中，放到最后
                        if (indexA === -1 && indexB === -1) {
                            return a.key.localeCompare(b.key); // 字母顺序排序
                        }
                        if (indexA === -1) return 1;
                        if (indexB === -1) return -1;
                        
                        return indexA - indexB;
                    });
                }
            }

            return result;
        },

        activeViewLabel() {
            const viewLabels = {
                all: '全部工具',
                installed: '已安装工具',
                favorites: '我的收藏',
                recent: '最近使用'
            };
            return viewLabels[this.currentView] || '全部工具';
        },

        activeFilterSummary() {
            const parts = [];
            if (this.currentView !== 'all') {
                parts.push(this.activeViewLabel);
            }
            if (this.currentCategory) {
                parts.push(this.getCategoryName(this.currentCategory));
            }
            if (this.searchKey) {
                parts.push(`搜索：${this.searchKey}`);
            }
            if (this.sortType === 'name') {
                parts.push('按名称排序');
            }
            return parts.length ? parts.join(' / ') : '按 XFeHelper 默认顺序展示';
        },

        hasActiveFilter() {
            return this.currentView !== 'all' ||
                !!this.currentCategory ||
                !!this.searchKey ||
                this.sortType !== 'default';
        },

        /**
         * 能否拖拽排序。只在「已安装」视图、无搜索/分类筛选、且非名称排序时开放：
         * 这时列表正好等于全部已安装工具，落点位置没有歧义。
         * 「全部工具」视图混着未安装的工具，收藏/最近使用只是子集，都不适合拖拽。
         */
        canReorderTools() {
            return this.currentView === 'installed' &&
                !this.searchKey &&
                !this.currentCategory &&
                this.sortType !== 'name';
        },

        visibleRecommendationCards() {
            return (this.recommendationCards || []).filter(card => card && !card.isAd);
        },

        promoRecommendationCard() {
            return (this.recommendationCards || []).find(card => card && card.isAd) || null;
        },

        darkModePreference() {
            if (this.selectedOpts.includes('ALWAYS_DARK_MODE')) {
                return 'always';
            }
            if (this.selectedOpts.includes('AUTO_DARK_MODE')) {
                return 'system';
            }
            return 'off';
        }
    },

    methods: {
        async initData() {
            try {
                this.loading = true;

                // 获取manifest信息
                const manifest = await chrome.runtime.getManifest();
                this.manifest = manifest;

                // 从 Awesome.getAllTools 获取工具列表
                const tools = await Awesome.getAllTools();
                
                // 获取收藏数据
                const favorites = await this.getFavoritesData();
                this.favorites = new Set(favorites);

                // 获取最近使用数据
                const recentUsed = await this.getRecentUsedData();
                this.recentUsed = recentUsed;
                this.recentCount = recentUsed.length;

                // 获取已安装工具列表
                const installedTools = await Awesome.getInstalledTools();

                // 处理工具数据
                const processedTools = {};
                Object.entries(tools).forEach(([key, tool]) => {
                    // 检查工具是否已安装
                    const isInstalled = installedTools.hasOwnProperty(key);
                    // 检查是否有右键菜单
                    const hasMenu = tool.menu || false;
                    
                    processedTools[key] = {
                        ...tool,
                        key, // 添加key到工具对象中
                        installed: isInstalled, // 使用实时安装状态
                        inContextMenu: hasMenu, // 使用实时菜单状态
                        systemInstalled: tool.systemInstalled || false, // 是否系统预装
                        favorite: this.favorites.has(key)
                    };
                });

                this.originalTools = processedTools;
                
                // 初始化activeTools为所有工具
                this.activeTools = { ...processedTools };
                
                // 更新"其他工具"类别
                this.updateOtherCategory(Object.keys(processedTools));

                // 默认选中"全部分类"
                this.currentCategory = '';
            } catch (error) {
                console.error('初始化数据失败:', error);
            } finally {
                this.loading = false;
            }
        },

        // 更新"其他工具"类别，将未分类的工具添加到此类别
        updateOtherCategory(allToolKeys) {
            // 获取所有已分类的工具
            const categorizedTools = new Set();
            TOOL_CATEGORIES.forEach(category => {
                if (category.key !== 'other') {
                    category.tools.forEach(tool => categorizedTools.add(tool));
                }
            });
            
            // 找出未分类的工具
            const uncategorizedTools = allToolKeys.filter(key => !categorizedTools.has(key));
            
            // 更新"其他工具"类别
            const otherCategory = TOOL_CATEGORIES.find(category => category.key === 'other');
            if (otherCategory) {
                otherCategory.tools = uncategorizedTools;
            }
        },

        // 显示通知的统一方法
        showNotification(options) {
            try {
                // 定义通知ID，方便后续关闭
                const notificationId = 'jshelper-update-notification';
                const simpleNotificationId = 'jshelper-simple-notification';

                // 直接尝试创建通知，不检查权限
                // Chrome扩展在manifest中已声明notifications权限，应该可以直接使用
                const notificationOptions = {
                    type: 'basic',
                    iconUrl: chrome.runtime.getURL('static/img/icon-48.png'),
                    title: options.title || 'XFeHelper',
                    message: options.message || '',
                    priority: 2,
                    requireInteraction: false, // 改为false，因为我们会手动关闭
                    silent: false // 播放音效
                };
                
                // 首先尝试直接创建通知
                chrome.notifications.create(notificationId, notificationOptions, (createdId) => {
                    const error = chrome.runtime.lastError;
                    if (error) {
                        // 通知创建失败，尝试使用alert作为备选方案
                        alert(`${options.title}: ${options.message}`);
                        
                        // 再尝试使用不同的选项创建通知
                        const simpleOptions = {
                            type: 'basic',
                            iconUrl: chrome.runtime.getURL('static/img/icon-48.png'),
                            title: options.title || 'XFeHelper',
                            message: options.message || ''
                        };
                        
                        // 使用简化选项再次尝试
                        chrome.notifications.create(simpleNotificationId, simpleOptions, (simpleId) => {
                            if (chrome.runtime.lastError) {
                                console.error('简化通知创建也失败:', chrome.runtime.lastError);
                            } else {
                                // 3秒后自动关闭简化通知
                                setTimeout(() => {
                                    chrome.notifications.clear(simpleId);
                                }, 3000);
                            }
                        });
                    } else {
                        // 3秒后自动关闭通知
                        setTimeout(() => {
                            chrome.notifications.clear(createdId);
                        }, 3000);
                    }
                });
                
                // 同时使用内置UI显示消息
                this.showInPageNotification(options);
            } catch (error) {
                // 降级为alert
                alert(`${options.title}: ${options.message}`);
            }
        },

        // 在页面内显示通知消息
        showInPageNotification(options) {
            try {
                // 确保 options 是一个对象
                if (!options || typeof options !== 'object') {
                    options = { message: String(options || '') };
                }
                // 创建一个通知元素
                const notificationEl = document.createElement('div');
                notificationEl.className = 'in-page-notification';
                const title = (options && options.title) ? String(options.title) : 'XFeHelper';
                const message = (options && options.message) ? String(options.message) : '';
                notificationEl.innerHTML = `
                    <div class="notification-content">
                        <div class="notification-title">${title}</div>
                        <div class="notification-message">${message}</div>
                    </div>
                    <button class="notification-close">×</button>
                `;
                
                // 添加样式
                const style = document.createElement('style');
                style.textContent = `
                    .in-page-notification {
                        position: fixed;
                        bottom: 20px;
                        right: 20px;
                        background-color: #4285f4;
                        color: white;
                        padding: 15px;
                        border-radius: 8px;
                        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
                        z-index: 9999;
                        display: flex;
                        align-items: center;
                        justify-content: space-between;
                        min-width: 300px;
                        animation: slideIn 0.3s ease-out;
                    }
                    .notification-content {
                        flex: 1;
                    }
                    .notification-title {
                        font-weight: bold;
                        margin-bottom: 5px;
                    }
                    .notification-message {
                        font-size: 14px;
                    }
                    .notification-close {
                        background: none;
                        border: none;
                        color: white;
                        font-size: 20px;
                        cursor: pointer;
                        margin-left: 10px;
                        padding: 0 5px;
                    }
                    @keyframes slideIn {
                        from { transform: translateX(100%); opacity: 0; }
                        to { transform: translateX(0); opacity: 1; }
                    }
                    @keyframes slideOut {
                        from { transform: translateX(0); opacity: 1; }
                        to { transform: translateX(100%); opacity: 0; }
                    }
                `;
                
                // 添加到页面
                document.head.appendChild(style);
                document.body.appendChild(notificationEl);
                
                // 点击关闭按钮移除通知
                const closeBtn = notificationEl.querySelector('.notification-close');
                if (closeBtn) {
                    closeBtn.addEventListener('click', () => {
                        notificationEl.style.animation = 'slideOut 0.3s ease-out forwards';
                        notificationEl.addEventListener('animationend', () => {
                            notificationEl.remove();
                        });
                    });
                }
                
                // 3秒后自动移除（从5秒改为3秒）
                setTimeout(() => {
                    notificationEl.style.animation = 'slideOut 0.3s ease-out forwards';
                    notificationEl.addEventListener('animationend', () => {
                        notificationEl.remove();
                    });
                    // 动画事件不总是会来（后台标签页/动画被节流时不触发），
                    // 兜底移除，避免通知永久留在页面上
                    setTimeout(() => notificationEl.remove(), 1000);
                }, 3000);
            } catch (error) {
                console.error('创建页内通知出错:', error);
            }
        },

        async getFavoritesData() {
            return new Promise((resolve) => {
                chrome.storage.local.get('favorites', (result) => {
                    resolve(result.favorites || []);
                });
            });
        },

        async getRecentUsedData() {
            // 从本地使用记录获取最近使用的工具
            return await Usage.getRecentUsedTools(10);
        },

        async saveFavorites() {
            try {
                await chrome.storage.local.set({
                    favorites: Array.from(this.favorites)
                });
                // 更新工具的收藏状态
                Object.keys(this.originalTools).forEach(key => {
                    this.originalTools[key].favorite = this.favorites.has(key);
                });
            } catch (error) {
                console.error('保存收藏失败:', error);
            }
        },

        handleSearch() {
            // 搜索时不重置视图类型，允许在已过滤的结果中搜索
        },

        handleCategoryChange(category) {
            this.currentCategory = category;
        },

        handleSort() {
            // 排序逻辑已在computed中实现
        },

        getCategoryCount(categoryKey) {
            const category = TOOL_CATEGORIES.find(c => c.key === categoryKey);
            const categoryTools = category ? category.tools : [];
            return categoryTools.length;
        },

        async getInstalledCount() {
            try {
                // 使用Awesome.getInstalledTools实时获取已安装工具数量
                const installedTools = await Awesome.getInstalledTools();
                return Object.keys(installedTools).length;
            } catch (error) {
                // 回退到本地数据
                return Object.values(this.originalTools).filter(tool => 
                    tool.installed || tool.systemInstalled || false
                ).length;
            }
        },

        getFavoritesCount() {
            return this.favorites.size;
        },

        getToolCategory(toolKey) {
            for (const category of TOOL_CATEGORIES) {
                if (category.tools.includes(toolKey)) {
                    return category.key;
                }
            }
            return 'other';
        },

        getCategoryName(categoryKey) {
            const category = TOOL_CATEGORIES.find(item => item.key === categoryKey);
            return category ? category.name : '其他工具';
        },

        getCategoryLabel(toolKey) {
            return this.getCategoryName(this.getToolCategory(toolKey));
        },

        getToolBadge(toolKey, tool) {
            if (TOOL_BADGES[toolKey]) {
                return TOOL_BADGES[toolKey];
            }

            const source = String(toolKey || (tool && tool.name) || 'JH');
            const letters = source
                .split(/[-_\s]+/)
                .filter(Boolean)
                .map(part => part.charAt(0))
                .join('')
                .slice(0, 3)
                .toUpperCase();

            return letters || 'JH';
        },

        getRecommendationBadge(card) {
            if (!card) return 'JH';
            if (card.toolKey) {
                return this.getToolBadge(card.toolKey, this.originalTools[card.toolKey]);
            }
            const icon = String(card.icon || '').trim();
            if (/^[A-Za-z0-9%{}]{1,4}$/.test(icon)) {
                return icon.toUpperCase();
            }
            const title = String(card.title || 'JH');
            return title
                .split(/\s+/)
                .filter(Boolean)
                .map(part => part.charAt(0))
                .join('')
                .slice(0, 3)
                .toUpperCase() || 'JH';
        },

        async showMyInstalled() {
            this.currentView = 'installed';
            await this.updateActiveTools('installed');
            // 更新已安装工具数量
            await this.updateInstalledCount();
        },

        showMyFavorites() {
            this.currentView = 'favorites';
            this.updateActiveTools('favorites');
        },

        // 重置工具列表到原始状态
        resetTools() {
            this.currentView = 'all';
            this.currentCategory = '';
            this.searchKey = '';
            this.activeTools = { ...this.originalTools };
        },

        // 安装工具
        async installTool(toolKey) {
            try {
                // 查找可能存在的按钮元素
                const btnElement = document.querySelector(`button[data-tool="${toolKey}"]`);
                let elProgress = null;
                
                // 如果是通过按钮点击调用的，获取进度条元素
                if (btnElement) {
                    if (btnElement.getAttribute('data-undergoing') === '1') {
                        return false;
                    }
                    btnElement.setAttribute('data-undergoing', '1');
                    elProgress = btnElement.querySelector('span.x-progress');
                }
                
                // 显示安装进度
                let pt = 1;
                await Awesome.install(toolKey);
                
                // 只有当进度条元素存在时才更新文本内容
                if (elProgress) {
                    elProgress.textContent = `(${pt}%)`;
                    let ptInterval = setInterval(() => {
                        elProgress.textContent = `(${pt}%)`;
                        pt += Math.floor(Math.random() * 20);
                        if(pt > 100) {
                            clearInterval(ptInterval);
                            elProgress.textContent = ``;
                            
                            // 在进度条完成后显示安装成功的通知
                            this.showInPageNotification({
                                message: `${this.originalTools[toolKey].name} 安装成功！`,
                                type: 'success',
                                duration: 3000
                            });
                        }
                    }, 100);
                } else {
                    // 如果没有进度条元素，直接显示通知
                    this.showInPageNotification({
                        message: `${this.originalTools[toolKey].name} 安装成功！`,
                        type: 'success',
                        duration: 3000
                    });
                }
                
                // 更新原始数据和当前活动数据
                this.originalTools[toolKey].installed = true;
                if (this.activeTools[toolKey]) {
                    this.activeTools[toolKey].installed = true;
                }
                
                // 更新已安装工具数量
                this.updateInstalledCount();
                
                // 如果按钮存在，更新其状态
                if (btnElement) {
                    btnElement.setAttribute('data-undergoing', '0');
                }
                
                // 发送消息通知后台更新
                chrome.runtime.sendMessage({
                    type: MSG_TYPE.DYNAMIC_TOOL_INSTALL_OR_OFFLOAD,
                    toolName: toolKey,
                    action: 'install',
                    showTips: true
                });
                
            } catch (error) {
                // 显示安装失败的通知
                this.showInPageNotification({
                    message: `安装失败：${error.message || '未知错误'}`,
                    type: 'error',
                    duration: 5000
                });
            }
        },

        // 卸载工具
        async uninstallTool(toolKey) {
            try {
                // 使用自定义确认对话框而非浏览器原生的confirm
                this.showConfirm({
                    title: '卸载确认',
                    message: `确定要卸载"${this.originalTools[toolKey].name}"工具吗？`,
                    callback: async (key) => {
                        try {
                            // 先调用Awesome.offLoad卸载工具（确保存储数据先被删除）
                            await Awesome.offLoad(key);
                            
                            // 再发送消息给background更新browser action
                            await chrome.runtime.sendMessage({
                                type: MSG_TYPE.DYNAMIC_TOOL_INSTALL_OR_OFFLOAD,
                                toolName: key,
                                action: 'offload',
                                showTips: true
                            });
                            
                            // 更新原始数据和当前活动数据
                            this.originalTools[key].installed = false;
                            this.originalTools[key].inContextMenu = false;
                            
                            if (this.activeTools[key]) {
                                this.activeTools[key].installed = false;
                                this.activeTools[key].inContextMenu = false;
                            }
                            
                            // 更新已安装工具数量
                            this.updateInstalledCount();
                            
                            // 显示卸载成功的通知
                            this.showInPageNotification({
                                message: `${this.originalTools[key].name} 已成功卸载！`,
                                type: 'success',
                                duration: 3000
                            });
                        } catch (error) {
                            // 显示卸载失败的通知
                            this.showInPageNotification({
                                message: `卸载失败：${error.message || '未知错误'}`,
                                type: 'error',
                                duration: 5000
                            });
                        }
                    },
                    data: toolKey
                });
            } catch (error) {
                console.error('准备卸载过程中出错:', error);
            }
        },

        // 切换右键菜单
        async toggleContextMenu(toolKey) {
            try {
                const tool = this.originalTools[toolKey];
                const newState = !tool.inContextMenu;
                
                // 更新菜单状态
                await Awesome.menuMgr(toolKey, newState ? 'install' : 'offload');
                
                // 更新原始数据和当前活动数据
                tool.inContextMenu = newState;
                if (this.activeTools[toolKey]) {
                    this.activeTools[toolKey].inContextMenu = newState;
                }
                
                // 发送消息通知后台更新右键菜单
                chrome.runtime.sendMessage({
                    type: MSG_TYPE.DYNAMIC_TOOL_INSTALL_OR_OFFLOAD,
                    action: `menu-${newState ? 'install' : 'offload'}`,
                    showTips: false,
                    menuOnly: true
                });
            } catch (error) {
                console.error('切换右键菜单失败:', error);
            }
        },

        // 切换收藏状态
        async toggleFavorite(toolKey) {
            try {
                if (this.favorites.has(toolKey)) {
                    this.favorites.delete(toolKey);
                    // 更新原始数据和当前活动数据
                    this.originalTools[toolKey].favorite = false;
                    if (this.activeTools[toolKey]) {
                        this.activeTools[toolKey].favorite = false;
                    }
                } else {
                    this.favorites.add(toolKey);
                    // 更新原始数据和当前活动数据
                    this.originalTools[toolKey].favorite = true;
                    if (this.activeTools[toolKey]) {
                        this.activeTools[toolKey].favorite = true;
                    }
                }
                await this.saveFavorites();
                
                // 如果是在收藏视图，需要更新视图
                if (this.currentView === 'favorites') {
                    this.updateActiveTools('favorites');
                }
            } catch (error) {
                console.error('切换收藏状态失败:', error);
            }
        },

        async updateActiveTools(view) {
            if (this.loading || Object.keys(this.originalTools).length === 0) {
                return;
            }

            switch (view) {
                case 'installed':
                    // 使用Awesome.getInstalledTools实时获取已安装工具
                    try {
                        const installedTools = await Awesome.getInstalledTools();
                        // 合并installedTools与originalTools的数据
                        this.activeTools = Object.fromEntries(
                            Object.entries(this.originalTools).filter(([key]) => 
                                installedTools.hasOwnProperty(key)
                            )
                        );
                    } catch (error) {
                        // 回退到本地数据
                        this.activeTools = Object.fromEntries(
                            Object.entries(this.originalTools).filter(([_, tool]) => 
                                tool.installed || tool.systemInstalled || false
                            )
                        );
                    }
                    break;
                case 'favorites':
                    this.activeTools = Object.fromEntries(
                        Object.entries(this.originalTools).filter(([key]) => this.favorites.has(key))
                    );
                    break;
                case 'recent':
                    // 切换recent时，recentUsed已在showRecentUsed中实时拉取
                    this.activeTools = Object.fromEntries(
                        Object.entries(this.originalTools).filter(([key]) => this.recentUsed.includes(key))
                    );
                    break;
                case 'all':
                default:
                    this.activeTools = { ...this.originalTools };
                    // 分类过滤在computed属性中处理
                    break;
            }
        },

        // 新增更新已安装工具数量的方法
        async updateInstalledCount() {
            this.installedCount = await this.getInstalledCount();
        },

        // 加载用户保存的视图模式
        async loadViewMode() {
            try {
                const result = await new Promise(resolve => {
                    chrome.storage.local.get('jshelper_view_mode', result => {
                        resolve(result.jshelper_view_mode);
                    });
                });
                
                if (result) {
                    this.viewMode = result;
                }
            } catch (error) {
                console.error('加载视图模式失败:', error);
            }
        },

        // 保存用户的视图模式选择
        async saveViewMode(mode) {
            try {
                this.viewMode = mode;
                await chrome.storage.local.set({
                    'jshelper_view_mode': mode
                });
            } catch (error) {
                console.error('保存视图模式失败:', error);
            }
        },

        // 加载设置项
        async loadSettings() {
            try {
                Settings.getOptions(async (opts) => {
                    const normalizedOpts = this.normalizeDarkModeOptions(opts);
                    let selectedOpts = [];
                    Object.keys(normalizedOpts).forEach(key => {
                        if(String(normalizedOpts[key]) === 'true') {
                            selectedOpts.push(key);
                        }
                    });
                    this.selectedOpts = selectedOpts;
                    
                    // 同步localStorage设置，确保与其他工具兼容
                    localStorage.setItem('AUTO_DARK_MODE', normalizedOpts.AUTO_DARK_MODE);
                    localStorage.setItem('ALWAYS_DARK_MODE', normalizedOpts.ALWAYS_DARK_MODE);
                    
                    // 应用深色模式设置
                    this.applyDarkModeSettings(normalizedOpts);

                    if (normalizedOpts.ALWAYS_DARK_MODE !== opts.ALWAYS_DARK_MODE) {
                        Settings.setOptions(normalizedOpts);
                    }
                    
                    // 加载右键菜单设置
                    this.menuJsHelperSetting = await Awesome.menuMgr('setting', 'get') !== '0';
                    
                    // 获取快捷键
                    chrome.commands.getAll((commands) => {
                        for (let command of commands) {
                            if (command.name === '_execute_action') {
                                this.defaultKey = command.shortcut || 'Alt+Shift+J';
                                break;
                            }
                        }
                    });
                });

                const uiModeValue = await new Promise(resolve => {
                    chrome.storage.local.get([JH_OPTIONS_UI_MODE, JH_UI_MODE], result => {
                        resolve(result[JH_OPTIONS_UI_MODE] || result[JH_UI_MODE]);
                    });
                });
                this.uiMode = String(uiModeValue || '').toLowerCase() === 'omni' ? 'omni' : 'lite';
                this.applyUiModeToDocument();
                this.applyUiModePreferences();

                const themeValue = await new Promise(resolve => {
                    chrome.storage.local.get([JH_THEME], result => {
                        resolve(result[JH_THEME]);
                    });
                });
                this.applyThemeStyle(themeValue);

                await this.loadJsonFormatSettings();
            } catch (error) {
                console.error('加载设置项失败:', error);
            }
        },

        normalizeJsonFormatKeyLimit(value) {
            const parsedValue = parseInt(value, 10);
            return Number.isFinite(parsedValue) && parsedValue > 0 ? parsedValue : DEFAULT_JSON_KEY_LIMIT;
        },

        normalizeJsonFormatKeyLimitInput() {
            this.jsonFormatKeyLimit = this.normalizeJsonFormatKeyLimit(this.jsonFormatKeyLimit);
        },

        loadJsonFormatSettings() {
            return new Promise(resolve => {
                chrome.runtime.sendMessage({
                    type: 'jh-dynamic-any-thing',
                    thing: 'request-jsonformat-options',
                    params: {
                        [JSON_FORMAT_KEY_LIMIT]: DEFAULT_JSON_KEY_LIMIT
                    }
                }, result => {
                    result = result || {};
                    this.jsonFormatKeyLimit = this.normalizeJsonFormatKeyLimit(result[JSON_FORMAT_KEY_LIMIT]);
                    resolve();
                });
            });
        },

        saveJsonFormatSettings() {
            this.jsonFormatKeyLimit = this.normalizeJsonFormatKeyLimit(this.jsonFormatKeyLimit);
            return new Promise(resolve => {
                chrome.runtime.sendMessage({
                    type: 'jh-dynamic-any-thing',
                    thing: 'save-jsonformat-options',
                    params: {
                        [JSON_FORMAT_KEY_LIMIT]: this.jsonFormatKeyLimit
                    }
                }, resolve);
            });
        },

        async setUiMode(mode) {
            this.uiMode = mode === 'omni' ? 'omni' : 'lite';
            this.applyUiModeToDocument();
            this.applyUiModePreferences();
            try {
                await chrome.storage.local.set({
                    [JH_OPTIONS_UI_MODE]: this.uiMode
                });
            } catch (error) {
                console.warn('保存 XFeHelper 模式失败:', error);
            }
        },

        applyUiModeToDocument() {
            const isLiteMode = this.uiMode !== 'omni';
            document.documentElement.classList.toggle('jh-options-lite-mode', isLiteMode);
            document.documentElement.classList.toggle('jh-options-omni-mode', !isLiteMode);
        },

        // 主题风格（视觉语言）与夜间模式正交：这里只负责把选择落到 <html data-jh-theme>
        applyThemeStyle(value) {
            const theme = value === 'indigo' ? 'indigo' : DEFAULT_THEME_STYLE;
            this.themeStyle = theme;
            try {
                localStorage.setItem(JH_THEME, theme);
            } catch (error) {}
            if (window.JHTheme && typeof window.JHTheme.apply === 'function') {
                window.JHTheme.apply(theme);
            } else {
                document.documentElement.setAttribute('data-jh-theme', theme);
            }
        },

        // 主题是纯视觉选择且即时可见，因此选中即生效（与「XFeHelper 模式」一致）
        async setThemeStyle(theme) {
            this.applyThemeStyle(theme);
            try {
                await chrome.storage.local.set({ [JH_THEME]: this.themeStyle });
            } catch (error) {
                console.warn('保存主题风格失败:', error);
            }
        },

        applyUiModePreferences() {
            if (this.uiMode === 'lite') {
                this.viewMode = 'list';
                if (this.currentView === 'all') {
                    this.showMyInstalled();
                }
                return;
            }
            if (this.currentView === 'installed' && !this.searchKey && !this.currentCategory) {
                this.currentView = 'all';
                this.activeTools = { ...this.originalTools };
            }
        },
        
        // 检查浏览器类型
        checkBrowserType() {
            try {
                this.isFirefox = navigator.userAgent.toLowerCase().indexOf('firefox') > -1;
            } catch (error) {
                this.isFirefox = false;
            }
        },

        setSelectedOption(key, enabled) {
            const hasOption = this.selectedOpts.includes(key);
            if (enabled && !hasOption) {
                this.selectedOpts = [...this.selectedOpts, key];
            } else if (!enabled && hasOption) {
                this.selectedOpts = this.selectedOpts.filter(item => item !== key);
            }
        },

        setDarkModePreference(preference) {
            if (preference === 'always') {
                this.setSelectedOption('AUTO_DARK_MODE', true);
                this.setSelectedOption('ALWAYS_DARK_MODE', true);
                return;
            }
            if (preference === 'system') {
                this.setSelectedOption('AUTO_DARK_MODE', true);
                this.setSelectedOption('ALWAYS_DARK_MODE', false);
                return;
            }
            this.setSelectedOption('ALWAYS_DARK_MODE', false);
            this.setSelectedOption('AUTO_DARK_MODE', false);
        },

        isEnabledSetting(value) {
            return value === true || value === 'true';
        },

        normalizeDarkModeOptions(opts = {}) {
            const normalizedOpts = {...opts};
            if (
                !this.isEnabledSetting(normalizedOpts.AUTO_DARK_MODE) &&
                this.isEnabledSetting(normalizedOpts.ALWAYS_DARK_MODE)
            ) {
                normalizedOpts.ALWAYS_DARK_MODE = 'false';
            }
            return normalizedOpts;
        },

        normalizeDarkModeSelections() {
            if (
                !this.selectedOpts.includes('AUTO_DARK_MODE') &&
                this.selectedOpts.includes('ALWAYS_DARK_MODE')
            ) {
                this.selectedOpts = this.selectedOpts.filter(key => key !== 'ALWAYS_DARK_MODE');
            }
        },

        // 应用深色模式设置
        applyDarkModeSettings(opts) {
            const body = document.body;
            const shouldEnableDarkMode = this.shouldEnableDarkMode(opts);
            
            // 同时设置localStorage和chrome.storage.local，确保与其他工具兼容
            localStorage.setItem('AUTO_DARK_MODE', opts.AUTO_DARK_MODE);
            localStorage.setItem('ALWAYS_DARK_MODE', opts.ALWAYS_DARK_MODE);
            
            if (shouldEnableDarkMode) {
                body.classList.add('dark-mode');
                // 设置html属性，方便其他工具检测
                document.documentElement.setAttribute('data-theme', 'dark');
                document.documentElement.setAttribute('dark-mode', 'on');
            } else {
                body.classList.remove('dark-mode');
                document.documentElement.setAttribute('data-theme', 'light');
                document.documentElement.setAttribute('dark-mode', 'off');
            }
        },

        // 判断是否应该启用深色模式
        shouldEnableDarkMode(opts) {
            // 如果始终开启深色模式，直接返回true
            if (this.isEnabledSetting(opts.ALWAYS_DARK_MODE)) {
                return true;
            }
            
            // 如果自动开启深色模式，跟随 Chrome/系统暗色模式
            if (this.isEnabledSetting(opts.AUTO_DARK_MODE)) {
                return this.prefersColorSchemeDark();
            }
            
            return false;
        },

        // 检查 Chrome/系统是否处于暗色模式
        prefersColorSchemeDark() {
            try {
                return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
            } catch (error) {
                return false;
            }
        },
        
        // 显示设置模态框
        async showSettings() {
            this.showSettingsModal = true;
            // 加载可排序的工具列表
            await this.loadSortableTools();
            this.focusModal('settingsModal');
        },

        // 关闭设置模态框
        closeSettings() {
            this.showSettingsModal = false;
        },

        // 显示确认对话框
        showConfirm(options) {
            this.confirmDialog = {
                show: true,
                title: options.title || '操作确认',
                message: options.message || '确定要执行此操作吗？',
                callback: options.callback || null,
                data: options.data || null
            };
            this.focusModal('confirmModal');
        },

        focusModal(refName) {
            this.$nextTick(() => {
                const modal = this.$refs[refName];
                if (!modal) return;
                const focusTarget = modal.querySelector('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
                if (focusTarget && typeof focusTarget.focus === 'function') {
                    focusTarget.focus();
                }
            });
        },

        getModalFocusableElements(modal) {
            if (!modal) return [];
            return Array.from(modal.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'))
                .filter(element => {
                    return !element.disabled &&
                        element.getAttribute('aria-hidden') !== 'true' &&
                        element.offsetParent !== null;
                });
        },

        closeModalByType(modalType) {
            if (modalType === 'settings') {
                this.closeSettings();
            } else if (modalType === 'confirm') {
                this.cancelConfirm();
            }
        },

        handleModalKeydown(event, modalType) {
            if (event.key === 'Escape') {
                event.preventDefault();
                this.closeModalByType(modalType);
                return;
            }

            if (event.key !== 'Tab') return;

            const focusableElements = this.getModalFocusableElements(event.currentTarget);
            if (!focusableElements.length) return;

            const firstElement = focusableElements[0];
            const lastElement = focusableElements[focusableElements.length - 1];

            if (event.shiftKey && document.activeElement === firstElement) {
                event.preventDefault();
                lastElement.focus();
            } else if (!event.shiftKey && document.activeElement === lastElement) {
                event.preventDefault();
                firstElement.focus();
            }
        },

        // 确认操作
        confirmAction() {
            if (this.confirmDialog.callback) {
                this.confirmDialog.callback(this.confirmDialog.data);
            }
            this.confirmDialog.show = false;
        },

        // 取消确认
        cancelConfirm() {
            this.confirmDialog.show = false;
        },

        // 保存设置
        async saveSettings() {
            try {
                this.normalizeDarkModeSelections();

                // 构建设置对象
                let opts = {};
                [
                    'OPT_ITEM_CONTEXTMENUS',
                    'FORBID_OPEN_IN_NEW_TAB',
                    'AUTO_APPLY_EXTENSION_UPDATE',
                    'CONTENT_SCRIPT_ALLOW_ALL_FRAMES',
                    'JSON_PAGE_FORMAT',
                    'AUTO_DARK_MODE',
                    'ALWAYS_DARK_MODE'
                ].forEach(key => {
                    opts[key] = this.selectedOpts.includes(key).toString();
                });
                opts = this.normalizeDarkModeOptions(opts);
                
                // 先保存工具排序（如果用户有修改）
                if (this.sortableTools && this.sortableTools.length > 0) {
                    try {
                        const toolOrder = this.sortableTools.map(tool => tool.key);
                        await chrome.storage.local.set({
                            tool_custom_order: JSON.stringify(toolOrder)
                        });
                    } catch (sortError) {
                        console.warn('保存工具排序时出现错误:', sortError);
                        // 工具排序保存失败不应该阻止设置保存
                    }
                }
                
                // 保存设置 - 直接传递对象，settings.js已增加对对象类型的支持
                Settings.setOptions(opts, async () => {
                    try {
                        await chrome.storage.local.set({
                            [JH_OPTIONS_UI_MODE]: this.uiMode
                        });
                        await this.saveJsonFormatSettings();

                        // 处理右键菜单
                        const settingAction = this.menuJsHelperSetting ? 'install' : 'offload';
                        await Awesome.menuMgr('setting', settingAction);
                        
                        // 通知后台更新右键菜单
                        chrome.runtime.sendMessage({
                            type: MSG_TYPE.DYNAMIC_TOOL_INSTALL_OR_OFFLOAD,
                            action: 'menu-change',
                            menuOnly: true
                        });
                        
                        // 应用深色模式设置
                        this.applyDarkModeSettings(opts);
                        
                        // 关闭弹窗
                        this.closeSettings();
                        
                        // 显示提示
                        this.showNotification({
                            title: 'XFeHelper 设置',
                            message: '设置和工具排序已保存！'
                        });
                    } catch (innerError) {
                        this.showNotification({
                            title: 'XFeHelper 设置错误',
                            message: '保存菜单设置失败: ' + innerError.message
                        });
                    }
                });
            } catch (error) {
                this.showNotification({
                    title: 'XFeHelper 设置错误',
                    message: '保存设置失败: ' + error.message
                });
            }
        },
        
        // 设置快捷键
        setShortcuts() {
            chrome.tabs.create({
                url: 'chrome://extensions/shortcuts'
            });
        },
        
        // 体验夜间模式
        turnLight(event) {
            event.preventDefault();
            
            // 获取body元素
            const body = document.body;
            
            // 切换夜间模式
            if (body.classList.contains('dark-mode')) {
                body.classList.remove('dark-mode');
                document.documentElement.setAttribute('data-theme', 'light');
                document.documentElement.setAttribute('dark-mode', 'off');
            } else {
                body.classList.add('dark-mode');
                document.documentElement.setAttribute('data-theme', 'dark');
                document.documentElement.setAttribute('dark-mode', 'on');
                
                // 设置倒计时
                this.countDown = 10;
                
                // 启动倒计时
                const timer = setInterval(() => {
                    this.countDown--;
                    if (this.countDown <= 0) {
                        clearInterval(timer);
                        body.classList.remove('dark-mode');
                        document.documentElement.setAttribute('data-theme', 'light');
                        document.documentElement.setAttribute('dark-mode', 'off');
                    }
                }, 1000);
            }
        },


        // 补充 getRecentCount，保证模板调用不报错，且数据源唯一
        async getRecentCount() {
            const recent = await Usage.getRecentUsedTools(10);
            return recent.length;
        },

        async showRecentUsed() {
            this.currentView = 'recent';
            // 重新获取最近使用的工具数据
            this.recentUsed = await Usage.getRecentUsedTools(10);
            this.recentCount = this.recentUsed.length;
            // activeTools会通过currentView的watcher自动更新
        },

        handleRecommendClick(card) {
            if (card.isAd && card.url) {
                window.open(card.url, '_blank');
            } else if (card.toolKey) {
                this.installTool(card.toolKey);
            }
        },

        // 加载远程推荐卡片配置
        async loadRemoteRecommendationCards() {
            try {
                // 通过background代理请求，解决CORS问题
                const result = await new Promise((resolve) => {
                    chrome.runtime.sendMessage({
                        type: 'jh-dynamic-any-thing',
                        thing: 'fetch-hotfix-json',
                    }, resolve);
                });
                if (!result || !result.success) {
                    return;
                }
                // 获取脚本内容
                const scriptContent = result.content;
                // 解析脚本内容，提取GlobalRecommendationCards变量
                let remoteCards = null;
                try {
                    remoteCards = JSON.parse(scriptContent);
                } catch (parseError) {
                    return;
                }
                
                // 如果成功解析到配置，则更新本地配置
                if (remoteCards && Array.isArray(remoteCards) && remoteCards.length > 0) {
                    remoteCards.forEach((card, idx) => {
                        if (
                            card &&
                            card.toolKey &&
                            this.originalTools &&
                            !this.originalTools.hasOwnProperty(card.toolKey)
                        ) {
                            // toolKey 不存在于本地工具，跳过赋值，保留本地默认
                            return;
                        }
                        // 没有 toolKey 字段，或者 toolKey 存在于本地工具，直接覆盖
                        this.recommendationCards[idx] = card;
                    });
                    this.$forceUpdate();
                }
            } catch (error) {
                return;
            }
        },

        // 工具排序相关方法

        /**
         * 只读取保存的工具顺序。页面打开时用它恢复排序，
         * 不必等设置弹窗里的完整可排序列表（那需要额外拉一次已安装工具）。
         */
        async loadToolOrderSetting() {
            try {
                const stored = await chrome.storage.local.get('tool_custom_order');
                const savedOrder = parseSavedToolOrder(stored.tool_custom_order);
                this.customToolOrder = savedOrder || [];
                this.hasCustomToolOrder = !!savedOrder;
            } catch (error) {
                console.error('读取工具顺序失败:', error);
            }
        },

        async loadSortableTools() {
            try {
                const installedTools = await Awesome.getInstalledTools();

                // 从存储中加载自定义排序（格式非法时按没有处理）
                const customOrder = await chrome.storage.local.get('tool_custom_order');
                const savedOrder = parseSavedToolOrder(customOrder.tool_custom_order);

                const orderedKeys = applySavedToolOrder(Object.keys(installedTools), savedOrder);

                this.sortableTools = orderedKeys.map(key => {
                    const tool = installedTools[key] || {};
                    return {
                        key,
                        name: tool.name,
                        tips: tool.tips,
                        icon: tool.icon || (tool.menuConfig && tool.menuConfig[0] ? tool.menuConfig[0].icon : 'TOOL')
                    };
                });

                // 已安装工具列表与 popup 共用同一份顺序
                this.customToolOrder = savedOrder ? orderedKeys : [];
                this.hasCustomToolOrder = !!savedOrder;
            } catch (error) {
                console.error('加载可排序工具失败:', error);
            }
        },

        // 拖拽开始
        handleDragStart(event, index) {
            this.draggedIndex = index;
            event.target.classList.add('dragging');
            event.dataTransfer.setData('text/plain', index);
        },

        // 拖拽经过
        handleDragOver(event) {
            event.preventDefault();
            // 移除所有 drag-over 类
            document.querySelectorAll('.sortable-item').forEach(item => {
                item.classList.remove('drag-over');
            });
            // 添加到当前元素
            event.currentTarget.classList.add('drag-over');
        },

        // 放置
        handleDrop(event, dropIndex) {
            event.preventDefault();
            
            if (this.draggedIndex === -1 || this.draggedIndex === dropIndex) {
                return;
            }

            // 重新排列数组
            const draggedItem = this.sortableTools[this.draggedIndex];
            const newTools = [...this.sortableTools];
            
            // 移除被拖拽的项目
            newTools.splice(this.draggedIndex, 1);
            
            // 在新位置插入
            if (dropIndex > this.draggedIndex) {
                newTools.splice(dropIndex - 1, 0, draggedItem);
            } else {
                newTools.splice(dropIndex, 0, draggedItem);
            }
            
            this.sortableTools = newTools;
            
            // 清理样式
            this.cleanupDragStyles();
        },

        // 拖拽结束
        handleDragEnd(event) {
            this.cleanupDragStyles();
            this.draggedIndex = -1;
        },

        // 清理拖拽样式
        cleanupDragStyles() {
            document.querySelectorAll('.sortable-item').forEach(item => {
                item.classList.remove('dragging', 'drag-over');
            });
        },

        // ---------- 已安装工具列表的拖拽排序 ----------

        // 当前完整顺序：已保存的自定义顺序（自动补齐新装工具），否则按分类默认顺序
        currentToolOrder() {
            const activeKeys = Object.keys(this.activeTools);
            const categorized = TOOL_CATEGORIES.reduce((acc, category) => acc.concat(category.tools), []);
            const known = categorized.filter(key => activeKeys.indexOf(key) !== -1);
            const rest = activeKeys
                .filter(key => categorized.indexOf(key) === -1)
                .sort((a, b) => a.localeCompare(b));
            const defaultOrder = known.concat(rest);

            return applySavedToolOrder(defaultOrder, this.hasCustomToolOrder ? this.customToolOrder : null);
        },

        handleToolDragStart(event, tool) {
            if (!this.canReorderTools) {
                event.preventDefault();
                return;
            }
            this.draggedToolKey = tool.key;
            if (event.dataTransfer) {
                event.dataTransfer.effectAllowed = 'move';
                event.dataTransfer.setData('text/plain', tool.key);
            }
            const card = event.currentTarget;
            // 放到下一帧再加样式，否则拖拽影像会带上半透明效果
            requestAnimationFrame(() => {
                if (card && card.classList) {
                    card.classList.add('is-dragging');
                }
            });
        },

        handleToolDragOver(event, tool) {
            if (!this.canReorderTools || !this.draggedToolKey || this.draggedToolKey === tool.key) {
                return;
            }
            // 必须 preventDefault 才会触发 drop
            event.preventDefault();
            if (event.dataTransfer) {
                event.dataTransfer.dropEffect = 'move';
            }
            this.markToolDropTarget(event.currentTarget);
        },

        handleToolDrop(event, tool) {
            if (!this.canReorderTools) {
                return;
            }
            event.preventDefault();

            const draggedKey = this.draggedToolKey;
            this.cleanupToolDragStyles();
            this.draggedToolKey = '';

            if (!draggedKey || draggedKey === tool.key) {
                return;
            }

            const currentOrder = this.currentToolOrder();
            const nextOrder = moveToolInOrder(currentOrder, draggedKey, tool.key);
            if (nextOrder === currentOrder) {
                return;
            }
            this.persistToolOrder(nextOrder);
        },

        handleToolDragEnd() {
            this.cleanupToolDragStyles();
            this.draggedToolKey = '';
        },

        markToolDropTarget(card) {
            // 只清掉上一个落点提示，不能顺手清掉被拖拽卡片的 is-dragging
            document.querySelectorAll('.tool-card.is-drop-target').forEach(el => {
                if (el !== card) {
                    el.classList.remove('is-drop-target');
                }
            });
            if (card && card.classList) {
                card.classList.add('is-drop-target');
            }
        },

        cleanupToolDragStyles() {
            document.querySelectorAll('.tool-card.is-dragging, .tool-card.is-drop-target').forEach(card => {
                card.classList.remove('is-dragging', 'is-drop-target');
            });
        },

        // 只保存当前已安装的工具，未安装的 key 不写进顺序
        async persistToolOrder(order) {
            const activeKeys = Object.keys(this.activeTools);
            const cleanOrder = order.filter(key => activeKeys.indexOf(key) !== -1);

            // 先更新本地状态，列表立刻按新顺序重排，不等存储回调
            this.customToolOrder = cleanOrder;
            this.hasCustomToolOrder = cleanOrder.length > 0;

            try {
                await chrome.storage.local.set({ tool_custom_order: JSON.stringify(cleanOrder) });
                // 设置弹窗里的排序列表和 popup 读同一份顺序，一并刷新
                await this.loadSortableTools();
                this.showInPageNotification({
                    message: '已记住新的工具顺序',
                    type: 'success'
                });
            } catch (error) {
                console.error('保存工具排序失败:', error);
                this.showInPageNotification({
                    message: '保存排序失败，请重试',
                    type: 'error'
                });
            }
        },

        // 重置工具顺序为默认
        // 标题能否点击：已安装（含系统预装）的工具才有页面可打开
        isToolOpenable(tool) {
            return toolIsOpenable(tool);
        },

        // noPage 工具（截图/取色/标尺/性能）没有独立页面，直接在网页上运行
        isInPageTool(tool) {
            return toolRunsInPage(tool);
        },

        /**
         * 点击工具标题，打开对应的工具页面。
         * 打开动作交给后台，和 popup、右键菜单共用同一条链路：
         * 后台按 FORBID_OPEN_IN_NEW_TAB 决定复用还是新开标签页，并记录使用记录。
         */
        openToolFromList(tool) {
            if (!toolIsOpenable(tool)) {
                return;
            }

            if (toolRunsInPage(tool)) {
                this.showInPageNotification({
                    message: '该工具直接在网页上运行，请切到目标网页后再打开',
                    type: 'info'
                });
                return;
            }

            const request = buildToolOpenRequest(tool, MSG_TYPE.OPEN_DYNAMIC_TOOL);
            if (!request) {
                return;
            }

            chrome.runtime.sendMessage(request, response => {
                const lastError = chrome.runtime.lastError;
                if (!lastError && (!response || response.ok !== false)) {
                    return;
                }

                this.showInPageNotification({
                    message: (response && response.error) || (lastError && lastError.message) || '工具页面打开失败',
                    type: 'error'
                });
            });
        },

        async resetToolOrder() {
            try {
                // 移除保存的自定义排序
                await chrome.storage.local.remove('tool_custom_order');
                
                // 重新加载工具列表（会使用默认顺序）
                await this.loadSortableTools();
                
                this.showInPageNotification({
                    message: '工具顺序已重置为默认排序',
                    type: 'success'
                });
            } catch (error) {
                console.error('重置工具顺序失败:', error);
                this.showInPageNotification({
                    message: '重置失败，请重试',
                    type: 'error'
                });
            }
        },

        // 保存工具排序
        async saveToolOrder() {
            try {
                const toolOrder = this.sortableTools.map(tool => tool.key);
                await chrome.storage.local.set({
                    tool_custom_order: JSON.stringify(toolOrder)
                });

                // 已安装工具列表读的是同一份顺序，立刻同步
                this.customToolOrder = toolOrder;
                this.hasCustomToolOrder = toolOrder.length > 0;

                this.showInPageNotification({
                    message: '工具排序已保存！已安装工具列表和弹窗都将按此顺序显示',
                    type: 'success'
                });
            } catch (error) {
                console.error('保存工具排序失败:', error);
                this.showInPageNotification({
                    message: '保存失败，请重试',
                    type: 'error'
                });
            }
        },

        loadPatchHotfix() {
            // 页面加载时自动获取并注入options页面的补丁
            chrome.runtime.sendMessage({
                type: 'jh-dynamic-any-thing',
                thing: 'jh-get-tool-patch',
                toolName: 'options'
            }, patch => {
                if (patch) {
                    if (patch.css) {
                        const style = document.createElement('style');
                        style.textContent = patch.css;
                        document.head.appendChild(style);
                    }
                    if (patch.js && typeof patch.js === 'string' && patch.js.length < 50000) {
                        try {
                            new Function(patch.js)();
                        } catch (e) {
                            console.error('options补丁JS执行失败', e);
                        }
                    }
                }
            });
        }
    },

    watch: {
        // 监听currentView变化
        currentView: {
            immediate: true,
            handler(newView) {
                this.updateActiveTools(newView);
            }
        },
        
        // 监听currentCategory变化
        currentCategory: {
            handler(newCategory) {
                // 保证在视图模式之外的分类切换也能正确显示
                if (this.currentView === 'all') {
                    this.activeTools = { ...this.originalTools };
                }
            }
        },

        selectedOpts: {
            deep: true,
            handler() {
                this.normalizeDarkModeSelections();
            }
        },
    },
});
