/**
 * XFeHelper Vue 模板预编译器
 *
 * 背景：Manifest V3 扩展页的 CSP 为 `script-src 'self'`，禁止 eval / new Function。
 * Vue 2 的完整版运行时依赖 `new Function` 编译 DOM 内模板，因此扩展页里的
 * `new Vue({ el: '#xxx' })` 会在 CSP 下编译失败，页面直接渲染成空注释，表现为
 * “打开工具页没有任何内容”。
 *
 * 方案：打包时用同版本 Vue 的编译器把每个工具页挂载节点的模板预编译成 render
 * 函数，写到该工具目录下的 vue-render.js，并在打包出的 HTML 中插入
 * vue-render.js + static/js/vue-csp.js 两个脚本。运行时由 vue-csp.js 包装
 * window.Vue，在 `new Vue({ el })` 时注入预编译 render，整个过程不再触发
 * new Function，符合 MV3 CSP。
 *
 * 用法：
 *   node scripts/vue-precompile.js            # 预编译到默认输出目录（调试用）
 *   const { precompile } = require('./scripts/vue-precompile');
 *   precompile('apps', 'output-chrome/apps'); # gulp 构建时调用
 */

'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const RENDER_FILE_NAME = 'vue-render.js';
const LAUNCHER_SRC = '../static/js/vue-csp.js';
const VUE_SCRIPT_MARKER = 'vendor/vue/vue.js';

// Vue 编译器内部用 `<div>.innerHTML -> .textContent` 解码 HTML 实体，
// Node 环境没有 DOM，这里用一张常用实体表替代，保证与浏览器解码一致。
const NAMED_ENTITIES = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: '\u00a0',
    copy: '\u00a9',
    reg: '\u00ae',
    trade: '\u2122',
    times: '\u00d7',
    divide: '\u00f7',
    plusmn: '\u00b1',
    hellip: '\u2026',
    mdash: '\u2014',
    ndash: '\u2013',
    lsquo: '\u2018',
    rsquo: '\u2019',
    ldquo: '\u201c',
    rdquo: '\u201d',
    middot: '\u00b7',
    laquo: '\u00ab',
    raquo: '\u00bb',
    deg: '\u00b0',
    sup2: '\u00b2',
    sup3: '\u00b3',
    frac12: '\u00bd',
    euro: '\u20ac',
    pound: '\u00a3',
    yen: '\u00a5',
    sect: '\u00a7',
    para: '\u00b6',
    micro: '\u00b5',
    larr: '\u2190',
    uarr: '\u2191',
    rarr: '\u2192',
    darr: '\u2193',
    harr: '\u2194',
    crarr: '\u21b5',
    infin: '\u221e',
    ne: '\u2260',
    le: '\u2264',
    ge: '\u2265',
    radic: '\u221a',
    bull: '\u2022',
    prime: '\u2032',
    Prime: '\u2033',
    ldots: '\u2026',
    lsaquo: '\u2039',
    rsaquo: '\u203a',
    oline: '\u203e',
    frasl: '\u2044',
    permil: '\u2030'
};

function decodeEntities(text) {
    return String(text).replace(/&(#[0-9]+|#[xX][0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);/g, (raw, body) => {
        if (body.charAt(0) === '#') {
            const isHex = body.charAt(1) === 'x' || body.charAt(1) === 'X';
            const code = parseInt(isHex ? body.slice(2) : body.slice(1), isHex ? 16 : 10);
            if (!Number.isFinite(code)) {
                return raw;
            }
            try {
                return String.fromCodePoint(code);
            } catch (error) {
                return raw;
            }
        }
        const named = NAMED_ENTITIES[body];
        return named === undefined ? raw : named;
    });
}

/**
 * 加载 vendored 的 Vue 2 完整版，并补齐它初始化时需要的浏览器全局量。
 * 返回拥有 compiler 的 Vue 构造函数。
 */
function loadVueCompiler() {
    const vuePath = path.resolve(__dirname, '..', 'apps', 'static', 'vendor', 'vue', 'vue.js');
    const source = fs.readFileSync(vuePath, 'utf8');

    const createDecoderElement = () => {
        let html = '';
        return {
            get innerHTML() {
                return html;
            },
            set innerHTML(value) {
                html = value;
            },
            get textContent() {
                return decodeEntities(html);
            },
            style: {},
            setAttribute() {},
            appendChild() {},
            cloneNode() {
                return createDecoderElement();
            }
        };
    };

    const context = {
        console,
        setTimeout,
        clearTimeout,
        setInterval,
        clearInterval,
        navigator: { userAgent: 'node' },
        document: {
            createElement: createDecoderElement,
            createElementNS: createDecoderElement
        }
    };
    context.window = context;
    context.self = context;
    context.globalThis = context;

    vm.createContext(context);
    vm.runInContext(source, context, { filename: 'vue.js' });
    if (typeof context.Vue !== 'function') {
        throw new Error('无法加载 Vue 编译器：' + vuePath);
    }
    return context.Vue;
}

