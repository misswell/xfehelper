import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';

import { buildPinyinIndex } from '../apps/static/js/pinyin-index.js';

function readSource(file) {
    return fs.readFileSync(path.resolve(file), 'utf8');
}

describe('popup and tool library search by pinyin', () => {
    it('indexes full pinyin, joined pinyin and initials for Chinese tool names', () => {
        const timestamp = buildPinyinIndex('时间(戳)转换');
        expect(timestamp).toContain('shi jian chuo zhuan huan');
        expect(timestamp).toContain('shijianchuo');
        expect(timestamp).toContain('sjczh');

        const json = buildPinyinIndex('Json美化工具');
        expect(json).toContain('mei hua gong ju');
        expect(json).toContain('mhg j'.replace(' ', ''));

        // 纯英文/数字名没有可映射汉字时不塞噪声
        expect(buildPinyinIndex('JWT 解码器')).toContain('jie ma qi');
        expect(buildPinyinIndex('')).toBe('');
    });

    it('keeps the popup search box in Lite mode too', () => {
        const popupHtml = readSource('apps/popup/index.html');
        const popupSource = readSource('apps/popup/index.js');

        expect(popupHtml).toContain('class="jh-search"');
        expect(popupHtml).not.toContain("v-if=\"uiMode !== 'lite'\"");
        expect(popupHtml).toContain('placeholder="搜索工具、拼音或首字母"');
        expect(popupSource).toContain("import { buildPinyinIndex } from '../static/js/pinyin-index.js';");
        expect(popupSource).toContain('buildPinyinIndex(tool.name)');
    });

    it('uses the same pinyin index in the tool library search', () => {
        const optionsSource = readSource('apps/options/index.js');

        expect(optionsSource).toContain("import { buildPinyinIndex } from '../static/js/pinyin-index.js';");
        expect(optionsSource).toContain('buildPinyinIndex(tool.name).indexOf(key) !== -1');
    });

    it('covers every Chinese character used by built-in tool names', () => {
        const toolsSource = readSource('apps/background/tools.js');
        const pinyinSource = readSource('apps/static/js/pinyin-index.js');
        const names = [...toolsSource.matchAll(/name:\s*'([^']+)'/g)].map(match => match[1]);
        const missing = new Set();

        names.forEach(name => {
            if (!buildPinyinIndex(name)) {
                missing.add(name);
            }
        });

        expect(names.length).toBeGreaterThan(30);
        expect([...missing]).toEqual([]);
        expect(pinyinSource).toContain('export function buildPinyinIndex');
    });
});
