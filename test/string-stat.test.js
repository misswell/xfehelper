import { describe, expect, it } from 'vitest';
import { analyzeText, STAT_GROUPS, SUMMARY_KEYS } from '../apps/string-stat/string-stat.js';

describe('string-stat length measures', () => {
    it('distinguishes UTF-16 units, code points and graphemes for an emoji', () => {
        const r = analyzeText('😀');
        expect(r.utf16Units).toBe(2);
        expect(r.codePoints).toBe(1);
        expect(r.graphemes).toBe(1);
        expect(r.utf8Bytes).toBe(4);
        expect(r.utf16Bytes).toBe(4);
        expect(r.displayWidth).toBe(2);
    });

    it('counts a ZWJ family emoji as a single visible character', () => {
        const r = analyzeText('👨‍👩‍👧');
        expect(r.graphemes).toBe(1);
        expect(r.codePoints).toBe(5);
        expect(r.emoji).toBe(1);
    });

    it('counts a flag (regional indicators) as one grapheme', () => {
        const r = analyzeText('🇨🇳');
        expect(r.graphemes).toBe(1);
        expect(r.codePoints).toBe(2);
        expect(r.emoji).toBe(1);
    });

    it('measures Chinese text by code point width and UTF-8 bytes', () => {
        const r = analyzeText('你好，世界！');
        expect(r.codePoints).toBe(6);
        expect(r.utf8Bytes).toBe(18);
        expect(r.displayWidth).toBe(12);
        expect(r.han).toBe(4);
        expect(r.punct).toBe(2);
    });

    it('does not leak emoji into the punctuation bucket', () => {
        expect(analyzeText('😀').punct).toBe(0);
        expect(analyzeText('a+b=c (100%)').punct).toBe(5);
    });
});

describe('string-stat composition', () => {
    it('classifies a mixed Chinese / Latin / digit / emoji string', () => {
        const r = analyzeText('中文abc 123 😀👨‍👩‍👧');
        expect(r.han).toBe(2);
        expect(r.latinLetters).toBe(3);
        expect(r.digits).toBe(3);
        expect(r.emoji).toBe(2);
        expect(r.spaces).toBe(2);
        expect(r.graphemes).toBe(12);
    });

    it('counts English words but not letters twice', () => {
        const r = analyzeText('Hello, World!');
        expect(r.words).toBe(2);
        expect(r.latinLetters).toBe(10);
        expect(r.punct).toBe(2);
        expect(r.sentences).toBe(1);
    });

    it('only treats Latin letters as English letters', () => {
        expect(analyzeText('Привет').latinLetters).toBe(0);
        expect(analyzeText('こんにちは').han).toBe(0);
    });
});

describe('string-stat structure', () => {
    it('counts lines, paragraphs and line breaks from mixed newlines', () => {
        const r = analyzeText('a\r\nb\n\nc');
        expect(r.lines).toBe(3);
        expect(r.paragraphs).toBe(2);
        expect(r.lineBreaks).toBe(3);
        expect(r.whitespace).toBe(4);
    });

    it('counts sentences across Chinese and Latin terminators', () => {
        const r = analyzeText('第一句。第二句！How are you? Fine.');
        expect(r.sentences).toBe(4);
    });
});

describe('string-stat empty input', () => {
    it('returns zero for every metric', () => {
        const r = analyzeText('');
        expect(r.isEmpty).toBe(true);
        Object.keys(r).forEach(key => {
            if (key !== 'isEmpty') expect(r[key]).toBe(0);
        });
    });
});

describe('string-stat group metadata', () => {
    it('every declared key exists on the analysis result', () => {
        const r = analyzeText('sample 文本');
        STAT_GROUPS.forEach(group => {
            group.items.forEach(item => {
                expect(r).toHaveProperty(item.key);
            });
        });
        SUMMARY_KEYS.forEach(key => {
            expect(r).toHaveProperty(key);
        });
    });
});