function escapeRegExp(text) {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** 返回 `<` 之后第一个不在引号里的 `>` 的下标。 */
function findTagEnd(html, start) {
    let quote = null;
    for (let i = start; i < html.length; i += 1) {
        const ch = html.charAt(i);
        if (quote) {
            if (ch === quote) {
                quote = null;
            }
            continue;
        }
        if (ch === '"' || ch === "'") {
            quote = ch;
            continue;
        }
        if (ch === '>') {
            return i;
        }
    }
    return -1;
}

const RAW_TEXT_TAGS = ['script', 'style', 'textarea', 'title'];

/** 按 id 抽取元素（含自身）的 outerHTML，自动处理嵌套、注释与原始文本元素。 */
function extractElementHtml(html, id) {
    const idPattern = new RegExp(
        '(?:^|[\\s"\'])id\\s*=\\s*(?:"' + escapeRegExp(id) + '"|\'' + escapeRegExp(id) + '\'|' + escapeRegExp(id) + '(?=[\\s/>]))'
    );
    const idMatch = idPattern.exec(html);
    if (!idMatch) {
        return null;
    }

    const openStart = html.lastIndexOf('<', idMatch.index);
    if (openStart < 0) {
        return null;
    }
    const openTag = /^<([a-zA-Z][\w-]*)/.exec(html.slice(openStart));
    if (!openTag) {
        return null;
    }
    const targetTag = openTag[1].toLowerCase();

    const openEnd = findTagEnd(html, openStart);
    if (openEnd < 0) {
        return null;
    }
    if (html.charAt(openEnd - 1) === '/') {
        return html.slice(openStart, openEnd + 1);
    }

    let depth = 1;
    let cursor = openEnd + 1;
    while (cursor < html.length) {
        const next = html.indexOf('<', cursor);
        if (next < 0) {
            break;
        }

        if (html.startsWith('<!--', next)) {
            const commentEnd = html.indexOf('-->', next + 4);
            cursor = commentEnd < 0 ? html.length : commentEnd + 3;
            continue;
        }

        const rawMatch = /^<([a-zA-Z][\w-]*)/.exec(html.slice(next));
        if (rawMatch && RAW_TEXT_TAGS.indexOf(rawMatch[1].toLowerCase()) >= 0) {
            const closing = new RegExp('</' + rawMatch[1] + '\\s*>', 'i').exec(html.slice(next));
            cursor = closing ? next + closing.index + closing[0].length : html.length;
            continue;
        }

        const tagMatch = /^<(\/?)([a-zA-Z][\w-]*)/.exec(html.slice(next));
        if (!tagMatch) {
            cursor = next + 1;
            continue;
        }

        const tagEnd = findTagEnd(html, next);
        if (tagEnd < 0) {
            break;
        }
        const isClosing = tagMatch[1] === '/';
        const isSelfClosing = html.charAt(tagEnd - 1) === '/';

        if (tagMatch[2].toLowerCase() === targetTag) {
            if (isClosing) {
                depth -= 1;
                if (depth === 0) {
                    return html.slice(openStart, tagEnd + 1);
                }
            } else if (!isSelfClosing) {
                depth += 1;
            }
        }
        cursor = tagEnd + 1;
    }

    return null;
}

/** 从工具的 index.js 里读出 Vue 挂载选择器，例如 '#pageContainer'。 */
function readMountSelector(indexJsPath) {
    if (!fs.existsSync(indexJsPath)) {
        return null;
    }
    const source = fs.readFileSync(indexJsPath, 'utf8');
    const match = /el\s*:\s*['"]#([A-Za-z][\w-]*)['"]/.exec(source);
    return match ? match[1] : null;
}

function buildRegistrySource(selector, compiled) {
    const lines = [];
    lines.push('/* XFeHelper 预编译 Vue 模板：由 scripts/vue-precompile.js 生成，请勿手改。 */');
    lines.push('window.__JH_VUE_TEMPLATES__ = window.__JH_VUE_TEMPLATES__ || {};');
    lines.push('window.__JH_VUE_TEMPLATES__[' + JSON.stringify('#' + selector) + '] = {');
    lines.push('    render: ' + compiled.render + ',');
    lines.push('    staticRenderFns: [');
    compiled.staticRenderFns.forEach((fn, index) => {
        lines.push('        ' + fn + (index === compiled.staticRenderFns.length - 1 ? '' : ','));
    });
    lines.push('    ]');
    lines.push('};');
    lines.push('');
    return lines.join('\n');
}

function injectLauncherScripts(html) {
    const scriptTag = new RegExp(
        '<script\\b[^>]*src=["\'][^"\']*' + escapeRegExp(VUE_SCRIPT_MARKER) + '["\'][^>]*>\\s*</script>',
        'i'
    );
    const match = scriptTag.exec(html);
    if (!match) {
        return null;
    }
    const injected = '<script src="' + RENDER_FILE_NAME + '"></script>' +
        '<script src="' + LAUNCHER_SRC + '"></script>';
    return html.slice(0, match.index + match[0].length) + injected + html.slice(match.index + match[0].length);
}

function listHtmlFiles(rootDir) {
    const collected = [];
    const walk = dir => {
        fs.readdirSync(dir, { withFileTypes: true }).forEach(entry => {
            const fullPath = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                walk(fullPath);
            } else if (entry.name.endsWith('.html')) {
                collected.push(fullPath);
            }
        });
    };
    walk(rootDir);
    return collected;
}

/**
 * 预编译所有 Vue 工具页模板。
 *
 * @param {string} sourceAppsDir 源码 apps 目录（模板以此为准）
 * @param {string} outputAppsDir 打包输出目录，写入 vue-render.js 并注入脚本标签
 * @returns {{pages: number, skipped: string[]}}
 */
function precompile(sourceAppsDir, outputAppsDir) {
    const Vue = loadVueCompiler();
    const sourceRoot = path.resolve(sourceAppsDir);
    const outputRoot = path.resolve(outputAppsDir);
    const skipped = [];
    let pages = 0;

    listHtmlFiles(sourceRoot).forEach(sourceHtmlPath => {
        const sourceHtml = fs.readFileSync(sourceHtmlPath, 'utf8');
        if (sourceHtml.indexOf(VUE_SCRIPT_MARKER) < 0) {
            return;
        }

        const relativeDir = path.relative(sourceRoot, path.dirname(sourceHtmlPath));
        const selector = readMountSelector(path.join(sourceHtmlPath, '..', 'index.js'));
        if (!selector) {
            skipped.push(relativeDir || '.');
            return;
        }

        const outputDir = path.join(outputRoot, relativeDir);
        const outputHtmlPath = path.join(outputDir, 'index.html');
        if (!fs.existsSync(outputHtmlPath)) {
            // 该工具在当前打包目标里被裁剪（例如 Firefox 移除部分工具）
            skipped.push(relativeDir || '.');
            return;
        }

        // 以最终打包出的 HTML 为模板来源，保证渲染结果与压缩后的页面完全一致
        const outputHtml = fs.readFileSync(outputHtmlPath, 'utf8');
        const template = extractElementHtml(outputHtml, selector);
        if (!template) {
            throw new Error('未能从 ' + outputHtmlPath + ' 抽取挂载模板 #' + selector);
        }

        const compiled = Vue.compile(template);
        if (/^function\s+O\s*\(/.test(String(compiled.render))) {
            throw new Error('模板预编译失败（render 为空实现）：' + outputHtmlPath);
        }

        fs.writeFileSync(
            path.join(outputDir, RENDER_FILE_NAME),
            buildRegistrySource(selector, {
                render: String(compiled.render),
                staticRenderFns: (compiled.staticRenderFns || []).map(String)
            }),
            'utf8'
        );

        const injected = injectLauncherScripts(outputHtml);
        if (!injected) {
            throw new Error('未在打包页面中找到 vue.js 脚本标签：' + outputHtmlPath);
        }
        fs.writeFileSync(outputHtmlPath, injected, 'utf8');
        pages += 1;
    });

    return { pages, skipped };
}

module.exports = {
    precompile,
    extractElementHtml,
    readMountSelector,
    decodeEntities,
    RENDER_FILE_NAME,
    LAUNCHER_SRC
};

if (require.main === module) {
    const sourceDir = process.argv[2] || 'apps';
    const outputDir = process.argv[3] || 'output-chrome/apps';
    const result = precompile(sourceDir, outputDir);
    console.log('[vue-precompile] 已预编译 ' + result.pages + ' 个页面的 Vue 模板');
    if (result.skipped.length) {
        console.log('[vue-precompile] 跳过：' + result.skipped.join(', '));
    }
}
