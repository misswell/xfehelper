import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';

function readSource(filePath) {
    return fs.readFileSync(path.resolve(filePath), 'utf8');
}

// CodeMirror 把每一行和空行提示都渲染成 <pre>：给它们刷上不透明底色时，
// 行内的 diff 高亮会被行自己盖住，placeholder 提示也会整个消失。
describe('CodeMirror surface regression guards', () => {
    it('keeps the shared code-block surface off editor lines and placeholders', () => {
        const base = readSource('apps/static/css/js-helper.css');
        const theme = readSource('apps/static/css/jh-theme.css');

        expect(base).toContain(
            'body.jh-modern pre:not(.CodeMirror-line):not(.CodeMirror-placeholder)'
        );
        expect(theme).toContain(
            'body.jh-modern pre:not(.CodeMirror-line):not(.CodeMirror-placeholder)'
        );
    });

    it('keeps real code blocks styled as surfaces', () => {
        const base = readSource('apps/static/css/js-helper.css');
        const rule = base.match(
            /body\.jh-modern pre:not\(\.CodeMirror-line\):not\(\.CodeMirror-placeholder\)([\s\S]*?)\}/
        );

        expect(rule).not.toBeNull();
        expect(rule[1]).toContain('background: var(--jh-surface-soft) !important;');
    });
});
