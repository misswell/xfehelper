import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const Core = require('../apps/jwt/jwt-core.js');
const { webcrypto } = require('crypto');

function readSource(file) {
    return fs.readFileSync(path.resolve(file), 'utf8');
}

function b64url(bytes) {
    return Core.bytesToBase64Url(bytes);
}

function utf8(text) {
    return Core.utf8ToBytes(text);
}

function toPem(spkiBuffer) {
    const base64 = Buffer.from(new Uint8Array(spkiBuffer)).toString('base64');
    const lines = base64.match(/.{1,64}/g) || [];
    return '-----BEGIN PUBLIC KEY-----\n' + lines.join('\n') + '\n-----END PUBLIC KEY-----\n';
}

const CLASSIC_TOKEN = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';
const CLASSIC_SECRET = 'your-256-bit-secret';

describe('jwt tool registration', () => {
    it('registers the JWT decoder across tool surfaces', () => {
        const tools = readSource('apps/background/tools.js');
        const menu = readSource('apps/background/menu.js');
        const popup = readSource('apps/popup/index.js');
        const options = readSource('apps/options/index.js');
        const html = readSource('apps/jwt/index.html');
        const js = readSource('apps/jwt/index.js');
        const core = readSource('apps/jwt/jwt-core.js');

        expect(tools).toContain("'jwt'");
        expect(tools).toContain('JWT 解码器');
        expect(menu).toContain("'totp-auth', 'jwt']");
        expect(popup).toContain("'jwt': 'JWT'");
        expect(popup).toContain('jwt json web token bearer');
        expect(options).toContain("'jwt': 'JWT'");
        expect(options).toContain("'trans-color', 'jwt']");
        expect(html).toContain('<title>JWT 解码器 - XFeHelper</title>');
        expect(html).toContain('<script src="jwt-core.js"></script>');
        expect(html).toContain('data-default-theme="dark"');
        expect(js).toContain('window.JHJwtCore');
        expect(core).toContain('module.exports');
    });

    it('stays compatible with the extension CSP (no eval, no runtime compilation)', () => {
        const js = readSource('apps/jwt/index.js');
        const html = readSource('apps/jwt/index.html');

        expect(js).not.toContain('new Function');
        expect(js).not.toContain('eval(');
        expect(html).not.toMatch(/<script(?![^>]*src=)[^>]*>/);
    });

    it('opens empty and keeps the sample behind an explicit button', () => {
        const js = readSource('apps/jwt/index.js');
        const html = readSource('apps/jwt/index.html');

        expect(html).toContain('<textarea id="tokenInput"');
        expect(html).not.toMatch(/id="tokenInput"[^>]*>\s*eyJ/);
        // 首屏不再把示例 Token 塞进输入框
        expect(js).not.toContain('tokenInput.value = currentParseSampleToken;');
        expect(js).toContain('$(\'btnSample\').addEventListener(\'click\', loadSample);');
    });

    it('wires the paste and clear header actions', () => {
        const js = readSource('apps/jwt/index.js');
        const html = readSource('apps/jwt/index.html');
        const css = readSource('apps/jwt/index.css');

        expect(html).toContain('id="btnPaste"');
        expect(html).toContain('id="btnClear"');
        expect(js).toContain("btnPaste.addEventListener('click', pasteFromClipboard);");
        expect(js).toContain("btnClear.addEventListener('click', clearAll);");
        expect(js).toContain('function clearAll()');
        expect(js).toContain('function pasteFromClipboard()');
        expect(js).toContain('tokenInput.value = \'\';');
        expect(js).toContain('keyInput.value = \'\';');
        expect(css).toContain('.jwt-quiet-button');
    });
});

