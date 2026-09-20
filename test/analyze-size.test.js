import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { analyze, groupOf, walkFiles } = require('../scripts/analyze-size.js');

const tempRoots = [];

function makeFixture() {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jh-analyze-size-'));
    tempRoots.push(root);
    const apps = path.join(root, 'apps');
    const write = (rel, content) => {
        const full = path.join(apps, rel);
        fs.mkdirSync(path.dirname(full), { recursive: true });
        fs.writeFileSync(full, content);
    };
    write('manifest.json', JSON.stringify({ version: '1.2.3' }));
    write('background/background.js', 'console.log(1);');
    write('static/css/bootstrap.min.css', '.a{}'.repeat(50));
    write('static/vendor/vue/vue.js', 'var a=1;');
    write('static/img/icon-16.png', Buffer.from([1, 2, 3, 4]));
    write('json-format/index.js', 'let x = 1;');
    write('chart-maker/lib/chart.min.js', 'let y = 2;');
    return apps;
}

afterAll(() => {
    tempRoots.forEach(root => fs.rmSync(root, { recursive: true, force: true }));
});

describe('scripts/analyze-size', () => {
    it('把包内文件归到 core / shared / vendor / tool 四类', () => {
        expect(groupOf('manifest.json')).toBe('core:manifest');
        expect(groupOf('background/background.js')).toBe('core:background');
        expect(groupOf('dynamic/sandbox.html')).toBe('core:dynamic');
        expect(groupOf('static/css/js-helper.css')).toBe('shared:css');
        expect(groupOf('static/js/tool-shell.js')).toBe('shared:js');
        expect(groupOf('static/vendor/codemirror/codemirror.js')).toBe('vendor:codemirror');
        expect(groupOf('json-format/index.js')).toBe('tool:json-format');
        expect(groupOf('chart-maker/lib/chart.min.js')).toBe('tool:chart-maker');
    });

    it('walkFiles 返回相对构建目录的正斜杠路径', () => {
        const apps = makeFixture();

        expect(walkFiles(apps)).toEqual([
            'background/background.js',
            'chart-maker/lib/chart.min.js',
            'json-format/index.js',
            'manifest.json',
            'static/css/bootstrap.min.css',
            'static/img/icon-16.png',
            'static/vendor/vue/vue.js',
        ]);
    });

    it('analyze 汇总原始与压缩字节，并按分组给出贡献', () => {
        const apps = makeFixture();
        const report = analyze(apps);

        expect(report.files).toHaveLength(7);
        expect(report.totals.files).toBe(7);
        expect(report.groups['tool:chart-maker'].files).toBe(1);
        expect(report.groups['core:dynamic']).toBeUndefined();

        const css = report.files.find(f => f.path === 'static/css/bootstrap.min.css');
        expect(css.raw).toBe(200);
        expect(css.zip).toBeGreaterThan(0);
        expect(report.groups['shared:css'].raw).toBe(css.raw);
    });

    it('压缩估算对可压缩文本明显小于原始，对二进制几乎不变', () => {
        const apps = makeFixture();
        const report = analyze(apps);
        const byPath = Object.fromEntries(report.files.map(f => [f.path, f]));

        expect(byPath['static/css/bootstrap.min.css'].zip)
            .toBeLessThan(byPath['static/css/bootstrap.min.css'].raw / 2);
        expect(byPath['static/img/icon-16.png'].zip)
            .toBeGreaterThan(byPath['static/img/icon-16.png'].raw);
    });
});
