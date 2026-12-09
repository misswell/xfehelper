import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const scriptPath = path.resolve('apps/password/index.js');
const scriptSource = fs.readFileSync(scriptPath, 'utf8');

/**
 * 用真实 index.js 的 Vue 配置跑测试：
 * 只替换 Vue 构造函数（捕获 options）、localStorage、少量 DOM 钩子，
 * 其余逻辑（恢复、校验、生成、保存）全部走页面里的真实代码。
 */
function boot(initialStore = {}) {
    const store = { ...initialStore };
    let config = null;

    function VueStub(options) {
        config = options;
    }

    const document = {
        createElement: () => ({
            value: '',
            style: {},
            setAttribute() {},
            select() {}
        }),
        body: { appendChild() {}, removeChild() {} },
        execCommand: () => true
    };

    const sandbox = {
        console,
        Vue: VueStub,
        document,
        navigator: {},
        setTimeout: (fn, ms) => setTimeout(fn, ms),
        clearTimeout: id => clearTimeout(id),
        localStorage: {
            getItem: key => (key in store ? store[key] : null),
            setItem: (key, value) => { store[key] = String(value); },
            removeItem: key => { delete store[key]; }
        }
    };
    sandbox.window = sandbox;
    sandbox.globalThis = sandbox;

    const listeners = {};
    sandbox.addEventListener = (type, handler) => {
        (listeners[type] = listeners[type] || []).push(handler);
    };
    sandbox.removeEventListener = (type, handler) => {
        listeners[type] = (listeners[type] || []).filter(item => item !== handler);
    };

    vm.runInNewContext(scriptSource, sandbox, { filename: scriptPath });

    const instance = JSON.parse(JSON.stringify(config.data));
    Object.keys(config.methods).forEach(name => {
        instance[name] = config.methods[name].bind(instance);
    });

    const watchers = {};
    instance.$watch = (key, handler) => {
        (watchers[key] = watchers[key] || []).push(handler);
    };

    config.mounted.call(instance);

    return {
        instance,
        store,
        watchers,
        /** 模拟 Vue 的响应式：改值 + 触发该字段的 watch 回调 */
        set(key, value) {
            instance[key] = value;
            (watchers[key] || []).forEach(handler => handler(value));
        },
        /** 模拟 Vue 生命周期钩子调用 */
        beforeDestroy() {
            config.beforeDestroy.call(instance);
        },
        /** 触发在 window 上注册的事件 */
        fire(type) {
            (listeners[type] || []).forEach(handler => handler());
        }
    };
}

function storedOptions(store) {
    return JSON.parse(store['password:options'] || '{}');
}

