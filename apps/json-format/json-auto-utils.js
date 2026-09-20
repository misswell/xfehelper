/**
 * Shared JSON helpers for the auto-format content script.
 * This file is intentionally a classic script so chrome.scripting can inject it
 * before content-script.js without requiring module support.
 */
(function (root, factory) {
    const utils = factory();
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = utils;
    }
    root.JHJsonAutoUtils = utils;
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
    const PRESERVED_INTEGER_KEY_PREFIX = '__JH_PRESERVE_INTEGER_KEY__';

    function isBigNumberLike(value) {
        return (
            value !== null &&
            value !== undefined &&
            typeof value === 'object' &&
            typeof value.s === 'number' &&
            typeof value.e === 'number' &&
            Array.isArray(value.c)
        );
    }

    function rebuildBigNumberFromParts(value) {
        const sign = value.s < 0 ? '-' : '';
        const chunkSize = 14;
        let digits = '';

        for (let i = 0; i < value.c.length; i++) {
            let chunkStr = Math.abs(value.c[i]).toString();
            if (i > 0) {
                chunkStr = chunkStr.padStart(chunkSize, '0');
            }
            digits += chunkStr;
        }

        digits = digits.replace(/^0+/, '') || '0';
        const decimalIndex = value.e + 1;

        if (decimalIndex <= 0) {
            const zeros = '0'.repeat(Math.abs(decimalIndex));
            let fraction = zeros + digits;
            fraction = fraction.replace(/0+$/, '');
            return fraction ? sign + '0.' + fraction : sign + '0';
        }
        if (decimalIndex >= digits.length) {
            return sign + digits + '0'.repeat(decimalIndex - digits.length);
        }

        const intPart = digits.slice(0, decimalIndex);
        const fracPart = digits.slice(decimalIndex).replace(/0+$/, '');
        return fracPart ? sign + intPart + '.' + fracPart : sign + intPart;
    }

    function getBigNumberDisplayString(value) {
        if (typeof value === 'bigint') return value.toString();
        if (!isBigNumberLike(value)) return String(value);

        if (typeof value.toString === 'function' && value.toString !== Object.prototype.toString) {
            try {
                const result = value.toString();
                if (typeof result === 'string' && result !== '[object Object]') {
                    return result;
                }
            } catch (_) {}
        }
        return rebuildBigNumberFromParts(value);
    }

    function isInsideQuotedSegment(text, offset) {
        let quote = '';
        let escaped = false;

        for (let i = 0; i < offset; i++) {
            const char = text[i];
            if (escaped) {
                escaped = false;
                continue;
            }
            if (char === '\\') {
                escaped = true;
                continue;
            }
            if (quote) {
                if (char === quote) {
                    quote = '';
                }
                continue;
            }
            if (char === '"' || char === "'") {
                quote = char;
            }
        }

        return !!quote;
    }

    function replaceOutsideQuotedSegments(text, regex, replacer) {
        return text.replace(regex, function () {
            const args = Array.prototype.slice.call(arguments);
            const offset = args[args.length - 2];
            if (isInsideQuotedSegment(text, offset)) {
                return args[0];
            }
            return replacer.apply(null, args);
        });
    }

    function normalizeLooseJSONSource(text) {
        let fixed = String(text).trim();

        fixed = replaceOutsideQuotedSegments(
            fixed,
            /([\{,]\s*)'([^'\\]*?)'(\s*:)/g,
            function (match, prefix, key, suffix) {
                return prefix + '"' + key + '"' + suffix;
            },
        );
        fixed = replaceOutsideQuotedSegments(
            fixed,
            /([\{,]\s*)(\w+)(\s*:)/g,
            function (match, prefix, key, suffix) {
                return prefix + '"' + key + '"' + suffix;
            },
        );
        fixed = replaceOutsideQuotedSegments(
            fixed,
            /(:\s*)'([^'\\]*?)'/g,
            function (match, prefix, value) {
                return prefix + '"' + value + '"';
            },
        );

        return fixed;
    }

    function isIntegerIndexKey(key) {
        if (typeof key !== 'string' || !/^(0|[1-9]\d*)$/.test(key)) return false;
        const value = Number(key);
        return Number.isSafeInteger(value) && value >= 0 && value < 4294967295 && String(value) === key;
    }

    function markIntegerIndexKeys(source) {
        source = String(source || '');
        let result = '';
        let i = 0;

        while (i < source.length) {
            if (source[i] !== '"') {
                result += source[i++];
                continue;
            }

            const start = i;
            i++;
            let escaped = false;
            while (i < source.length) {
                const char = source[i++];
                if (escaped) {
                    escaped = false;
                    continue;
                }
                if (char === '\\') {
                    escaped = true;
                    continue;
                }
                if (char === '"') {
                    break;
                }
            }

            const rawKey = source.slice(start, i);
            let j = i;
            while (j < source.length && /\s/.test(source[j])) j++;

            if (source[j] === ':') {
                try {
                    const key = JSON.parse(rawKey);
                    if (isIntegerIndexKey(key)) {
                        result += JSON.stringify(PRESERVED_INTEGER_KEY_PREFIX + key);
                        continue;
                    }
                } catch (_) {}
            }

            result += rawKey;
        }

        return result;
    }

    function normalizePreservedKey(key) {
        if (typeof key === 'string' && key.indexOf(PRESERVED_INTEGER_KEY_PREFIX) === 0) {
            return key.slice(PRESERVED_INTEGER_KEY_PREFIX.length);
        }
        return key;
    }

    function normalizePreservedJsonPointer(path) {
        if (typeof path !== 'string') return path;

        return path.split('/').map(function (segment, index) {
            if (index === 0) return segment;
            if (segment.indexOf(PRESERVED_INTEGER_KEY_PREFIX) === 0) {
                return segment.slice(PRESERVED_INTEGER_KEY_PREFIX.length);
            }
            return segment;
        }).join('/');
    }

    function parseWithBigInt(text) {
        const fixed = normalizeLooseJSONSource(text);
        const ordered = markIntegerIndexKeys(fixed);

        const marked = ordered.replace(
            /([:,\[]\s*)(-?\d{16,})(\s*)(?=(?:,|\]|\}|$))/g,
            function (match, prefix, number, spaces, offset) {
                if (isInsideQuotedSegment(ordered, offset)) return match;
                return prefix + '"__BigInt__' + number + '"' + spaces;
            },
        );

        return JSON.parse(marked, function (_key, value) {
            if (typeof value === 'string' && value.startsWith('__BigInt__')) {
                try {
                    return BigInt(value.slice(10));
                } catch (_) {
                    return value.slice(10);
                }
            }
            return value;
        });
    }

    function isJSONContainer(value) {
        if (typeof value !== 'object' || value === null) return false;
        if (!Array.isArray(value) && Object.prototype.toString.call(value) !== '[object Object]') return false;
        if (isBigNumberLike(value) && Object.keys(value).length === 3) return false;
        return true;
    }

    /**
     * MV3 扩展页 CSP 禁止 new Function / eval，不能再靠 JS 引擎求值来兜底解析
     * JS 对象字面量。这里先把常见的 JS 写法归一化成标准 JSON，再交给 parseWithBigInt。
     */
    function normalizeLooseJSValueSource(text) {
        let fixed = normalizeLooseJSONSource(text);

        // 块注释 / 行注释
        fixed = replaceOutsideQuotedSegments(fixed, /\/\*[\s\S]*?\*\//g, function () {
            return '';
        });
        fixed = replaceOutsideQuotedSegments(fixed, /(^|[^:"'\\])\/\/[^\n\r]*/g, function (match, prefix) {
            return prefix;
        });
        // 十六进制数字
        fixed = replaceOutsideQuotedSegments(fixed, /\b0[xX][0-9a-fA-F]+\b/g, function (match) {
            return String(parseInt(match, 16));
        });
        // JS 特有字面量（含 -Infinity / +Infinity）
        fixed = replaceOutsideQuotedSegments(fixed, /[+-]?\b(?:Infinity|NaN)\b|\bundefined\b/g, function () {
            return 'null';
        });
        // 尾逗号
        fixed = replaceOutsideQuotedSegments(fixed, /,\s*([}\]])/g, function (match, close) {
            return close;
        });

        return fixed;
    }

    function tryParseOnce(text) {
        const source = String(text == null ? '' : text).trim();
        if (!source) {
            return undefined;
        }
        try {
            return parseWithBigInt(source);
        } catch (_) {
            // 继续尝试宽松 JS 字面量
        }
        try {
            return parseWithBigInt(normalizeLooseJSValueSource(source));
        } catch (_) {
            // 继续尝试去掉外层成对引号
        }
        if (/^(['"])[\s\S]*\1$/.test(source)) {
            try {
                return JSON.parse('"' + source.slice(1, -1).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"');
            } catch (_) {
                // 忽略
            }
        }
        throw new SyntaxError('无法解析为 JSON 或 JS 对象字面量');
    }

    function parseLooseJSValue(text) {
        const parsed = tryParseOnce(text);
        if (typeof parsed === 'string' && parsed.trim()) {
            // 原实现允许「JSON 字符串里再包一层 JSON」的写法，这里递归一层
            try {
                return tryParseOnce(parsed);
            } catch (_) {
                return parsed;
            }
        }
        return parsed;
    }

    function deepParseJSONStrings(obj) {
        if (Array.isArray(obj)) {
            return obj.map((item) => {
                if (typeof item === 'string' && item.trim()) {
                    try {
                        const parsed = parseWithBigInt(item);
                        if (isJSONContainer(parsed)) {
                            return deepParseJSONStrings(parsed);
                        }
                    } catch (_) {}
                }
                return deepParseJSONStrings(item);
            });
        }
        if (typeof obj === 'object' && obj !== null) {
            const newObj = {};
            Object.keys(obj).forEach((key) => {
                const value = obj[key];
                if (typeof value === 'string' && value.trim()) {
                    try {
                        const parsed = parseWithBigInt(value);
                        if (isJSONContainer(parsed)) {
                            newObj[key] = deepParseJSONStrings(parsed);
                            return;
                        }
                    } catch (_) {}
                }
                newObj[key] = deepParseJSONStrings(value);
            });
            return newObj;
        }
        return obj;
    }

    function unpackTopLevelEscapedJSON(value) {
        if (typeof value !== 'string' || !value.trim()) return value;

        try {
            const parsed = parseWithBigInt(value);
            if (isJSONContainer(parsed)) {
                return deepParseJSONStrings(parsed);
            }
        } catch (_) {}

        return value;
    }

    function safeStringify(obj, space) {
        const tagged = JSON.stringify(
            obj,
            function (_key, value) {
                if (typeof value === 'bigint') {
                    return `__JH_BIGINT__${value.toString()}`;
                }
                if (typeof value === 'number' && value.toString().includes('e')) {
                    return `__JH_NUMSTR__${value.toLocaleString('fullwide', { useGrouping: false })}`;
                }
                if (isBigNumberLike(value)) {
                    return `__JH_BIGNUM__${getBigNumberDisplayString(value)}`;
                }
                return value;
            },
            space,
        );

        return tagged
            .replace(/"__JH_BIGINT__(-?\d+)"/g, '$1')
            .replace(/"__JH_NUMSTR__(-?\d+)"/g, '$1')
            .replace(/"__JH_BIGNUM__(-?\d+(?:\.\d+)?)"/g, '$1')
            .replace(new RegExp('"' + PRESERVED_INTEGER_KEY_PREFIX + '(\\d+)":', 'g'), '"$1":');
    }

    function unwrapJSONLikeSource(source, options) {
        options = options || {};
        source = String(source || '').trim();
        let fnTry = null;
        let fnCatch = null;
        let funcName = null;

        if (options.allowJSONP === false) {
            return { source, funcName, fnTry, fnCatch };
        }

        if (source.startsWith('try {')) {
            fnTry = 'try {';
            source = source.slice(5).trimStart();
        }

        const catchIdx = source.lastIndexOf('} catch');
        if (catchIdx !== -1) {
            fnCatch = source.slice(catchIdx);
            source = source.slice(0, catchIdx).trimEnd();
        }

        const matches = /^([\w\.]+)\(\s*([\s\S]*)\s*\)$/m.exec(source);
        if (matches != null && ((fnTry && fnCatch) || (!fnTry && !fnCatch))) {
            funcName = matches[1];
            source = matches[2];
        }

        return { source, funcName, fnTry, fnCatch };
    }

    function stripJSONGuards(source) {
        source = String(source || '').trim().replace(/^\uFEFF/, '');
        source = source
            .replace(/^\)\]\}',?\s*/, '')
            .replace(/^while\s*\(\s*1\s*\)\s*;\s*/, '')
            .replace(/^for\s*\(\s*;\s*;\s*\)\s*;\s*/, '');
        return source.trim();
    }

    function extractBalancedJSONContainer(source) {
        source = String(source || '');
        const start = source.search(/[\{\[]/);
        if (start < 0) return '';

        const stack = [];
        let quote = '';
        let escaped = false;

        for (let i = start; i < source.length; i++) {
            const char = source[i];

            if (quote) {
                if (escaped) {
                    escaped = false;
                    continue;
                }
                if (char === '\\') {
                    escaped = true;
                    continue;
                }
                if (char === quote) {
                    quote = '';
                }
                continue;
            }

            if (char === '"' || char === "'") {
                quote = char;
                continue;
            }

            if (char === '{' || char === '[') {
                stack.push(char);
                continue;
            }

            if (char === '}' || char === ']') {
                const expected = char === '}' ? '{' : '[';
                if (stack[stack.length - 1] !== expected) {
                    return '';
                }
                stack.pop();
                if (!stack.length) {
                    return source.slice(start, i + 1).trim();
                }
            }
        }

        return '';
    }

    function buildJSONLikeCandidates(source, options) {
        options = options || {};
        const candidates = [];
        const seen = new Set();
        const addCandidate = (value) => {
            value = String(value || '').trim();
            if (!value || seen.has(value)) return;
            seen.add(value);
            candidates.push(value);
        };

        const normalized = String(source || '').trim();
        const stripped = stripJSONGuards(normalized);

        addCandidate(normalized);
        addCandidate(stripped);

        if (options.allowExtractJSONFragment !== false && !/^[\{\[]/.test(stripped) && !(options.nestedEscapeParse && /^["']/.test(stripped))) {
            addCandidate(extractBalancedJSONContainer(stripped));
            addCandidate(extractBalancedJSONContainer(normalized));
        }

        return candidates;
    }

    function parseJSONLike(source, options) {
        options = options || {};
        const meta = unwrapJSONLikeSource(source, options);
        const candidates = buildJSONLikeCandidates(meta.source, options);

        for (let i = 0; i < candidates.length; i++) {
            const candidate = candidates[i];
            let jsonObj = null;
            const startsAsContainer = /^[\{\[]/.test(candidate);
            const startsAsEscapedContainer = options.nestedEscapeParse && /^["']/.test(candidate);

            if (!startsAsContainer && !startsAsEscapedContainer) {
                continue;
            }

            try {
                jsonObj = parseLooseJSValue(candidate);
            } catch (_) {
                continue;
            }

            if (options.nestedEscapeParse && typeof jsonObj === 'string') {
                jsonObj = unpackTopLevelEscapedJSON(jsonObj);
            }
            if (options.nestedEscapeParse && isJSONContainer(jsonObj)) {
                jsonObj = deepParseJSONStrings(jsonObj);
            }
            if (!isJSONContainer(jsonObj)) {
                continue;
            }

            try {
                meta.source = candidate;
                meta.normalizedSource = safeStringify(jsonObj);
                meta.value = jsonObj;
                return meta;
            } catch (_) {
                return null;
            }
        }

        return null;
    }

    function coerceDecodedJSONSource(source, decodedSource, options) {
        const parsed = parseJSONLike(decodedSource, options);
        if (!parsed) {
            return source;
        }
        return parsed.normalizedSource;
    }

    function isYAMLResource(url, contentType) {
        const type = String(contentType || '').toLowerCase();
        if (type.includes('yaml') || type.includes('yml')) {
            return true;
        }

        let pathname = '';
        try {
            pathname = new URL(String(url || ''), 'https://jshelper.local').pathname;
        } catch (_) {
            pathname = String(url || '').split(/[?#]/)[0];
        }

        return /\.ya?ml$/i.test(pathname);
    }

    return {
        isBigNumberLike,
        isYAMLResource,
        markIntegerIndexKeys,
        normalizePreservedKey,
        normalizePreservedJsonPointer,
        parseWithBigInt,
        parseLooseJSValue,
        normalizeLooseJSONSource,
        normalizeLooseJSValueSource,
        deepParseJSONStrings,
        unpackTopLevelEscapedJSON,
        safeStringify,
        parseJSONLike,
        coerceDecodedJSONSource,
    };
});