describe('jwt-core parseJwt', () => {
    it('decodes the classic jwt.io example token', () => {
        const parsed = Core.parseJwt(CLASSIC_TOKEN);
        expect(parsed.ok).toBe(true);
        expect(parsed.header.value).toEqual({ alg: 'HS256', typ: 'JWT' });
        expect(parsed.payload.value.sub).toBe('1234567890');
        expect(parsed.payload.value.name).toBe('John Doe');
        expect(parsed.signature.present).toBe(true);
        expect(parsed.alg).toBe('HS256');
    });

    it('tolerates Bearer prefix, quotes and whitespace', () => {
        const wrapped = 'Bearer\n  "' + CLASSIC_TOKEN.slice(0, 20) + ' ' + CLASSIC_TOKEN.slice(20) + '"  ';
        const parsed = Core.parseJwt(wrapped);
        expect(parsed.ok).toBe(true);
        expect(parsed.token).toBe(CLASSIC_TOKEN);
    });

    it('rejects malformed structures with readable messages', () => {
        expect(Core.parseJwt('').empty).toBe(true);
        expect(Core.parseJwt('not-a-jwt').ok).toBe(false);
        expect(Core.parseJwt('a.b.c.d').ok).toBe(false);
        expect(Core.parseJwt(CLASSIC_TOKEN.replace(/\./g, '')).ok).toBe(false);

        const badSignature = CLASSIC_TOKEN.slice(0, -1) + '!';
        expect(Core.parseJwt(badSignature).message).toContain('Base64URL');

        const badHeader = '###.' + CLASSIC_TOKEN.split('.')[1] + '.AAAA';
        expect(Core.parseJwt(badHeader).message).toContain('Header');
    });

    it('recognises unsigned two-part tokens', async () => {
        const header = b64url(utf8(JSON.stringify({ alg: 'none', typ: 'JWT' })));
        const payload = b64url(utf8(JSON.stringify({ sub: 'x' })));
        const parsed = Core.parseJwt(header + '.' + payload);
        expect(parsed.ok).toBe(true);
        expect(parsed.signature.present).toBe(false);
        expect(parsed.alg).toBe('none');

        await expect(Core.verifyJwt(header + '.' + payload, { keyInput: 'secret' }))
            .resolves.toMatchObject({ verified: false, unsigned: true });
    });
});

describe('jwt-core claimsSummary', () => {
    const NOW = 1780000000000;

    it('orders standard claims first and humanises time claims', () => {
        const summary = Core.claimsSummary({
            custom: 'v',
            iat: NOW / 1000 - 120,
            nbf: NOW / 1000 - 60,
            exp: NOW / 1000 + 3600,
            iss: 'issuer-a',
            roles: ['admin', 'editor']
        }, NOW);

        expect(summary.map(item => item.key)).toEqual(['iss', 'exp', 'nbf', 'iat', 'custom', 'roles']);

        const exp = summary.find(item => item.key === 'exp');
        expect(exp.tone).toBe('ok');
        expect(exp.pill).toContain('有效');
        expect(exp.pill).toContain('1 小时');
        expect(exp.timeText).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);

        const nbf = summary.find(item => item.key === 'nbf');
        expect(nbf.tone).toBe('ok');
        expect(nbf.pill).toBe('已生效');

        const iat = summary.find(item => item.key === 'iat');
        expect(iat.tone).toBe('neutral');
        expect(iat.pill).toContain('签发于');

        expect(summary.find(item => item.key === 'roles').valueText).toBe('admin、editor');
    });

    it('marks expired and future-dated claims', () => {
        const summary = Core.claimsSummary({
            exp: NOW / 1000 - 86400 * 3,
            nbf: NOW / 1000 + 3600
        }, NOW);

        expect(summary.find(item => item.key === 'exp').tone).toBe('danger');
        expect(summary.find(item => item.key === 'exp').pill).toContain('已过期');
        expect(summary.find(item => item.key === 'nbf').tone).toBe('warn');
        expect(summary.find(item => item.key === 'nbf').pill).toContain('未生效');
    });

    it('flags non-numeric time claims instead of crashing', () => {
        const summary = Core.claimsSummary({ exp: 'soon' }, NOW);
        expect(summary[0].tone).toBe('warn');
        expect(summary[0].pill).toContain('不是有效');
    });
});

