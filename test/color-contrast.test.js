import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * 颜色对比度门禁。
 *
 * theme-switch.test.js 只能证明「主题被正确激活」，不能证明激活之后文字还读得清。
 * 本文件把各套 CSS 按真实加载顺序做一次轻量级联模拟，解析出每个主题状态下的
 * 语义令牌取值，再按 WCAG 2.1 计算实际对比度。
 *
 * 验收口径（来自本轮可读性整改）：
 *   正文 / 次要 / 辅助 / placeholder ≥ 4.5:1
 *   可交互控件边界 ≥ 3:1（WCAG 1.4.11 非文本对比）
 *   状态色的文字色与 tint 背景色成对检查，各自 ≥ 4.5:1
 *   禁用态允许 < 4.5:1（WCAG 对 disabled 豁免），但不得低于 3:1
 */

/* ---------------------------------------------------------------- 颜色数学 */

function parseColor(value) {
    const text = String(value).trim().toLowerCase();
    const named = {
        white: '#ffffff',
        black: '#000000',
        gold: '#ffd700',
        saddlebrown: '#8b4513',
        darkred: '#8b0000',
        transparent: 'rgba(0,0,0,0)'
    };
    const resolved = named[text] || text;
    if (resolved.startsWith('#')) {
        let hex = resolved.slice(1);
        if (hex.length === 3) {
            hex = hex.split('').map(c => c + c).join('');
        }
        if (hex.length !== 6 || /[^0-9a-f]/.test(hex)) {
            return null;
        }
        return {r: parseInt(hex.slice(0, 2), 16), g: parseInt(hex.slice(2, 4), 16), b: parseInt(hex.slice(4, 6), 16), a: 1};
    }
    const m = resolved.match(/^rgba?\(([^)]+)\)$/);
    if (m) {
        const parts = m[1].split(/[,/\s]+/).filter(Boolean);
        const [r, g, b] = parts;
        const a = parts.length > 3 ? parseFloat(String(parts[3]).replace('%', '')) / (parts[3].includes('%') ? 100 : 1) : 1;
        const n = v => (String(v).endsWith('%') ? Math.round(parseFloat(v) * 2.55) : Math.round(parseFloat(v)));
        if ([r, g, b].some(v => Number.isNaN(parseFloat(v)))) {
            return null;
        }
        return {r: n(r), g: n(g), b: n(b), a: Number.isNaN(a) ? 1 : a};
    }
    return null;
}

/** 把带 alpha 的前景压到不透明背景上，得到实际呈现的颜色。 */
function flatten(fg, bg) {
    const c = parseColor(fg);
    if (!c) {
        return null;
    }
    if (c.a >= 1) {
        return {r: c.r, g: c.g, b: c.b, a: 1};
    }
    const base = parseColor(bg);
    if (!base) {
        return null;
    }
    const mix = (v, b) => Math.round(v * c.a + b * (1 - c.a));
    return {r: mix(c.r, base.r), g: mix(c.g, base.g), b: mix(c.b, base.b), a: 1};
}

function luminance(color) {
    const channel = v => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b);
}

