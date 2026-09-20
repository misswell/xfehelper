/**
 * XFeHelper 发布包体积分析器
 *
 * 背景：体积决策必须建立在“真正进入发布包的文件”上。源码树里留着 xlsx.full.min.js
 * (881KB)、htmlminifier.min.js (556KB)、h2m.js (376KB) 等大文件，但 gulp 的
 * `processJs` 排除规则与 `detectUnusedFiles` 已经把它们挡在包外，按源码估体积会得出
 * 完全错误的结论。
 *
 * 方案：读取构建产物目录，按 core / vendor / 工具 三类分组，给出原始字节与 deflate
 * 估算字节（level 9，与发布 zip 同一压缩档位），并输出最大文件排行。
 * `--json` 落一份机读快照，后续改动用 `--baseline` 对比，即可得到每次提交的增减量。
 *
 * 用法：
 *   npm run analyze:size                          # 分析 output-chrome/apps
 *   npm run analyze:size -- output-firefox/apps   # 分析其它构建目标
 *   npm run analyze:size -- --json .size-report.json
 *   npm run analyze:size -- --baseline .size-report.json
 */

'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const MANIFEST_PATH = 'apps/manifest.json';
// 每个 zip entry 的本地头 + 目录头固定开销，用于把 deflate 长度折算成接近 zip 的值
const ZIP_ENTRY_OVERHEAD = 12;
// zip 中央目录与结束记录（按经验值给出，仅用于让估算总量贴近真实包体）
const ZIP_ARCHIVE_OVERHEAD = 4096;

const TOOL_EXCLUDE = new Set(['background', 'popup', 'options', 'static', 'dynamic']);

function walkFiles(dir, base = dir, out = []) {
    for (const name of fs.readdirSync(dir).sort()) {
        const full = path.join(dir, name);
        if (fs.statSync(full).isDirectory()) {
            walkFiles(full, base, out);
        } else {
            out.push(path.relative(base, full).split(path.sep).join('/'));
        }
    }
    return out;
}

function groupOf(rel) {
    const top = rel.split('/')[0];
    if (rel === 'manifest.json') return 'core:manifest';
    if (top === 'static' && rel.startsWith('static/vendor/')) {
        return 'vendor:' + rel.split('/')[2];
    }
    if (top === 'static') return 'shared:' + rel.split('/')[1];
    if (TOOL_EXCLUDE.has(top)) return 'core:' + top;
    return 'tool:' + top;
}

function kindOf(rel) {
    if (rel.endsWith('.js')) return 'js';
    if (rel.endsWith('.css')) return 'css';
    if (rel.endsWith('.html')) return 'html';
    if (rel.endsWith('.json')) return 'json';
    return 'asset';
}

function deflatedSize(file) {
    const buf = fs.readFileSync(file);
    return zlib.deflateRawSync(buf, { level: 9 }).length + ZIP_ENTRY_OVERHEAD;
}

function formatBytes(n) {
    if (n < 1024) return n + 'B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(0) + 'K';
    return (n / 1024 / 1024).toFixed(2) + 'M';
}

function pad(str, width, right = false) {
    const s = String(str);
    const space = ' '.repeat(Math.max(0, width - s.length));
    return right ? s + space : space + s;
}

function analyze(outputAppsDir) {
    const files = walkFiles(outputAppsDir).map(rel => {
        const full = path.join(outputAppsDir, rel);
        return {
            path: rel,
            group: groupOf(rel),
            kind: kindOf(rel),
            raw: fs.statSync(full).size,
            zip: deflatedSize(full)
        };
    });

    const groups = {};
    for (const f of files) {
        const g = (groups[f.group] = groups[f.group] || { group: f.group, raw: 0, zip: 0, files: 0 });
        g.raw += f.raw;
        g.zip += f.zip;
        g.files += 1;
    }

    const totals = files.reduce(
        (acc, f) => ({ raw: acc.raw + f.raw, zip: acc.zip + f.zip, files: acc.files + 1 }),
        { raw: 0, zip: 0, files: 0 }
    );
    totals.zip += ZIP_ARCHIVE_OVERHEAD;

    const byKind = {};
    for (const f of files) {
        const k = (byKind[f.kind] = byKind[f.kind] || { raw: 0, zip: 0, files: 0 });
        k.raw += f.raw;
        k.zip += f.zip;
        k.files += 1;
    }

    return { totals, groups, files, byKind };
}

function readVersion(outputAppsDir) {
    const mf = path.join(outputAppsDir, 'manifest.json');
    try {
        return JSON.parse(fs.readFileSync(mf, 'utf-8')).version || 'unknown';
    } catch (e) {
        return 'unknown';
    }
}

function realPackageSize(outputAppsDir) {
    const root = path.dirname(outputAppsDir);
    for (const name of ['xfehelper.zip', 'xfehelper.xpi']) {
        const p = path.join(root, name);
        if (fs.existsSync(p)) return { name, size: fs.statSync(p).size };
    }
    return null;
}