describe('jwt-core HMAC sign & verify', () => {
    it('reproduces the canonical HS256 example token', async () => {
        const token = await Core.signJwt(
            { alg: 'HS256', typ: 'JWT' },
            { sub: '1234567890', name: 'John Doe', iat: 1516239022 },
            CLASSIC_SECRET,
            'text',
            webcrypto
        );
        expect(token).toBe(CLASSIC_TOKEN);

        const verified = await Core.verifyJwt(token, {
            keyInput: CLASSIC_SECRET,
            encoding: 'text',
            crypto: webcrypto
        });
        expect(verified).toMatchObject({ verified: true, alg: 'HS256' });
    });

    it('supports base64 and hex secret encodings', async () => {
        const secretB64 = b64url(utf8('another-secret'));
        const tokenB64 = await Core.signJwt({ alg: 'HS256', typ: 'JWT' }, { sub: 'b64' }, secretB64, 'base64', webcrypto);
        await expect(Core.verifyJwt(tokenB64, { keyInput: secretB64, encoding: 'base64', crypto: webcrypto }))
            .resolves.toMatchObject({ verified: true });

        const hex = Buffer.from('hex-secret', 'utf8').toString('hex');
        const tokenHex = await Core.signJwt({ alg: 'HS256', typ: 'JWT' }, { sub: 'hex' }, hex, 'hex', webcrypto);
        await expect(Core.verifyJwt(tokenHex, { keyInput: hex, encoding: 'hex', crypto: webcrypto }))
            .resolves.toMatchObject({ verified: true });
    });

    it('detects tampered payloads and wrong secrets', async () => {
        const token = await Core.signJwt({ alg: 'HS256', typ: 'JWT' }, { sub: 'keep' }, 'secret-a', 'text', webcrypto);
        const [head, , sig] = token.split('.');
        const forgedPayload = b64url(utf8(JSON.stringify({ sub: 'changed' })));

        const tampered = await Core.verifyJwt(head + '.' + forgedPayload + '.' + sig, {
            keyInput: 'secret-a', encoding: 'text', crypto: webcrypto
        });
        expect(tampered.verified).toBe(false);

        const wrongKey = await Core.verifyJwt(token, { keyInput: 'secret-b', encoding: 'text', crypto: webcrypto });
        expect(wrongKey.verified).toBe(false);
    });

    it('rejects unsupported algorithms with a readable error', async () => {
        const header = b64url(utf8(JSON.stringify({ alg: 'HS777', typ: 'JWT' })));
        const payload = b64url(utf8(JSON.stringify({ sub: 'x' })));
        await expect(Core.verifyJwt(header + '.' + payload + '.AAAA', {
            keyInput: 'secret', crypto: webcrypto
        })).rejects.toThrow('不支持的签名算法');
    });
});

