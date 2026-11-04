import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const optionsJs = fs.readFileSync(path.resolve('apps/options/index.js'), 'utf8');
const optionsHtml = fs.readFileSync(path.resolve('apps/options/index.html'), 'utf8');
const optionsCss = fs.readFileSync(path.resolve('apps/options/index.css'), 'utf8');

function sourceBetween(source, start, end) {
    const from = source.indexOf(start);
    if (from === -1) {
        throw new Error(`start marker not found: ${start}`);
    }
    const to = source.indexOf(end, from + start.length);
    if (to === -1) {
        throw new Error(`end marker not found after: ${start}`);
    }
    return source.slice(from, to);
}

describe('点击工具标题打开工具', () => {
    it('renders the title as a button for openable tools and plain text otherwise', () => {
        const title = sourceBetween(optionsHtml, '<h3>', '</h3>');

        expect(title).toContain('v-if="isToolOpenable(tool)"');
        expect(title).toContain('type="button"');
        expect(title).toContain('@click="openToolFromList(tool)"');
        // 未安装的工具没有页面可打开，保持纯文本
        expect(title).toContain('<span v-else class="tool-title-plain">');
        expect(title).toContain('{{tool.name}}');
    });

    it('explains where noPage tools run before the user clicks', () => {
        const title = sourceBetween(optionsHtml, '<h3>', '</h3>');

        expect(title).toContain("isInPageTool(tool) ? '该工具直接在网页上运行'");
    });

    it('reuses the background open flow shared with the popup and context menu', () => {
        const method = sourceBetween(optionsJs, 'openToolFromList(tool) {', '\n        },');

        expect(method).toContain('buildToolOpenRequest(tool, MSG_TYPE.OPEN_DYNAMIC_TOOL)');
        expect(method).toContain('chrome.runtime.sendMessage(request');
    });

    it('keeps the helper imports aliased so the template methods stay unambiguous', () => {
        expect(optionsJs).toContain(
            "import { isToolOpenable as toolIsOpenable, isInPageTool as toolRunsInPage, buildToolOpenRequest } from './tool-open.js';"
        );
    });

    it('refuses to open tools that are not installed', () => {
        const method = sourceBetween(optionsJs, 'openToolFromList(tool) {', '\n        },');

        expect(method).toContain('if (!toolIsOpenable(tool)) {');
        expect(method).toContain('return;');
    });

    it('points noPage tools at the target web page instead of failing silently', () => {
        const method = sourceBetween(optionsJs, 'openToolFromList(tool) {', '\n        },');

        expect(method).toContain('if (toolRunsInPage(tool)) {');
        expect(method).toContain('该工具直接在网页上运行');
        expect(method).toContain('showInPageNotification');
    });

    it('surfaces background failures to the user', () => {
        const method = sourceBetween(optionsJs, 'openToolFromList(tool) {', '\n        },');

        expect(method).toContain('chrome.runtime.lastError');
        expect(method).toContain('response.ok !== false');
        expect(method).toContain('工具页面打开失败');
    });

    it('styles the title so it reads as clickable in every theme', () => {
        const styles = sourceBetween(optionsCss, '.tool-info h3 .tool-title-button {', '.tool-desc {');

        expect(styles).toContain('font: inherit');
        expect(styles).toContain('color: inherit');
        expect(styles).toContain('cursor: pointer');
        expect(styles).toContain('text-overflow: ellipsis');
        expect(styles).toContain(':hover');
        expect(styles).toContain('color: var(--jh-accent-text)');
        expect(styles).toContain(':active');
        expect(styles).toContain('color: var(--jh-accent-dark)');
    });

    it('keeps the title on the text line box so rows do not shift', () => {
        const styles = sourceBetween(optionsCss, '.tool-info h3 .tool-title-button {', '.tool-desc {');

        // 与纯文本标题像素级对齐：不额外加 padding / margin / border
        expect(styles).toContain('padding: 0');
        expect(styles).toContain('border: 0');
        expect(styles).toContain('line-height: inherit');
        expect(styles).toContain('font: inherit');
        expect(styles).not.toContain('padding: 4px');
    });

    it('keeps truncation off the shared h3 so the focus ring is never clipped', () => {
        const h3 = sourceBetween(optionsCss, '.tool-info h3 {', '.tool-title-plain {');

        expect(h3).not.toContain('overflow: hidden');
        expect(h3).not.toContain('text-overflow');
        // 两种形态各自截断
        expect(optionsCss).toContain('.tool-info h3 .tool-title-plain {');
        const plain = sourceBetween(optionsCss, '.tool-info h3 .tool-title-plain {', '.tool-title-button {');
        expect(plain).toContain('text-overflow: ellipsis');
        expect(plain).toContain('white-space: nowrap');
        const button = sourceBetween(optionsCss, '.tool-info h3 .tool-title-button {', '.tool-title-button:hover {');
        expect(button).toContain('text-overflow: ellipsis');
        expect(button).toContain('white-space: nowrap');
    });

    it('wires the title button into the page keyboard-focus ring', () => {
        expect(optionsCss).toContain('.tool-title-button:focus-visible,');
    });

    it('renders an explicit open action in the tool card actions', () => {
        const actions = sourceBetween(optionsHtml, '<div class="tool-actions">', '</div>');

        expect(actions).toContain('class="btn btn-xs btn-open"');
        expect(actions).toContain('v-if="isToolOpenable(tool)"');
        expect(actions).toContain('@click="openToolFromList(tool)"');
        expect(actions).toContain('打开');
    });

    it('styles the open action as the primary action in every theme', () => {
        const styles = sourceBetween(optionsCss, '.btn-open {', '.btn-info {');

        expect(styles).toContain('background: var(--jh-accent)');
        expect(styles).toContain('color: var(--jh-accent-on)');
        expect(styles).toContain('border-color: var(--jh-accent-text)');
        expect(optionsCss).toContain('.btn-success,\n.btn-open,');
    });
});
