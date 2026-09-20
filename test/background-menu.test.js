import fs from 'fs';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import toolMap from '../apps/background/tools.js';

const MENU_TOOL_NAMES = Object.keys(toolMap);

function createStorageSeed(toolNames = MENU_TOOL_NAMES) {
    const seed = {
        'DYNAMIC_MENU:setting': '0'
    };

    const enabledTools = new Set(toolNames);

    toolNames.forEach((toolName, index) => {
        seed[`DYNAMIC_TOOL:${toolName}`] = String(index + 1);
        seed[`DYNAMIC_MENU:${toolName}`] = '1';
    });

    // 缺失键现在代表“首次启动，等待自动启用”。小菜单测试需要显式
    // 关闭未选中的工具，才能模拟用户已经筛选过工具的持久化状态。
    MENU_TOOL_NAMES.forEach(toolName => {
        if (!enabledTools.has(toolName)) {
            seed[`DYNAMIC_TOOL:${toolName}`] = 0;
            seed[`DYNAMIC_MENU:${toolName}`] = '0';
        }
    });

    return seed;
}

function createChromeMock(storageSeed = createStorageSeed()) {
    const createdMenus = [];
    const clickListeners = [];
    const scriptCalls = [];
    const storageData = { ...storageSeed };

    const getStorage = (keys, callback) => {
        if (keys === null) {
            callback({ ...storageData });
            return;
        }

        if (Array.isArray(keys)) {
            const result = {};
            keys.forEach(key => {
                if (Object.prototype.hasOwnProperty.call(storageData, key)) {
                    result[key] = storageData[key];
                }
            });
            callback(result);
            return;
        }

        if (typeof keys === 'string') {
            callback({ [keys]: storageData[keys] });
            return;
        }

        callback({});
    };

    const chromeMock = {
        runtime: {
            lastError: null,
            getManifest: () => ({ homepage_url: 'https://jshelper.com/' }),
            openOptionsPage: vi.fn()
        },
        contextMenus: {
            create: vi.fn((item, callback) => {
                createdMenus.push({ ...item });
                callback && callback();
            }),
            removeAll: vi.fn(callback => {
                createdMenus.length = 0;
                callback && callback();
            }),
            onClicked: {
                addListener: vi.fn(listener => clickListeners.push(listener))
            }
        },
        scripting: {
            executeScript: vi.fn((opts, callback) => {
                scriptCalls.push(opts);
                const result = [{ result: opts.args ? opts.args[0] : undefined }];
                callback && callback(result);
                return Promise.resolve(result);
            })
        },
        storage: {
            local: {
                get: vi.fn(getStorage),
                set: vi.fn((items, callback) => {
                    Object.assign(storageData, items);
                    callback && callback();
                }),
                remove: vi.fn((keys, callback) => {
                    [].concat(keys).forEach(key => delete storageData[key]);
                    callback && callback();
                })
            }
        }
    };

    return { chromeMock, createdMenus, clickListeners, scriptCalls };
}

async function flushPromises(times = 5) {
    for (let i = 0; i < times; i++) {
        await Promise.resolve();
    }
}

async function loadAndRebuildMenu() {
    vi.resetModules();
    const menuModule = await import('../apps/background/menu.js');
    menuModule.default.rebuild();
    await vi.advanceTimersByTimeAsync(100);
    await flushPromises();
    return menuModule.default;
}

function getChildMenus(createdMenus) {
    return createdMenus.filter(item => item.parentId === 'jhm_main' && item.type !== 'separator');
}

function getToolMenus(createdMenus) {
    return createdMenus.filter(item => item.type !== 'separator' && String(item.id || '').startsWith('jhm_c'));
}

function clickMenuByText(createdMenus, clickListeners, text, info = {}, tab = { id: 7, url: 'https://example.com/' }) {
    const item = getToolMenus(createdMenus).find(menu => menu.title === text);
    expect(item, `missing menu item: ${text}`).toBeTruthy();
    clickListeners.forEach(listener => listener({ menuItemId: item.id, ...info }, tab));
}

