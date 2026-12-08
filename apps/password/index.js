/**
 * XFeHelper 密码生成器
 *
 * 全部在本机生成：优先使用 window.crypto.getRandomValues，
 * 取不到时才退回 Math.random。
 */
const DEFAULT_SPECIAL_CHARS = '~!@#$%^&*()[{]}-_=+|;:\'",<.>/?`';
const PASSWORD_SPECIAL_CHARS_KEY = 'password:special-chars';
const PASSWORD_OPTIONS_KEY = 'password:options';
const PASSWORD_OPTION_SAVE_DELAY = 200;

/**
 * 需要记住的生成选项。加字段只需在这里补默认值；
 * 取值范围单独放 PASSWORD_OPTION_RANGES，避免把越界值写进存储。
 * 生成的密码明文、「显示/隐藏」状态、本次历史都不落盘。
 */
const PASSWORD_OPTION_DEFAULTS = {
    number: true,
    lowerLetter: true,
    upperLetter: true,
    specialChar: true,
    excludeAmbiguous: false,
    requireEach: true,
    length: 20,
    count: 1
};

const PASSWORD_OPTION_RANGES = {
    length: [4, 128],
    count: [1, 20]
};

const AMBIGUOUS_CHARS = 'O0Il1';
const RANDOM_RANGE = 0x100000000;
const GENERATE_ATTEMPTS_PER_SECOND = 1e10;