/** 返回前景相对背景的对比度；无法解析的颜色返回 null（由调用方决定如何处置）。 */
function contrastRatio(fg, bg) {
    const bottom = flatten(bg, '#ffffff');
    const top = flatten(fg, `#${[bottom.r, bottom.g, bottom.b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('')}`);
    if (!top || !bottom) {
        return null;
    }
    const a = luminance(top);
    const b = luminance(bottom);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/* -------------------------------------------------------- 级联模拟（够用即止） */

function readCss(file) {
    return {file, source: fs.readFileSync(path.resolve(file), 'utf8')};
}

/** 去掉注释后把样式表拆成 {selector, body} 序列，@media 内的规则一并扁平化。 */
function collectRules(source) {
    const stripped = source.replace(/\/\*[\s\S]*?\*\//g, '');
    const rules = [];
    let index = 0;
    let pending = '';
    while (index < stripped.length) {
        const char = stripped[index];
        if (char === '{') {
            const selector = pending.trim();
            const end = findBlockEnd(stripped, index);
            const body = stripped.slice(index + 1, end);
            if (selector.startsWith('@media') || selector.startsWith('@supports')) {
                rules.push(...collectRules(body));
            } else if (!selector.startsWith('@')) {
                rules.push({selector, body});
            }
            pending = '';
            index = end + 1;
        } else if (char === '}') {
            pending = '';
            index += 1;
        } else {
            pending += char;
            index += 1;
        }
    }
    return rules;
}

function findBlockEnd(src, openIndex) {
    let depth = 0;
    for (let i = openIndex; i < src.length; i += 1) {
        if (src[i] === '{') {
            depth += 1;
        } else if (src[i] === '}') {
            depth -= 1;
            if (depth === 0) {
                return i;
            }
        }
    }
    return src.length;
}

function parseDeclarations(body) {
    const out = [];
    for (const part of body.split(';')) {
        const decl = part.trim();
        if (!decl) {
            continue;
        }
        const idx = decl.indexOf(':');
        if (idx > 0) {
            out.push({prop: decl.slice(0, idx).trim(), value: decl.slice(idx + 1).replace(/!important/i, '').trim()});
        }
    }
    return out;
}

/**
 * 选择器匹配。只实现本仓库令牌块用到的语法子集：
 * 标签 / .class / #id / [attr] / [attr="v"] / :not(复合选择器) / 空格与 > 组合器。
 */
function matchesCompound(compound, node) {
    const tokens = compound.match(/(\*|[a-zA-Z][\w-]*|[#.][\w-]+|\[[^\]]+\]|:[a-z-]+(\([^)]*\))?)/g) || [];
    for (const token of tokens) {
        if (token === '*') {
            continue;
        }
        if (token.startsWith('.')) {
            if (!node.classes.has(token.slice(1))) {
                return false;
            }
            continue;
        }
        if (token.startsWith('#')) {
            if (node.attrs.get('id') !== token.slice(1)) {
                return false;
            }
            continue;
        }
        if (token.startsWith('[')) {
            const inner = token.slice(1, -1);
            const eq = inner.indexOf('=');
            if (eq < 0) {
                if (!node.attrs.has(inner.trim())) {
                    return false;
                }
                continue;
            }
            const name = inner.slice(0, eq).trim();
            const value = inner.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
            if (node.attrs.get(name) !== value) {
                return false;
            }
            continue;
        }
        if (token.startsWith(':not(')) {
            const inner = token.slice(5, -1);
            if (matchesCompound(inner, node)) {
                return false;
            }
            continue;
        }
        if (token.startsWith(':')) {
            // 伪类 / 伪元素不参与令牌级联判定
            continue;
        }
        if (node.tag !== token) {
            return false;
        }
    }
    return true;
}

function matches(selectorList, stack) {
    return selectorList.split(',').some(raw => {
        const parts = raw.trim().split(/\s*[ >]+\s*/).filter(Boolean);
        if (!parts.length) {
            return false;
        }
        const compound = matchesSelectorChain(parts, stack);
        return compound;
    });
}

/** 从右往左匹配后代链。 */
function matchesSelectorChain(parts, stack) {
    let cursor = stack.length - 1;
    for (let i = parts.length - 1; i >= 0; i -= 1) {
        while (cursor >= 0 && !matchesCompound(parts[i], stack[cursor])) {
            cursor -= 1;
        }
        if (cursor < 0) {
            return false;
        }
        cursor -= 1;
    }
    return true;
}

function node(tag, {classes = [], attrs = {}} = {}) {
    const map = new Map(Object.entries(attrs));
    if (attrs.id) {
        map.set('id', attrs.id);
    }
    return {tag, classes: new Set(classes), attrs: map};
}

/** 按加载顺序解析某个主题状态下的自定义属性取值。 */
function resolveCustomProperties(stylesheets, stack) {
    const tokens = new Map();
    for (const {source} of stylesheets) {
        for (const rule of collectRules(source)) {
            if (!matches(rule.selector, stack)) {
                continue;
            }
            for (const decl of parseDeclarations(rule.body)) {
                if (decl.prop.startsWith('--')) {
                    tokens.set(decl.prop, decl.value);
                }
            }
        }
    }
    return tokens;
}

function substitute(value, tokens, seen = new Set()) {
    let current = String(value);
    let guard = 0;
    while (/var\(/.test(current) && guard < 20) {
        guard += 1;
        current = current.replace(/var\((--[a-z0-9-]+)(?:\s*,\s*([^()]*))?\)/gi, (_, name, fallback) => {
            if (seen.has(name)) {
                return fallback || 'transparent';
            }
            if (tokens.has(name)) {
                return substitute(tokens.get(name), tokens, new Set([...seen, name]));
            }
            return fallback === undefined ? 'transparent' : substitute(fallback, tokens, seen);
        });
    }
    return current.trim();
}

function tokenColor(tokens, name) {
    const raw = tokens.get(name);
    return raw === undefined ? null : substitute(raw, tokens);
}

/* ------------------------------------------------------------------- 主题模型 */

const SHELL = [
    readCss('apps/static/css/jh-tokens.css'),
    readCss('apps/static/css/js-helper.css'),
    readCss('apps/static/css/jh-theme.css')
];

function htmlNode(theme, dark, classes = []) {
    return node('html', {
        classes: [`jh-theme-${theme}`].concat(classes),
        attrs: {'data-jh-theme': theme, 'data-theme': dark ? 'dark' : 'light', 'dark-mode': dark ? 'on' : 'off'}
    });
}

function toolStack(theme, dark, extraClass = 'jh-modern') {
    return [htmlNode(theme, dark), node('body', {classes: extraClass.split(' ').concat(dark ? ['theme-dark'] : ['theme-default'])})];
}

/**
 * 每个界面各自的样式表加载顺序与 body class 一律从它自己的 index.html 读出来。
 * 早先在测试里手写样式表栈时，JWT / UUID 被假定为加载了 js-helper.css ——
 * 而真实页面并没有，于是「令牌解析」测的是一个不存在的界面，经典主题下整页
 * var(--jh-*) 取空值这件事被完全掩盖。让测试跟着清单走，就无从再漂移。
 */
function pageManifest(dir) {
    const html = fs.readFileSync(path.resolve(`apps/${dir}/index.html`), 'utf8');
    const sheets = [...html.matchAll(/<link[^>]*?href=["']([^"']+\.css)["']/gi)]
        .map(m => m[1])
        .map(href => path.posix.normalize(path.posix.join(`apps/${dir}`, href)))
        .filter(file => fs.existsSync(path.resolve(file)));
    const bodyClass = ((html.match(/<body[^>]*class=["']([^"']*)["']/i) || ['', ''])[1])
        .split(/\s+/)
        .filter(c => c && c !== 'theme-dark' && c !== 'theme-default')
        .join(' ');
    return {sheets, bodyClass};
}

const namedSurface = (name, dir, stack) => {
    const manifest = pageManifest(dir);
    return {name, sheets: manifest.sheets.map(readCss), stack};
};

const toolSurface = (name, dir) => {
    const manifest = pageManifest(dir);
    return {
        name,
        sheets: manifest.sheets.map(readCss),
        stack: (theme, dark) => toolStack(theme, dark, manifest.bodyClass || 'jh-modern')
    };
};

const SURFACES = [
    {
        name: '工具页',
        sheets: SHELL,
        stack: (theme, dark) => toolStack(theme, dark)
    },
    namedSurface('设置页', 'options', (theme, dark) => [htmlNode(theme, dark), node('body', {})]),
    namedSurface('弹窗', 'popup', (theme, dark) => [htmlNode(theme, dark), node('body', {}), node('div', {classes: ['jh-popup']})]),
    namedSurface('JSON 格式化', 'json-format', (theme, dark) => [
        htmlNode(theme, dark, ['jh-jf']),
        node('body', {classes: dark ? ['theme-dark'] : ['theme-default']})
    ]),
    toolSurface('JWT 工具', 'jwt'),
    toolSurface('UUID 工具', 'uuid-gen'),
    toolSurface('TOTP 工具', 'totp-auth'),
    toolSurface('二维码工具', 'qr-code'),
    toolSurface('Crontab 工具', 'crontab'),
    toolSurface('图表工坊', 'chart-maker')
];

const THEME_STATES = [
    {name: 'classic light', theme: 'classic', dark: false},
    {name: 'classic dark', theme: 'classic', dark: true},
    {name: 'indigo light', theme: 'indigo', dark: false},
    {name: 'indigo dark', theme: 'indigo', dark: true}
];

function tokensFor(state, extraClass = 'jh-modern') {
    return resolveCustomProperties(SHELL, toolStack(state.theme, state.dark, extraClass));
}

function surfaceTokens(surface, state) {
    return resolveCustomProperties(surface.sheets, surface.stack(state.theme, state.dark));
}

/* --------------------------------------------------------------------- 断言 */

/**
 * 半透明 tint（--jh-accent-soft / --jh-*-bg）要先压到它实际的承托色上，
 * 深色主题下承托色是近黑的卡片，不能一律按白底合成，否则对比度会被高估。
 */
function toHex(color) {
    return `#${[color.r, color.g, color.b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
}

function backingFor(tokens) {
    const card = tokenColor(tokens, '--jh-surface-card') || tokenColor(tokens, '--jh-panel') || '#ffffff';
    const flat = flatten(card, '#ffffff');
    return flat ? toHex(flat) : '#ffffff';
}

const pairs = (tokens, name, bgNames, min, label) => {
    const backing = backingFor(tokens);
    const composite = value => {
        const flat = flatten(value, backing);
        return flat ? toHex(flat) : null;
    };
    const fg = tokenColor(tokens, name);
    if (!fg) {
        return [{label: `${label} (${name})`, missing: true}];
    }
    const fgHex = composite(fg);
    return bgNames.map(bgName => {
        const raw = tokenColor(tokens, bgName);
        const bgHex = raw === null ? null : composite(raw);
        return {label: `${label} on ${bgName}`, ratio: fgHex && bgHex ? contrastRatio(fgHex, bgHex) : null, min, fg: fgHex, bg: bgHex};
    });
};

/** 每个界面都必须自带完整的语义令牌，别名才有依据。 */
const CANONICAL = [
    '--jh-text-1', '--jh-text-2', '--jh-text-3', '--jh-text-placeholder', '--jh-text-disabled',
    '--jh-surface-page', '--jh-surface-card', '--jh-surface-soft', '--jh-surface-input',
    '--jh-border-divider', '--jh-border-control', '--jh-accent', '--jh-accent-text', '--jh-accent-soft', '--jh-accent-on',
    '--jh-success', '--jh-success-bg', '--jh-warning', '--jh-warning-bg', '--jh-danger', '--jh-danger-bg',
    '--jh-ink', '--jh-ink-text', '--jh-ring'
];

const TEXT_BACKINGS = ['--jh-surface-card', '--jh-surface-soft', '--jh-surface-input', '--jh-surface-page'];

describe('颜色对比度门禁', () => {
    it('量具自检：对比度数学与主题作用域归属都正确', () => {
        // 已知值，独立验证 WCAG 计算本身
        expect(contrastRatio('#8a8a93', '#ffffff').toFixed(2)).toBe('3.42');
        expect(contrastRatio('#0a0a0b', '#ffffff').toFixed(2)).toBe('19.79');
        // 半透明必须先合成到实际背景再算，否则会把 rgba 当成原色高估对比度
        expect(contrastRatio('#ffffff', 'rgba(0,0,0,0.5)').toFixed(2)).toBe(contrastRatio('#ffffff', '#808080').toFixed(2));
        // 作用域归属：同一条 --jh-text 在两套主题下必须解析出不同的值
        expect(substitute(tokensFor({theme: 'indigo', dark: false}).get('--jh-text'), tokensFor({theme: 'indigo', dark: false}))).toBe('#0a0a0b');
        expect(substitute(tokensFor({theme: 'classic', dark: false}).get('--jh-text'), tokensFor({theme: 'classic', dark: false}))).toBe('#162218');
        // 深色态必须走深色分支，不能误读浅色值
        expect(substitute(tokensFor({theme: 'indigo', dark: true}).get('--jh-text'), tokensFor({theme: 'indigo', dark: true}))).toBe('#f2f2f5');
    });

    it('每个界面在四个主题状态下都定义了完整的语义令牌', () => {
        for (const surface of SURFACES) {
            for (const state of THEME_STATES) {
                const tokens = surfaceTokens(surface, state);
                const missing = CANONICAL.filter(name => !tokens.has(name));
                expect(missing, `${surface.name} / ${state.name}`).toEqual([]);
            }
        }
    });

    it('正文 / 次要 / 辅助 / placeholder 在所有界面上都 ≥ 4.5:1', () => {
        for (const surface of SURFACES) {
            for (const state of THEME_STATES) {
                const tokens = surfaceTokens(surface, state);
                const failures = [];
                for (const [token, label] of [['--jh-text-1', '正文'], ['--jh-text-2', '次要文字'], ['--jh-text-3', '辅助文字'], ['--jh-text-placeholder', 'placeholder']]) {
                    failures.push(...pairs(tokens, token, TEXT_BACKINGS, 4.5, label));
                }
                expect(report(failures, `${surface.name} · ${state.name}`), `${surface.name} · ${state.name}`).toBe('');
            }
        }
    });

    it('可交互控件边界 ≥ 3:1，普通分隔线不参与检查', () => {
        for (const surface of SURFACES) {
            for (const state of THEME_STATES) {
                const tokens = surfaceTokens(surface, state);
                const failures = pairs(tokens, '--jh-border-control', ['--jh-surface-card', '--jh-surface-page'], 3, '控件边界');
                expect(report(failures, `${surface.name} · ${state.name}`), `${surface.name} · ${state.name}`).toBe('');
            }
        }
    });

    it('状态色的文字色与 tint 背景成对达标', () => {
        for (const surface of SURFACES) {
            for (const state of THEME_STATES) {
                const tokens = surfaceTokens(surface, state);
                const failures = [];
                for (const kind of ['success', 'warning', 'danger']) {
                    failures.push(...pairs(tokens, `--jh-${kind}`, ['--jh-surface-card', `--jh-${kind}-bg`], 4.5, `${kind} 文字`));
                }
                expect(report(failures, `${surface.name} · ${state.name}`), `${surface.name} · ${state.name}`).toBe('');
            }
        }
    });

    it('强调色作为文字时达标，作为实心填充时其上的文字达标', () => {
        for (const surface of SURFACES) {
            for (const state of THEME_STATES) {
                const tokens = surfaceTokens(surface, state);
                const failures = [
                    ...pairs(tokens, '--jh-accent-text', ['--jh-surface-card', '--jh-surface-soft', '--jh-accent-soft'], 4.5, '强调色文字'),
                    ...pairs(tokens, '--jh-accent-on', ['--jh-accent', '--jh-accent-hover'], 4.5, '强调色填充上的文字'),
                    ...pairs(tokens, '--jh-ink-text', ['--jh-ink'], 4.5, '墨黑按钮文字')
                ];
                expect(report(failures, `${surface.name} · ${state.name}`), `${surface.name} · ${state.name}`).toBe('');
            }
        }
    });

    it('按钮的四个角色各自可读，且没有被压成同一颗实心按钮', () => {
        // 只有加载了通用组件层的界面才有角色令牌；设置页 / 弹窗 / JSON 页是独立外壳。
        const layered = SURFACES.filter(surface => surface.sheets.some(s => /js-helper\.css$/.test(s.file)));
        expect(layered.length, '至少要有工具页参与角色令牌检查').toBeGreaterThan(0);
        for (const surface of layered) {
            for (const state of THEME_STATES) {
                const tokens = surfaceTokens(surface, state);
                const failures = [
                    ...pairs(tokens, '--jh-btn-primary-ink', ['--jh-btn-primary-bg', '--jh-btn-primary-bg-hover'], 4.5, '主操作文字'),
                    ...pairs(tokens, '--jh-btn-success-ink', ['--jh-btn-success-bg'], 4.5, '状态按钮文字'),
                    ...pairs(tokens, '--jh-btn-info-ink', ['--jh-btn-info-bg'], 4.5, '信息按钮文字'),
                    ...pairs(tokens, '--jh-btn-secondary-ink', ['--jh-btn-secondary-bg'], 4.5, '次操作文字')
                ];
                expect(report(failures, `${surface.name} · ${state.name}`), `${surface.name} · ${state.name}`).toBe('');

                const fill = name => {
                    const value = tokenColor(tokens, name);
                    const flat = value && flatten(value, backingFor(tokens));
                    return flat ? toHex(flat) : null;
                };
                const roles = {
                    主操作: fill('--jh-btn-primary-bg'),
                    状态: fill('--jh-btn-success-bg'),
                    信息: fill('--jh-btn-info-bg'),
                    次操作: fill('--jh-btn-secondary-bg')
                };
                const seen = new Map();
                const collapsed = [];
                for (const [role, color] of Object.entries(roles)) {
                    if (!color) {
                        collapsed.push(`${role} 未定义`);
                    } else if (seen.has(color)) {
                        collapsed.push(`${role} 与 ${seen.get(color)} 同为 ${color}`);
                    } else {
                        seen.set(color, role);
                    }
                }
                expect(collapsed.join('；'), `${surface.name} · ${state.name} 按钮角色塌缩`).toBe('');
            }
        }
    });

    it('消费 --jh-* 的页面都必须先加载全局令牌层', () => {
        // 令牌从 js-helper.css 抽出来独立成层之后，这条链必须逐页成立：
        // 页面样式引用了语义令牌，页面就必须把定义令牌的那张表排在最前面。
        const TOKEN_SHEET = 'static/css/jh-tokens.css';
        const dirs = fs.readdirSync(path.resolve('apps')).filter(dir => {
            return fs.existsSync(path.resolve(`apps/${dir}/index.html`));
        });
        const offenders = [];
        for (const dir of dirs) {
            const html = fs.readFileSync(path.resolve(`apps/${dir}/index.html`), 'utf8');
            const hrefs = [...html.matchAll(/<link[^>]*?href=["']([^"']+\.css)["']/gi)].map(m => m[1]);
            const own = hrefs
                .map(href => path.posix.normalize(path.posix.join(`apps/${dir}`, href)))
                .filter(file => !file.includes('/static/'));
            const usesTokens = own.some(file => {
                if (!fs.existsSync(path.resolve(file))) {
                    return false;
                }
                return /var\(--jh-/.test(fs.readFileSync(path.resolve(file), 'utf8'));
            });
            if (!usesTokens) {
                continue;
            }
            const linked = hrefs.some(href => href.endsWith(TOKEN_SHEET));
            if (!linked) {
                offenders.push(`${dir} 的页面样式用了 var(--jh-*)，但没有链接 ${TOKEN_SHEET}`);
            } else if (hrefs.findIndex(href => href.endsWith(TOKEN_SHEET)) !== 0) {
                offenders.push(`${dir} 的令牌层没有排在第一张样式表`);
            }
        }
        expect(offenders.join('\n'), '全局令牌层加载契约').toBe('');
    });

    it('禁用态允许低于 4.5:1，但不得低于 3:1', () => {
        for (const surface of SURFACES) {
            for (const state of THEME_STATES) {
                const tokens = surfaceTokens(surface, state);
                const failures = pairs(tokens, '--jh-text-disabled', ['--jh-surface-card'], 3, '禁用文字');
                expect(report(failures, `${surface.name} · ${state.name}`), `${surface.name} · ${state.name}`).toBe('');
            }
        }
    });

    it('界面专属令牌族跟随语义令牌，读数与正文同档', () => {
        const surfaceLadder = [
            ['设置页', ['--jh-muted', '--jh-faint']],
            ['弹窗', ['--jh-muted', '--jh-faint', '--jh-popup-muted', '--jh-popup-faint', '--jh-popup-text']],
            ['JSON 格式化', ['--jh-muted', '--jh-faint', '--jh-text']],
            ['JWT 工具', ['--jwt-text', '--jwt-muted', '--jwt-faint', '--jwt-header-ink', '--jwt-ok-ink', '--jwt-warn-ink', '--jwt-danger-ink']],
            ['UUID 工具', ['--uuid-text', '--uuid-muted', '--uuid-faint']],
            ['TOTP 工具', ['--totp-text', '--totp-muted', '--totp-faint', '--totp-accent-text']],
            ['二维码工具', ['--qr-text', '--qr-muted', '--qr-faint', '--qr-primary-strong']]
        ];
        for (const [surfaceName, names] of surfaceLadder) {
            const surface = SURFACES.find(item => item.name === surfaceName);
            for (const state of THEME_STATES) {
                const tokens = surfaceTokens(surface, state);
                const failures = names.flatMap(name => pairs(tokens, name, ['--jh-surface-card', '--jh-surface-page'], 4.5, name));
                expect(report(failures, `${surface.name} · ${state.name}`), `${surface.name} · ${state.name}`).toBe('');
            }
        }
    });

    it('状态 tint 背景上的界面专属文字同样可读', () => {
        const checks = [
            ['JWT 工具', [['--jwt-ok-ink', '--jwt-ok-bg'], ['--jwt-warn-ink', '--jwt-warn-bg'], ['--jwt-danger-ink', '--jwt-danger-bg'], ['--jwt-header-ink', '--jwt-header-bg'], ['--jwt-payload-ink', '--jwt-payload-bg'], ['--jwt-sig-ink', '--jwt-sig-bg']]],
            ['设置页', [['--jh-green', '--jh-green-soft'], ['--jh-amber', '--jh-amber-soft'], ['--jh-red', '--jh-red-soft']]],
            ['弹窗', [['--jh-popup-accent-deep', '--jh-popup-soft']]],
            ['JSON 格式化', [['--jh-success', '--jh-success-soft'], ['--jh-warning', '--jh-warning-soft'], ['--jh-danger', '--jh-danger-soft']]],
            ['TOTP 工具', [['--totp-accent-text', '--totp-input'], ['--totp-accent-text', '--totp-surface-soft'], ['--totp-danger', '--totp-surface-soft'], ['--totp-surface', '--totp-accent-text']]],
            ['二维码工具', [['--qr-primary-strong', '--qr-primary-soft'], ['--qr-primary-ink', '--qr-primary'], ['--qr-primary-ink', '--qr-primary-hover'], ['--qr-muted', '--qr-card-soft']]]
        ];
        for (const [surfaceName, list] of checks) {
            const surface = SURFACES.find(item => item.name === surfaceName);
            for (const state of THEME_STATES) {
                const tokens = surfaceTokens(surface, state);
                const backing = backingFor(tokens);
                const failures = list.map(([inkName, bgName]) => {
                    const ink = tokenColor(tokens, inkName);
                    const bg = tokenColor(tokens, bgName);
                    if (!ink || !bg) {
                        return {label: `${surfaceName} ${inkName} (${state.name})`, missing: true, min: 4.5};
                    }
                    const inkFlat = flatten(ink, backing);
                    const bgFlat = bg.startsWith('var(') ? bg : flatten(bg, backing);
                    return {
                        label: `${inkName} on ${bgName}`,
                        ratio: inkFlat && bgFlat ? contrastRatio(toHex(inkFlat), toHex(bgFlat)) : null,
                        min: 4.5,
                        fg: toHex(inkFlat),
                        bg: bgFlat ? toHex(bgFlat) : null
                    };
                });
                expect(report(failures, `${surface.name} · ${state.name}`), `${surface.name} · ${state.name}`).toBe('');
            }
        }
    });

    it('靛蓝主题层与页面样式表都不再写死经典绿 / 石板灰', () => {
        const legacy = [/#38c98f/i, /#0d9668/i, /#64748b/i, /#27ae60/i, /#4edd9d/i];
        const offenders = [];
        for (const cssFile of walkCss('apps')) {
            if (cssFile.endsWith('js-helper.css') || cssFile.endsWith('chart-generator.js')) {
                // 经典主题的令牌定义 + 图表数据系列色板：这两个是各自合法的取色来源
                continue;
            }
            const source = fs.readFileSync(path.resolve(cssFile), 'utf8');
            collectRules(source).forEach(rule => {
                // :not([data-jh-theme="indigo"]) 是「排除靛蓝」，不是「只在靛蓝生效」：
                // 令牌层的经典深色块要靠它挡住 body 钩子渗进靛蓝，按字面匹配会把它误判成
                // 靛蓝作用域里写死了经典绿。
                const scoped = rule.selector.replace(/:not\([^)]*\)/g, '');
                if (!/data-jh-theme="indigo"/.test(scoped)) {
                    return;
                }
                legacy.forEach(pattern => {
                    if (pattern.test(rule.body)) {
                        offenders.push(`${cssFile}: ${rule.selector.slice(0, 60)} → ${pattern.source}`);
                    }
                });
            });
        }
        expect(offenders.join('\n'), '靛蓝作用域内出现旧品牌色').toBe('');
    });

    it('注入面板的令牌副本与全局令牌层逐值一致', () => {
        // 注入到网页的 JSON 面板拿不到全局令牌层（background.js 只注这一个文件，
        // 把根作用域的令牌注进去会把 color-scheme 和未加前缀的别名抹到宿主页面上），
        // 所以它自带一份作用域受限的副本。副本一旦和全局层漂移，网页面板就会和扩展
        // 内的页面长成两个样子 —— 这条断言就是那根保险丝。
        const mirrorFile = 'apps/json-format/content-script.css';
        const rules = collectRules(fs.readFileSync(path.resolve(mirrorFile), 'utf8'));
        const blockMap = selector => {
            const out = new Map();
            rules.filter(rule => rule.selector.trim() === selector).forEach(rule => {
                parseDeclarations(rule.body).forEach(decl => {
                    if (decl.prop.startsWith('--')) {
                        out.set(decl.prop, decl.value);
                    }
                });
            });
            return out;
        };
        const light = blockMap('html.jh-jf');
        const dark = blockMap('html.jh-jf body.theme-dark');
        expect(light.size + dark.size, '注入面板的令牌副本必须存在').toBeGreaterThan(0);

        const canonical = readCss('apps/static/css/jh-tokens.css');
        const drift = [];
        const check = (label, mirror, state) => {
            const base = resolveCustomProperties([canonical], toolStack('classic', state.dark));
            for (const [name, raw] of mirror) {
                if (name === 'color-scheme') {
                    continue;
                }
                const mine = substitute(raw, mirror);
                const theirs = base.has(name) ? substitute(base.get(name), base) : null;
                if (theirs === null) {
                    drift.push(`  ${label}: ${name} 只在副本里有，全局层没有定义`);
                } else if (theirs !== mine) {
                    drift.push(`  ${label}: ${name} 副本 ${mine} ≠ 全局层 ${theirs}`);
                }
            }
        };
        check('浅色副本', light, {dark: false});
        check('深色副本', new Map([...light, ...dark]), {dark: true});
        expect(drift.join('\n'), '注入面板令牌副本与 jh-tokens.css 漂移').toBe('');
    });

    it('页面样式表不重新定义语义令牌，只做别名转发', () => {
        // 令牌的定义权归全局层（jh-tokens.css）与主题层（jh-theme.css）。页面块里
        // 再写一次 --jh-text-1: #xxxxxx，就等于在本页把主题切换作废了 —— 主题层改
        // 的值永远被页面里那份字面量盖掉。页面只允许 var(--jh-*) 形式的转发。
        const LAYER = ['apps/static/css/jh-tokens.css', 'apps/static/css/jh-theme.css'];
        const MIRROR_SCOPES = ['html.jh-jf', 'html.jh-jf body.theme-dark'];
        const SEMANTIC = /^--jh-(text|surface|border|accent|success|warning|danger|ink|ring|selection|primary|panel|subtle|line|muted|faint|bg|code|btn|shadow)/;
        const isColor = value => /^(#[0-9a-f]{3,8}|rgba?\()/i.test(value);
        const offenders = [];
        for (const cssFile of walkCss('apps')) {
            if (LAYER.includes(cssFile)) {
                continue;
            }
            const source = fs.readFileSync(path.resolve(cssFile), 'utf8');
            collectRules(source).forEach(rule => {
                const isMirror = cssFile.endsWith('content-script.css')
                    && MIRROR_SCOPES.includes(rule.selector.trim());
                if (isMirror) {
                    return;
                }
                parseDeclarations(rule.body).forEach(decl => {
                    if (SEMANTIC.test(decl.prop) && isColor(decl.value)) {
                        offenders.push(`${cssFile}: ${rule.selector.slice(0, 60)} → ${decl.prop}: ${decl.value.slice(0, 40)}`);
                    }
                });
            });
        }
        expect(offenders.join('\n'), '页面层重新定义语义令牌').toBe('');
    });

    it('挂在 body 上的令牌块必须限定主题', () => {
        // 自定义属性是按元素往下继承的：主题层把靛蓝的取值挂在 html 上，令牌层的
        // 经典深色却挂在 body.theme-dark / body.dark-mode 上。两个主题同时命中 body
        // 时，body 整棵子树都会继承经典深色的值，于是靛蓝·深色里夹出整片经典配色
        // （实测设置页面板底 #182019、控件描边 #66786a，而同页 html 上读的是靛蓝值）。
        // 所以 body 档的令牌块必须自己说清楚「我是哪个主题」。
        const LAYER = ['apps/static/css/jh-tokens.css', 'apps/static/css/jh-theme.css'];
        const offenders = [];
        for (const cssFile of LAYER) {
            const source = fs.readFileSync(path.resolve(cssFile), 'utf8');
            collectRules(source).forEach(rule => {
                const declaresTokens = parseDeclarations(rule.body)
                    .some(decl => decl.prop.startsWith('--jh-'));
                if (!declaresTokens) {
                    return;
                }
                // 逐个选择器片段检查：命中 body.<class> 却没写 data-jh-theme 限定
                rule.selector.split(',').forEach(part => {
                    if (/(^|[\s>+])body\./.test(part) && !/data-jh-theme/.test(part)) {
                        offenders.push(`${cssFile}: ${part.trim().slice(0, 70)}`);
                    }
                });
            });
        }
        expect(offenders.join('\n'), 'body 档令牌块未限定主题，会渗进另一套主题').toBe('');
    });

    it('焦点指示用焦点色，不借用强调色的实心填充', () => {
        // 强调色是「填充档」：经典浅色的薄荷绿压在浅绿页面上只有 1.07:1，键盘用户
        // 根本看不出焦点落在哪。焦点描边必须取 --jh-border-focus / --jh-accent-text
        // 这类「作为线条与文字」的档位。
        const FILL = /var\(\s*(--jh-accent\b|--jh-accent-hover|--jh-primary\b|--qr-primary\b|--uuid-accent\b|--jwt-accent\b|--totp-accent\b|--jh-popup-accent\b|--jh-btn-\w+-bg\b)\s*[,)]/i;
        const FILL_HEX = /#4edd9d|#6fdfae|#3ecf95|#38c98f|#5b5bf5|#8b8bff|#2f6fed|#75a7ff/i;
        const PROPS = ['border', 'border-color', 'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color', 'outline', 'outline-color', 'box-shadow'];
        const offenders = [];
        for (const cssFile of walkCss('apps')) {
            if (/vendor/.test(cssFile)) {
                continue;
            }
            const source = fs.readFileSync(path.resolve(cssFile), 'utf8');
            collectRules(source).forEach(rule => {
                if (!/:focus/.test(rule.selector)) {
                    return;
                }
                parseDeclarations(rule.body).forEach(decl => {
                    if (!PROPS.includes(decl.prop)) {
                        return;
                    }
                    if (FILL.test(decl.value) || FILL_HEX.test(decl.value)) {
                        offenders.push(`${cssFile}: ${rule.selector.slice(0, 60)} → ${decl.prop}: ${decl.value.slice(0, 50)}`);
                    }
                });
            });
        }
        expect(offenders.join('\n'), '焦点描边借用强调色填充').toBe('');
    });

    it('编辑器语法色、焦点边界与选区在四个状态下都可读', () => {
        for (const surface of SURFACES) {
            for (const state of THEME_STATES) {
                const tokens = surfaceTokens(surface, state);
                const failures = [
                    // 行号槽与注释是编辑器里最容易被「氛围色」吃掉的两档，按正文档验。
                    ...pairs(tokens, '--jh-code-comment', ['--jh-surface-input'], 4.5, '代码注释'),
                    ...['keyword', 'string', 'number', 'atom', 'property'].flatMap(kind => pairs(tokens, `--jh-code-${kind}`, ['--jh-surface-input'], 4.5, `代码 ${kind}`)),
                    // 焦点描边是键盘用户的唯一线索，按非文本对比（3:1）验，且要压在输入面上。
                    ...pairs(tokens, '--jh-border-focus', ['--jh-surface-input', '--jh-surface-card'], 3, '焦点边界')
                ];
                // 选区只换底、不换字色，所以文字必须在新底上仍然读得清。
                const backing = backingFor(tokens);
                for (const name of ['--jh-selection-bg', '--jh-selection-bg-focus']) {
                    const tint = tokenColor(tokens, name);
                    const ink = tokenColor(tokens, '--jh-text-1');
                    const bgFlat = tint && flatten(tint, backing);
                    const inkFlat = ink && flatten(ink, backing);
                    failures.push({
                        label: `正文 on ${name}`,
                        ratio: bgFlat && inkFlat ? contrastRatio(toHex(inkFlat), toHex(bgFlat)) : null,
                        min: 4.5,
                        fg: inkFlat ? toHex(inkFlat) : null,
                        bg: bgFlat ? toHex(bgFlat) : null
                    });
                }
                expect(report(failures, `${surface.name} · ${state.name}`), `${surface.name} · ${state.name}`).toBe('');
            }
        }
    });
});

function walkCss(dir) {
    const out = [];
    fs.readdirSync(dir, {withFileTypes: true}).forEach(entry => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            if (!['vendor', 'lib', 'node_modules', 'output-chrome'].includes(entry.name)) {
                out.push(...walkCss(full));
            }
            return;
        }
        if (entry.name.endsWith('.css')) {
            out.push(full.replace(/\\/g, '/'));
        }
    });
    return out;
}

function report(failures, themeName) {
    const bad = failures
        .filter(f => f.missing || f.ratio === null || f.ratio < f.min)
        .map(f => {
            if (f.missing) {
                return `  [${themeName}] ${f.label}: 令牌缺失`;
            }
            if (f.ratio === null) {
                return `  [${themeName}] ${f.label}: 无法解析（${f.fg} on ${f.bg}）`;
            }
            return `  [${themeName}] ${f.label}: ${f.ratio.toFixed(2)} < ${f.min} (${f.fg} on ${f.bg})`;
        });
    return bad.join('\n');
}
