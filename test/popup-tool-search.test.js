import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { matchPinyin, pinyinForms } from '../apps/static/js/jh-pinyin.js';

function readSource(file) {
    return fs.readFileSync(path.resolve(file), 'utf8');
}

const HAN = /[\u4e00-\u9fff]/;

// 工具名从 tools.js 源码里正则取，而不是 import toolMap：
// tools.js 末尾会在 Firefox 下 delete 掉 7 个工具，用 import 的结果做覆盖门禁会静默漏掉它们。
const TOOL_NAMES = [...readSource('apps/background/tools.js').matchAll(/name:\s*'([^']+)'/g)].map(m => m[1]);

// 复现 popup 的双通道过滤（apps/popup/index.js 的 filteredTools）。
// 这里 searchText 退化成工具名本身，验证的是拼音通道对结果集的实际影响。
function searchNames(keyword) {
    const key = String(keyword || '').trim().toLowerCase();
    if (!key) return TOOL_NAMES.slice();
    return TOOL_NAMES.filter(name => name.toLowerCase().includes(key) || matchPinyin(key, name));
}

describe('tool search pinyin matching', () => {
    it('词表覆盖 tools.js 里每一个工具名的汉字', () => {
        // 门禁的存在理由：拼音通道对新工具是静默失效的——漏一个字不会报错，
        // 只会让那个工具搜不到。新工具改名或加词表都必须从这里过。
        expect(TOOL_NAMES.length).toBeGreaterThanOrEqual(30);

        const offenders = [];
        TOOL_NAMES.forEach(name => {
            const forms = pinyinForms(name);
            for (const char of name) {
                if (!HAN.test(char)) continue;
                if (!pinyinForms(char).full) offenders.push(`${name} → ${char}`);
            }
            if (!forms.full || !forms.initials) offenders.push(`${name} → 形态为空`);
        });

        expect(offenders).toEqual([]);
    });

    it('全拼命中工具名', () => {
        expect(matchPinyin('youhou', '网页油猴工具')).toBe(true);
        expect(matchPinyin('meihua', 'Json美化工具')).toBe(true);
        expect(matchPinyin('erweima', '二维码/解码')).toBe(true);
        expect(matchPinyin('dongtaikouling', '2FA 动态口令')).toBe(true);
        expect(matchPinyin('haibaokuaisu', '海报快速生成')).toBe(true);
        // 多音字取工具名里的那个读音：还=huan、率=lv
        expect(matchPinyin('lilv', '贷(还)款利率')).toBe(true);
        expect(matchPinyin('pianzhu', '图片转Base64')).toBe(true);
    });

    it('拼音首字母命中工具名', () => {
        expect(matchPinyin('yh', '网页油猴工具')).toBe(true);
        expect(matchPinyin('ewm', '二维码/解码')).toBe(true);
        expect(matchPinyin('dtkl', '2FA 动态口令')).toBe(true);
        expect(matchPinyin('mh', 'Json美化工具')).toBe(true);
        expect(matchPinyin('wyzgbc', '网页栅格标尺')).toBe(true);
        expect(pinyinForms('2FA 动态口令')).toEqual({ full: '2fadongtaikouling', initials: '2dtkl' });
        expect(pinyinForms('网页油猴工具')).toEqual({ full: 'wangyeyouhougongju', initials: 'wyyhgj' });
    });

    it('空格只当分隔符，大小写不影响匹配', () => {
        expect(matchPinyin('you hou', '网页油猴工具')).toBe(true);
        expect(matchPinyin('YOUHOU', '网页油猴工具')).toBe(true);
        expect(matchPinyin('  dtkl  ', '2FA 动态口令')).toBe(true);
    });

    it('带数字的关键词和单字母不进入拼音通道', () => {
        // md5、base64 这类关键词由 searchText 的别名通道兜住（apps/popup/index.js 的 TOOL_ALIASES），
        // 让它们撞音节首字母只会捞回一堆无关工具；单字母几乎必然是噪声。
        expect(matchPinyin('md5', '二维码/解码')).toBe(false);
        expect(matchPinyin('base64', '图片转Base64')).toBe(false);
        expect(matchPinyin('b64', '图片转Base64')).toBe(false);
        expect(matchPinyin('2fa', '2FA 动态口令')).toBe(false);
        expect(matchPinyin('a', '二维码/解码')).toBe(false);
        expect(matchPinyin('j', '网页油猴工具')).toBe(false);
        expect(matchPinyin('', 'Json美化工具')).toBe(false);
        expect(matchPinyin('%%', 'Json美化工具')).toBe(false);
    });

    it('未收录的汉字不猜读音，也不会误命中', () => {
        expect(pinyinForms('貔貅')).toEqual({ full: '', initials: '' });
        expect(matchPinyin('pixiu', '貔貅工具')).toBe(false);
    });

    it('双通道过滤的结果集符合预期', () => {
        expect(searchNames('youhou')).toEqual(['网页油猴工具']);
        expect(searchNames('yh')).toEqual(['网页油猴工具', '网站性能优化']);
        expect(searchNames('ewm')).toEqual(['二维码/解码']);
        expect(searchNames('dtkl')).toEqual(['2FA 动态口令']);
        expect(searchNames('jmhgj')).toEqual(['Json美化工具']);
        expect(searchNames('mh')).toEqual(['Json美化工具', '代码美化工具']);
        expect(searchNames('lv')).toEqual(['贷(还)款利率']);
        // 原始子串通道不受拼音影响：中文名、英文名都还能搜到
        expect(searchNames('二维码')).toEqual(['二维码/解码']);
        expect(searchNames('json')).toEqual(['Json美化工具', '文本/JSON Diff', 'Excel转JSON']);
        expect(searchNames('base64')).toEqual(['图片转Base64']);
    });

    it('拼音模块保持零依赖（离线 + 包体约束）', () => {
        const source = readSource('apps/static/js/jh-pinyin.js');
        expect(source).not.toMatch(/\brequire\s*\(/);
        expect(source).not.toMatch(/^import .* from ['"][^.]/m);
    });
});

describe('popup search surface', () => {
    it('Lite 模式也渲染搜索框', () => {
        const html = readSource('apps/popup/index.html');
        // 曾经的形态是 <div v-if="uiMode !== 'lite'" class="jh-search">，Lite 是默认模式，
        // 等于点开图标就没有搜索。这里钉住开标签本身，不让它再被条件渲染回去。
        const openTag = html.match(/<div[^>]*class="jh-search"[^>]*>/);

        expect(openTag).not.toBeNull();
        expect(openTag[0]).toBe('<div class="jh-search">');
        expect(html).toContain('placeholder="搜索工具、拼音或首字母"');
    });

    it('popup 过滤走 matchPinyin，且与原始子串通道并存', () => {
        const source = readSource('apps/popup/index.js');
        expect(source).toContain(`import { matchPinyin } from '../static/js/jh-pinyin.js';`);
        expect(source).toMatch(/tool\.searchText\.indexOf\(keyword\) !== -1\s*\|\|\s*matchPinyin\(keyword, tool\.name\)/);
    });

    it('options 工具库同样支持拼音与首字母', () => {
        const source = readSource('apps/options/index.js');
        const html = readSource('apps/options/index.html');
        expect(source).toContain(`import { matchPinyin } from '../static/js/jh-pinyin.js';`);
        expect(source).toContain('matchPinyin(key, tool.name || \'\')');
        expect(html).toContain('搜索工具名称、用途、拼音或首字母');
    });

    it('两侧都以 type="module" 加载入口脚本，共享模块才解析得到', () => {
        expect(readSource('apps/popup/index.html')).toContain('<script type="module" src="index.js"></script>');
        expect(readSource('apps/options/index.html')).toContain('<script type="module" src="index.js"></script>');
    });
});
