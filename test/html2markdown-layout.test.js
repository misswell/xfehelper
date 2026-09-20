import { createRequire } from 'node:module';
import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';

function readSource(filePath) {
    return fs.readFileSync(path.resolve(filePath), 'utf8');
}

describe('html2markdown preview layout', () => {
    it('exposes production-grade markdown editor workflow controls', () => {
        const html = readSource('apps/html2markdown/index.html');
        const source = readSource('apps/html2markdown/index.js');
        const css = readSource('apps/html2markdown/index.css');

        expect(html).toContain("['panel-body mod-markdown', 'view-mode-' + viewMode");
        expect(html).toContain('<meta name="viewport" content="width=device-width, initial-scale=1.0">');
        expect(html).toContain('class="mod-statusbar"');
        expect(html).toContain('{{stats.lines}} 行');
        expect(html).toContain('v-model="syncScroll"');
        expect(html).toContain('role="toolbar" aria-label="Markdown 编辑工具栏"');
        expect(html).toContain('aria-label="段落样式"');
        expect(html).toContain('@change="applyBlockStyle($event)"');
        expect(html).not.toContain('toolbar-group-label">样式</span>');
        expect(html).toContain("@click=\"insert('task-list')\"");
        expect(html).toContain("@click=\"insert('toc')\"");
        expect(html).toContain("@click=\"insert('callout')\"");
        expect(html).toContain("@click=\"insert('format-table')\"");
        expect(html).toContain('@click="undoEdit"');
        expect(html).toContain('@click="redoEdit"');
        expect(html).toContain('@click="toggleFullscreen"');
        expect(html).toContain('toolbar-labeled');
        expect(html).toContain('toolbar-symbol icon-link');
        expect(html).toContain('toolbar-symbol icon-image');
        expect(html).toContain('toolbar-symbol icon-preview');
        expect(html).toContain('toolbar-symbol toolbar-symbol-table');
        expect(html).toContain('toolbar-symbol toolbar-symbol-download');
        expect(html).not.toContain('toolbar-glyph">链</span>');
        expect(html).not.toContain('toolbar-glyph">图</span>');
        expect(html).not.toContain('toolbar-glyph">眼</span>');
        expect(html).toContain("@click=\"setViewMode('split')\"");
        expect(html).toContain('@click="copyMarkdown"');
        expect(html).toContain('@click="copyHtml"');
        expect(html).toContain('@click="clearContent"');
        expect(source).toContain("const MARKDOWN_DRAFT_KEY = 'jh-html2markdown:draft';");
        expect(source).toContain("const MARKDOWN_DRAFT_WINDOW_ID_KEY = 'jh-html2markdown:draft-window-id';");
        expect(source).toContain("const MARKDOWN_DRAFT_INDEX_KEY = 'jh-html2markdown:draft-index';");
        expect(source).toContain("viewMode: 'split'");
        expect(source).toContain("editor.on('change', () => this.updateHashAndPreview());");
        expect(source).toContain("editor.on('scroll', () => this.syncPreviewScroll());");
        expect(source).toContain("'Ctrl-B': () => this.insert('b')");
        expect(source).toContain("'Ctrl-Alt-1': () => this.insert('h1')");
        expect(source).toContain("editor.setOption('mode', this.codeType === 'HTML' ? 'htmlmixed' : 'gfm');");
        expect(source).toContain('updateStats(source)');
        expect(source).toContain('saveDraft(source)');
        expect(source).toContain('getDraftWindowId()');
        expect(source).toContain('getDraftScopeKey()');
        expect(source).toContain('getLegacyDraftKey()');
        expect(source).toContain('getLatestDraftForMode()');
        expect(source).toContain('updateDraftIndex(draftKey, draftTimeKey, source)');
        expect(source).toContain('getDraftKey()');
        expect(source).toContain('getDraftTimeKey()');
        expect(source).toContain('setViewMode(mode)');
        expect(source).toContain('undoEdit()');
        expect(source).toContain('redoEdit()');
        expect(source).toContain('applyBlockStyle(event)');
        expect(source).toContain('insertHeading(level)');
        expect(source).toContain('insertInline(prefix, suffix, placeholder)');
        expect(source).toContain('insertLinePrefix(type)');
        expect(source).toContain('insertLink(isImage)');
        expect(source).toContain('insertTable()');
        expect(source).toContain('insertCallout()');
        expect(source).toContain('insertToc()');
        expect(source).toContain('createHeadingAnchor(title)');
        expect(source).toContain('toggleFullscreen()');
        expect(source).toContain('formatMarkdownTables()');
        expect(source).toContain('formatMarkdownTableRows(rows)');
        expect(source).toContain('copyToClipboard(text, successMessage)');
        expect(source).toContain('copyMarkdown()');
        expect(source).toContain('copyHtml()');
        expect(source).toContain('clearContent()');
        expect(css).toContain('.toolbar-group');
        expect(css).toContain('.toolbar-style-group');
        expect(css).toContain('.toolbar-button');
        expect(css).toContain('.toolbar-select');
        expect(css).toContain('.toolbar-labeled');
        expect(css).toContain('.toolbar-symbol');
        expect(css).toContain('.toolbar-symbol-table');
        expect(css).toContain('.toolbar-symbol-download');
        expect(css).toContain('.mod-statusbar');
        expect(css).toContain('body.jh-modern .mod-markdown.mode-h2m > .markdown-body');
        expect(css).toContain('.mod-markdown.view-mode-preview .markdown-body');
        expect(css).toContain('.mod-markdown.view-mode-editor .mod-editor');
    });

    it('lets wide preview tables scroll inside the preview pane', () => {
        const css = readSource('apps/html2markdown/index.css');

        expect(css).toContain('body.jh-modern #pageContainer {\n    height: 100dvh;');
        expect(css).toContain('body.jh-modern #pageContainer > .panel-body.mod-markdown');
        expect(css).toContain('body.jh-modern .mod-markdown > .markdown-body {\n    max-width: none;');
        expect(css).toContain('overflow: auto;');
        expect(css).toContain('overscroll-behavior: contain;');
        expect(css).toContain('body.jh-modern .mod-markdown > .markdown-body table {');
        expect(css).toContain('width: max-content;');
        expect(css).toContain('min-width: 100%;');
        expect(css).toContain('max-width: none;');
        expect(css).toContain('overflow: visible;');
        expect(css).toContain('table-layout: auto;');
        expect(css).toContain('body.jh-modern .mod-markdown > .markdown-body table th,');
        expect(css).toContain('word-break: normal;');
    });
});