describe('password tool remembers its options', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('keeps the built-in defaults when nothing is stored', () => {
        const ctx = boot();

        expect(ctx.instance.length).toBe(20);
        expect(ctx.instance.count).toBe(1);
        expect(ctx.instance.number).toBe(true);
        expect(ctx.instance.lowerLetter).toBe(true);
        expect(ctx.instance.upperLetter).toBe(true);
        expect(ctx.instance.specialChar).toBe(true);
        expect(ctx.instance.excludeAmbiguous).toBe(false);
        expect(ctx.instance.requireEach).toBe(true);
        expect(ctx.store).toEqual({});
    });

    it('watches every remembered field exactly once', () => {
        const ctx = boot();

        expect(Object.keys(ctx.watchers).sort()).toEqual([
            'count',
            'excludeAmbiguous',
            'length',
            'lowerLetter',
            'number',
            'requireEach',
            'specialChar',
            'upperLetter'
        ]);
        Object.values(ctx.watchers).forEach(handlers => {
            expect(handlers).toHaveLength(1);
        });
    });

    it('saves the checkbox and number changes after the debounce delay', () => {
        const ctx = boot();

        ctx.set('number', false);
        ctx.set('upperLetter', false);
        ctx.set('excludeAmbiguous', true);
        ctx.set('requireEach', false);
        ctx.set('length', 32);
        ctx.set('count', 5);

        // 防抖窗口内还没落盘
        expect(ctx.store['password:options']).toBeUndefined();

        vi.advanceTimersByTime(200);

        expect(storedOptions(ctx.store)).toEqual({
            number: false,
            lowerLetter: true,
            upperLetter: false,
            specialChar: true,
            excludeAmbiguous: true,
            requireEach: false,
            length: 32,
            count: 5
        });
    });

    it('restores the remembered options and generates with them right away', () => {
        const ctx = boot({
            'password:options': JSON.stringify({
                number: false,
                lowerLetter: true,
                upperLetter: true,
                specialChar: false,
                excludeAmbiguous: false,
                requireEach: true,
                length: 32,
                count: 3
            })
        });

        expect(ctx.instance.length).toBe(32);
        expect(ctx.instance.count).toBe(3);
        expect(ctx.instance.number).toBe(false);
        expect(ctx.instance.specialChar).toBe(false);

        // 打开即按记住的配置生成：3 条、每条 32 位、且不含数字与符号
        expect(ctx.instance.passwords).toHaveLength(3);
        ctx.instance.passwords.forEach(password => {
            expect(password).toHaveLength(32);
            expect(password).toMatch(/^[A-Za-z]+$/);
        });
    });

    it('ignores unusable stored values but still applies the valid ones', () => {
        const ctx = boot({
            'password:options': JSON.stringify({
                number: 'yes',
                length: 999,
                count: 0,
                requireEach: false
            })
        });

        expect(ctx.instance.number).toBe(true);
        expect(ctx.instance.length).toBe(20);
        expect(ctx.instance.count).toBe(1);
        expect(ctx.instance.requireEach).toBe(false);
    });

    it('survives a corrupted stored payload', () => {
        const ctx = boot({ 'password:options': '{not-json' });

        expect(ctx.instance.length).toBe(20);
        expect(ctx.instance.passwords).toHaveLength(1);
    });

    it('falls back to the default charsets when all four were unchecked', () => {
        const ctx = boot({
            'password:options': JSON.stringify({
                number: false,
                lowerLetter: false,
                upperLetter: false,
                specialChar: false,
                length: 24,
                count: 2
            })
        });

        expect(ctx.instance.number).toBe(true);
        expect(ctx.instance.lowerLetter).toBe(true);
        expect(ctx.instance.upperLetter).toBe(true);
        expect(ctx.instance.specialChar).toBe(true);
        // 其余记住的项照常生效
        expect(ctx.instance.length).toBe(24);
        expect(ctx.instance.count).toBe(2);
    });

    it('never stores the generated password or its history', () => {
        const ctx = boot();

        ctx.set('length', 24);
        vi.advanceTimersByTime(200);

        const keys = Object.keys(ctx.store);
        expect(keys).toEqual(['password:options']);
        const payload = ctx.store['password:options'];
        expect(payload).not.toContain(ctx.instance.primary);
        expect(payload).not.toContain('history');
    });

    it('drops the stored payload once the options are back to defaults', () => {
        const ctx = boot({
            'password:options': JSON.stringify({
                number: true,
                lowerLetter: true,
                upperLetter: true,
                specialChar: true,
                excludeAmbiguous: true,
                requireEach: true,
                length: 20,
                count: 1
            })
        });

        expect(ctx.store['password:options']).toBeDefined();

        ctx.set('excludeAmbiguous', false);
        vi.advanceTimersByTime(200);

        expect(ctx.store['password:options']).toBeUndefined();
    });

    it('resetOptions clears storage, restores defaults and regenerates', () => {
        const ctx = boot({
            'password:options': JSON.stringify({
                number: false,
                lowerLetter: false,
                upperLetter: true,
                specialChar: false,
                excludeAmbiguous: true,
                requireEach: false,
                length: 40,
                count: 4
            }),
            'password:special-chars': '###'
        });

        expect(ctx.instance.length).toBe(40);

        ctx.instance.resetOptions();

        expect(ctx.instance.length).toBe(20);
        expect(ctx.instance.count).toBe(1);
        expect(ctx.instance.number).toBe(true);
        expect(ctx.instance.lowerLetter).toBe(true);
        expect(ctx.instance.specialChar).toBe(true);
        expect(ctx.instance.excludeAmbiguous).toBe(false);
        expect(ctx.instance.requireEach).toBe(true);
        expect(ctx.instance.customSpecialChar).toBe(ctx.instance.defaultSpecialChar);

        vi.advanceTimersByTime(200);
        expect(ctx.store['password:options']).toBeUndefined();
        expect(ctx.store['password:special-chars']).toBeUndefined();
        expect(ctx.instance.passwords).toHaveLength(1);
    });

    it('flushes a pending save when the page goes away', () => {
        const ctx = boot();

        ctx.set('count', 6);
        expect(ctx.store['password:options']).toBeUndefined();

        // 不等防抖到期，直接走 beforeDestroy 的收尾
        ctx.beforeDestroy();

        expect(storedOptions(ctx.store).count).toBe(6);
    });

    it('flushes a pending save on pagehide', () => {
        const ctx = boot();

        ctx.set('upperLetter', false);
        expect(ctx.store['password:options']).toBeUndefined();

        ctx.fire('pagehide');

        expect(storedOptions(ctx.store).upperLetter).toBe(false);
    });
});
