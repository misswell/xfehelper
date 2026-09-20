/**
 * XFeHelper 工具页外壳
 *
 * 为所有工具页面提供统一的外壳行为：
 *  1. 工具标识：body[data-tool] 与 jh-tool--<slug>，供设计系统做按工具的布局微调；
 *  2. 统一页头：品牌（点击进入工具市场）+ 工具名 + 动作区；
 *  3. 暗色模式：显式设置（跟随系统 / 始终深色）优先于页面默认主题，storage 变更实时同步。
 */
(function () {
    let mediaQueryList = null;
    let mediaQueryHandler = null;

    /* ---------- 工具标识 ---------- */

    function applyToolIdentity() {
        if (!document.body) {
            return;
        }

        let parts = (window.location.pathname || '').split('/').filter(Boolean);
        let appsIndex = parts.indexOf('apps');
        let slug = appsIndex >= 0 ? parts[appsIndex + 1] : parts[parts.length - 2];
        if (!slug || slug === 'index.html') {
            slug = 'home';
        }
        slug = slug.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'home';

        document.body.dataset.tool = slug;
        document.body.classList.add('jh-tool-surface', 'jh-tool--' + slug);
    }

    /* ---------- 时间戳工具的卡片化布局 ---------- */

    function composeTimestampLayout() {
        if (!document.body || document.body.dataset.tool !== 'timestamp') {
            return;
        }

        const root = document.querySelector('.mod-stamp');
        if (!root || root.dataset.composed === 'true') {
            return;
        }

        const fragment = document.createDocumentFragment();
        const children = Array.from(root.children);

        for (let i = 0; i < children.length; i += 1) {
            const node = children[i];
            if (node.tagName === 'H4') {
                const block = document.createElement('section');
                block.className = 'jh-time-card';
                block.appendChild(node);
                const content = children[i + 1];
                if (content && content.tagName !== 'H4') {
                    if (content.tagName === 'TABLE') {
                        block.classList.add('jh-time-world-clock');
                    }
                    block.appendChild(content);
                    i += 1;
                }
                fragment.appendChild(block);
            } else if (node.tagName === 'TABLE') {
                const block = document.createElement('section');
                block.className = 'jh-time-card jh-time-world-clock';
                block.appendChild(node);
                fragment.appendChild(block);
            } else if (node.parentNode === root) {
                fragment.appendChild(node);
            }
        }

        root.replaceChildren(fragment);
        root.dataset.composed = 'true';
    }

    /* ---------- 暗色模式 ---------- */

    function isElement(node) {
        return node && node.nodeType === 1;
    }

    function isEnabledSetting(value) {
        return value === true || value === 'true';
    }

    function readLocalSetting(key) {
        try {
            return isEnabledSetting(localStorage.getItem(key));
        } catch (e) {
            return false;
        }
    }

    function readSetting(key, settings) {
        if (settings && Object.prototype.hasOwnProperty.call(settings, key)) {
            return isEnabledSetting(settings[key]);
        }
        return readLocalSetting(key);
    }

    function hasStoredThemeSetting(settings) {
        if (settings && (
            (Object.prototype.hasOwnProperty.call(settings, 'AUTO_DARK_MODE') &&
                settings.AUTO_DARK_MODE !== null && settings.AUTO_DARK_MODE !== undefined) ||
            (Object.prototype.hasOwnProperty.call(settings, 'ALWAYS_DARK_MODE') &&
                settings.ALWAYS_DARK_MODE !== null && settings.ALWAYS_DARK_MODE !== undefined)
        )) {
            return true;
        }

        try {
            return localStorage.getItem('AUTO_DARK_MODE') !== null ||
                localStorage.getItem('ALWAYS_DARK_MODE') !== null;
        } catch (e) {
            return false;
        }
    }

    function shouldUsePageDefaultTheme(settings) {
        return !!(
            document.body &&
            document.body.classList.contains('jh-modern') &&
            document.body.getAttribute('data-default-theme') !== 'light' &&
            !hasStoredThemeSetting(settings)
        );
    }

    function prefersSystemDark() {
        try {
            return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
        } catch (e) {
            return false;
        }
    }

    function resolveDarkModeState(settings) {
        let always = readSetting('ALWAYS_DARK_MODE', settings);
        if (always) {
            return true;
        }

        let auto = readSetting('AUTO_DARK_MODE', settings);
        if (!auto) {
            return shouldUsePageDefaultTheme(settings);
        }
        return prefersSystemDark();
    }

    function applyDarkMode(enabled) {
        if (!document.body || !document.body.classList.contains('jh-modern')) {
            return;
        }

        enabled = !!enabled;
        document.body.classList.toggle('theme-dark', enabled);
        document.body.classList.toggle('theme-default', !enabled);
        document.documentElement.setAttribute('data-theme', enabled ? 'dark' : 'light');
        document.documentElement.setAttribute('dark-mode', enabled ? 'on' : 'off');
    }

    function readChromeStorageSettings(callback) {
        if (
            typeof chrome === 'undefined' ||
            !chrome.storage ||
            !chrome.storage.local ||
            !chrome.storage.local.get
        ) {
            callback(null);
            return;
        }

        try {
            chrome.storage.local.get(['AUTO_DARK_MODE', 'ALWAYS_DARK_MODE'], result => {
                callback(result || null);
            });
        } catch (e) {
            callback(null);
        }
    }

    function syncDarkMode(settings) {
        applyDarkMode(resolveDarkModeState(settings));
    }

    function syncDarkModeFromStorage() {
        syncDarkMode(null);
        readChromeStorageSettings(settings => {
            if (settings) {
                syncDarkMode(settings);
            }
        });
    }

    function ensureDarkModeWatchers() {
        if (mediaQueryHandler) {
            return;
        }

        mediaQueryHandler = function () {
            syncDarkModeFromStorage();
        };

        try {
            mediaQueryList = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)');
            if (mediaQueryList) {
                if (mediaQueryList.addEventListener) {
                    mediaQueryList.addEventListener('change', mediaQueryHandler);
                } else if (mediaQueryList.addListener) {
                    mediaQueryList.addListener(mediaQueryHandler);
                }
            }
        } catch (e) {}

        window.addEventListener('storage', function (event) {
            if (event.key === 'AUTO_DARK_MODE' || event.key === 'ALWAYS_DARK_MODE') {
                syncDarkModeFromStorage();
            }
        });

        if (
            typeof chrome !== 'undefined' &&
            chrome.storage &&
            chrome.storage.onChanged &&
            chrome.storage.onChanged.addListener
        ) {
            chrome.storage.onChanged.addListener((changes, areaName) => {
                if (
                    areaName === 'local' &&
                    (changes.AUTO_DARK_MODE || changes.ALWAYS_DARK_MODE)
                ) {
                    syncDarkModeFromStorage();
                }
            });
        }
    }

    function initDarkMode() {
        if (!document.body || !document.body.classList.contains('jh-modern')) {
            return;
        }

        syncDarkModeFromStorage();
        ensureDarkModeWatchers();
        // 部分 Vue 页面在挂载后会重写 body class，延迟一次兜底同步。
        window.setTimeout(syncDarkModeFromStorage, 100);
    }

    /* ---------- 统一页头 ---------- */

    function cleanTextNode(node) {
        if (!node || node.nodeType !== 3) {
            return;
        }
        node.nodeValue = node.nodeValue
            .replace(/^[\s:：|｜\-–—]+/, '')
            .replace(/\s+/g, ' ');
    }

    function cleanTitleNode(node) {
        if (!node) {
            return;
        }
        if (node.nodeType === 3) {
            cleanTextNode(node);
            return;
        }
        if (!isElement(node)) {
            return;
        }
        Array.from(node.childNodes).forEach(cleanTitleNode);
    }

    function isBlankNode(node) {
        return node && node.nodeType === 3 && !node.nodeValue.trim();
    }

    function isActionNode(node, brandLink) {
        if (!isElement(node)) {
            return false;
        }
        if (node === brandLink || node.contains(brandLink)) {
            return false;
        }
        if (node.matches('.x-other-tools, .x-switch, .jh-nav-btn, .example-links, .x-xdemo, .x-toolbox, .x-gmt-setting, .jh-tool-actions, .qr-header-actions, .navbar-actions, .mod-head-actions')) {
            return true;
        }
        if (node.matches('button')) {
            return true;
        }
        if (node.matches('a') && !node.matches('.x-a-high, .brand-link, .header-link')) {
            return true;
        }
        return false;
    }

    function collectTitleFromBrandContainer(container, brandLink, titleNodes) {
        Array.from(container.childNodes).forEach(node => {
            if (node === brandLink || (isElement(node) && node.contains(brandLink))) {
                if (node !== brandLink && isElement(node)) {
                    collectTitleFromBrandContainer(node, brandLink, titleNodes);
                }
                return;
            }
            if (!isBlankNode(node)) {
                titleNodes.push(node);
            }
        });
    }

    function collectNestedActions(container, brandLink, titleNode, actionNodes) {
        Array.from(container.childNodes).forEach(node => {
            if (node === brandLink || node === titleNode) {
                return;
            }
            if (isElement(node) && (node.contains(brandLink) || (titleNode && node.contains(titleNode)))) {
                collectNestedActions(node, brandLink, titleNode, actionNodes);
                return;
            }
            if (isActionNode(node, brandLink)) {
                actionNodes.push(node);
            }
        });
    }

    function getFallbackTitle() {
        let title = (document.title || '').trim();
        return title
            .replace(/^XFeHelper\s*[-|｜:：]\s*/i, '')
            .replace(/\s*[-|｜:：]\s*XFeHelper$/i, '')
            .replace(/^XFeHelper/i, '')
            .trim();
    }

    /**
     * 品牌位重建：统一为 XFeHelper 字标，点击进入工具市场。
     */
    function renderBrand(brandLink) {
        brandLink.classList.add('jh-brand');
        brandLink.setAttribute('aria-label', 'XFeHelper 工具市场');
        if (!brandLink.getAttribute('href')) {
            brandLink.setAttribute('href', '../options/index.html');
        }

        const mark = document.createElement('span');
        mark.className = 'jh-brand-mark';
        mark.setAttribute('aria-hidden', 'true');
        mark.textContent = 'XF';

        const name = document.createElement('span');
        name.className = 'jh-brand-name';
        name.textContent = 'XFeHelper';

        while (brandLink.firstChild) {
            brandLink.removeChild(brandLink.firstChild);
        }
        brandLink.appendChild(mark);
        brandLink.appendChild(name);
    }

    function appendActions(actionsWrap, actionNodes) {
        actionNodes.forEach(node => {
            if (!node || isBlankNode(node)) {
                return;
            }
            if (isElement(node)) {
                node.classList.add('jh-header-action-item');
            }
            actionsWrap.appendChild(node);
        });
    }

    function rebuildHeader(container, brandLink, titleNodes, actionNodes) {
        if (!container || !brandLink || container.classList.contains('jh-tool-header-ready')) {
            return;
        }

        renderBrand(brandLink);

        let brandLine = document.createElement('span');
        brandLine.className = 'jh-tool-brand-line';

        let divider = document.createElement('span');
        divider.className = 'jh-tool-title-divider';
        divider.setAttribute('aria-hidden', 'true');

        let title = document.createElement('span');
        title.className = 'jh-tool-title';

        titleNodes.forEach(node => {
            cleanTitleNode(node);
            if (isBlankNode(node)) {
                return;
            }
            title.appendChild(node);
        });

        if (!title.textContent.trim()) {
            let fallbackTitle = getFallbackTitle();
            if (fallbackTitle) {
                title.textContent = fallbackTitle;
            }
        }

        let actions = document.createElement('span');
        actions.className = 'jh-tool-header-actions';
        appendActions(actions, actionNodes);

        while (container.firstChild) {
            container.removeChild(container.firstChild);
        }

        brandLine.appendChild(brandLink);
        if (title.textContent.trim()) {
            brandLine.appendChild(divider);
            brandLine.appendChild(title);
        }
        container.appendChild(brandLine);
        if (actions.childNodes.length) {
            container.appendChild(actions);
        }
        container.classList.add('jh-tool-header-ready');
    }

    function normalizeFlatContainer(container, brandSelector, titleSelector) {
        let brandLink = container.querySelector(brandSelector);
        if (!brandLink) {
            return false;
        }

        let titleNodes = [];
        let actionNodes = [];
        let titleNode = titleSelector && container.querySelector(titleSelector);

        if (titleNode && brandLink.contains(titleNode)) {
            titleNodes.push(titleNode);
        }

        Array.from(container.childNodes).forEach(node => {
            if (node === brandLink || (isElement(node) && node.contains(brandLink))) {
                if (node !== brandLink && isElement(node)) {
                    collectNestedActions(node, brandLink, titleNode, actionNodes);
                }
                if (!titleNode && node !== brandLink && isElement(node)) {
                    collectTitleFromBrandContainer(node, brandLink, titleNodes);
                }
                return;
            }
            if (titleNode && (node === titleNode || (isElement(node) && node.contains(titleNode)))) {
                if (node !== titleNode && isElement(node)) {
                    titleNodes.push(titleNode);
                } else {
                    titleNodes.push(node);
                }
                return;
            }
            if (isActionNode(node, brandLink)) {
                actionNodes.push(node);
                return;
            }
            if (!isBlankNode(node)) {
                titleNodes.push(node);
            }
        });

        rebuildHeader(container, brandLink, titleNodes, actionNodes);
        return true;
    }

    function normalizePanelHeading(header) {
        let container = header.querySelector('.panel-title') || header;
        let brandLink = container.querySelector('.x-a-high, .brand-link, .header-link');
        if (!brandLink) {
            return false;
        }

        let titleNodes = [];
        let actionNodes = [];

        Array.from(container.childNodes).forEach(node => {
            if (node === brandLink || (isElement(node) && node.contains(brandLink))) {
                if (node !== brandLink && isElement(node)) {
                    collectTitleFromBrandContainer(node, brandLink, titleNodes);
                }
                return;
            }
            if (isActionNode(node, brandLink)) {
                actionNodes.push(node);
                return;
            }
            if (!isBlankNode(node)) {
                titleNodes.push(node);
            }
        });

        header.classList.add('jh-unified-header');
        rebuildHeader(container, brandLink, titleNodes, actionNodes);
        return true;
    }

    function normalizePageHeader(header) {
        header.classList.add('jh-unified-header');
        return normalizeFlatContainer(header, '.header-link', '.page-title-suffix');
    }

    function normalizeToolHeader() {
        if (!document.body || !document.body.classList.contains('jh-modern')) {
            return;
        }

        let header = document.querySelector('.main-navbar, .page-header, .panel-heading');
        if (!header || header.classList.contains('jh-unified-header')) {
            return;
        }

        document.body.classList.add('jh-tool-header-page');

        let wrapper = header.closest('.wrapper');
        if (wrapper && wrapper.nextElementSibling && wrapper.nextElementSibling.matches('main.container')) {
            wrapper.classList.add('jh-header-only-wrapper');
        }

        if (header.classList.contains('main-navbar')) {
            header.classList.add('jh-unified-header');
            normalizeFlatContainer(header, '.brand-link', '.brand-subtitle');
            return;
        }
        if (header.classList.contains('page-header')) {
            normalizePageHeader(header);
            return;
        }
        normalizePanelHeading(header);
    }

    /* ---------- 启动 ---------- */

    applyToolIdentity();
    composeTimestampLayout();
    initDarkMode();
    normalizeToolHeader();
})();
