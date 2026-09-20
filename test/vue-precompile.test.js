import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { afterAll, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const {
    precompile,
    extractElementHtml,
    readMountSelector,
    RENDER_FILE_NAME,
} = require('../scripts/vue-precompile.js');

const tempRoots = [];

function makeOutputCopy() {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'jh-vue-precompile-'));
    tempRoots.push(tempRoot);
    const outputRoot = path.join(tempRoot, 'apps');
    fs.cpSync(path.resolve('apps'), outputRoot, { recursive: true });
    return outputRoot;
}

afterAll(() => {
    tempRoots.forEach(root => fs.rmSync(root, { recursive: true, force: true }));
});

describe('scripts/vue-precompile', () => {
    it('extractElementHtml 支持嵌套同名标签与注释', () => {
        const html = '<div id="a"><div>inner</div><!-- <div>c</div> --></div><div id="b">x</div>';

        expect(extractElementHtml(html, 'a')).toBe('<div id="a"><div>inner</div><!-- <div>c</div> --></div>');
        expect(extractElementHtml(html, 'b')).toBe('<div id="b">x</div>');
        expect(extractElementHtml(html, 'missing')).toBeNull();
    });

    it('readMountSelector 只识别 new Vue 的 el 选择器', () => {
        expect(readMountSelector(path.resolve('apps/options/index.js'))).toBe('marketContainer');
        expect(readMountSelector(path.resolve('apps/byte-unit/index.js'))).toBe('pageContainer');
    });

    it('每个 Vue 工具页都会生成可执行的预编译 render，并注入启动脚本', () => {
        const outputRoot = makeOutputCopy();
        const result = precompile('apps', outputRoot);

        // 移除脑图工具与工具开发平台后为 25 个 Vue 工具页
        expect(result.pages).toBeGreaterThanOrEqual(25);
        expect(result.skipped).toContain('dynamic');

        let checked = 0;
        const walk = dir => {
            fs.readdirSync(dir, { withFileTypes: true }).forEach(entry => {
                const fullPath = path.join(dir, entry.name);
                if (entry.isDirectory()) {
                    walk(fullPath);
                    return;
                }
                if (entry.name !== RENDER_FILE_NAME) {
                    return;
                }

                const context = { window: {} };
                vm.createContext(context);
                vm.runInContext(fs.readFileSync(fullPath, 'utf8'), context);

                const registry = context.window.__JH_VUE_TEMPLATES__;
                const selectors = Object.keys(registry || {});
                expect(selectors.length, fullPath).toBe(1);

                const compiled = registry[selectors[0]];
                expect(typeof compiled.render, fullPath).toBe('function');
                expect(Array.isArray(compiled.staticRenderFns), fullPath).toBe(true);

                // render 必须是预编译产物，而不是 Vue 的 noop 空实现
                expect(String(compiled.render)).not.toMatch(/^function\s+O\s*\(/);

                const htmlPath = path.join(path.dirname(fullPath), 'index.html');
                const html = fs.readFileSync(htmlPath, 'utf8');
                expect(html, htmlPath).toContain('src="' + RENDER_FILE_NAME + '"');
                expect(html, htmlPath).toContain('src="../static/js/vue-csp.js"');

                checked += 1;
            });
        };
        walk(outputRoot);

        expect(checked).toBe(result.pages);
    });

    it('页面自带 render（totp-auth）时启动器不会覆盖', () => {
        const launcher = fs.readFileSync(path.resolve('apps/static/js/vue-csp.js'), 'utf8');
        expect(launcher).toContain('options.render');
        expect(launcher).toContain('window.__JH_VUE_TEMPLATES__');
    });
});
