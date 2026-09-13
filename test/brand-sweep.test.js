import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';

/**
 * 品牌残留清扫：确保扩展源码中不包含上游参考项目（FeHelper）的
 * 品牌、作者、仓库与商店标识。第三方 vendor 库不在此检查范围内。
 */

const FORBIDDEN_PATTERNS = [
    'fehelper.com',
    'FeHelper',
    'XFeHelper',
    'zhaoxianlie',
    'zxlie',
    // FeHelper 的 Chrome Web Store 扩展 ID
    'pkgccpejnmalmdinmhkkfafefagiiiad'
];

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
        const appsDir = path.resolve('apps');
        const offenders = [];

        for (const file of walkSourceFiles(appsDir)) {
            const content = fs.readFileSync(file, 'utf8');
            for (const pattern of FORBIDDEN_PATTERNS) {
                if (content.includes(pattern)) {
                    offenders.push(`${path.relative(process.cwd(), file)} -> ${pattern}`);
                }
            }
        }

        expect(offenders).toEqual([]);
    });

    it('extension metadata stays on the JsHelper identity', () => {
        const manifest = JSON.parse(fs.readFileSync(path.resolve('apps/manifest.json'), 'utf8'));
        const serialized = JSON.stringify(manifest);

        expect(manifest.name).toContain('JsHelper');
        expect(manifest.homepage_url).toBeUndefined();
        expect(manifest.author).toBeUndefined();
        for (const pattern of FORBIDDEN_PATTERNS) {
            expect(serialized, pattern).not.toContain(pattern);
        }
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
