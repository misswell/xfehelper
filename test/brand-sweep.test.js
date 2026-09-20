import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';

/**
 * 品牌清扫：扩展源码里不应出现上游参考项目（FeHelper）的品牌、作者、
 * 仓库与商店标识。本项目自身品牌 XFeHelper 是它的重命名后代，所以匹配
 * 裸 FeHelper 时必须排除 X 前缀。第三方 vendor 库不在此检查范围内。
 */

const FORBIDDEN_LITERALS = [
    'fehelper.com',
    'feHelper',
    'zhaoxianlie',
    'baidufe',
    '__fh_',
    'zxlie',
    // FeHelper 的 Chrome Web Store 扩展 ID
    'pkgccpejnmalmdinmhkkfafefagiiiad'
];

const FORBIDDEN_PATTERNS = [
    // 只拦裸的 FeHelper；XFeHelper 是本项目自己的品牌
    /(?<!X)FeHelper/
];

/**
 * 冻结的内部标识符。品牌层改名只动用户可见文案，这些名字继续保留
 * JsHelper 前缀：它们是运行期命名空间（后台/页面/Vue）与已存设置相关的
 * 标识，改名会断依赖或丢设置。
 */
const FROZEN_INTERNAL_IDENTIFIERS = [
    'JsHelperBg',
    'JsHelperVue',
    'JsHelperMonkey',
    'hideJsHelperUI',
    'showJsHelperUI',
    'menuJsHelperSetting',
    'JsHelper.elemTool',
    'JsHelper.ColorPicker',
    '.JsHelper'
];

/**
 * XF 版品牌图标（蓝红对角分割 + 白色 XF 字母组合）。
 * 图标是品牌承诺的一部分，这里钉住哈希，避免被无意替换。
 */
const BRAND_ICON_SHA256 = {
    'apps/static/img/icon-16.png': 'ddcfb4c41ce61f74df2da8c23aa65fbf7ee4084066eda8ac822b9b5096ea5608',
    'apps/static/img/icon-48.png': 'dc869bb2d9d52ad141631eb7e983141f6b328b3db8555f0eb479ccc421ed3483',
    'apps/static/img/icon-128.png': 'f2d76fbdd418dbc99eada2e73fc6848291830ccee928769b54d18f07684002c2',
    'apps/static/img/favicon.ico': '251daa1e61158c1b057b2c53585d48e8a3ccb2213c40482a0af265d9132cf669'
};

function scanForUpstreamBranding(content) {
    const offenders = [];
    FORBIDDEN_LITERALS.forEach(pattern => {
        if (content.includes(pattern)) {
            offenders.push(pattern);
        }
    });
    FORBIDDEN_PATTERNS.forEach(pattern => {
        if (pattern.test(content)) {
            offenders.push(String(pattern));
        }
    });
    return offenders;
}

function walkSourceFiles(dir, collected = []) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            if (entry.name === 'vendor' || entry.name === 'lib') {
                continue;
            }
            walkSourceFiles(fullPath, collected);
        } else if (/\.(js|json|html|css|md)$/.test(entry.name)) {
            collected.push(fullPath);
        }
    }
    return collected;
}

describe('upstream brand sweep', () => {
    it('apps/ source carries no upstream project branding or identifiers', () => {
        const offenders = [];
        const fhPrefix = /\bFH[A-Z_]/;

        for (const file of walkSourceFiles(path.resolve('apps'))) {
            let content = fs.readFileSync(file, 'utf8');
            // 存储迁移映射按设计引用旧键名，扫描前摘除该代码块
            content = content.replace(
                /const STORAGE_KEY_MIGRATIONS = \{[\s\S]*?\n    \};/,
                ''
            );
            scanForUpstreamBranding(content).forEach(pattern => {
                offenders.push(`${path.relative(process.cwd(), file)} -> ${pattern}`);
            });
            if (fhPrefix.test(content)) {
                offenders.push(`${path.relative(process.cwd(), file)} -> FH-prefixed identifier`);
            }
        }

        expect(offenders).toEqual([]);
    });

    it('brand text is XFeHelper everywhere; only the frozen internal identifiers keep the old prefix', () => {
        const offenders = [];

        ['apps', 'website', 'store-assets'].forEach(root => {
            const base = path.resolve(root);
            if (!fs.existsSync(base)) {
                return;
            }
            for (const file of walkSourceFiles(base)) {
                let content = fs.readFileSync(file, 'utf8');
                FROZEN_INTERNAL_IDENTIFIERS.forEach(name => {
                    content = content.split(name).join('');
                });
                if (content.includes('JsHelper')) {
                    offenders.push(path.relative(process.cwd(), file));
                }
            }
        });

        expect(offenders).toEqual([]);
    });

    it('brand monogram reads XF, not the old Js initials', () => {
        const offenders = [];

        for (const file of walkSourceFiles(path.resolve('apps'))) {
            const content = fs.readFileSync(file, 'utf8');
            // 品牌位里的字标是「XF」，旧的「Js」双字母是改名前的残留
            if (/>Js</.test(content) || /textContent\s*=\s*'Js'/.test(content)) {
                offenders.push(path.relative(process.cwd(), file));
            }
        }

        expect(offenders).toEqual([]);
    });

    it('extension metadata stays on the XFeHelper identity', () => {
        const manifest = JSON.parse(fs.readFileSync(path.resolve('apps/manifest.json'), 'utf8'));

        expect(manifest.name).toContain('XFeHelper');
        expect(manifest.short_name).toBe('XFeHelper');
        expect(manifest.action.default_title).toContain('XFeHelper');
        expect(manifest.homepage_url).toBeUndefined();
        expect(manifest.author).toBeUndefined();
        expect(scanForUpstreamBranding(JSON.stringify(manifest))).toEqual([]);
    });

    it('extension icons are the XF brand artwork', () => {
        Object.entries(BRAND_ICON_SHA256).forEach(([file, expected]) => {
            const full = path.resolve(file);
            expect(fs.existsSync(full), file).toBe(true);
            const digest = crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex');
            expect(digest, file).toBe(expected);
        });

        const manifest = JSON.parse(fs.readFileSync(path.resolve('apps/manifest.json'), 'utf8'));
        expect(manifest.icons).toEqual({
            '16': 'static/img/icon-16.png',
            '48': 'static/img/icon-48.png',
            '128': 'static/img/icon-128.png'
        });
    });

    it('web surfaces carry no upstream branding except the owner repo URL', () => {
        const roots = ['website', 'store-assets'];
        const files = [];
        roots.forEach(root => {
            const base = path.resolve(root);
            if (!fs.existsSync(base)) return;
            walkSourceFiles(base, files);
        });
        ['package.json', 'gulpfile.js'].forEach(f => {
            if (fs.existsSync(path.resolve(f))) files.push(path.resolve(f));
        });

        const offenders = [];
        for (const file of files) {
            // misswell/xfehelper 是项目所有者自己的仓库地址，豁免后扫描其余内容
            const content = fs.readFileSync(file, 'utf8').replaceAll('misswell/xfehelper', '');
            scanForUpstreamBranding(content).forEach(pattern => {
                offenders.push(`${path.relative(process.cwd(), file)} -> ${pattern}`);
            });
        }

        expect(offenders).toEqual([]);
    });

    it('built chrome manifest carries no remote homepage or tracking URLs', () => {
        const manifestPath = path.resolve('output-chrome/apps/manifest.json');
        if (!fs.existsSync(manifestPath)) {
            return;
        }
        const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
        expect(manifest.homepage_url).toBeUndefined();
        expect(JSON.stringify(manifest)).not.toContain('fehelper.com');
    });
});