new Vue({
    el: '#pageContainer',
    data: {
        number: true,
        lowerLetter: true,
        upperLetter: true,
        specialChar: true,
        excludeAmbiguous: false,
        requireEach: true,
        reveal: true,
        length: 20,
        count: 1,
        defaultSpecialChar: DEFAULT_SPECIAL_CHARS,
        customSpecialChar: DEFAULT_SPECIAL_CHARS,
        chars: {
            number: '0123456789',
            lowerLetter: 'abcdefghijklmnopqrstuvwxyz',
            upperLetter: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
            specialChar: DEFAULT_SPECIAL_CHARS
        },
        passwords: [],
        primary: '',
        history: [],
        historySeq: 0,
        showToast: false,
        toastMsg: ''
    },

    computed: {
        poolSize: function () {
            return this.getSelectedCharPool().length;
        },

        displayPassword: function () {
            if (!this.primary) {
                return '点击「生成密码」开始';
            }
            return this.reveal ? this.primary : this.maskPassword(this.primary);
        },

        rangeFill: function () {
            const length = this.normalizeInteger(this.length, 20, 4, 128);
            return Math.round(((length - 4) / (128 - 4)) * 100);
        },

        strength: function () {
            const pool = this.poolSize;
            const length = this.normalizeInteger(this.length, 20, 4, 128);
            const bits = pool > 1 && length > 0 ? length * Math.log2(pool) : 0;
            let level = 'weak';
            let label = '很弱';
            if (bits >= 100) {
                level = 'best';
                label = '极强';
            } else if (bits >= 80) {
                level = 'strong';
                label = '很强';
            } else if (bits >= 60) {
                level = 'good';
                label = '强';
            } else if (bits >= 40) {
                level = 'fair';
                label = '一般';
            } else if (bits >= 28) {
                level = 'fair';
                label = '偏弱';
            }
            return {
                level: level,
                label: label,
                bits: Math.round(bits),
                percent: Math.max(0, Math.min(100, Math.round((bits / 128) * 100))),
                combinations: this.formatCombinations(bits),
                crack: this.formatCrackTime(bits)
            };
        }
    },

    mounted: function () {
        const savedSpecialChars = this.safeGetLocalStorage(PASSWORD_SPECIAL_CHARS_KEY);
        if (savedSpecialChars) {
            this.customSpecialChar = savedSpecialChars;
            this.chars.specialChar = savedSpecialChars;
        }
        // 先恢复上次的选项，再跑首次生成，保证打开时看到的就是记住的配置
        this.restoreOptions();
        this.watchOptionChanges();
        this.bindFlushOnUnload();
        this.generate(true);
    },

    beforeDestroy: function () {
        if (this.toastTimer) {
            clearTimeout(this.toastTimer);
        }
        this.flushOptions();
        if (this.unloadHandler) {
            window.removeEventListener('pagehide', this.unloadHandler);
            this.unloadHandler = null;
        }
    },

    methods: {
        safeGetLocalStorage: function(key) {
            try {
                return localStorage.getItem(key);
            } catch (e) {
                console.warn('localStorage不可用，使用默认值:', key, e);
                return null;
            }
        },

        safeSetLocalStorage: function(key, value) {
            try {
                localStorage.setItem(key, value);
            } catch (e) {
                console.warn('localStorage不可用，跳过保存:', key, e);
            }
        },

        safeRemoveLocalStorage: function(key) {
            try {
                localStorage.removeItem(key);
            } catch (e) {
                console.warn('localStorage不可用，跳过删除:', key, e);
            }
        },

        readStoredOptions: function() {
            const raw = this.safeGetLocalStorage(PASSWORD_OPTIONS_KEY);
            if (!raw) {
                return {};
            }
            try {
                const parsed = JSON.parse(raw);
                return parsed && typeof parsed === 'object' ? parsed : {};
            } catch (e) {
                console.warn('密码选项解析失败，回落到默认值:', e);
                return {};
            }
        },

        /**
         * 只认合法值：布尔项必须是布尔，数字项必须落在各自的区间内。
         * 返回 null 表示「这条不采用」，保持当前值，这样半截输入或旧版本脏数据不会写坏界面。
         */
        normalizeStoredOption: function(key, raw) {
            if (typeof PASSWORD_OPTION_DEFAULTS[key] === 'boolean') {
                return typeof raw === 'boolean' ? raw : null;
            }
            const range = PASSWORD_OPTION_RANGES[key];
            if (!range) {
                return null;
            }
            const value = parseInt(raw, 10);
            if (!Number.isFinite(value) || value < range[0] || value > range[1]) {
                return null;
            }
            return value;
        },

        restoreOptions: function() {
            const stored = this.readStoredOptions();
            Object.keys(PASSWORD_OPTION_DEFAULTS).forEach(key => {
                const value = this.normalizeStoredOption(key, stored[key]);
                if (value !== null) {
                    this[key] = value;
                }
            });

            // 四种字符集全关时字符池为空，页面只剩报错；这种状态不沿用，回落到默认勾选
            if (!this.number && !this.lowerLetter && !this.upperLetter && !this.specialChar) {
                this.number = PASSWORD_OPTION_DEFAULTS.number;
                this.lowerLetter = PASSWORD_OPTION_DEFAULTS.lowerLetter;
                this.upperLetter = PASSWORD_OPTION_DEFAULTS.upperLetter;
                this.specialChar = PASSWORD_OPTION_DEFAULTS.specialChar;
            }
        },

        collectOptions: function() {
            const options = {};
            Object.keys(PASSWORD_OPTION_DEFAULTS).forEach(key => {
                const range = PASSWORD_OPTION_RANGES[key];
                options[key] = range
                    ? this.normalizeInteger(this[key], PASSWORD_OPTION_DEFAULTS[key], range[0], range[1])
                    : !!this[key];
            });
            return options;
        },

        isDefaultOptions: function(options) {
            return Object.keys(PASSWORD_OPTION_DEFAULTS).every(key => options[key] === PASSWORD_OPTION_DEFAULTS[key]);
        },

        saveOptions: function() {
            const options = this.collectOptions();
            // 全默认时不写存储：既不占空间，也让「恢复默认」真的回到干净状态
            if (this.isDefaultOptions(options)) {
                this.safeRemoveLocalStorage(PASSWORD_OPTIONS_KEY);
                return;
            }
            this.safeSetLocalStorage(PASSWORD_OPTIONS_KEY, JSON.stringify(options));
        },

        scheduleSaveOptions: function() {
            if (this.optionSaveTimer) {
                clearTimeout(this.optionSaveTimer);
            }
            this.optionSaveTimer = setTimeout(() => {
                this.optionSaveTimer = null;
                this.saveOptions();
            }, PASSWORD_OPTION_SAVE_DELAY);
        },

        watchOptionChanges: function() {
            Object.keys(PASSWORD_OPTION_DEFAULTS).forEach(key => {
                this.$watch(key, this.scheduleSaveOptions);
            });
        },

        /**
         * 关标签页时 beforeDestroy 不一定跑到，补一次 pagehide 兜底，
         * 免得改完 200ms 内就关页导致这次勾选丢掉。
         */
        bindFlushOnUnload: function() {
            if (this.unloadHandler) {
                return;
            }
            this.unloadHandler = () => {
                this.flushOptions();
            };
            window.addEventListener('pagehide', this.unloadHandler);
        },

        flushOptions: function() {
            if (!this.optionSaveTimer) {
                return;
            }
            clearTimeout(this.optionSaveTimer);
            this.optionSaveTimer = null;
            this.saveOptions();
        },

        resetOptions: function() {
            Object.keys(PASSWORD_OPTION_DEFAULTS).forEach(key => {
                this[key] = PASSWORD_OPTION_DEFAULTS[key];
            });
            this.customSpecialChar = this.defaultSpecialChar;
            this.chars.specialChar = this.defaultSpecialChar;
            this.safeRemoveLocalStorage(PASSWORD_OPTIONS_KEY);
            this.safeRemoveLocalStorage(PASSWORD_SPECIAL_CHARS_KEY);
            this.generate(false);
            this.showToastMsg('已恢复默认选项');
        },

        normalizeInteger: function(value, fallback, minimum, maximum) {
            const parsed = parseInt(value, 10);
            if (!Number.isFinite(parsed)) {
                return fallback;
            }
            const lower = Number.isFinite(minimum) ? minimum : 0;
            const upper = Number.isFinite(maximum) ? maximum : Number.MAX_SAFE_INTEGER;
            return Math.min(upper, Math.max(lower, parsed));
        },

        filterAmbiguous: function(source) {
            if (!this.excludeAmbiguous) {
                return source;
            }
            return source.split('').filter(function (char) {
                return AMBIGUOUS_CHARS.indexOf(char) === -1;
            }).join('');
        },

        getSelectedCategories: function() {
            return ['number', 'lowerLetter', 'upperLetter', 'specialChar']
                .filter(item => this[item])
                .map(item => this.filterAmbiguous(this.chars[item] || ''))
                .filter(item => item.length > 0);
        },

        getSelectedCharPool: function() {
            return this.getSelectedCategories().join('');
        },

        secureRandomInt: function(max) {
            if (max <= 0) {
                return 0;
            }
            const cryptoObj = typeof window !== 'undefined' && (window.crypto || window.msCrypto);
            if (cryptoObj && cryptoObj.getRandomValues) {
                const limit = Math.floor(RANDOM_RANGE / max) * max;
                const bucket = new Uint32Array(1);
                let value;
                do {
                    cryptoObj.getRandomValues(bucket);
                    value = bucket[0];
                } while (value >= limit);
                return value % max;
            }
            return Math.floor(Math.random() * max);
        },

        pickFromPool: function(pool) {
            return pool.charAt(this.secureRandomInt(pool.length));
        },

        buildPassword: function(pool, categories, length) {
            const chars = [];
            if (this.requireEach && categories.length && length >= categories.length) {
                categories.forEach(category => {
                    chars.push(this.pickFromPool(category));
                });
            }
            while (chars.length < length) {
                chars.push(this.pickFromPool(pool));
            }
            for (let i = chars.length - 1; i > 0; i -= 1) {
                const j = this.secureRandomInt(i + 1);
                const swap = chars[i];
                chars[i] = chars[j];
                chars[j] = swap;
            }
            return chars.join('');
        },

        generate: function(record) {
            this.chars.specialChar = this.customSpecialChar;
            let exceptedChars = this.getSelectedCharPool();
            let passwordLength = this.normalizeInteger(this.length, 20, 4, 128);
            let passwordCount = this.normalizeInteger(this.count, 1, 1, 20);
            this.length = passwordLength;
            this.count = passwordCount;

            if (!exceptedChars.length) {
                this.passwords = [];
                this.primary = '';
                this.showToastMsg(this.specialChar ? '请先配置特殊符号集合' : '请至少选择一种字符');
                return;
            }

            const categories = this.getSelectedCategories();
            if (this.requireEach && passwordLength < categories.length) {
                this.passwords = [];
                this.primary = '';
                this.showToastMsg('长度不足以覆盖所选字符类型');
                return;
            }

            const list = [];
            for (let i = 0; i < passwordCount; i += 1) {
                list.push(this.buildPassword(exceptedChars, categories, passwordLength));
            }

            this.passwords = list;
            this.primary = list[0] || '';

            if (record && this.primary) {
                this.pushHistory(this.primary);
            }
        },

        convert: function() {
            this.generate(true);
        },

        onLengthInput: function() {
            this.length = this.normalizeInteger(this.length, 20, 4, 128);
            this.generate(false);
        },

        onCountInput: function() {
            this.count = this.normalizeInteger(this.count, 1, 1, 20);
            this.generate(false);
        },

        updateSpecialChars: function() {
            this.chars.specialChar = this.customSpecialChar;
            if (this.customSpecialChar) {
                this.safeSetLocalStorage(PASSWORD_SPECIAL_CHARS_KEY, this.customSpecialChar);
            } else {
                this.safeRemoveLocalStorage(PASSWORD_SPECIAL_CHARS_KEY);
            }
            if (this.specialChar) {
                this.generate(false);
            }
        },

        resetSpecialChars: function() {
            this.customSpecialChar = this.defaultSpecialChar;
            this.chars.specialChar = this.defaultSpecialChar;
            this.safeRemoveLocalStorage(PASSWORD_SPECIAL_CHARS_KEY);
            if (this.specialChar) {
                this.generate(false);
            }
        },

        pushHistory: function(password) {
            if (this.history.length && this.history[0].value === password) {
                return;
            }
            this.historySeq += 1;
            this.history.unshift({
                id: this.historySeq,
                value: password
            });
            if (this.history.length > 8) {
                this.history = this.history.slice(0, 8);
            }
        },

        clearHistory: function() {
            this.history = [];
        },

        maskPassword: function(password) {
            return '•'.repeat(password.length);
        },

        formatCombinations: function(bits) {
            if (bits <= 0) {
                return '0';
            }
            const log10 = bits * Math.log10(2);
            if (log10 < 6) {
                return Math.round(Math.pow(10, log10)).toLocaleString('zh-CN');
            }
            if (log10 < 15) {
                return Math.round(Math.pow(10, log10)).toLocaleString('zh-CN');
            }
            return '≈ 10^' + Math.floor(log10);
        },

        formatCrackTime: function(bits) {
            if (bits <= 0) {
                return '—';
            }
            const log10Seconds = (bits - 1) * Math.log10(2) - Math.log10(GENERATE_ATTEMPTS_PER_SECOND);
            if (log10Seconds < -3) {
                return '不到 1 毫秒';
            }
            const seconds = Math.pow(10, log10Seconds);
            if (seconds < 1) {
                return '不到 1 秒';
            }
            if (seconds < 60) {
                return Math.round(seconds) + ' 秒';
            }
            if (seconds < 3600) {
                return Math.round(seconds / 60) + ' 分钟';
            }
            if (seconds < 86400) {
                return (seconds / 3600).toFixed(1) + ' 小时';
            }
            if (seconds < 31536000) {
                return (seconds / 86400).toFixed(1) + ' 天';
            }
            const years = seconds / 31536000;
            if (years < 1e4) {
                return Math.round(years).toLocaleString('zh-CN') + ' 年';
            }
            if (years < 1e8) {
                return (years / 1e4).toFixed(1) + ' 万年';
            }
            if (years < 1e12) {
                return (years / 1e8).toFixed(1) + ' 亿年';
            }
            return '≈ 10^' + Math.floor(Math.log10(years)) + ' 年';
        },

        copyPrimary: function() {
            this.copyText(this.primary, '密码已复制');
        },

        copyText: function(text, successMessage) {
            if (!text) {
                this.showToastMsg('暂无可复制内容');
                return;
            }

            const done = (ok) => {
                this.showToastMsg(ok ? successMessage : '复制失败，请手动选择复制');
            };

            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(text).then(function () {
                    done(true);
                }).catch(function () {
                    done(this.execCommandCopy(text));
                }.bind(this));
                return;
            }

            done(this.execCommandCopy(text));
        },

        execCommandCopy: function(text) {
            try {
                const textarea = document.createElement('textarea');
                textarea.value = text;
                textarea.setAttribute('readonly', 'readonly');
                textarea.style.position = 'fixed';
                textarea.style.opacity = '0';
                document.body.appendChild(textarea);
                textarea.select();
                const ok = document.execCommand('copy');
                document.body.removeChild(textarea);
                return ok;
            } catch (err) {
                console.warn('复制失败:', err);
                return false;
            }
        },

        showToastMsg: function(msg) {
            this.toastMsg = msg;
            this.showToast = true;
            if (this.toastTimer) {
                clearTimeout(this.toastTimer);
            }
            this.toastTimer = setTimeout(() => {
                this.showToast = false;
            }, 1600);
        },

        openOptionsPage: function(event) {
            event.preventDefault();
            event.stopPropagation();
            if (window.chrome && chrome.runtime && chrome.runtime.openOptionsPage) {
                chrome.runtime.openOptionsPage();
                return;
            }
            window.location.href = '../options/index.html';
        }
    }
});
