/**
 * XFeHelper UUID/ID Generator
 */
(function () {
    var snowflakeSeq = 0;
    var snowflakeLastTs = -1;

    var $ = function (id) { return document.getElementById(id); };

    /**
     * 记住生成配置：数量、输出格式等下次打开继续沿用。
     * 与 password / json-format 工具一致，用 localStorage 存本工具的界面偏好；
     * 同一扩展源下所有工具共用一个 localStorage，所以键统一加 uuidgen: 前缀。
     */
    var CONFIG_KEY_PREFIX = 'uuidgen:';
    var CONFIG_FIELDS = [
        { id: 'uuidCount', key: 'uuid-count' },
        { id: 'uuidFormat', key: 'uuid-format' },
        { id: 'machineId', key: 'machine-id' },
        { id: 'datacenterId', key: 'datacenter-id' },
        { id: 'snowflakeCount', key: 'snowflake-count' },
        { id: 'nanoIdLength', key: 'nano-id-length' },
        { id: 'nanoIdCount', key: 'nano-id-count' }
    ];

    function readStoredValue(key) {
        try {
            return localStorage.getItem(CONFIG_KEY_PREFIX + key);
        } catch (e) {
            return null;
        }
    }

    function writeStoredValue(key, value) {
        try {
            localStorage.setItem(CONFIG_KEY_PREFIX + key, value);
        } catch (e) {
            // localStorage 不可用时静默跳过，不影响本次生成
        }
    }

    /**
     * 只接受合法取值：选项必须命中已有的 option，数字必须落在输入框自身的
     * min/max 区间内，否则返回 null —— 表示保持原样，既不写入也不覆盖。
     * 这样“删到一半的空值、越界值”不会被记成配置。
     */
    function normalizeConfigValue(el, raw) {
        if (raw === null || raw === undefined) {
            return null;
        }
        if (el.tagName === 'SELECT') {
            var value = String(raw);
            for (var i = 0; i < el.options.length; i++) {
                if (el.options[i].value === value) {
                    return value;
                }
            }
            return null;
        }
        var num = parseInt(raw, 10);
        if (!isFinite(num)) {
            return null;
        }
        var min = el.min === '' ? -Infinity : parseInt(el.min, 10);
        var max = el.max === '' ? Infinity : parseInt(el.max, 10);
        if (num < min || num > max) {
            return null;
        }
        return String(num);
    }

    function restoreConfig() {
        CONFIG_FIELDS.forEach(function (field) {
            var el = $(field.id);
            if (!el) {
                return;
            }
            var value = normalizeConfigValue(el, readStoredValue(field.key));
            if (value !== null) {
                el.value = value;
            }
        });
    }

    function saveConfigField(el, key) {
        var value = normalizeConfigValue(el, el.value);
        if (value !== null) {
            writeStoredValue(key, value);
        }
    }

    function bindConfigPersistence() {
        CONFIG_FIELDS.forEach(function (field) {
            var el = $(field.id);
            if (!el) {
                return;
            }
            // input 覆盖边输入边记，change 覆盖下拉选择与失焦提交
            el.addEventListener('input', function () { saveConfigField(el, field.key); });
            el.addEventListener('change', function () { saveConfigField(el, field.key); });
        });
    }

    function generateUUID() {
        if (typeof crypto !== 'undefined' && crypto.randomUUID) {
            return crypto.randomUUID();
        }
        return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
            var r = (crypto.getRandomValues(new Uint8Array(1))[0] & 15) >> (c === 'x' ? 0 : 2);
            var v = c === 'x' ? r : (r & 0x3 | 0x8);
            return v.toString(16);
        });
    }

    function formatUUID(uuid) {
        var fmt = $('uuidFormat').value;
        switch (fmt) {
            case 'nohyphen': return uuid.replace(/-/g, '');
            case 'upper': return uuid.toUpperCase();
            case 'braces': return '{' + uuid + '}';
            default: return uuid;
        }
    }

    function generateUUIDs() {
        var count = Math.min(Math.max(parseInt($('uuidCount').value) || 1, 1), 100);
        var results = [];
        for (var i = 0; i < count; i++) {
            results.push(formatUUID(generateUUID()));
        }
        $('uuidResult').value = results.join('\n');
    }

    function generateSnowflakeId() {
        var EPOCH = 1288834974657n;
        var now = BigInt(Date.now());
        if (now === BigInt(snowflakeLastTs)) {
            snowflakeSeq = (snowflakeSeq + 1) & 0xFFF;
            if (snowflakeSeq === 0) {
                while (now <= BigInt(snowflakeLastTs)) {
                    now = BigInt(Date.now());
                }
            }
        } else {
            snowflakeSeq = 0;
        }
        snowflakeLastTs = Number(now);
        var ts = now - EPOCH;
        var dc = BigInt(parseInt($('datacenterId').value) & 0x1F);
        var mc = BigInt(parseInt($('machineId').value) & 0x1F);
        var seq = BigInt(snowflakeSeq);
        return ((ts << 22n) | (dc << 17n) | (mc << 12n) | seq).toString();
    }

    function generateSnowflakes() {
        var count = Math.min(Math.max(parseInt($('snowflakeCount').value) || 1, 1), 100);
        var results = [];
        for (var i = 0; i < count; i++) {
            results.push(generateSnowflakeId());
        }
        $('snowflakeResult').value = results.join('\n');
    }

    function parseSnowflake() {
        try {
            var EPOCH = 1288834974657n;
            var id = BigInt($('snowflakeInput').value.trim());
            var timestamp = Number((id >> 22n) + EPOCH);
            var datacenterId = Number((id >> 17n) & 0x1Fn);
            var machineId = Number((id >> 12n) & 0x1Fn);
            var sequence = Number(id & 0xFFFn);
            var d = new Date(timestamp);
            var pad = function (n, w) { return String(n).padStart(w || 2, '0'); };
            var datetime = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
                ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()) +
                '.' + pad(d.getMilliseconds(), 3);

            $('parsedTimestamp').textContent = timestamp;
            $('parsedDatetime').textContent = datetime;
            $('parsedDatacenterId').textContent = datacenterId;
            $('parsedMachineId').textContent = machineId;
            $('parsedSequence').textContent = sequence;
            $('snowflakeParsed').style.display = '';
        } catch (e) {
            alert('无法解析该雪花ID，请检查输入');
        }
    }

    function generateNanoId() {
        var alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';
        var len = Math.min(Math.max(parseInt($('nanoIdLength').value) || 1, 1), 256);
        var bytes = crypto.getRandomValues(new Uint8Array(len));
        var id = '';
        for (var i = 0; i < len; i++) {
            id += alphabet[bytes[i] & 63];
        }
        return id;
    }

    function generateNanoIds() {
        var count = Math.min(Math.max(parseInt($('nanoIdCount').value) || 1, 1), 100);
        var results = [];
        for (var i = 0; i < count; i++) {
            results.push(generateNanoId());
        }
        $('nanoIdResult').value = results.join('\n');
    }

    function selectAll(e) {
        var el = e && e.target;
        if (el && typeof el.select === 'function') {
            el.select();
        }
    }

    function loadPatchHotfix() {
        chrome.runtime.sendMessage({
            type: 'jh-dynamic-any-thing',
            thing: 'jh-get-tool-patch',
            toolName: 'uuid-gen'
        }, function (patch) {
            if (patch) {
                if (patch.css) {
                    var style = document.createElement('style');
                    style.textContent = patch.css;
                    document.head.appendChild(style);
                }
                if (patch.js && typeof patch.js === 'string' && patch.js.length < 50000) {
                    var script = document.createElement('script');
                    script.textContent = patch.js;
                    document.head.appendChild(script);
                }
            }
        });
    }

    $('btnGenUUID').addEventListener('click', generateUUIDs);
    $('btnGenSnowflake').addEventListener('click', generateSnowflakes);
    $('btnParseSnowflake').addEventListener('click', parseSnowflake);
    $('btnGenNanoId').addEventListener('click', generateNanoIds);

    $('btnOptions').addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        chrome.runtime.openOptionsPage();
    });

    document.querySelectorAll('.x-result').forEach(function (el) {
        el.addEventListener('click', selectAll);
    });

    // 先恢复上次的配置，再跑首次生成，保证打开时看到的就是记住的数量与格式
    restoreConfig();
    bindConfigPersistence();

    generateUUIDs();
    loadPatchHotfix();
})();
