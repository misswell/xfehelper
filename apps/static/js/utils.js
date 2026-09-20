/**
 * XFeHelper 页面级工具函数
 *
 * 供各工具页通过非 module 脚本引入的小型工具集：
 * 字节统计、日期格式化、轻量 toast 与脚本路径解析。
 */

/**
 * 获取字符串的 UTF-8 字节数（换行按 2 字节、制表符按 1 字节估算）
 */
if (!String.prototype.getBytes) {
    String.prototype.getBytes = function () {
        const normalized = this.replace(/\n/g, 'xx').replace(/\t/g, 'x');
        const escaped = encodeURIComponent(normalized);
        return escaped.replace(/%[A-Z0-9][A-Z0-9]/g, 'x').length;
    };
}

/**
 * 日期格式化：yyyy/MM/dd/HH/mm/ss/SSS 等占位符
 * @param {String} pattern 模板字符串
 */
if (!Date.prototype.format) {
    Date.prototype.format = function (pattern) {
        const pad = (value, length) => {
            const negative = value < 0;
            const text = String(Math.abs(value));
            const prefix = text.length < length ? '0'.repeat(length - text.length) : '';
            return (negative ? '-' : '') + prefix + text;
        };

        if (typeof pattern !== 'string') {
            return this.toString();
        }

        const parts = {
            yyyy: pad(this.getFullYear(), 4),
            yy: pad(parseInt(String(this.getFullYear()).slice(2), 10), 2),
            MM: pad(this.getMonth() + 1, 2),
            M: this.getMonth() + 1,
            dd: pad(this.getDate(), 2),
            d: this.getDate(),
            HH: pad(this.getHours(), 2),
            H: this.getHours(),
            hh: pad(this.getHours() % 12, 2),
            h: this.getHours() % 12,
            mm: pad(this.getMinutes(), 2),
            m: this.getMinutes(),
            ss: pad(this.getSeconds(), 2),
            s: this.getSeconds(),
            SSS: pad(this.getMilliseconds(), 3),
            S: this.getMilliseconds()
        };

        return pattern.replace(/yyyy|yy|MM|M|dd|d|HH|H|hh|h|mm|m|ss|s|SSS|S/g, token => parts[token]);
    };
}

/**
 * 自动消失的 toast 提示
 * @param {String} content 提示内容
 */
window.toast = function (content) {
    window.clearTimeout(window.jshToastTimer);

    const safe = String(content)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    let host = document.getElementById('jsh-toast-host');
    if (!host) {
        host = document.createElement('div');
        host.id = 'jsh-toast-host';
        host.setAttribute('role', 'status');
        host.style.cssText = 'position:fixed;top:16px;right:16px;z-index:2147483000;pointer-events:none';
        const bubble = document.createElement('p');
        bubble.style.cssText = [
            'background:rgba(17,20,28,.92)',
            'color:#f4f6fb',
            'display:inline-block',
            'text-align:center',
            'padding:10px 16px',
            'margin:0',
            'font-size:13px',
            'line-height:1.5',
            'border-radius:10px',
            'box-shadow:0 12px 32px rgba(0,0,0,.25)'
        ].join(';');
        host.appendChild(bubble);
        document.body && document.body.appendChild(host);
    }

    const bubble = host.querySelector('p');
    bubble.innerHTML = safe;
    host.style.display = 'block';

    window.jshToastTimer = window.setTimeout(() => {
        host.style.display = 'none';
    }, 3000);
};

/**
 * 获取当前脚本的绝对路径（用于同目录资源定位）
 * @returns {String|undefined}
 */
window.getCurrAbsPath = function () {
    const uriPattern = /((?:http|https|file|chrome-extension):\/\/.*?\/[^:]+)(?::\d+)?:\d+/;
    let stack;
    try {
        null.x();
    } catch (e) {
        stack = e.fileName || e.sourceURL || e.stack || e.stacktrace;
    }
    if (stack) {
        const matched = uriPattern.exec(stack);
        return matched && matched[1];
    }
};