describe('background context menu wiring', () => {
    let chromeState;

    beforeEach(() => {
        vi.useFakeTimers();
        chromeState = createChromeMock();
        globalThis.chrome = chromeState.chromeMock;
        globalThis.JsHelperBg = {
            DynamicToolRunner: vi.fn()
        };
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
        delete globalThis.chrome;
        delete globalThis.JsHelperBg;
    });

    it('creates a child menu for every configured built-in menu item', async () => {
        await loadAndRebuildMenu();

        const toolTitles = getToolMenus(chromeState.createdMenus).map(item => item.title);
        const expectedTitles = MENU_TOOL_NAMES.flatMap(toolName => {
            return toolMap[toolName].menuConfig.map(menu => menu.text);
        });

        expectedTitles.forEach(title => {
            expect(toolTitles).toContain(title);
        });
        expect(toolTitles).toHaveLength(expectedTitles.length);
        expect(toolTitles).not.toContain('J  JSON格式化');
        expect(toolTitles).not.toContain('FMT  代码美化工具');
        expect(toolTitles).not.toContain('SET  XFeHelper设置');
    });

    it('groups large menu sets by task family instead of flooding the root menu', async () => {
        await loadAndRebuildMenu();

        const rootTitles = getChildMenus(chromeState.createdMenus).map(item => item.title);
        expect(rootTitles).toEqual([
            '文本与代码',
            '编解码转换',
            '页面与调试',
            '二维码与图像',
            '效率与生成'
        ]);

        const jsonMenu = getToolMenus(chromeState.createdMenus).find(menu => menu.title === 'JSON格式化');
        const screenshotMenu = getToolMenus(chromeState.createdMenus).find(menu => menu.title === '网页截屏工具');

        expect(jsonMenu.parentId).toBe('jhm_g_text-code');
        expect(screenshotMenu.parentId).toBe('jhm_g_page-debug');
    });

    it('keeps small menu sets flat for direct access', async () => {
        chromeState = createChromeMock(createStorageSeed(['json-format', 'qr-code']));
        globalThis.chrome = chromeState.chromeMock;

        await loadAndRebuildMenu();

        const rootTitles = getChildMenus(chromeState.createdMenus).map(item => item.title);
        expect(rootTitles).toContain('JSON格式化');
        expect(rootTitles).toContain('二维码生成器');
        expect(rootTitles).not.toContain('文本与代码');
    });

    it('maps every menu tool to an existing page or noPage content script', () => {
        MENU_TOOL_NAMES.forEach(toolName => {
            const tool = toolMap[toolName];
            if (tool.noPage) {
                expect(
                    fs.existsSync(path.resolve(`apps/${toolName}/content-script.js`)),
                    `${toolName} noPage content script should exist`
                ).toBe(true);
                return;
            }

            expect(
                fs.existsSync(path.resolve(`apps/${toolName}/index.html`)),
                `${toolName} menu page should exist`
            ).toBe(true);
        });
    });

    it('dispatches noPage tools through the page-injection runner path', async () => {
        await loadAndRebuildMenu();

        ['screenshot', 'color-picker', 'grid-ruler', 'page-timing'].forEach(toolName => {
            clickMenuByText(
                chromeState.createdMenus,
                chromeState.clickListeners,
                toolMap[toolName].menuConfig[0].text
            );
            expect(globalThis.JsHelperBg.DynamicToolRunner).toHaveBeenLastCalledWith(expect.objectContaining({
                tool: toolName,
                noPage: true
            }));
        });
    });

    it('forwards right-click content into tools that consume page context', async () => {
        await loadAndRebuildMenu();

        clickMenuByText(
            chromeState.createdMenus,
            chromeState.clickListeners,
            'JSON格式化',
            { selectionText: '{"a":1}' }
        );
        expect(globalThis.JsHelperBg.DynamicToolRunner).toHaveBeenLastCalledWith({
            tool: 'json-format',
            withContent: '{"a":1}'
        });

        clickMenuByText(
            chromeState.createdMenus,
            chromeState.clickListeners,
            '字符串编解码',
            { linkUrl: 'https://example.com/a?b=1', selectionText: 'ignored' }
        );
        expect(globalThis.JsHelperBg.DynamicToolRunner).toHaveBeenLastCalledWith({
            tool: 'en-decode',
            withContent: 'https://example.com/a?b=1'
        });

        clickMenuByText(
            chromeState.createdMenus,
            chromeState.clickListeners,
            '二维码生成器',
            { srcUrl: 'https://example.com/image.png', pageUrl: 'https://example.com/' }
        );
        expect(globalThis.JsHelperBg.DynamicToolRunner).toHaveBeenLastCalledWith({
            tool: 'qr-code',
            withContent: 'https://example.com/image.png'
        });

        clickMenuByText(
            chromeState.createdMenus,
            chromeState.clickListeners,
            '图片与base64',
            { srcUrl: 'https://example.com/image.png' }
        );
        expect(globalThis.JsHelperBg.DynamicToolRunner).toHaveBeenLastCalledWith(expect.objectContaining({
            tool: 'image-base64',
            withContent: 'https://example.com/image.png'
        }));

        clickMenuByText(
            chromeState.createdMenus,
            chromeState.clickListeners,
            '时间戳计算器',
            { selectionText: '1699999999' }
        );
        expect(globalThis.JsHelperBg.DynamicToolRunner).toHaveBeenLastCalledWith({
            tool: 'datetime-calc',
            withContent: '1699999999'
        });
    });

    it('injects the qr-code decoder content script from the image context menu', async () => {
        await loadAndRebuildMenu();

        clickMenuByText(
            chromeState.createdMenus,
            chromeState.clickListeners,
            '二维码解码器',
            { srcUrl: 'https://example.com/qr.png' }
        );

        expect(chromeState.chromeMock.scripting.executeScript).toHaveBeenCalledWith(
            expect.objectContaining({
                target: { tabId: 7, allFrames: false },
                files: ['qr-code/content-script.js'],
                injectImmediately: true
            })
        );
    });

    it('keeps noPage execution resilient by injecting content scripts before invoking page functions', () => {
        const backgroundSource = fs.readFileSync(path.resolve('apps/background/background.js'), 'utf8');
        const start = backgroundSource.indexOf('if (configs.noPage)');
        const end = backgroundSource.indexOf('let tabs = await _queryTabs({currentWindow: true});', start);
        const noPageBranch = backgroundSource.slice(start, end);

        expect(start).toBeGreaterThan(-1);
        expect(end).toBeGreaterThan(start);
        expect(noPageBranch).toContain('contentScriptJs');
        expect(noPageBranch).toContain('toolInfo._devTool');
        expect(noPageBranch).toContain('Awesome.getContentScript(tool)');
        expect(noPageBranch).toContain('_getContentScriptFiles(tool)');
        expect(noPageBranch).toContain("tool.replace(/[-_]/g, '')");
        expect(noPageBranch).toContain("toolFunc + 'ContentScript'");
        expect(noPageBranch).toContain("toolFunc + 'NoPage'");
    });

    it('lets datetime-calc consume selected text passed from the menu', () => {
        const source = fs.readFileSync(path.resolve('apps/datetime-calc/index.js'), 'utf8');

        expect(source).toContain('loadContextMenuContent');
        expect(source).toContain("thing: 'request-page-content'");
        expect(source).toContain('applySmartParserInput');
        expect(source).toContain("this.setActiveTab('smart-parser')");
    });

    it('does not ship the removed mind-map and dev-platform tools', () => {
        // 脑图工具(naotu) 与 工具开发平台(devtools) 已整体下线，页面与注册项都不应回来
        ['naotu', 'devtools'].forEach(tool => {
            expect(toolMap).not.toHaveProperty(tool);
            expect(fs.existsSync(path.resolve(`apps/${tool}`))).toBe(false);
        });

        const toolsSource = fs.readFileSync(path.resolve('apps/background/tools.js'), 'utf8');
        expect(toolsSource).not.toContain('toolMap[\'naotu\']');
        expect(toolsSource).not.toContain('toolMap[\'devtools\']');

        // 动态安装工具的运行时（_devTool）服务于工具市场，必须保留
        const menuSource = fs.readFileSync(path.resolve('apps/background/menu.js'), 'utf8');
        expect(menuSource).toContain("_devTool");
        expect(menuSource).not.toContain("'devtools'");
        expect(menuSource).not.toContain("'naotu'");
    });
});
