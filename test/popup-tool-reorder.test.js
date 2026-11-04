import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const popupJs = fs.readFileSync(path.resolve('apps/popup/index.js'), 'utf8');
const popupHtml = fs.readFileSync(path.resolve('apps/popup/index.html'), 'utf8');
const popupCss = fs.readFileSync(path.resolve('apps/popup/index.css'), 'utf8');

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

describe('popup 拖动排序', () => {
    it('只在 Lite 的空搜索态允许拖动，避免分组视图里挪错对象', () => {
        expect(popupHtml).toContain(':draggable="canReorderRows ? \'true\' : \'false\'"');

        const computed = sourceBetween(popupJs, 'canReorderRows() {', '\n        },');

        expect(computed).toContain("uiMode === 'lite'");
        expect(computed).toContain('normalizedSearchKey');
    });

    it('把落点顺序写回和 options 共用的 tool_custom_order', () => {
        const drop = sourceBetween(popupJs, 'handleRowDrop(event, toolKey) {', '\n        },');

        expect(drop).toContain('moveToolInOrder(current, draggedKey, toolKey)');
        expect(drop).toContain('this.persistToolOrder(next)');

        const persist = sourceBetween(popupJs, 'async persistToolOrder(order) {', '\n        },');

        expect(persist).toContain('tool_custom_order');
        expect(persist).toContain('chrome.storage.local.set');
    });

    it('键盘 Shift+↑↓ 与拖动写同一份顺序', () => {
        const move = sourceBetween(popupJs, 'moveActiveTool(step) {', '\n        },');

        expect(move).toContain('moveToolInOrder');
        expect(move).toContain('persistToolOrder');
        expect(popupJs).toContain('if (event.shiftKey && this.canReorderRows) {');
    });

    it('拖动中与落点都有可见反馈，并使用主题令牌', () => {
        expect(popupCss).toContain('.jh-tool-row.is-dragging {');
        expect(popupCss).toContain('.jh-tool-row.is-drop-target,');
        expect(popupCss).toContain('border-color: var(--jh-accent-text) !important;');
        expect(popupCss).toContain('background: var(--jh-accent-soft) !important;');
    });

    it('底部状态提示可被读屏播报，且成功/失败同源', () => {
        const footer = sourceBetween(popupHtml, '<footer class="jh-footer">', '</footer>');

        expect(footer).toContain('role="status"');
        expect(footer).toContain('aria-live="polite"');
        expect(footer).toContain('reorderHint ||');

        expect(popupJs).toContain('reorderHintOk: true');
        expect(popupJs).toContain("this.showReorderHint('顺序已保存', true)");
        expect(popupJs).toContain("this.showReorderHint('保存排序失败', false)");
    });
});
