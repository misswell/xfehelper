/**
 * 分享链接正文的编解码（raw DEFLATE + base64）。
 *
 * 经典脚本，页面在 fflate 之后引入；同时导出给 node 侧单测复用，
 * 以便直接校验「历史链接能否解码」这类兼容性问题。
 */
(function (root, factory) {
    const lib = factory();
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = lib;
    }
    root.JHHashPayload = lib;
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
    // 历史上这里用的是 rawdeflate.js 的输出，同为 RFC1951 raw DEFLATE 流，
    // 所以旧链接（含 `#view:` 前缀那种）必须继续能打开。
    function decode(base64) {
        const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
        return fflate.strFromU8(fflate.inflateSync(bytes));
    }

    function encode(text) {
        const packed = fflate.deflateSync(fflate.strToU8(text), { level: 9 });
        let binary = '';
        // 分块：String.fromCharCode.apply 的参数个数有上限，长文档会撑爆
        for (let i = 0; i < packed.length; i += 8192) {
            binary += String.fromCharCode.apply(null, packed.subarray(i, i + 8192));
        }
        return btoa(binary);
    }

    return { encode, decode };
});
