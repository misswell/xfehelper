import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';

function readSource(file) {
    return fs.readFileSync(path.resolve(file), 'utf8');
}

function appSources(dir = 'apps', out = []) {
    for (const entry of fs.readdirSync(path.resolve(dir))) {
        const full = path.join(dir, entry);
        if (fs.statSync(path.resolve(full)).isDirectory()) {
            appSources(full, out);
        } else if (entry.endsWith('.js') && !full.includes('static/vendor') && !entry.endsWith('.min.js')) {
            out.push(full);
        }
    }
    return out;
}

describe('extension update safety', () => {
    it('Issue #631: automatic update checks notify by default instead of unconditional reload', () => {
        const background = readSource('apps/background/background.js');
        const settings = readSource('apps/options/settings.js');
        const optionsHtml = readSource('apps/options/index.html');
        const optionsSource = readSource('apps/options/index.js');

        expect(settings).toContain("'AUTO_APPLY_EXTENSION_UPDATE': false");
        expect(optionsHtml).toContain('value="AUTO_APPLY_EXTENSION_UPDATE"');
        expect(optionsHtml).toContain('避免更新重载关闭正在使用的工具页');
        expect(optionsSource).toContain("'AUTO_APPLY_EXTENSION_UPDATE'");
        expect(background).toContain('let _handleUpdateCheckStatus = function (result, options)');
        expect(background).toContain('opts.AUTO_APPLY_EXTENSION_UPDATE');
        expect(background).toContain('_notifyExtensionUpdateDeferred();');
        expect(background).toContain('setTimeout(() => chrome.runtime.reload(), 1000);');
        expect(background).not.toContain('if (status === "update_available") {\n                    chrome.runtime.reload();');
    });

    it('no extension page evaluates code pushed through storage', () => {
        const sources = appSources();

        // 补丁热修通道只有读端、没有写端，且扩展页 CSP 禁 eval，整条链路必然静默失效
        sources.forEach(file => {
            const source = readSource(file);
            expect(source).not.toContain('loadPatchHotfix');
            expect(source).not.toContain('JH_PATCH_HOTFIX');
            expect(source).not.toContain('jh-get-tool-patch');
        });

        // 唯一的 new Function 留在页面主世界的注入器里，那里不受扩展页 CSP 约束
        const evalSites = sources
            .filter(file => readSource(file).includes('new Function('))
            .map(file => file.split(path.sep).join('/'));
        expect(evalSites).toEqual(['apps/background/inject-tools.js']);

        // postman 的宽松解析兜底改为复用 json-format 的 CSP 安全实现
        expect(readSource('apps/postman/index.js')).toContain('parseLooseJSValue(source)');
        const postmanHtml = readSource('apps/postman/index.html');
        // 经典脚本必须先于 index.js 加载，否则兜底会静默退化成严格的 JSON.parse
        expect(postmanHtml.indexOf('../json-format/json-auto-utils.js'))
            .toBeGreaterThan(-1);
        expect(postmanHtml.indexOf('../json-format/json-auto-utils.js'))
            .toBeLessThan(postmanHtml.indexOf('src="index.js"'));
    });
});
