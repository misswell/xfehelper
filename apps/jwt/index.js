/**
 * XFeHelper JWT 解码器
 * 全部解析与校验在本地完成；不依赖运行时模板编译，兼容扩展 CSP。
 */
(function () {
    'use strict';

    const Core = window.JHJwtCore;
    const TOKEN_RENDER_DELAY = 100;
    const VERIFY_RENDER_DELAY = 300;
    const SAMPLE_SECRET = 'jshelper-demo-secret';

    const $ = id => document.getElementById(id);
    const tokenInput = $('tokenInput');
    const tokenViewCode = $('tokenViewCode');
    const tokenView = document.querySelector('.jwt-token-view');
    const inputError = $('inputError');
    const safetyNote = $('safetyNote');
    const algChip = $('algChip');
    const headerJsonCode = document.querySelector('#headerJson .jwt-json-code');
    const payloadJsonCode = document.querySelector('#payloadJson .jwt-json-code');
    const claimsTable = $('claimsTable');
    const verifyStatus = $('verifyStatus');
    const keyKind = $('keyKind');
    const keyInput = $('keyInput');
    const btnPaste = $('btnPaste');
    const btnClear = $('btnClear');
    const paneSub = document.querySelector('.jwt-pane-sub');
    const PANE_SUB_DEFAULT = paneSub ? paneSub.textContent : '';
    const IS_MAC = /Mac/i.test((navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || navigator.userAgent || '');
    const PASTE_SHORTCUT = IS_MAC ? '⌘V' : 'Ctrl+V';

    let currentParse = null;
    let currentParseSampleToken = '';
    let renderTimerId = null;
    let verifyTimerId = null;
    let verifyRunId = 0;
    let paneSubTimerId = null;

    const JSON_TOKEN_RE = /("(?:\\u[0-9a-fA-F]{4}|\\[^u]|[^\\"])*")(\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;

    function escapeHtml(text) {
        return String(text)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
    }

    function highlightJson(value) {
        const escaped = escapeHtml(JSON.stringify(value, null, 2));
        return escaped.replace(JSON_TOKEN_RE, (match, str, colon) => {
            if (str) {
                if (colon) {
                    return '<span class="jwt-j-key">' + str + '</span>' + colon;
                }
                return '<span class="jwt-j-string">' + str + '</span>';
            }
            if (/^(true|false|null)$/.test(match)) {
                return '<span class="jwt-j-literal">' + match + '</span>';
            }
            return '<span class="jwt-j-number">' + match + '</span>';
        });
    }

    function renderTokenView(parsed) {
        if (!parsed || !parsed.ok) {
            tokenViewCode.textContent = '';
            return;
        }
        let html = '<span class="jwt-seg-header">' + escapeHtml(parsed.parts[0]) + '</span>';
        html += '<span class="jwt-seg-dot">.</span>';
        html += '<span class="jwt-seg-payload">' + escapeHtml(parsed.parts[1]) + '</span>';
        if (parsed.signature.present) {
            html += '<span class="jwt-seg-dot">.</span>';
            html += '<span class="jwt-seg-signature">' + escapeHtml(parsed.parts[2]) + '</span>';
        } else if (parsed.parts.length === 3) {
            html += '<span class="jwt-seg-dot">.</span>';
        }
        tokenViewCode.innerHTML = html;
    }

    function renderJsonCard(codeEl, segment) {
        if (!segment || !segment.ok) {
            codeEl.textContent = '—';
            return;
        }
        codeEl.innerHTML = highlightJson(segment.value);
    }

    function renderClaimRow(item) {
        const time = item.timeText
            ? '<span class="jwt-claim-time">' + escapeHtml(item.timeText) + '</span>'
            : '';
        const pill = item.pill
            ? '<em class="jwt-pill" data-tone="' + item.tone + '">' + escapeHtml(item.pill) + '</em>'
            : '';
        const label = item.label
            ? '<span class="jwt-claim-label">' + escapeHtml(item.label) + '</span>'
            : '<span class="jwt-claim-label jwt-claim-label--custom">自定义</span>';
        return '<div class="jwt-claim-row">' +
            '<code class="jwt-claim-key">' + escapeHtml(item.key) + '</code>' +
            label +
            '<span class="jwt-claim-value">' + time + '<span class="jwt-claim-raw">' + escapeHtml(item.valueText) + '</span>' + pill + '</span>' +
            '</div>';
    }

    function renderClaims(payloadValue) {
        const rows = Core.claimsSummary(payloadValue, Date.now());
        claimsTable.hidden = !rows.length;
        claimsTable.innerHTML = rows.map(renderClaimRow).join('');
    }

    function setSafetyNote(tone, message) {
        if (!message) {
            safetyNote.hidden = true;
            safetyNote.textContent = '';
            return;
        }
        safetyNote.hidden = false;
        safetyNote.dataset.tone = tone;
        safetyNote.textContent = message;
    }

    function renderAlgMeta(parsed) {
        const alg = parsed && parsed.ok ? parsed.header.value.alg : null;
        const typ = parsed && parsed.ok ? parsed.header.value.typ : null;

        if (!parsed || !parsed.ok) {
            algChip.textContent = parsed && parsed.empty ? '未解析' : '无效';
            algChip.dataset.tone = parsed && parsed.empty ? 'muted' : 'error';
            setSafetyNote('', '');
            return;
        }

        const algText = alg ? String(alg) : '未知算法';
        algChip.textContent = typ ? algText + ' · ' + typ : algText;

        if (!alg) {
            algChip.dataset.tone = 'warn';
            setSafetyNote('warn', 'Header 中没有 alg 字段，无法判断签名方式。');
        } else if (String(alg).toLowerCase() === 'none') {
            algChip.dataset.tone = 'warn';
            setSafetyNote('danger', '该 Token 未签名（alg=none），内容可以被任意修改，请勿信任未经其他方式验证的此类 Token。');
        } else if (!Core.ALG_MAP[alg]) {
            algChip.dataset.tone = 'warn';
            setSafetyNote('warn', '算法「' + algText + '」未被本工具识别，JSON 内容仅供参考。');
        } else {
            algChip.dataset.tone = 'ok';
            setSafetyNote('', '');
        }
    }

    function setVerifyStatus(tone, text) {
        verifyStatus.dataset.tone = tone;
        verifyStatus.textContent = text;
    }

    function resetVerifyStatus() {
        verifyRunId++;
        setVerifyStatus('idle', '待校验');
    }

    function clearResultCards() {
        renderJsonCard(headerJsonCode, null);
        renderJsonCard(payloadJsonCode, null);
        claimsTable.hidden = true;
        claimsTable.innerHTML = '';
    }

    function render() {
        const parsed = Core.parseJwt(tokenInput.value);
        currentParse = parsed;

        renderTokenView(parsed);
        renderAlgMeta(parsed);

        if (!parsed.ok) {
            if (parsed.empty) {
                inputError.hidden = true;
                inputError.textContent = '';
            } else {
                inputError.hidden = false;
                inputError.textContent = parsed.message;
            }
            clearResultCards();
            resetVerifyStatus();
            return;
        }

        inputError.hidden = true;
        inputError.textContent = '';
        renderJsonCard(headerJsonCode, parsed.header);
        renderJsonCard(payloadJsonCode, parsed.payload);
        renderClaims(parsed.payload.value);
        scheduleVerify(VERIFY_RENDER_DELAY);
    }

    function scheduleVerify(delay) {
        clearTimeout(verifyTimerId);
        verifyTimerId = setTimeout(runVerify, typeof delay === 'number' ? delay : 0);
    }

    async function runVerify() {
        const runId = ++verifyRunId;
        const parsed = currentParse;

        if (!parsed || !parsed.ok) {
            setVerifyStatus('error', parsed && parsed.message ? 'Token 无效' : '请先输入有效的 JWT');
            return;
        }
        if (!parsed.signature.present || String(parsed.header.value.alg || '').toLowerCase() === 'none') {
            setVerifyStatus('warn', '未签名（alg=none），没有可校验的签名');
            return;
        }
        if (!keyInput.value.trim()) {
            setVerifyStatus('idle', '填写密钥后点击校验');
            return;
        }

        setVerifyStatus('loading', '校验中…');
        try {
            const result = await Core.verifyJwt(parsed.token, {
                keyInput: keyInput.value,
                encoding: keyKind.value
            });
            if (runId !== verifyRunId || currentParse !== parsed) {
                return;
            }
            if (result.verified) {
                setVerifyStatus('ok', '签名有效（' + parsed.header.value.alg + '）');
            } else {
                setVerifyStatus('fail', '签名不匹配：内容可能被篡改，或密钥不符');
            }
        } catch (e) {
            if (runId !== verifyRunId) {
                return;
            }
            setVerifyStatus('error', e.message || '校验失败');
        }
    }

    function flashButton(button, text) {
        if (button.dataset.fresh === '1') {
            return;
        }
        const original = button.textContent;
        button.dataset.fresh = '1';
        button.textContent = text;
        setTimeout(() => {
            button.textContent = original;
            delete button.dataset.fresh;
        }, 1200);
    }

    /** 面板副标题当临时提示位用，不额外占版面，也不影响解析状态 */
    function flashPaneSub(text) {
        if (!paneSub) {
            return;
        }
        clearTimeout(paneSubTimerId);
        paneSub.textContent = text;
        paneSub.dataset.hint = '1';
        paneSubTimerId = setTimeout(() => {
            paneSub.textContent = PANE_SUB_DEFAULT;
            delete paneSub.dataset.hint;
        }, 2600);
    }

    function pasteHint() {
        return '请按 ' + PASTE_SHORTCUT + ' 粘贴';
    }

    /**
     * 粘贴：优先读剪贴板；扩展未声明 clipboardRead 时浏览器会直接拒绝，
     * 此时把焦点交给输入框并提示快捷键，保证按钮每次点击都有反馈。
     */
    function pasteFromClipboard() {
        tokenInput.focus();

        if (!navigator.clipboard || typeof navigator.clipboard.readText !== 'function') {
            flashPaneSub(pasteHint());
            return;
        }

        navigator.clipboard.readText().then(text => {
            if (!text || !text.trim()) {
                flashPaneSub('剪贴板是空的，先复制一段 JWT');
                return;
            }
            tokenInput.value = text.trim();
            clearTimeout(renderTimerId);
            render();
            flashPaneSub('已从剪贴板粘贴');
            tokenInput.focus();
        }).catch(() => {
            flashPaneSub(pasteHint());
        });
    }

    /** 清空输入框、密钥与结果，回到初始状态 */
    function clearAll() {
        const hadContent = Boolean(tokenInput.value || keyInput.value);

        clearTimeout(renderTimerId);
        clearTimeout(verifyTimerId);
        tokenInput.value = '';
        keyInput.value = '';
        render();
        tokenInput.focus();
        flashPaneSub(hadContent ? '已清空 Token 与密钥' : '当前没有内容可清空');
    }

    function copyText(text) {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            return navigator.clipboard.writeText(text);
        }
        const holder = document.createElement('textarea');
        holder.value = text;
        holder.style.cssText = 'position:fixed;top:-1000px;left:-1000px;';
        document.body.appendChild(holder);
        holder.select();
        document.execCommand('copy');
        document.body.removeChild(holder);
        return Promise.resolve();
    }

    function bindCopy(buttonId, getValue) {
        const button = $(buttonId);
        button.addEventListener('click', () => {
            const value = getValue();
            if (!value) {
                flashButton(button, '暂无内容');
                return;
            }
            copyText(value)
                .then(() => flashButton(button, '已复制'))
                .catch(() => flashButton(button, '复制失败'));
        });
    }

    async function buildSampleToken() {
        const now = Math.floor(Date.now() / 1000);
        return Core.signJwt({
            alg: 'HS256',
            typ: 'JWT'
        }, {
            iss: 'XFeHelper',
            sub: 'user-1001',
            aud: ['demo://api', 'https://api.example.com'],
            name: '前端助手',
            roles: ['admin', 'editor'],
            admin: true,
            iat: now,
            nbf: now - 60,
            exp: now + 7 * 86400,
            jti: 'demo-' + now
        }, SAMPLE_SECRET, 'text');
    }

    async function loadSample() {
        if (tokenInput.value.trim() && tokenInput.value !== currentParseSampleToken) {
            if (!window.confirm('载入示例会覆盖当前输入，是否继续？')) {
                return;
            }
        }
        try {
            tokenInput.value = await buildSampleToken();
        } catch {
            tokenInput.value = '';
        }
        render();
        tokenInput.focus();
    }

    function bindEvents() {
        tokenInput.addEventListener('input', () => {
            clearTimeout(renderTimerId);
            renderTimerId = setTimeout(render, TOKEN_RENDER_DELAY);
        });

        tokenInput.addEventListener('scroll', () => {
            if (tokenView) {
                tokenView.scrollTop = tokenInput.scrollTop;
                tokenView.scrollLeft = tokenInput.scrollLeft;
            }
        });

        $('btnSample').addEventListener('click', loadSample);
        btnPaste.addEventListener('click', pasteFromClipboard);
        btnClear.addEventListener('click', clearAll);
        $('btnVerify').addEventListener('click', runVerify);

        keyInput.addEventListener('input', () => {
            if (currentParse && currentParse.ok) {
                scheduleVerify(VERIFY_RENDER_DELAY);
            }
        });

        bindCopy('btnCopyHeader', () => {
            return currentParse && currentParse.ok && currentParse.header.ok
                ? JSON.stringify(currentParse.header.value, null, 2)
                : '';
        });
        bindCopy('btnCopyPayload', () => {
            return currentParse && currentParse.ok && currentParse.payload.ok
                ? JSON.stringify(currentParse.payload.value, null, 2)
                : '';
        });
    }

    async function init() {
        bindEvents();

        // 打开即空白，示例 Token 只由「示例 Token」按钮显式载入
        try {
            currentParseSampleToken = await buildSampleToken();
        } catch {
            currentParseSampleToken = '';
        }
        render();
    }

    init();
})();
