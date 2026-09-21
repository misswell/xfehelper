import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';

function readSource(file) {
    return fs.readFileSync(path.resolve(file), 'utf8');
}

describe('issue #594-#596 regressions', () => {
    it('json-diff loads the shared JSON parser and uses it before native JSON.parse', () => {
        const html = readSource('apps/json-diff/index.html');
        const source = readSource('apps/json-diff/index.js');

        expect(html).toContain('../json-format/json-auto-utils.js');
        expect(source).toContain('function parseJsonForDiff(text)');
        expect(source).toContain('window.JHJsonAutoUtils.parseJSONLike');
        expect(source).toContain('leftJson = parseJsonForDiff(leftText);');
        expect(source).toContain('rightJson = parseJsonForDiff(rightText);');
    });

    it('Issue #624/#630: json-diff shows structured differences and normalizes numeric string key pointers', () => {
        const html = readSource('apps/json-diff/index.html');
        const source = readSource('apps/json-diff/index.js');
        const css = readSource('apps/json-diff/index.css');

        expect(html).toContain('结构化差异');
        expect(html).toContain('diffSummary');
        expect(source).toContain('function normalizeDiffPointer(path)');
        expect(source).toContain('normalizePreservedJsonPointer');
        expect(source).toContain('this.diffSummary = this.buildDiffSummary(diffs);');
        expect(source).toContain('const path = normalizeDiffPointer(diff.path);');
        expect(css).toContain('.json-diff-summary');
        expect(css).toContain('position: fixed;');
        expect(css).toContain('bottom: 18px;');
        expect(html).toContain('class="json-diff-summary-close"');
        expect(html).not.toContain('has-diff-summary');
        expect(css).not.toContain('.mod-json.has-diff-summary');
    });

    it('json-diff toolbar stays compact instead of growing over the editors', () => {
        const css = readSource('apps/json-diff/index.css');
        const shell = readSource('apps/static/css/js-helper.css');

        expect(css).toContain('.json-examples');
        expect(css).toContain('height: 44px;');
        expect(css).toContain('flex-wrap: nowrap;');
        expect(css).toContain('overflow-x: auto;');
        // 页头高度由共享 shell 统一控制，页面里再写死 58px 会在编辑器上方留出空白
        expect(css).not.toContain('calc(100% - 58px)');
        expect(css).not.toMatch(/\.wp-json \.mod-json\s*\{[^}]*position:\s*absolute/);
        // CodeMirror 可视区靠 .CodeMirror-scroll 的 height:100% 撑开，改成 auto 会塌成一行
        expect(shell).toMatch(
            /\.box-wrapper-left \.CodeMirror-scroll[^{]*\{[^}]*height:\s*100% !important/
        );
    });

    it('json-diff uses explicit format and compare actions instead of auto comparing on every edit', () => {
        const html = readSource('apps/json-diff/index.html');
        const source = readSource('apps/json-diff/index.js');

        expect(html).toContain('@click="formatBothSides"');
        expect(html).toContain('@click="compareContent"');
        expect(source).toContain('formatBothSides: function()');
        expect(source).toContain('markPendingChange: function(message)');
        expect(source).not.toContain('setTimeout(() => this.compareContent(), 300)');
    });

    it('Issue #616: json-diff exposes a one-click clear action for both panes', () => {
        const html = readSource('apps/json-diff/index.html');
        const source = readSource('apps/json-diff/index.js');

        expect(html).toContain('@click="clearBothSides"');
        expect(html).toContain(':disabled="!hasContent"');
        expect(source).toContain('hasContent: function()');
        expect(source).toContain('updateContentState: function()');
        expect(source).toContain('clearBothSides: function()');
        expect(source).toContain("jsonBox.left.setValue('');");
        expect(source).toContain("jsonBox.right.setValue('');");
        expect(source).toContain('this.resetFeedback();');
        expect(source).toContain('this.hasPendingChanges = false;');
    });

    it('Issue #611: json-diff is discoverable as a text diff tool', () => {
        const tools = readSource('apps/background/tools.js');
        const popup = readSource('apps/popup/index.js');
        const html = readSource('apps/json-diff/index.html');

        expect(tools).toContain("name: '文本/JSON Diff'");
        expect(tools).toContain('支持文本 Diff、JSON 结构化比对');
        expect(popup).toContain("'json-diff': 'json diff compare text 文本 比对 对比 diffcheck markdown log'");
        expect(html).toContain('<title>文本/JSON Diff - XFeHelper</title>');
        expect(html).toContain('文本/JSON Diff');
    });

    it('custom noPage tools inject storage-backed scripts with DOM globals', () => {
        const background = readSource('apps/background/background.js');
        const injectTools = readSource('apps/background/inject-tools.js');

        expect(background).toContain('toolInfo._devTool');
        expect(background).toContain('Awesome.getContentScript(tool)');
        expect(background).toContain("tool.replace(/[-_]/g, '')");
        expect(injectTools).toContain("new Function('window', 'document', 'globalThis', 'self', code)(window, document, window, window)");
    });
});
