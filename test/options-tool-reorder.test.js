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

describe('已安装工具拖拽排序', () => {
    it('renders draggable cards wired to all four drag handlers', () => {
        const card = sourceBetween(optionsHtml, '<article v-for="tool in filteredTools"', '</article>');

        expect(card).toContain(':draggable="canReorderTools');
        expect(card).toContain('@dragstart="handleToolDragStart($event, tool)"');
        expect(card).toContain('@dragover="handleToolDragOver($event, tool)"');
        expect(card).toContain('@drop="handleToolDrop($event, tool)"');
        expect(card).toContain('@dragend="handleToolDragEnd"');
        // 抓手只在可以拖拽时出现，避免在筛选态给出无效暗示
        expect(card).toContain('v-if="canReorderTools"');
        expect(card).toContain('class="tool-drag-handle"');
    });

    it('only allows dragging when the list is the complete, unfiltered installed set', () => {
        const guard = sourceBetween(optionsJs, 'canReorderTools() {', '},');

        expect(guard).toContain("this.currentView === 'installed'");
        expect(guard).toContain('!this.searchKey');
        expect(guard).toContain('!this.currentCategory');
        expect(guard).toContain("this.sortType !== 'name'");
    });

    it('sorts the console by the saved order instead of the static category order', () => {
        const filtered = sourceBetween(optionsJs, 'filteredTools() {', 'activeViewLabel()');

        expect(filtered).toContain('this.hasCustomToolOrder');
        expect(filtered).toContain('this.customToolOrder');
    });

    it('loads the saved order during page load, not just when the settings modal opens', () => {
        const created = sourceBetween(optionsJs, 'async created()', 'computed: {');
        expect(created).toContain('await this.loadToolOrderSetting()');
    });

    it('persists the dragged order to the key the popup reads', () => {
        const persist = sourceBetween(optionsJs, 'async persistToolOrder(order) {', 'async resetToolOrder()');

        expect(persist).toContain('tool_custom_order');
        expect(persist).toContain('chrome.storage.local.set');
        // 只保存当前列表里的工具，未安装的 key 不写进顺序
        expect(persist).toContain('activeKeys.indexOf(key) !== -1');
    });

    it('keeps the settings list and the console on one shared order', () => {
        expect(sourceBetween(optionsJs, 'async loadSortableTools() {', 'handleToolDragStart'))
            .toContain('this.hasCustomToolOrder');
        // 设置弹窗保存后要立刻同步给控制台
        expect(sourceBetween(optionsJs, 'async saveToolOrder() {', 'loadPatchHotfix'))
            .toContain('this.customToolOrder = toolOrder');
    });

    it('offers a way to restore the default order from the console toolbar', () => {
        expect(optionsHtml).toContain('@click="resetToolOrder"');
        expect(optionsHtml).toContain('恢复默认顺序');
    });

    it('styles the drag affordance and both drag states with theme tokens', () => {
        expect(optionsCss).toContain('.tool-card.is-reorderable');
        expect(optionsCss).toContain('.tool-drag-handle');
        expect(optionsCss).toContain('.tool-card.is-dragging');
        expect(optionsCss).toContain('.tool-card.is-drop-target');

        const reorderable = sourceBetween(optionsCss, '.tool-card.is-reorderable {', '}');
        // 抓手要占自己的位置，不能和卡片内容重叠
        expect(reorderable).toContain('padding-left');
        expect(reorderable).toContain('position: relative');

        // 颜色必须走主题 token，classic/indigo 与深浅色才能都正确
        expect(sourceBetween(optionsCss, '.tool-drag-handle {', '}')).toContain('var(--jh-subtle)');
        expect(sourceBetween(optionsCss, '.tools-container .tool-card.is-drop-target::after', '}'))
            .toContain('var(--jh-accent)');
    });

    it('clears drag styles at the end of a drag and after a drop', () => {
        const drop = sourceBetween(optionsJs, 'handleToolDrop(event, tool) {', 'handleToolDragEnd()');
        const end = sourceBetween(optionsJs, 'handleToolDragEnd() {', 'markToolDropTarget(card)');

        expect(drop).toContain('this.cleanupToolDragStyles()');
        expect(end).toContain('this.cleanupToolDragStyles()');
        expect(end).toContain("this.draggedToolKey = ''");
    });
});
