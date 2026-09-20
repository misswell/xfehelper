import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { describe, it, expect } from 'vitest';

const htmlPath = path.resolve('apps/uuid-gen/index.html');
const scriptPath = path.resolve('apps/uuid-gen/index.js');
const htmlSource = fs.readFileSync(htmlPath, 'utf8');
const scriptSource = fs.readFileSync(scriptPath, 'utf8');

/**
 * 从真实 HTML 解析控件定义（默认值 / min / max / option 列表），
 * 这样测试用的是页面里真实存在的控件，而不是测试自己编的一套。
 */
function readControls() {
    const controls = {};

    for (const tag of htmlSource.match(/<input\b[^>]*>/g) || []) {
        const id = (tag.match(/\bid="([^"]+)"/) || [])[1];
        if (!id) continue;
        controls[id] = {
            tagName: 'INPUT',
            value: (tag.match(/\bvalue="([^"]*)"/) || [, ''])[1],
            min: (tag.match(/\bmin="([^"]*)"/) || [, ''])[1],
            max: (tag.match(/\bmax="([^"]*)"/) || [, ''])[1],
            options: []
        };
    }

    for (const match of htmlSource.matchAll(/<select\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)) {
        const options = [...match[2].matchAll(/<option\b([^>]*)>/g)].map(option => ({
            value: (option[1].match(/\bvalue="([^"]*)"/) || [, ''])[1],
            selected: /\bselected\b/.test(option[1])
        }));
        // 浏览器里没有 selected 的 select 取第一个 option
        const current = options.find(option => option.selected) || options[0];
        controls[match[1]] = {
            tagName: 'SELECT',
            value: current ? current.value : '',
            min: '',
            max: '',
            options: options.map(option => option.value)
        };
    }

    // 其余带 id 的元素（textarea / button / 结果容器等）脚本也会取，
    // 统一兜底建出来，否则 getElementById 会拿到 null
    for (const match of htmlSource.matchAll(/\bid="([^"]+)"/g)) {
        const id = match[1];
        if (controls[id]) continue;
        controls[id] = { tagName: 'DIV', value: '', min: '', max: '', options: [] };
    }

    return controls;
}

function createElement(definition) {
    const listeners = {};
    return {
        tagName: definition.tagName,
        id: '',
        value: definition.value,
        min: definition.min,
        max: definition.max,
        options: definition.options.map(value => ({ value })),
        textContent: '',
        style: {},
        className: '',
        listeners,
        addEventListener(type, handler) {
            (listeners[type] = listeners[type] || []).push(handler);
        },
        select() {},
        appendChild() {}
    };
}

/** 用真实 HTML 的控件定义 + 传入的 localStorage 初始数据跑一遍工具脚本 */
function boot(initialStore = {}) {
    const definitions = readControls();
    const elements = {};
    Object.keys(definitions).forEach(id => {
        elements[id] = createElement(definitions[id]);
        elements[id].id = id;
    });

    const store = { ...initialStore };
    const sandbox = {
        console,
        store,
        alert() {},
        crypto: {
            randomUUID: () => 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
            getRandomValues: array => array
        },
        localStorage: {
            getItem: key => (key in store ? store[key] : null),
            setItem: (key, value) => { store[key] = String(value); },
            removeItem: key => { delete store[key]; }
        },
        document: {
            getElementById: id => elements[id] || null,
            querySelectorAll: () => [],
            createElement: () => createElement({ tagName: 'DIV', options: [] }),
            head: { appendChild() {} }
        },
        chrome: {
            runtime: { sendMessage() {}, openOptionsPage() {} }
        }
    };
    sandbox.window = sandbox;
    sandbox.globalThis = sandbox;

    vm.runInNewContext(scriptSource, sandbox, { filename: scriptPath });
    return { elements, store };
}

function fire(element, type) {
    (element.listeners[type] || []).forEach(handler => handler({ target: element }));
}

describe('uuid-gen remembers its configuration', () => {
    it('falls back to the markup defaults when nothing is stored yet', () => {
        const { elements, store } = boot();

        expect(elements.uuidCount.value).toBe('5');
        expect(elements.uuidFormat.value).toBe('standard');
        expect(store).toEqual({});
    });

    it('persists count and output format into uuidgen: keys', () => {
        const { elements, store } = boot();

        elements.uuidCount.value = '7';
        fire(elements.uuidCount, 'input');
        elements.uuidFormat.value = 'upper';
        fire(elements.uuidFormat, 'change');

        expect(store['uuidgen:uuid-count']).toBe('7');
        expect(store['uuidgen:uuid-format']).toBe('upper');
    });

    it('restores the remembered count and format, and the first render uses them', () => {
        const { elements } = boot({
            'uuidgen:uuid-count': '7',
            'uuidgen:uuid-format': 'upper'
        });

        expect(elements.uuidCount.value).toBe('7');
        expect(elements.uuidFormat.value).toBe('upper');
        // 打开即按记住的配置生成：7 行、且已转大写
        const lines = elements.uuidResult.value.split('\n');
        expect(lines).toHaveLength(7);
        expect(lines[0]).toBe('AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE');
    });

    it('remembers the other generator inputs too', () => {
        const { elements, store } = boot();

        elements.machineId.value = '5';
        elements.datacenterId.value = '9';
        elements.snowflakeCount.value = '3';
        elements.nanoIdLength.value = '32';
        elements.nanoIdCount.value = '2';
        ['machineId', 'datacenterId', 'snowflakeCount', 'nanoIdLength', 'nanoIdCount'].forEach(id => {
            fire(elements[id], 'input');
        });

        expect(store).toEqual({
            'uuidgen:machine-id': '5',
            'uuidgen:datacenter-id': '9',
            'uuidgen:snowflake-count': '3',
            'uuidgen:nano-id-length': '32',
            'uuidgen:nano-id-count': '2'
        });
    });

    it('never stores an empty, non-numeric or out-of-range value', () => {
        const { elements, store } = boot({ 'uuidgen:uuid-count': '7' });

        // 删到一半的空值 / 越界值 / 非数字，都保持已记住的合法值不变
        ['', '999', 'abc', '0', '-3'].forEach(value => {
            elements.uuidCount.value = value;
            fire(elements.uuidCount, 'input');
            expect(store['uuidgen:uuid-count']).toBe('7');
        });
    });

    it('ignores an unusable stored value and keeps the markup default', () => {
        const { elements, store } = boot({
            'uuidgen:uuid-count': '999',
            'uuidgen:uuid-format': 'not-a-format',
            'uuidgen:snowflake-count': '3'
        });

        expect(elements.uuidCount.value).toBe('5');
        expect(elements.uuidFormat.value).toBe('standard');
        // 同一次恢复里合法的那项照常生效，证明恢复逻辑确实执行过，
        // 而不是「什么都没恢复」碰巧等于默认值
        expect(elements.snowflakeCount.value).toBe('3');
        expect(store['uuidgen:uuid-count']).toBe('999');
    });

    it('restores before the initial generate call', () => {
        const restoreIndex = scriptSource.indexOf('restoreConfig();');
        const generateIndex = scriptSource.indexOf('\n    generateUUIDs();');

        expect(restoreIndex).toBeGreaterThan(-1);
        expect(generateIndex).toBeGreaterThan(-1);
        expect(restoreIndex).toBeLessThan(generateIndex);
    });
});
