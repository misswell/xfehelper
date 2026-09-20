import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

const BOOT_SOURCE = fs.readFileSync(path.resolve('apps/static/js/theme-boot.js'), 'utf8');
const THEME_CSS = fs.readFileSync(path.resolve('apps/static/css/jh-theme.css'), 'utf8');

/** 在最小 DOM 桩里执行 theme-boot.js，模拟同步首帧引导。 */
function runThemeBoot(options = {}) {
    const attributes = {};
    const classes = new Set();
    const storage = new Map();

    if (options.localTheme !== undefined && options.localTheme !== null) {
        storage.set('JH_THEME', options.localTheme);
    }

    const documentElement = {
        setAttribute(name, value) {
            attributes[name] = String(value);
        },
        getAttribute(name) {
            return Object.prototype.hasOwnProperty.call(attributes, name) ? attributes[name] : null;
        },
        classList: {
            toggle(name, force) {
                if (force) {
                    classes.add(name);
                } else {
                    classes.delete(name);
                }
            },
            contains(name) {
                return classes.has(name);
            }
        }
    };

    class FakeCustomEvent {
        constructor(type, init) {
            this.type = type;
            this.detail = init && init.detail;
        }
    }

    const window = {
        CustomEvent: FakeCustomEvent,
        document: {documentElement},
        localStorage: {
            getItem: key => (storage.has(key) ? storage.get(key) : null),
            setItem: (key, value) => storage.set(key, String(value))
        },
        listeners: {},
        addEventListener(type, handler) {
            (this.listeners[type] = this.listeners[type] || []).push(handler);
        },
        removeEventListener() {},
        dispatchEvent(event) {
            (this.listeners[event.type] || []).forEach(handler => handler(event));
        },
        setTimeout() {
            return 0;
        }
    };

    const context = {
        window,
        document: window.document,
        localStorage: window.localStorage,
        chrome: options.chrome
    };
    context.window.window = window;
    vm.createContext(context);
    vm.runInContext(BOOT_SOURCE, context);

    return {window, attributes, classes, storage};
}

function readPages() {
    const root = path.resolve('apps');
    const pages = [];
    const walk = dir => {
        fs.readdirSync(dir, {withFileTypes: true}).forEach(entry => {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                if (['vendor', 'lib', 'node_modules'].includes(entry.name)) {
                    return;
                }
                walk(full);
                return;
            }
            if (entry.name.endsWith('.html')) {
                pages.push(full);
            }
        });
    };
    walk(root);
    return pages;
}

