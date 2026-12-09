/**
 * 工具名拼音索引
 *
 * popup 与工具库的搜索都用它：中文工具名除了原名，再补三种可搜形态 ——
 * 全拼（带空格）、全拼（连写）、首字母。词表统一维护在 jh-pinyin.js，
 * 避免两套拼音表随着工具增减而漂移。
 */

import { pinyinParts } from './jh-pinyin.js';

/** 把一个中文工具名转成 "全拼 连写 首字母" 的检索串；没有可映射部分时返回空串 */
export function buildPinyinIndex(name) {
    const parts = pinyinParts(name);
    if (!parts.length) {
        return '';
    }

    const initials = parts.map(part => part.charAt(0)).join('');
    return parts.join(' ') + ' ' + parts.join('') + ' ' + initials;
}
