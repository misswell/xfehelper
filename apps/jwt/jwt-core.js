/* global module, TextEncoder, TextDecoder, atob, btoa */
/**
 * JWT 解码核心：Base64URL 解码、声明解析、基于 Web Crypto 的签名校验。
 * 全部计算在本地完成，不发起任何网络请求。
 */
(function (root, factory) {
    const core = factory();
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = core;
    }
    root.FHJwtCore = core;
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {

    const CLAIM_META = {
        iss: { label: '签发者' },
        sub: { label: '主体' },
        aud: { label: '受众' },
        exp: { label: '过期时间', kind: 'exp' },
        nbf: { label: '生效时间', kind: 'nbf' },
        iat: { label: '签发时间', kind: 'iat' },
        jti: { label: 'JWT ID' },
        jku: { label: 'JWK 地址' },
        jwk: { label: '内嵌 JWK' },
        kid: { label: '密钥 ID' },
        x5u: { label: 'X.509 地址' },
        x5c: { label: 'X.509 证书链' },
        x5t: { label: 'X.509 指纹' },
        typ: { label: '类型' },
        cty: { label: '内容类型' }
    };
    const CLAIM_ORDER = ['iss', 'sub', 'aud', 'exp', 'nbf', 'iat', 'jti'];
    const HEADER_ORDER = ['alg', 'typ', 'kid', 'cty'];

    const ALG_MAP = {
        HS256: { family: 'HMAC', hash: 'SHA-256', keyType: 'secret' },
        HS384: { family: 'HMAC', hash: 'SHA-384', keyType: 'secret' },
        HS512: { family: 'HMAC', hash: 'SHA-512', keyType: 'secret' },
        RS256: { family: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256', keyType: 'public' },
        RS384: { family: 'RSASSA-PKCS1-v1_5', hash: 'SHA-384', keyType: 'public' },
        RS512: { family: 'RSASSA-PKCS1-v1_5', hash: 'SHA-512', keyType: 'public' },
        PS256: { family: 'RSA-PSS', hash: 'SHA-256', keyType: 'public', saltLength: 32 },
        PS384: { family: 'RSA-PSS', hash: 'SHA-384', keyType: 'public', saltLength: 48 },
        PS512: { family: 'RSA-PSS', hash: 'SHA-512', keyType: 'public', saltLength: 64 },
        ES256: { family: 'ECDSA', hash: 'SHA-256', keyType: 'public', curve: 'P-256' },
        ES384: { family: 'ECDSA', hash: 'SHA-384', keyType: 'public', curve: 'P-384' },
        ES512: { family: 'ECDSA', hash: 'SHA-512', keyType: 'public', curve: 'P-521' }
    };

    function getCrypto(cryptoImpl) {
        const cryptoRef = cryptoImpl || (typeof globalThis !== 'undefined' ? globalThis.crypto : null);
        if (!cryptoRef || !cryptoRef.subtle) {
            throw new Error('当前环境不支持 Web Crypto，无法校验签名');
        }
        return cryptoRef;
    }

    function utf8ToBytes(text) {
        return new TextEncoder().encode(String(text || ''));
    }

    function bytesToUtf8(bytes) {
        return new TextDecoder().decode(bytes);
    }

    function bytesToBase64Url(bytes) {
        const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
        let binary = '';
        for (let i = 0; i < data.length; i++) {
            binary += String.fromCharCode(data[i]);
        }
        return btoa(binary)
            .replace(/\+/g, '-')
            .replace(/\//g, '_')
            .replace(/=+$/, '');
    }

    function base64UrlToBytes(input) {
        let text = String(input || '').replace(/\s+/g, '')
            .replace(/-/g, '+')
            .replace(/_/g, '/');
        while (text.length % 4) {
            text += '=';
        }
        let binary;
        try {
            binary = atob(text);
        } catch (e) {
            throw new Error('不是有效的 Base64URL 内容', { cause: e });
        }
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
            bytes[i] = binary.charCodeAt(i);
        }
        return bytes;
    }

    function normalizeToken(rawToken) {
        let text = String(rawToken || '').trim();
        text = text.replace(/^bearer\s+/i, '');
        text = text.replace(/^["']+|["']+$/g, '');
        return text.replace(/\s+/g, '');
    }

    function decodeSegment(segment) {
        try {
            const text = bytesToUtf8(base64UrlToBytes(segment));
            const value = JSON.parse(text);
            if (!value || typeof value !== 'object' || Array.isArray(value)) {
                return { ok: false, error: '该段解码后不是 JSON 对象' };
            }
            return { ok: true, value, text };
        } catch (e) {
            return { ok: false, error: e.message || '解码失败' };
        }
    }

    /**
     * 解析 JWT：返回 header/payload 的解码结果与签名段信息。
     * 结构非法时返回 { ok: false, message }，解析失败也会尽量保留 token 便于回显。
     */
    function parseJwt(rawToken) {
        const token = normalizeToken(rawToken);
        if (!token) {
            return { ok: false, empty: true, message: '' };
        }

        const fail = message => ({ ok: false, token, message });
        const parts = token.split('.');
        if (parts.length !== 2 && parts.length !== 3) {
            return fail('JWT 应为 2~3 段以「.」分隔的 Base64URL 字符串');
        }
        if (!parts[0] || !parts[1]) {
            return fail('Header 与 Payload 两段不能为空');
        }
        if (parts.length === 3 && !/^[A-Za-z0-9_-]*$/.test(parts[2])) {
            return fail('Signature 段不是有效的 Base64URL 字符');
        }

        const header = decodeSegment(parts[0]);
        if (!header.ok) {
            return fail('Header 解码失败：' + header.error);
        }
        const payload = decodeSegment(parts[1]);
        if (!payload.ok) {
            return fail('Payload 解码失败：' + payload.error);
        }

        const signature = {
            present: parts.length === 3 && parts[2].length > 0,
            text: parts.length === 3 ? parts[2] : ''
        };
        if (signature.present) {
            try {
                signature.bytes = base64UrlToBytes(parts[2]);
            } catch (e) {
                return fail('Signature 段解码失败：' + e.message);
            }
        }

        return {
            ok: true,
            token,
            parts,
            header,
            payload,
            signature,
            alg: header.value.alg,
            typ: header.value.typ
        };
    }

    function pad2(value) {
        return String(value).padStart(2, '0');
    }

    function formatDateTime(ms) {
        const date = new Date(ms);
        if (isNaN(date.getTime())) {
            return '';
        }
        return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate()) +
            ' ' + pad2(date.getHours()) + ':' + pad2(date.getMinutes()) + ':' + pad2(date.getSeconds());
    }

    function formatDuration(deltaMs) {
        const abs = Math.abs(deltaMs);
        if (abs < 1000) {
            return '1 秒';
        }
        const units = [[86400000, '天'], [3600000, '小时'], [60000, '分钟'], [1000, '秒']];
        for (let i = 0; i < units.length; i++) {
            if (abs >= units[i][0]) {
                const value = Math.floor(abs / units[i][0]);
                return value + ' ' + units[i][1];
            }
        }
        return '1 秒';
    }

    function relativeTime(ms, now) {
        return ms >= now
            ? formatDuration(ms - now) + '后'
            : formatDuration(now - ms) + '前';
    }

    function isNumericTime(value) {
        if (typeof value !== 'number' && typeof value !== 'string') {
            return false;
        }
        if (!/^\d+(\.\d+)?$/.test(String(value))) {
            return false;
        }
        const seconds = Number(value);
        return seconds >= 0 && seconds < 4102444800;
    }

    function summarizeValue(value) {
        if (value === null) {
            return 'null';
        }
        if (Array.isArray(value)) {
            return value.map(summarizeValue).join('、');
        }
        if (typeof value === 'object') {
            return JSON.stringify(value);
        }
        return String(value);
    }

    function timeClaimView(kind, seconds, now) {
        const ms = seconds * 1000;
        const view = { timeText: formatDateTime(ms) };
        if (kind === 'exp') {
            if (ms >= now) {
                view.pill = '有效 · 剩 ' + formatDuration(ms - now);
                view.tone = 'ok';
            } else {
                view.pill = '已过期 · ' + relativeTime(ms, now);
                view.tone = 'danger';
            }
        } else if (kind === 'nbf') {
            if (ms <= now) {
                view.pill = '已生效';
                view.tone = 'ok';
            } else {
                view.pill = '未生效 · ' + relativeTime(ms, now) + '生效';
                view.tone = 'warn';
            }
        } else {
            view.pill = ms > now ? '时间超前于当前时钟' : '签发于 ' + relativeTime(ms, now);
            view.tone = ms > now ? 'warn' : 'neutral';
        }
        return view;
    }

    /**
     * 把 payload 展开为有序声明行：标准声明在前，时间类声明附带本地时间与状态。
     */
    function claimsSummary(payload, now) {
        const nowMs = typeof now === 'number' ? now : Date.now();
        const keys = Object.keys(payload || {});
        const ordered = [];
        CLAIM_ORDER.forEach(key => {
            if (keys.indexOf(key) !== -1) {
                ordered.push(key);
            }
        });
        keys.forEach(key => {
            if (ordered.indexOf(key) === -1) {
                ordered.push(key);
            }
        });

        return ordered.map(key => {
            const meta = CLAIM_META[key] || {};
            const value = payload[key];
            const item = {
                key,
                label: meta.label || '',
                valueText: summarizeValue(value)
            };
            if (meta.kind && isNumericTime(value)) {
                Object.assign(item, timeClaimView(meta.kind, Number(value), nowMs));
            } else if (meta.kind) {
                item.pill = '不是有效的秒级时间戳';
                item.tone = 'warn';
            }
            return item;
        });
    }

    function orderedHeaderEntries(header) {
        const keys = Object.keys(header || {});
        const ordered = [];
        HEADER_ORDER.forEach(key => {
            if (keys.indexOf(key) !== -1) {
                ordered.push(key);
            }
        });
        keys.forEach(key => {
            if (ordered.indexOf(key) === -1) {
                ordered.push(key);
            }
        });
        return ordered.map(key => ({
            key,
            label: (CLAIM_META[key] || {}).label || '',
            valueText: summarizeValue(header[key])
        }));
    }

    function decodeSecret(input, encoding) {
        const text = String(input || '');
        if (encoding === 'hex') {
            const hex = text.trim();
            if (!/^[0-9a-fA-F]+$/.test(hex) || hex.length % 2 !== 0) {
                throw new Error('Hex 密钥应为偶数长度的十六进制字符');
            }
            const bytes = new Uint8Array(hex.length / 2);
            for (let i = 0; i < bytes.length; i++) {
                bytes[i] = parseInt(hex.substr(i * 2, 2), 16);
            }
            return bytes;
        }
        if (encoding === 'base64') {
            return base64UrlToBytes(text);
        }
        return utf8ToBytes(text);
    }

    function pemToDerBytes(pem) {
        const body = String(pem || '')
            .replace(/-----BEGIN [^-]+-----/, '')
            .replace(/-----END [^-]+-----/, '')
            .replace(/\s+/g, '');
        if (!body) {
            throw new Error('公钥内容为空');
        }
        return base64UrlToBytes(body);
    }

    /**
     * Web Crypto 规范中 ECDSA 的签名与校验都使用 r||s 拼接的原始格式，
     * 与 JWS（RFC 7515）一致，因此签名段无需任何转换即可交给 subtle.verify。
     */

    function verifyAlgorithm(alg) {
        const meta = ALG_MAP[alg];
        if (meta.family === 'HMAC') {
            return { name: 'HMAC', hash: meta.hash };
        }
        if (meta.family === 'RSA-PSS') {
            return { name: 'RSA-PSS', hash: meta.hash, saltLength: meta.saltLength };
        }
        return { name: meta.family, hash: meta.hash };
    }

    async function importVerifyKey(alg, keyInput, encoding, cryptoImpl) {
        const meta = ALG_MAP[alg];
        if (!meta) {
            throw new Error('不支持的签名算法：' + (alg || '未知'));
        }
        const cryptoRef = getCrypto(cryptoImpl);
        const input = String(keyInput || '').trim();
        if (!input) {
            throw new Error('请先填写校验密钥');
        }

        if (meta.keyType === 'secret') {
            const secretBytes = decodeSecret(input, encoding || 'text');
            return cryptoRef.subtle.importKey('raw', secretBytes, { name: 'HMAC', hash: meta.hash }, false, ['verify']);
        }

        let keyData;
        let importAlg;
        if (input.charAt(0) === '{') {
            let jwk;
            try {
                jwk = JSON.parse(input);
            } catch (e) {
                throw new Error('JWK 公钥不是有效的 JSON', { cause: e });
            }
            keyData = jwk;
            importAlg = meta.family === 'ECDSA'
                ? { name: 'ECDSA', namedCurve: jwk.crv || meta.curve }
                : { name: meta.family, hash: meta.hash };
        } else {
            keyData = pemToDerBytes(input);
            importAlg = meta.family === 'ECDSA'
                ? { name: 'ECDSA', namedCurve: meta.curve }
                : { name: meta.family, hash: meta.hash };
        }
        return cryptoRef.subtle.importKey(keyData instanceof Uint8Array ? 'spki' : 'jwk', keyData, importAlg, false, ['verify']);
    }

    /**
     * 校验 JWT 签名。返回 { verified, alg }；结构或密钥问题时抛出异常。
     */
    async function verifyJwt(rawToken, options) {
        const opts = options || {};
        const parsed = parseJwt(rawToken);
        if (!parsed.ok) {
            throw new Error(parsed.message || '请先输入有效的 JWT');
        }
        if (!parsed.signature.present) {
            return { verified: false, unsigned: true, alg: parsed.alg };
        }

        const alg = parsed.header.value.alg;
        if (String(alg).toLowerCase() === 'none') {
            return { verified: false, unsigned: true, alg };
        }
        const cryptoRef = getCrypto(opts.crypto);
        const key = await importVerifyKey(alg, opts.keyInput, opts.encoding, cryptoRef);

        const signed = utf8ToBytes(parsed.parts[0] + '.' + parsed.parts[1]);
        const signatureBytes = parsed.signature.bytes;

        const verified = await cryptoRef.subtle.verify(verifyAlgorithm(alg), key, signatureBytes, signed);
        return { verified, alg };
    }

    /**
     * 用 HMAC-SHA256 签发一个 JWT（示例 Token、测试与双向验证用）。
     */
    async function signJwt(header, payload, keyInput, encoding, cryptoImpl) {
        const cryptoRef = getCrypto(cryptoImpl);
        const secretBytes = decodeSecret(keyInput, encoding || 'text');
        const key = await cryptoRef.subtle.importKey('raw', secretBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
        const head = bytesToBase64Url(utf8ToBytes(JSON.stringify(header || { alg: 'HS256', typ: 'JWT' })));
        const body = bytesToBase64Url(utf8ToBytes(JSON.stringify(payload || {})));
        const signature = await cryptoRef.subtle.sign({ name: 'HMAC', hash: 'SHA-256' }, key, utf8ToBytes(head + '.' + body));
        return head + '.' + body + '.' + bytesToBase64Url(new Uint8Array(signature));
    }

    return {
        CLAIM_META,
        CLAIM_ORDER,
        HEADER_ORDER,
        ALG_MAP,
        normalizeToken,
        parseJwt,
        claimsSummary,
        orderedHeaderEntries,
        formatDateTime,
        formatDuration,
        relativeTime,
        isNumericTime,
        base64UrlToBytes,
        bytesToBase64Url,
        utf8ToBytes,
        bytesToUtf8,
        decodeSecret,
        pemToDerBytes,
        importVerifyKey,
        verifyJwt,
        signJwt
    };
});