describe('主题切换（JH_THEME）', () => {
    it('后台把 JH_THEME 作为字符串设置项，默认经典主题', () => {
        const source = fs.readFileSync(path.resolve('apps/background/background.js'), 'utf8');

        expect(source).toContain("JH_THEME: 'classic'");
        expect(source).toContain("const stringOptions = ['JH_UI_MODE', 'JSON_FORMAT_UI_MODE', 'JH_THEME'];");
    });

    it('设置页提供经典 / 靛蓝两个主题选项，并即时写入 JH_THEME', () => {
        const html = fs.readFileSync(path.resolve('apps/options/index.html'), 'utf8');
        const source = fs.readFileSync(path.resolve('apps/options/index.js'), 'utf8');

        expect(html).toContain('id="JH_THEME_CLASSIC"');
        expect(html).toContain('id="JH_THEME_INDIGO"');
        expect(html).toContain('@change="setThemeStyle(\'indigo\')"');
        expect(source).toContain("const JH_THEME = 'JH_THEME';");
        expect(source).toMatch(/setThemeStyle\(theme\)[\s\S]*chrome\.storage\.local\.set\(\{ \[JH_THEME\]: this\.themeStyle \}\)/);
        expect(source).toMatch(/applyThemeStyle\(value\)[\s\S]*window\.JHTheme\.apply\(theme\)/);
    });

    it('每个页面都在自己的样式表之后加载 jh-theme.css，并在头部引导主题', () => {
        const pages = readPages().filter(file => !/dynamic[\\/]sandbox\.html$/.test(file));
        // 下线脑图工具与工具开发平台（含其 hello-world 示例页）后为 34 个页面
        expect(pages.length).toBeGreaterThanOrEqual(34);

        pages.forEach(file => {
            const html = fs.readFileSync(file, 'utf8');
            const themeLink = html.indexOf('jh-theme.css');
            const bootScript = html.indexOf('static/js/theme-boot.js');

            expect(themeLink, file).toBeGreaterThan(-1);
            expect(bootScript, file).toBeGreaterThan(-1);

            // 主题样式表必须是最后一个样式表，否则无法覆盖页面自身规则
            const styleLinks = [...html.matchAll(/<link[^>]*rel=["']stylesheet["'][^>]*>/gi)];
            expect(styleLinks.length, file).toBeGreaterThan(0);
            expect(html.indexOf('jh-theme.css'), file).toBeGreaterThan(
                html.lastIndexOf('rel="stylesheet"', themeLink - 1)
            );

            // 引导脚本必须在 </head> 之前，保证首帧就带上主题
            expect(bootScript, file).toBeLessThan(html.indexOf('</head>'));
        });
    });

    it('主题样式表的所有规则都限定在 indigo 主题下，不影响经典主题', () => {
        const blocks = THEME_CSS
            .replace(/\/\*[\s\S]*?\*\//g, '')
            .split('}')
            .map(chunk => chunk.split('{')[0].trim())
            .filter(selector => selector && !selector.startsWith('@'));

        expect(blocks.length).toBeGreaterThan(10);
        blocks.forEach(selector => {
            expect(selector).toContain('data-jh-theme="indigo"');
        });
    });

    it('引导脚本：无本地记录时回落到经典主题', () => {
        const {attributes, classes} = runThemeBoot();

        expect(attributes['data-jh-theme']).toBe('classic');
        expect(classes.has('jh-theme-classic')).toBe(true);
        expect(classes.has('jh-theme-indigo')).toBe(false);
    });

    it('引导脚本：本地记录为 indigo 时首帧即应用靛蓝主题', () => {
        const {attributes, classes} = runThemeBoot({localTheme: 'indigo'});

        expect(attributes['data-jh-theme']).toBe('indigo');
        expect(classes.has('jh-theme-indigo')).toBe(true);
        expect(classes.has('jh-theme-classic')).toBe(false);
    });

    it('引导脚本：非法取值回落到经典主题', () => {
        expect(runThemeBoot({localTheme: 'neon'}).attributes['data-jh-theme']).toBe('classic');
        expect(runThemeBoot({localTheme: ''}).attributes['data-jh-theme']).toBe('classic');
    });

    it('引导脚本：JHTheme.set 同步写入属性与 localStorage，供设置页即时预览', () => {
        const {window, attributes, storage} = runThemeBoot();

        window.JHTheme.set('indigo');
        expect(attributes['data-jh-theme']).toBe('indigo');
        expect(storage.get('JH_THEME')).toBe('indigo');

        window.JHTheme.set('classic');
        expect(attributes['data-jh-theme']).toBe('classic');
        expect(storage.get('JH_THEME')).toBe('classic');
    });

    it('引导脚本：切换时广播 jh-theme-change，供页面做后续适配', () => {
        const {window, attributes} = runThemeBoot();
        const seen = [];
        window.addEventListener('jh-theme-change', event => seen.push(event.detail.theme));

        window.JHTheme.set('indigo');
        window.JHTheme.set('classic');
        window.JHTheme.set('classic');

        // 相同取值不重复广播
        expect(seen).toEqual(['indigo', 'classic']);
        expect(attributes['data-jh-theme']).toBe('classic');
    });

    it('引导脚本：订阅 chrome.storage.onChanged，已打开的页面跟随设置实时切换', () => {
        let listener = null;
        const chrome = {
            storage: {
                local: {get(keys, callback) { callback({}); }},
                onChanged: {addListener(fn) { listener = fn; }}
            }
        };

        const {attributes} = runThemeBoot({chrome, localTheme: 'classic'});
        expect(attributes['data-jh-theme']).toBe('classic');
        expect(typeof listener).toBe('function');

        listener({JH_THEME: {newValue: 'indigo'}}, 'local');
        expect(attributes['data-jh-theme']).toBe('indigo');

        // 其它存储区域的变更不应影响主题
        listener({JH_THEME: {newValue: 'classic'}}, 'sync');
        expect(attributes['data-jh-theme']).toBe('indigo');
    });

    it('引导脚本：本地无记录时从 chrome.storage.local 补齐', () => {
        let requested = null;
        const chrome = {
            storage: {
                local: {
                    get(keys, callback) {
                        requested = keys;
                        callback({JH_THEME: 'indigo'});
                    }
                },
                onChanged: {addListener() {}}
            }
        };

        const {attributes, storage} = runThemeBoot({chrome});

        expect(requested).toEqual(['JH_THEME']);
        expect(attributes['data-jh-theme']).toBe('indigo');
        expect(storage.get('JH_THEME')).toBe('indigo');
    });

    it('主题令牌覆盖了每个界面的变量族', () => {
        ['--jh-primary', '--jh-line', '--jh-popup-accent', '--jwt-accent', '--uuid-accent', '--jh-accent'].forEach(token => {
            expect(THEME_CSS).toContain(token + ':');
        });
    });
});