describe('jwt-core asymmetric verification', () => {
    it('verifies RS256 tokens with a PEM public key and a JWK', async () => {
        const keyPair = await webcrypto.subtle.generateKey({
            name: 'RSASSA-PKCS1-v1_5',
            modulusLength: 2048,
            publicExponent: new Uint8Array([1, 0, 1]),
            hash: 'SHA-256'
        }, true, ['sign', 'verify']);

        const head = b64url(utf8(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
        const body = b64url(utf8(JSON.stringify({ sub: 'rs-user' })));
        const signature = await webcrypto.subtle.sign(
            { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
            keyPair.privateKey,
            utf8(head + '.' + body)
        );
        const token = head + '.' + body + '.' + b64url(signature);

        const pem = toPem(await webcrypto.subtle.exportKey('spki', keyPair.publicKey));
        expect(Core.pemToDerBytes(pem).length).toBeGreaterThan(200);
        await expect(Core.verifyJwt(token, { keyInput: pem, encoding: 'auto', crypto: webcrypto }))
            .resolves.toMatchObject({ verified: true, alg: 'RS256' });

        const jwk = await webcrypto.subtle.exportKey('jwk', keyPair.publicKey);
        await expect(Core.verifyJwt(token, { keyInput: JSON.stringify(jwk), encoding: 'auto', crypto: webcrypto }))
            .resolves.toMatchObject({ verified: true });

        const otherPair = await webcrypto.subtle.generateKey({
            name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256'
        }, true, ['sign', 'verify']);
        const otherPem = toPem(await webcrypto.subtle.exportKey('spki', otherPair.publicKey));
        await expect(Core.verifyJwt(token, { keyInput: otherPem, encoding: 'auto', crypto: webcrypto }))
            .resolves.toMatchObject({ verified: false });
    });

    it('verifies ES256 tokens whose signatures use JWS raw r||s form', async () => {
        const keyPair = await webcrypto.subtle.generateKey(
            { name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);

        const head = b64url(utf8(JSON.stringify({ alg: 'ES256', typ: 'JWT' })));
        const body = b64url(utf8(JSON.stringify({ sub: 'es-user' })));
        const signature = await webcrypto.subtle.sign(
            { name: 'ECDSA', hash: 'SHA-256' },
            keyPair.privateKey,
            utf8(head + '.' + body)
        );
        const token = head + '.' + body + '.' + b64url(signature);

        const pem = toPem(await webcrypto.subtle.exportKey('spki', keyPair.publicKey));
        await expect(Core.verifyJwt(token, { keyInput: pem, encoding: 'auto', crypto: webcrypto }))
            .resolves.toMatchObject({ verified: true, alg: 'ES256' });

        const otherPair = await webcrypto.subtle.generateKey(
            { name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
        const otherPem = toPem(await webcrypto.subtle.exportKey('spki', otherPair.publicKey));
        await expect(Core.verifyJwt(token, { keyInput: otherPem, encoding: 'auto', crypto: webcrypto }))
            .resolves.toMatchObject({ verified: false });
    });
});

describe('jwt-core helpers', () => {
    it('parses PEM payloads ignoring headers and whitespace', () => {
        const bytes = Core.pemToDerBytes('-----BEGIN PUBLIC KEY-----\nAABB\nCCDD\n-----END PUBLIC KEY-----\n');
        expect(Array.from(bytes)).toEqual([0x00, 0x00, 0x41, 0x08, 0x20, 0xc3]);
    });

    it('formats durations and relative time', () => {
        expect(Core.formatDuration(3600 * 1000 + 1)).toBe('1 小时');
        expect(Core.formatDuration(73000)).toBe('1 分钟');
        expect(Core.formatDuration(999)).toBe('1 秒');
        expect(Core.relativeTime(1780000000000 - 5000, 1780000000000)).toBe('5 秒前');
        expect(Core.relativeTime(1780000000000 + 86400000, 1780000000000)).toBe('1 天后');
        expect(Core.formatDateTime(1780000000000)).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
    });
});

describe('jwt workbench clear action', () => {
    const html = readSource('apps/jwt/index.html');
    const js = readSource('apps/jwt/index.js');
    const css = readSource('apps/jwt/index.css');

    it('renders an always-available clear button in the header actions', () => {
        expect(html).toContain('id="btnClear"');
        expect(html).not.toMatch(/id="btnClear"[^>]*disabled>/);
        expect(html).toContain('class="jwt-quiet-button"');
    });

    it('clears the token and key, cancels pending work, then rerenders and refocuses', () => {
        const body = js.slice(js.indexOf('function clearAll() {'), js.indexOf('function copyText('));

        expect(body).toContain('clearTimeout(renderTimerId)');
        expect(body).toContain('clearTimeout(verifyTimerId)');
        expect(body).toContain("tokenInput.value = ''");
        expect(body).toContain("keyInput.value = ''");
        expect(body).toContain('render();');
        expect(body).toContain('tokenInput.focus()');
    });

    it('binds clear directly and reports the result through the pane subtitle', () => {
        expect(js).toContain("btnClear.addEventListener('click', clearAll)");
        expect(js).toContain("flashPaneSub(hadContent ? '已清空 Token 与密钥' : '当前没有内容可清空')");
        expect(css).toContain('.jwt-quiet-button');
    });
});

describe('jwt workbench paste action', () => {
    const html = readSource('apps/jwt/index.html');
    const js = readSource('apps/jwt/index.js');
    const manifest = JSON.parse(readSource('apps/manifest.json'));

    it('renders a paste button labelled 粘贴 and declares the clipboard permission', () => {
        expect(html).toContain('id="btnPaste"');
        expect(html).toMatch(/id="btnPaste"[^>]*>粘贴</);
        expect(manifest.permissions).toContain('clipboardRead');
    });

    it('reads the clipboard only on click and overwrites the token input', () => {
        const body = js.slice(js.indexOf('function pasteFromClipboard() {'), js.indexOf('function clearAll()'));

        expect(body).toContain('navigator.clipboard.readText()');
        expect(body).toContain('tokenInput.value = text.trim()');
        expect(body).toContain('render();');
        expect(body).toContain('tokenInput.focus()');
        expect(body).toContain("flashPaneSub('剪贴板是空的，先复制一段 JWT')");
        expect(body).toContain('flashPaneSub(pasteHint())');

        expect(js).toContain("btnPaste.addEventListener('click', pasteFromClipboard)");
        expect(js.match(/navigator\.clipboard\.readText\(\)/g)).toHaveLength(1);
    });
});