describe('html2markdown 分享链接编解码', () => {
    // rawdeflate.js 对同一篇文档产出的历史 hash（RFC1951 raw DEFLATE + base64）
    const LEGACY_HASH = 'ATMAzP8jIOagh+mimAoKPHA+5re35ZCIIDxiPkhUTUw8L2I+IOS4jiBlbW9qaSDwn5iAPC9wPgo=';
    const LEGACY_TEXT = '# 标题\n\n<p>混合 <b>HTML</b> 与 emoji \u{1F600}</p>\n';

    function loadCodec() {
        const req = createRequire(path.resolve('package.json'));
        globalThis.fflate = req('./apps/static/vendor/fflate/fflate.min.js');
        return req('./apps/html2markdown/hash-payload.js');
    }

    it('页面改用包内已有的 fflate，不再自带 deflate 实现', () => {
        const html = readSource('apps/html2markdown/index.html');
        const source = readSource('apps/html2markdown/index.js');

        expect(html).toContain('../static/vendor/fflate/fflate.min.js');
        expect(html).toContain('hash-payload.js');
        expect(html).not.toContain('rawdeflate');
        expect(html).not.toContain('rawinflate');
        expect(source).toContain('JHHashPayload.decode(h.slice(5))');
        expect(source).toContain('JHHashPayload.encode(source)');
        expect(source).not.toContain('RawDeflate');
        expect(fs.existsSync(path.resolve('apps/html2markdown/libs/rawdeflate.js'))).toBe(false);
    });

    it('历史分享链接仍可解码，且新链接往返一致', () => {
        const codec = loadCodec();

        expect(codec.decode(LEGACY_HASH)).toBe(LEGACY_TEXT);

        const long = '# 大文档\n' + '中文内容 with mixed <tag> and emoji \u{1F680}\n'.repeat(4000);
        expect(codec.decode(codec.encode(long))).toBe(long);
        // 压缩后必须仍能塞进 URL，长度应远小于原文
        expect(codec.encode(long).length).toBeLessThan(long.length / 4);
    });
});
