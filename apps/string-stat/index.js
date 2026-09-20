import { analyzeText, STAT_GROUPS, SUMMARY_KEYS, SUMMARY_LABELS } from './string-stat.js';

new Vue({
    el: '#pageContainer',
    data: {
        inputText: '',
        stats: analyzeText(''),
        groups: STAT_GROUPS,
        summaryLabels: SUMMARY_LABELS,
        recomputeTimer: null
    },
    computed: {
        hasInput: function () {
            return !this.stats.isEmpty;
        },
        summary: function () {
            const self = this;
            return SUMMARY_KEYS.map(function (key) {
                return { key: key, label: self.summaryLabels[key], value: self.stats[key] };
            });
        },
        visibleGroups: function () {
            const self = this;
            return this.groups.map(function (group) {
                return {
                    id: group.id,
                    title: group.title,
                    desc: group.desc,
                    items: group.items.map(function (item) {
                        return {
                            key: item.key,
                            label: item.label,
                            hint: item.hint,
                            value: self.stats[item.key]
                        };
                    })
                };
            });
        }
    },
    watch: {
        inputText: function () {
            this.scheduleRecompute();
        }
    },
    mounted: function () {
        this.receivePageContent();
        this.loadPatchHotfix();
    },
    methods: {
        receivePageContent: function () {
            // 右键「统计选中内容」打开时，从当前页面拉取选中文本/页面内容
            if (location.protocol !== 'chrome-extension:') return;
            if (!window.chrome || !chrome.tabs || !chrome.runtime) return;
            chrome.tabs.query({ currentWindow: true, active: true }, (tabs) => {
                const activeTab = tabs && tabs.filter(tab => tab.active)[0];
                if (!activeTab) return;
                chrome.runtime.sendMessage({
                    type: 'jh-dynamic-any-thing',
                    thing: 'request-page-content',
                    tabId: activeTab.id
                }).then(resp => {
                    if (!resp || !resp.content) return;
                    this.inputText = resp.content;
                    this.stats = analyzeText(this.inputText);
                }).catch(() => {});
            });
        },
        scheduleRecompute: function () {
            const self = this;
            window.clearTimeout(this.recomputeTimer);
            // 大文本粘贴时做轻量防抖，避免每次按键都全量统计
            this.recomputeTimer = window.setTimeout(function () {
                self.stats = analyzeText(self.inputText);
            }, 60);
        },
        fillExample: function () {
            this.inputText = 'XFeHelper 是一款前端开发工具箱 😀，支持 JSON、编码、正则等 30+ 款工具。\n第二行内容，用于演示行数/段落统计。\n\n空一行代表新段落。Hello, world!';
            this.stats = analyzeText(this.inputText);
        },
        clearAll: function () {
            this.inputText = '';
            this.stats = analyzeText('');
        },
        buildReport: function () {
            const self = this;
            const lines = ['【字符串长度统计】', ''];
            this.groups.forEach(function (group) {
                lines.push('· ' + group.title);
                group.items.forEach(function (item) {
                    lines.push('  ' + item.label + '：' + self.stats[item.key]);
                });
                lines.push('');
            });
            return lines.join('\n').trim();
        },
        copySummary: function () {
            if (!this.hasInput) {
                this.toast('请先输入要统计的内容');
                return;
            }
            this.copyToClipboard(this.buildReport());
        },
        openOptionsPage: function (event) {
            if (event) {
                event.preventDefault();
                event.stopPropagation();
            }
            chrome.runtime.openOptionsPage();
        },
        copyToClipboard(text) {
            if (!text || !String(text).trim()) return;
            const input = document.createElement('textarea');
            input.style.position = 'fixed';
            input.style.opacity = 0;
            input.value = text;
            document.body.appendChild(input);
            input.select();
            document.execCommand('Copy');
            document.body.removeChild(input);
            this.toast('统计结果已复制到剪贴板');
        },
        toast(content) {
            window.clearTimeout(window.jshAlertMsgTid);
            const safe = String(content).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
            let elAlertMsg = document.querySelector('#jsh-alertmsg');
            if (!elAlertMsg) {
                const elWrapper = document.createElement('div');
                elWrapper.innerHTML = '<div id="jsh-alertmsg">' + safe + '</div>';
                elAlertMsg = elWrapper.childNodes[0];
                document.body.appendChild(elAlertMsg);
            } else {
                elAlertMsg.innerHTML = safe;
                elAlertMsg.style.display = 'block';
            }

            window.jshAlertMsgTid = window.setTimeout(function () {
                elAlertMsg.style.display = 'none';
            }, 2500);
        },
        loadPatchHotfix() {
            if (!window.chrome || !chrome.runtime || !chrome.runtime.sendMessage) {
                return;
            }
            chrome.runtime.sendMessage({
                type: 'jh-dynamic-any-thing',
                thing: 'jh-get-tool-patch',
                toolName: 'string-stat'
            }, patch => {
                if (patch) {
                    if (patch.css) {
                        const style = document.createElement('style');
                        style.textContent = patch.css;
                        document.head.appendChild(style);
                    }
                    if (patch.js && typeof patch.js === 'string' && patch.js.length < 50000) {
                        try {
                            new Function(patch.js)();
                        } catch (e) {
                            console.error('string-stat补丁JS执行失败', e);
                        }
                    }
                }
            });
        }
    }
});
