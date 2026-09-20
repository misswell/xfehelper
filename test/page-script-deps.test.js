import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';

// 工具页用的是经典 <script>：谁依赖全局 `$`，页面就必须先给它装上 jQuery。
// 构建阶段删掉一个 script 标签不会报错，只会在运行时抛 ReferenceError，
// 而 postman 正是这样在 2d2a9e2 里被静默改坏的。
const APPS = path.resolve('apps');
const JQUERY = '../static/vendor/jquery/jquery-3.3.1.min.js';

function scriptsOf(html) {
    return [...html.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<script[^>]+src="([^"]+)"/g)].map(m => m[1]);
}

// 第三方库内部也有 `$(` 形样的代码，但它不依赖页面上的全局 jQuery
function businessScript(src) {
    return !src.includes('vendor/') && !src.includes('lib/');
}

function usesGlobalDollar(file) {
    const source = fs.readFileSync(file, 'utf8');
    if (!/(^|[^.\w$])\$\(/.test(source)) return false;
    // 自己起了同名局部变量的（如 jwt 的 `const $ = id => document.getElementById(id)`）不算
    return !/(const|let|var)\s+\$\s*=|function\s+\$\s*\(/.test(source);
}

describe('页面脚本依赖完整性', () => {
    const pages = fs.readdirSync(APPS, { withFileTypes: true })
        .filter(e => e.isDirectory())
        .map(e => path.join(APPS, e.name, 'index.html'))
        .filter(p => fs.existsSync(p));

    it('页面加载的本地脚本都真实存在', () => {
        const missing = [];
        for (const page of pages) {
            for (const src of scriptsOf(fs.readFileSync(page, 'utf8'))) {
                const file = path.resolve(path.dirname(page), src);
                if (!fs.existsSync(file)) {
                    missing.push(`${path.relative(process.cwd(), page)} -> ${src}`);
                }
            }
        }
        expect(missing).toEqual([]);
    });

    it('依赖全局 $ 的页面必须加载 jQuery，且先于使用方', () => {
        const broken = [];
        for (const page of pages) {
            const html = fs.readFileSync(page, 'utf8');
            const users = scriptsOf(html).filter(src => {
                if (!businessScript(src)) return false;
                const file = path.resolve(path.dirname(page), src);
                return file.endsWith('.js') && fs.existsSync(file) && usesGlobalDollar(file);
            });
            if (!users.length) continue;
            const jq = html.indexOf(JQUERY);
            if (jq === -1) {
                broken.push(`${path.relative(process.cwd(), page)} 依赖 $ 但没有 jQuery（${users.join(', ')}）`);
            } else if (users.some(src => html.indexOf(src) < jq)) {
                broken.push(`${path.relative(process.cwd(), page)} 的 jQuery 晚于使用方`);
            }
        }
        expect(broken).toEqual([]);
    });
});
