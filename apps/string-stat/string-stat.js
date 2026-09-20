/**
 * 字符串长度统计核心逻辑
 *
 * 统计口径参考社区成熟的开源实现：
 * - sindresorhus/string-length：以字素簇（grapheme cluster）作为「可见字符」真实长度
 * - validator.js：全角/半角宽度（strLength）与 UTF-8 字节长度（byteLength）
 * - RadLikeWhoa/Countable：词、句、段落等文本结构统计
 *
 * 全部基于浏览器原生能力（Intl.Segmenter / TextEncoder / Unicode 属性正则），
 * 不引入任何第三方依赖。
 */

const HAS_SEGMENTER = typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function';

const graphemeSegmenter = HAS_SEGMENTER
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : null;

const wordSegmenter = HAS_SEGMENTER
    ? new Intl.Segmenter(undefined, { granularity: 'word' })
    : null;

// 中日韩表意文字（汉字），用于「中文字数」
const RE_HAN = /\p{Script=Han}/u;
// 单字符判定用：分别测试再取交集（\p{A}\p{B} 是「相邻两字符」而非交集，不能合并写）
const RE_LETTER = /\p{L}/u;
const RE_LATIN = /\p{Script=Latin}/u;
const RE_DIGIT = /\p{Nd}/u;
// 标点 + 符号
const RE_PUNCT = /[\p{P}\p{S}]/u;
const RE_WHITESPACE = /\p{White_Space}/u;
// Emoji：Extended_Pictographic 覆盖绝大多数表情，区域指示符覆盖国旗
const RE_EMOJI_BASE = /\p{Extended_Pictographic}/u;
const RE_REGIONAL = /\p{Regional_Indicator}/u;

// 全角范围（含常见宽 Emoji 与 CJK 扩展平面），源自 validator.js 的 isFullWidth 并做补全
const RE_FULLWIDTH = new RegExp(
    '[\\u1100-\\u115F\\u2E80-\\u303E\\u3041-\\u33FF\\u3400-\\u4DBF\\u4E00-\\u9FFF' +
    '\\uA000-\\uA4CF\\uAC00-\\uD7A3\\uF900-\\uFAFF\\uFE10-\\uFE19\\uFE30-\\uFE6F' +
    '\\uFF00-\\uFF60\\uFFE0-\\uFFE6\\u{1F300}-\\u{1F64F}\\u{1F680}-\\u{1F6FF}' +
    '\\u{1F900}-\\u{1F9FF}\\u{1FA70}-\\u{1FAFF}\\u{20000}-\\u{2FFFD}\\u{30000}-\\u{3FFFD}]',
    'u'
);
// 零宽：组合记号与格式控制符
const RE_ZEROWIDTH = /[\p{Mn}\p{Me}\p{Cf}\u200B-\u200F\u2060\uFEFF]/u;

const RE_SENTENCE_END = /[^。．！!？?…]*[。．！!？?…]+/g;
const RE_HAS_CONTENT = /[\p{L}\p{N}]/u;

