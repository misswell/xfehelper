/**
 * 工具名拼音索引
 *
 * popup 与工具库的搜索都用它：中文工具名除了原名，再补三种可搜形态 ——
 * 全拼（带空格）、全拼（连写）、首字母。用户打 "sjc"、"shijianchuo"、
 * "shi jian" 都能命中「时间(戳)转换」。
 *
 * 只覆盖工具名里出现的汉字，不做通用拼音库：那张表会让包体多出几十 KB，
 * 而工具的命名词汇是固定的。新增工具时把名字里的新字补进 PINYIN_CHARS 即可。
 */

const PINYIN_CHARS = {
    美: 'mei', 化: 'hua', 工: 'gong', 具: 'ju', 文: 'wen', 本: 'ben',
    二: 'er', 维: 'wei', 码: 'ma', 解: 'jie', 图: 'tu', 片: 'pian',
    转: 'zhuan', 信: 'xin', 息: 'xi', 编: 'bian', 更: 'geng', 换: 'huan',
    代: 'dai', 压: 'ya', 缩: 'suo', 时: 'shi', 间: 'jian', 戳: 'chuo',
    存: 'cun', 储: 'chu', 单: 'dan', 位: 'wei', 随: 'sui', 机: 'ji',
    密: 'mi', 生: 'sheng', 成: 'cheng', 器: 'qi', 我: 'wo', 的: 'de',
    便: 'bian', 签: 'qian', 笔: 'bi', 记: 'ji', 简: 'jian', 易: 'yi',
    正: 'zheng', 则: 'ze', 公: 'gong', 式: 'shi', 速: 'su', 查: 'cha',
    进: 'jin', 制: 'zhi', 颜: 'yan', 色: 'se', 贷: 'dai', 还: 'huan',
    款: 'kuan', 利: 'li', 率: 'lv', 网: 'wang', 页: 'ye', 油: 'you',
    猴: 'hou', 截: 'jie', 屏: 'ping', 数: 'shu', 据: 'ju', 面: 'mian',
    取: 'qu', 栅: 'zha', 格: 'ge', 标: 'biao', 尺: 'chi', 站: 'zhan',
    性: 'xing', 能: 'neng', 优: 'you', 表: 'biao', 作: 'zuo', 为: 'wei',
    海: 'hai', 报: 'bao', 快: 'kuai', 计: 'ji', 算: 'suan', 动: 'dong',
    态: 'tai', 口: 'kou', 令: 'ling', 字: 'zi', 符: 'fu', 串: 'chuan',
    长: 'chang', 度: 'du', 统: 'tong'
};

/** 把一个中文工具名转成 "全拼 连写 首字母" 的检索串；没有可映射汉字时返回空串 */
export function buildPinyinIndex(name) {
    const syllables = [];

    String(name || '').split('').forEach(char => {
        const syllable = PINYIN_CHARS[char];
        if (syllable) {
            syllables.push(syllable);
        }
    });

    if (!syllables.length) {
        return '';
    }

    const initials = syllables.map(syllable => syllable.charAt(0)).join('');
    return syllables.join(' ') + ' ' + syllables.join('') + ' ' + initials;
}
