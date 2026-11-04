import fs from 'fs';
import path from 'path';
import { describe, it, expect } from 'vitest';

function readSource(filePath) {
    return fs.readFileSync(path.resolve(filePath), 'utf8');
}

function sourceBetween(source, startMarker, endMarker) {
    const start = source.indexOf(startMarker);
    const end = source.indexOf(endMarker, start);

    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);

    return source.slice(start, end);
}

describe('options page UX policy', () => {
    it('does not expose fake hot or newest sorting without real data', () => {
        const optionsHtml = readSource('apps/options/index.html');
        const optionsSource = readSource('apps/options/index.js');
        const sortSelect = sourceBetween(optionsHtml, 'aria-label="选择排序方式"', '</select>');
        const sortBlock = sourceBetween(optionsSource, 'switch (this.sortType)', 'return result;');
        const toolDataBlock = sourceBetween(optionsSource, 'processedTools[key] = {', '};');

        expect(sortSelect).toContain('value="default"');
        expect(sortSelect).toContain('value="name"');
        expect(sortSelect).not.toContain('value="hot"');
        expect(sortSelect).not.toContain('value="newest"');
        expect(sortBlock).toContain("case 'name':");
        expect(sortBlock).toContain('localeCompare');
        expect(toolDataBlock).not.toContain('updateTime');
    });

    it('keeps the options page responsive on narrow screens', () => {
        const optionsHtml = readSource('apps/options/index.html');

        expect(optionsHtml).toContain('<meta name="viewport" content="width=device-width, initial-scale=1.0">');
    });

    it('frames the options page as a control console, not only a marketplace', () => {
        const optionsHtml = readSource('apps/options/index.html');
        const optionsCss = readSource('apps/options/index.css');
        const optionsSource = readSource('apps/options/index.js');

        expect(optionsHtml).toContain('<title>XFeHelper 控制台</title>');
        expect(optionsHtml).toContain("{{ uiMode === 'lite' ? 'Lite 控制台' : '开发者工具控制台' }}");
        expect(optionsHtml).toContain("['jh-workspace-grid', uiMode === 'lite' ? 'is-lite' : 'is-omni']");
        expect(optionsHtml).toContain('class="jh-context-rail" v-if="uiMode === \'omni\'"');
        expect(optionsHtml).toContain('v-for="card in visibleRecommendationCards"');
        expect(optionsHtml).toContain('v-if="promoRecommendationCard"');
        expect(optionsHtml).toContain('合作入口');
        expect(optionsSource).toContain('visibleRecommendationCards()');
        expect(optionsSource).toContain('promoRecommendationCard()');
        expect(optionsCss).toContain('grid-template-columns: 248px minmax(0, 1fr);');
        expect(optionsCss).toContain('white-space: nowrap;');
        expect(optionsCss).toContain('@media (max-width: 720px)');
        expect(optionsCss).not.toContain('grid-template-columns: 228px minmax(0, 1fr);');
        expect(optionsHtml).not.toContain('class="jh-hero');
        expect(optionsHtml).not.toContain('jh-hero-stats');
        expect(optionsHtml).not.toContain('Extension console');
        expect(optionsHtml).not.toContain('Focused workspace');
        expect(optionsHtml.indexOf('class="jh-tools-panel"')).toBeLessThan(optionsHtml.indexOf('class="jh-context-rail" v-if="uiMode === \'omni\'"'));
    });

    it('allows search, category, and user view filters to stay combined', () => {
        const optionsSource = readSource('apps/options/index.js');
        const optionsHtml = readSource('apps/options/index.html');
        const handleCategory = sourceBetween(optionsSource, 'handleCategoryChange(category) {', 'handleSort()');
        const showInstalled = sourceBetween(optionsSource, 'async showMyInstalled() {', 'showMyFavorites()');
        const showFavorites = sourceBetween(optionsSource, 'showMyFavorites() {', '// 重置工具列表到原始状态');
        const showRecent = sourceBetween(optionsSource, 'async showRecentUsed() {', 'handleRecommendClick(card)');
        const categoryWatcher = sourceBetween(optionsSource, 'currentCategory: {', 'selectedOpts:');

        [handleCategory, showInstalled, showFavorites, showRecent, categoryWatcher].forEach(block => {
            expect(block).not.toContain("this.searchKey = ''");
            expect(block).not.toContain("this.currentCategory = ''");
        });
        expect(handleCategory).not.toContain("this.currentView = 'all'");
        expect(optionsSource).toContain('hasActiveFilter()');
        expect(optionsHtml).toContain('class="jh-clear-filter"');
        expect(optionsHtml).toContain('v-if="hasActiveFilter"');
    });

    it('does not expose removed AI or donation surfaces', () => {
        const optionsSource = readSource('apps/options/index.js');
        const optionsHtml = readSource('apps/options/index.html');

        expect(optionsSource).not.toMatch(/\bAI\b|aiagent|LanguageModel|Gemini Nano/);
        expect(optionsHtml).not.toMatch(/\bAI\b|aiagent|Gemini Nano|请作者喝咖啡|donate/i);
    });

    it('keeps the removed popup AI router out of popup and settings', () => {
        const popupHtml = readSource('apps/popup/index.html');
        const popupSource = readSource('apps/popup/index.js');
        const manifest = JSON.parse(readSource('apps/manifest.json'));
        const optionsSource = readSource('apps/options/index.js');
        const optionsHtml = readSource('apps/options/index.html');
        const settingsSource = readSource('apps/options/settings.js');
        const saveSettingsBlock = sourceBetween(optionsSource, '// 构建设置对象', 'opts = this.normalizeDarkModeOptions(opts);');

        expect(popupHtml).not.toContain('jh-ai-router');
        expect(popupHtml).not.toContain('智能识别');
        expect(popupHtml).not.toContain('剪贴板');
        expect(popupSource).not.toContain('aiRouter');
        expect(popupSource).not.toContain('POPUP_AI_ROUTER_ENABLED');
        expect(popupSource).not.toContain('navigator.clipboard');
        // 剪贴板读取只为 JWT 的显式「粘贴」按钮声明，popup 与其余页面不得使用
        expect(manifest.permissions).toContain('clipboardRead');
        expect(popupSource).not.toContain('readText');
        expect(optionsHtml).not.toContain('id="POPUP_AI_ROUTER_ENABLED"');
        expect(optionsHtml).not.toContain('在 popup 显示智能识别');
        expect(settingsSource).not.toContain("'POPUP_AI_ROUTER_ENABLED'");
        expect(saveSettingsBlock).not.toContain("'POPUP_AI_ROUTER_ENABLED'");
    });

    it('lets the lite popup shrink to its installed tool count', () => {
        const popupCss = readSource('apps/popup/index.css');
        const litePageSizing = sourceBetween(
            popupCss,
            'html.jh-popup-lite-mode,',
            'html[data-jh-theme-pending="true"]'
        );
        const liteShellSizing = sourceBetween(
            popupCss,
            '.jh-popup.is-lite-mode {',
            '.jh-popup.is-lite-mode .jh-header'
        );
        const liteListSizing = sourceBetween(
            popupCss,
            '.jh-popup.is-lite-mode .jh-command-list {',
            '.jh-popup.is-lite-mode .jh-command-list::-webkit-scrollbar'
        );

        expect(litePageSizing).toContain('min-height: 0;');
        expect(litePageSizing).toContain('height: auto;');
        expect(liteShellSizing).toContain('min-height: 0;');
        expect(liteShellSizing).not.toContain('100vh');
        expect(liteListSizing).toContain('flex: 0 1 auto;');
        expect(popupCss).not.toContain('.jh-popup.few-tools,\n.jh-popup.very-few-tools');
    });

    it('gives modal dialogs semantic roles and keyboard handling', () => {
        const optionsHtml = readSource('apps/options/index.html');
        const optionsSource = readSource('apps/options/index.js');

        expect(optionsHtml.match(/role="dialog"/g)).toHaveLength(2);
        expect(optionsHtml.match(/aria-modal="true"/g)).toHaveLength(2);
        expect(optionsHtml).toContain('@keydown="handleModalKeydown($event, \'settings\')"');
        expect(optionsHtml).toContain('@keydown="handleModalKeydown($event, \'confirm\')"');
        expect(optionsSource).toContain('focusModal(refName)');
        expect(optionsSource).toContain('handleModalKeydown(event, modalType)');
        expect(optionsSource).toContain("event.key === 'Escape'");
        expect(optionsSource).toContain("event.key !== 'Tab'");
    });

    it('states the actual sensitive-permission posture clearly', () => {
        const optionsHtml = readSource('apps/options/index.html');
        const optionsCss = readSource('apps/options/index.css');
        const privacyPolicy = readSource('website/privacy-policy.html');

        expect(optionsHtml).toContain('当前版本实际权限');
        expect(optionsHtml).toContain('不会申请的敏感权限');
        expect(optionsHtml).toContain('no history');
        expect(optionsHtml).toContain('clipboard on demand');
        expect(optionsHtml).toContain('只有你在 JWT 解码器里点击「粘贴」时才会读取一次当前剪贴板');
        expect(optionsCss).toContain('.setting-permission-tags');
        expect(optionsCss).toContain('.setting-copy code');
        expect(privacyPolicy).toContain('未声明 <code>history</code>');
        expect(privacyPolicy).toContain('只在你点击时读取一次当前剪贴板');
        expect(privacyPolicy).toContain('<code>tabs</code>');
        expect(privacyPolicy).toContain('<code>webNavigation</code>');
    });

    it('exposes the JSON auto-format key limit from the settings page', () => {
        const optionsHtml = readSource('apps/options/index.html');
        const optionsSource = readSource('apps/options/index.js');
        const optionsCss = readSource('apps/options/index.css');
        const contentScript = readSource('apps/json-format/content-script.js');

        expect(optionsHtml).toContain('JSON 自动格式化 Key 数上限');
        expect(optionsHtml).toContain('id="MAX_JSON_KEYS_NUMBER"');
        expect(optionsHtml).toContain('v-model.number="jsonFormatKeyLimit"');
        expect(optionsHtml).toContain('@change="normalizeJsonFormatKeyLimitInput"');
        expect(optionsSource).toContain("const JSON_FORMAT_KEY_LIMIT = 'MAX_JSON_KEYS_NUMBER';");
        expect(optionsSource).toContain('const DEFAULT_JSON_KEY_LIMIT = 10000;');
        expect(optionsSource).toContain('jsonFormatKeyLimit: DEFAULT_JSON_KEY_LIMIT');
        expect(optionsSource).toContain('loadJsonFormatSettings()');
        expect(optionsSource).toContain("thing: 'request-jsonformat-options'");
        expect(optionsSource).toContain('saveJsonFormatSettings()');
        expect(optionsSource).toContain("thing: 'save-jsonformat-options'");
        expect(optionsSource).toContain('await this.saveJsonFormatSettings();');
        expect(optionsCss).toContain('.setting-number-control');
        expect(contentScript).toContain('XFeHelper设置页的「JSON 自动格式化 Key 数上限」');
    });

    it('never gives layout rows a control fill, which clipped text at the rounded corners', () => {
        const optionsCss = readSource('apps/options/index.css');

        // 工具栏是布局行：不铺底、不描边。它一旦带上 surface-soft，行内的搜索框与
        // 分段控件要么和它同色（等于没有边界），要么白框压在灰底上叠成双层边。
        const toolbar = sourceBetween(optionsCss, '.jh-toolbar {\n    padding: 0 !important;', '}');
        expect(toolbar).toContain('background: transparent !important;');
        expect(toolbar).toContain('border: 0 !important;');

        // 同一行控件只有一处底色与描边：surface + control 档描边 + 控件档圆角。
        // 分隔线档压在卡片上只有 1.2:1，控件看起来像没有边界。
        const controls = sourceBetween(optionsCss, '.jh-search-box,\n.jh-select,\n.jh-clear-filter {', '}');
        expect(controls).toContain('border: 1px solid var(--jh-border-control) !important;');
        expect(controls).toContain('border-radius: var(--jh-radius-sm) !important;');
        expect(controls).toContain('background: var(--jh-surface) !important;');

        // 包着 input 的壳只描边一次，input 自己退成透明
        const inner = sourceBetween(optionsCss, '.jh-search-box input {', '}');
        expect(inner).toContain('border: 0 !important;');
        expect(inner).toContain('background: transparent !important;');

        // 焦点环走 ring 令牌，不再拿 accent-soft 兼职
        const focus = sourceBetween(optionsCss, '.jh-search-box:focus-within,\n.jh-select:focus,', '}');
        expect(focus).toContain('box-shadow: 0 0 0 3px var(--jh-ring) !important;');

        // 这些纯布局行不许再被并进控件组：标题行没有内边距，铺上圆角底色会切掉文字
        ['.jh-section-head', '.setting-number-control', '.setting-action-row'].forEach(selector => {
            expect(controls, selector).not.toContain(selector);
        });

        // 旧的「容器 + 控件同族底色」写法整体退场
        expect(optionsCss).not.toContain('.jh-toolbar,\n.jh-search-box');

        // 取值全部来自令牌层，靛蓝不再单独抄一份工具栏副本（副本自带硬编码光环）
        const themeCss = readSource('apps/static/css/jh-theme.css');
        expect(themeCss).not.toContain('indigo"] .jh-search-box');
        expect(themeCss).not.toContain('indigo"] .jh-toolbar');
    });
});
