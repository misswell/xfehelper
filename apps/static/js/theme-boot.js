/**
 * XFeHelper 主题引导（主题 = 视觉语言，与「夜间模式」是两个正交维度）
 *
 * 必须在 <head> 中同步执行：在首次绘制之前把主题写到
 * <html data-jh-theme="...">，避免打开页面时先渲染默认主题再跳变。
 *
 * 取值优先级：
 *   1. localStorage.JH_THEME —— 由设置页在保存时镜像，可同步读取；
 *   2. chrome.storage.local.JH_THEME —— 首次安装或被清理后的异步兜底。
 *
 * 同时对外暴露 window.JHTheme，供设置页做即时预览；本文件自身监听
 * storage 变更，所以任何已打开的页面都会跟随设置实时切换。
 */
(function (root) {
    var KEY = 'JH_THEME';
    var DEFAULT_THEME = 'classic';
    var THEMES = ['classic', 'indigo'];

    function normalize(value) {
        var theme = String(value === undefined || value === null ? '' : value).toLowerCase();
        return THEMES.indexOf(theme) >= 0 ? theme : DEFAULT_THEME;
    }

    function readLocal() {
        try {
            var value = localStorage.getItem(KEY);
            return value === null ? null : normalize(value);
        } catch {
            // 隐私模式下 localStorage 可能不可用，交给 chrome.storage 兜底
            return null;
        }
    }

    function writeLocal(theme) {
        try {
            localStorage.setItem(KEY, theme);
        } catch {
            // 同上：写入失败不影响当前页面已经应用的主题
        }
    }

    function apply(theme) {
        theme = normalize(theme);
        var docEl = root.document && root.document.documentElement;
        if (!docEl) {
            return theme;
        }
        docEl.setAttribute('data-jh-theme', theme);
        docEl.classList.toggle('jh-theme-indigo', theme === 'indigo');
        docEl.classList.toggle('jh-theme-classic', theme !== 'indigo');
        return theme;
    }

    var localValue = readLocal();
    var current = apply(localValue === null ? DEFAULT_THEME : localValue);

    function commit(value, options) {
        options = options || {};
        var theme = normalize(value);
        var changed = theme !== current;
        current = apply(theme);
        writeLocal(theme);
        if (changed || options.force) {
            try {
                root.dispatchEvent(new root.CustomEvent('jh-theme-change', {
                    detail: {theme: theme}
                }));
            } catch {
                // 老浏览器不支持 CustomEvent 构造器时静默跳过通知
            }
        }
        return theme;
    }

    function set(theme) {
        return commit(theme);
    }

    function readChromeStorage(callback) {
        if (
            typeof chrome === 'undefined' ||
            !chrome.storage ||
            !chrome.storage.local ||
            !chrome.storage.local.get
        ) {
            return false;
        }
        try {
            chrome.storage.local.get([KEY], function (result) {
                callback(result ? result[KEY] : undefined);
            });
            return true;
        } catch {
            return false;
        }
    }

    // 同步来源缺失时，异步补齐一次（首次安装 / localStorage 被清理）。
    if (localValue === null) {
        var resolved = false;
        var fallback = function (value) {
            if (resolved) {
                return;
            }
            resolved = true;
            commit(value, {force: true});
        };
        if (readChromeStorage(fallback)) {
            root.setTimeout(function () {
                fallback(DEFAULT_THEME);
            }, 500);
        }
    }

    function watchStorage() {
        if (typeof root.addEventListener !== 'function') {
            return;
        }

        root.addEventListener('storage', function (event) {
            if (event.key === KEY && event.newValue !== null) {
                commit(event.newValue);
            }
        });

        if (
            typeof chrome === 'undefined' ||
            !chrome.storage ||
            !chrome.storage.onChanged ||
            !chrome.storage.onChanged.addListener
        ) {
            return;
        }

        chrome.storage.onChanged.addListener(function (changes, areaName) {
            if (areaName === 'local' && changes[KEY]) {
                commit(changes[KEY].newValue, {force: true});
            }
        });
    }

    watchStorage();

    root.JHTheme = {
        KEY: KEY,
        DEFAULT: DEFAULT_THEME,
        THEMES: THEMES,
        normalize: normalize,
        apply: apply,
        readLocal: readLocal,
        set: set,
        get current() {
            return current;
        }
    };
})(typeof window !== 'undefined' ? window : this);