function printReport(report, outputAppsDir) {
    const { totals, groups, files, byKind } = report;
    console.log('\n=== XFeHelper 发布包体积报告 ===');
    console.log('构建目录: ' + outputAppsDir + '   版本: ' + readVersion(outputAppsDir));
    const pkg = realPackageSize(outputAppsDir);
    console.log(
        '合计: ' + formatBytes(totals.raw) + ' 原始 / ' + formatBytes(totals.zip) + ' 压缩估算 / ' +
        totals.files + ' 个文件' +
        (pkg ? '   真实发布包 ' + pkg.name + ': ' + formatBytes(pkg.size) : '   (未找到发布包，先跑 npm run build)')
    );

    console.log('\n--- 按类型 ---');
    console.log(pad('类型', 8, true) + pad('原始', 10, true) + pad('压缩', 10, true) + pad('文件数', 8, true) + '占压缩总量');
    for (const [kind, v] of Object.entries(byKind).sort((a, b) => b[1].zip - a[1].zip)) {
        console.log(
            pad(kind, 8, true) + pad(formatBytes(v.raw), 10, true) + pad(formatBytes(v.zip), 10, true) +
            pad(v.files, 8, true) + pad((v.zip / totals.zip * 100).toFixed(1) + '%', 8, true)
        );
    }

    console.log('\n--- 分组排行（core / vendor / tool）---');
    console.log(pad('分组', 26, true) + pad('原始', 9, true) + pad('压缩', 9, true) + pad('文件', 6, true) + '占压缩总量');
    const rows = Object.values(groups).sort((a, b) => b.zip - a.zip);
    for (const g of rows) {
        console.log(
            pad(g.group, 26, true) + pad(formatBytes(g.raw), 9, true) + pad(formatBytes(g.zip), 9, true) +
            pad(g.files, 6, true) + pad((g.zip / totals.zip * 100).toFixed(1) + '%', 8, true)
        );
    }

    const bucket = prefix => rows.filter(r => r.group.startsWith(prefix)).reduce((s, r) => s + r.zip, 0);
    console.log('\n--- 归类小计（压缩）---');
    for (const [label, value] of [
        ['core (background/popup/options/dynamic)', bucket('core:')],
        ['shared (static/css|js|img)', bucket('shared:')],
        ['vendor (第三方库)', bucket('vendor:')],
        ['tools (' + rows.filter(r => r.group.startsWith('tool:')).length + ' 个工具目录)', bucket('tool:')]
    ]) {
        console.log(pad(label, 44, true) + pad(formatBytes(value), 9, true) + pad((value / totals.zip * 100).toFixed(1) + '%', 8, true));
    }

    console.log('\n--- 最大 20 个文件 ---');
    console.log(pad('压缩', 9, true) + pad('原始', 9, true) + '路径');
    for (const f of [...files].sort((a, b) => b.zip - a.zip).slice(0, 20)) {
        console.log(pad(formatBytes(f.zip), 9, true) + pad(formatBytes(f.raw), 9, true) + f.path);
    }
    console.log('');
}

function printDelta(report, baseline) {
    console.log('\n=== 相对基线的变化 ===');
    console.log('基线版本 ' + baseline.version + ' -> 当前 ' + readVersion(report._dir));
    const before = baseline.totals.zip;
    const after = report.totals.zip;
    const diff = after - before;
    console.log(
        '压缩总量: ' + formatBytes(before) + ' -> ' + formatBytes(after) + '   ' +
        (diff === 0 ? '无变化' : (diff < 0 ? '-' : '+') + formatBytes(Math.abs(diff)) +
            ' (' + (diff / before * 100).toFixed(1) + '%)')
    );

    const changes = new Map();
    for (const [g, v] of Object.entries(baseline.groups)) changes.set(g, { before: v.zip, after: 0 });
    for (const [g, v] of Object.entries(report.groups)) {
        const entry = changes.get(g) || { before: 0, after: 0 };
        entry.after = v.zip;
        changes.set(g, entry);
    }
    const moved = [...changes.entries()]
        .map(([g, v]) => ({ group: g, delta: v.after - v.before, before: v.before, after: v.after }))
        .filter(c => Math.abs(c.delta) >= 512)
        .sort((a, b) => a.delta - b.delta);
    if (!moved.length) {
        console.log('分组层面没有可见增减（阈值 512B）。');
        return;
    }
    console.log(pad('分组', 26, true) + pad('基线', 9, true) + pad('当前', 9, true) + '变化');
    for (const c of moved) {
        console.log(
            pad(c.group, 26, true) + pad(formatBytes(c.before), 9, true) + pad(formatBytes(c.after), 9, true) +
            (c.delta < 0 ? '-' : '+') + formatBytes(Math.abs(c.delta))
        );
    }
    console.log('');
}

function main(argv) {
    const args = argv.filter(a => a !== '--');
    let outputAppsDir = 'output-chrome/apps';
    let jsonOut = null;
    let baselinePath = null;

    for (let i = 0; i < args.length; i++) {
        const a = args[i];
        if (a === '--json') jsonOut = args[++i];
        else if (a === '--baseline') baselinePath = args[++i];
        else if (!a.startsWith('--')) outputAppsDir = a.replace(/\/$/, '');
    }

    if (!fs.existsSync(outputAppsDir)) {
        console.error('[analyze-size] 找不到构建目录 ' + outputAppsDir + '，请先执行 npm run build');
        process.exit(1);
    }

    const report = analyze(outputAppsDir);
    report._dir = outputAppsDir;
    printReport(report, outputAppsDir);

    if (baselinePath && fs.existsSync(baselinePath)) {
        printDelta(report, JSON.parse(fs.readFileSync(baselinePath, 'utf-8')));
    } else if (baselinePath) {
        console.log('[analyze-size] 基线文件不存在: ' + baselinePath + '\n');
    }

    if (jsonOut) {
        const snapshot = {
            version: readVersion(outputAppsDir),
            generatedAt: new Date().toISOString(),
            totals: report.totals,
            byKind: report.byKind,
            groups: report.groups,
            files: report.files.map(f => ({ path: f.path, group: f.group, raw: f.raw, zip: f.zip }))
        };
        fs.writeFileSync(jsonOut, JSON.stringify(snapshot, null, 2));
        console.log('[analyze-size] 快照已写入 ' + jsonOut + '\n');
    }
}

module.exports = { analyze, groupOf, walkFiles };

if (require.main === module) {
    main(process.argv.slice(2));
}