function normalizeNewlines(value) {
    return String(value).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

function toGraphemes(value) {
    const str = String(value);
    if (graphemeSegmenter) {
        const list = [];
        for (const item of graphemeSegmenter.segment(str)) {
            list.push(item.segment);
        }
        return list;
    }
    return Array.from(str);
}

function countWords(value) {
    const str = String(value);
    if (!str.trim()) return 0;
    if (wordSegmenter) {
        let count = 0;
        for (const item of wordSegmenter.segment(str)) {
            if (item.isWordLike) count += 1;
        }
        if (count) return count;
    }
    const matches = str.match(/[\p{Script=Han}]|[A-Za-z\u00C0-\u024F]+/gu);
    return matches ? matches.length : 0;
}

function countSentences(value) {
    const str = String(value).trim();
    if (!str) return 0;
    const segments = str.match(RE_SENTENCE_END) || [];
    let count = segments.filter((seg) => RE_HAS_CONTENT.test(seg)).length;
    const tail = str.replace(RE_SENTENCE_END, '').trim();
    if (tail && RE_HAS_CONTENT.test(tail)) count += 1;
    return count;
}

function countParagraphs(value) {
    const str = normalizeNewlines(value);
    if (!str.trim()) return 0;
    const blocks = str.split(/\n(?:[ \t]*\n)+/);
    return blocks.filter((block) => block.trim().length).length;
}

function utf8ByteLength(value) {
    if (typeof TextEncoder !== 'undefined') {
        return new TextEncoder().encode(String(value)).length;
    }
    // 兜底：手工估算 UTF-8 字节数
    let bytes = 0;
    for (const ch of Array.from(String(value))) {
        const cp = ch.codePointAt(0);
        if (cp < 0x80) bytes += 1;
        else if (cp < 0x800) bytes += 2;
        else if (cp < 0x10000) bytes += 3;
        else bytes += 4;
    }
    return bytes;
}

function displayWidth(value) {
    let width = 0;
    for (const ch of Array.from(String(value))) {
        if (RE_ZEROWIDTH.test(ch)) continue;
        width += RE_FULLWIDTH.test(ch) ? 2 : 1;
    }
    return width;
}

/**
 * 对输入文本进行全维度统计。
 * @param {string} raw 原始字符串
 * @returns {Object} 各项指标数值
 */
export function analyzeText(raw) {
    const str = raw == null ? '' : String(raw);
    const codePoints = Array.from(str);
    const graphemeList = toGraphemes(str);

    let han = 0;
    let latinLetters = 0;
    let digits = 0;
    let spaces = 0;
    let whitespace = 0;
    let punct = 0;

    for (const ch of codePoints) {
        if (RE_WHITESPACE.test(ch)) {
            whitespace += 1;
            if (ch === ' ' || ch === '　') spaces += 1;
            continue;
        }
        if (RE_HAN.test(ch)) {
            han += 1;
        } else if (RE_LETTER.test(ch) && RE_LATIN.test(ch)) {
            latinLetters += 1;
        } else if (RE_DIGIT.test(ch)) {
            digits += 1;
        } else if (RE_PUNCT.test(ch) && !RE_EMOJI_BASE.test(ch) && !RE_REGIONAL.test(ch)) {
            // 表情/国旗本身属于 Symbol 类，排除后再计入标点符号
            punct += 1;
        }
    }

    const emoji = graphemeList.filter(
        (cluster) => RE_EMOJI_BASE.test(cluster) || RE_REGIONAL.test(cluster)
    ).length;

    const normalized = normalizeNewlines(str);
    const lineList = str.length ? normalized.split('\n') : [];
    const nonEmptyLines = lineList.filter((line) => line.trim().length).length;

    return {
        isEmpty: str.length === 0,

        // 长度度量
        utf16Units: str.length,
        codePoints: codePoints.length,
        graphemes: graphemeList.length,
        utf8Bytes: utf8ByteLength(str),
        utf16Bytes: str.length * 2,
        displayWidth: displayWidth(str),

        // 字符构成
        han,
        words: countWords(str),
        latinLetters,
        digits,
        spaces,
        whitespace,
        punct,
        emoji,

        // 文本结构
        lines: nonEmptyLines,
        lineBreaks: str.length ? lineList.length - 1 : 0,
        paragraphs: countParagraphs(str),
        sentences: countSentences(str)
    };
}

// UI 分组展示：key 对应 analyzeText 返回字段，label/hint 用于渲染
export const STAT_GROUPS = [
    {
        id: 'length',
        title: '长度度量',
        desc: '同一串字符在不同编码/口径下的「长度」，适合接口限制、数据库字段、存储配额场景。',
        items: [
            { key: 'utf16Units', label: 'UTF-16 长度', hint: 'JS 原生 String.length，代理对按 2 计' },
            { key: 'codePoints', label: 'Unicode 码点', hint: 'Array.from 计数，emoji 记 1' },
            { key: 'graphemes', label: '字素簇（可见字符）', hint: '肉眼所见字符数，含组合emoji/连字' },
            { key: 'utf8Bytes', label: 'UTF-8 字节', hint: '网络传输 / utf8mb4 字段常用' },
            { key: 'utf16Bytes', label: 'UTF-16 字节', hint: '每代码单元 2 字节' },
            { key: 'displayWidth', label: '显示宽度（近似）', hint: '全角记 2、半角记 1，组合记号记 0' }
        ]
    },
    {
        id: 'composition',
        title: '字符构成',
        desc: '按字符类别拆解内容，用于中英混排统计与合规校验。',
        items: [
            { key: 'han', label: '中文字数', hint: 'CJK 表意文字（汉字）' },
            { key: 'words', label: '词数（分词）', hint: '按语言分词，中英混排通用' },
            { key: 'latinLetters', label: '英文字母', hint: '拉丁字母 a-z / A-Z 等' },
            { key: 'digits', label: '数字字符', hint: '0-9 及各类十进制数字' },
            { key: 'spaces', label: '空格', hint: '半角空格与全角空格' },
            { key: 'punct', label: '标点符号', hint: 'Unicode 标点与符号' },
            { key: 'emoji', label: 'Emoji', hint: '表情符号（按字素簇计）' }
        ]
    },
    {
        id: 'structure',
        title: '文本结构',
        desc: '参考 Countable 的段落 / 句子 / 行统计口径。',
        items: [
            { key: 'lines', label: '非空行', hint: '去除空白行后的行数' },
            { key: 'paragraphs', label: '段落', hint: '以空行分隔的块' },
            { key: 'sentences', label: '句子', hint: '以 。！？… 等结尾' },
            { key: 'lineBreaks', label: '换行符', hint: '\\n / \\r\\n 数量' }
        ]
    }
];

// 顶部概览展示的关键指标
export const SUMMARY_KEYS = ['codePoints', 'graphemes', 'utf8Bytes', 'words'];

export const SUMMARY_LABELS = {
    codePoints: '码点',
    graphemes: '可见字符',
    utf8Bytes: 'UTF-8 字节',
    words: '词数'
};
