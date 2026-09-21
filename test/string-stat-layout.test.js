import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';

const cssSource = () => fs.readFileSync(path.resolve('apps/string-stat/index.css'), 'utf8');

const ruleBody = source => {
    const match = source.match(/body\.jh-modern \.jh-str-textarea \{([\s\S]*?)\}/);
    return match ? match[1] : '';
};

describe('string-stat layout regression guards', () => {
    // The input sits in a stretched grid column next to the summary panel. A
    // `flex: 1` textarea took its used height from that column, so it shrank
    // the moment the empty-state placeholder was removed on first keystroke,
    // and flex-grow discarded any height the user dragged in.
    it('gives the textarea a fixed height instead of flexing to the column', () => {
        const body = ruleBody(cssSource());

        expect(body).toMatch(/flex:\s*0 0 auto;/);
        expect(body).toMatch(/height:\s*\d+px;/);
        expect(body).not.toMatch(/flex:\s*1(\s|;)/);
        expect(body).not.toMatch(/flex-grow:\s*1/);
    });

    it('keeps bottom-right dragging usable', () => {
        const body = ruleBody(cssSource());

        expect(body).toMatch(/resize:\s*vertical;/);
        // `resize` is ignored unless overflow is non-visible
        expect(body).toMatch(/overflow:\s*(auto|scroll|hidden);/);
        expect(body).toMatch(/min-height:/);
        expect(body).toMatch(/max-height:/);
    });
});
