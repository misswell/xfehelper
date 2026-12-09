/**
 * 工具搜索的拼音匹配。
 *
 * 只做「名称的拼音」这一件事：词表按工具名里实际出现的汉字手工维护，
 * 不引第三方拼音库——扩展要求离线、包体敏感，而为 34 个静态工具名背一个
 * 全字库不划算。代价是新工具的汉字必须在词表里，否则拼音通道对它静默失效；
 * test/popup-tool-search.test.js 会把这条钉住（遍历 tools.js 的全部工具名）。
 *
 * 一个汉字只保留工具名里的那个读音（长=chang 而非 zhang、率=lv 而非 shuai、
 * 还=huan 而非 hai）。ǔ/ü 类韵母写成 v（率=lv），与中文输入法里键入的形式一致。
 */

const PINYIN = {
    '美': 'mei', '化': 'hua', '工': 'gong', '具': 'ju', '文': 'wen', '本': 'ben',
    '二': 'er', '维': 'wei', '码': 'ma', '解': 'jie', '图': 'tu', '片': 'pian',
    '转': 'zhuan', '信': 'xin', '息': 'xi', '编': 'bian', '换': 'huan', '代': 'dai',
    '压': 'ya', '缩': 'suo', '时': 'shi', '间': 'jian', '戳': 'chuo', '存': 'cun',
    '储': 'chu', '单': 'dan', '位': 'wei', '随': 'sui', '机': 'ji', '密': 'mi',
    '生': 'sheng', '成': 'cheng', '器': 'qi', '我': 'wo', '的': 'de', '便': 'bian',
    '签': 'qian', '笔': 'bi', '记': 'ji', '简': 'jian', '易': 'yi', '正': 'zheng',
    '则': 'ze', '公': 'gong', '式': 'shi', '速': 'su', '查': 'cha', '进': 'jin',
    '制': 'zhi', '颜': 'yan', '色': 'se', '贷': 'dai', '还': 'huan', '款': 'kuan',
    '利': 'li', '率': 'lv', '网': 'wang', '页': 'ye', '油': 'you', '猴': 'hou',
    '截': 'jie', '屏': 'ping', '数': 'shu', '据': 'ju', '面': 'mian', '取': 'qu',
    '栅': 'zha', '格': 'ge', '标': 'biao', '尺': 'chi', '站': 'zhan', '性': 'xing',
    '能': 'neng', '优': 'you', '表': 'biao', '作': 'zuo', '为': 'wei', '海': 'hai',
    '报': 'bao', '快': 'kuai', '计': 'ji', '算': 'suan', '动': 'dong', '态': 'tai',
    '口': 'kou', '令': 'ling', '字': 'zi', '符': 'fu', '串': 'chuan', '长': 'chang',
    '度': 'du', '统': 'tong'
};

const HAN = /[\u4e00-\u9fff]/;
const ASCII_WORD = /[a-z0-9]/i;

/**
 * 名称 → 两种可搜索形态。
 *   full     汉字展开成音节、连续英文/数字段原样保留：网页油猴工具 → wangyeyouhougongju
 *   initials 汉字取音节首字母、连续英文/数字段取段首字母：网页油猴工具 → wyhj gj 去掉分隔 → wyhjgj
 * 未收录的汉字直接跳过（不猜读音），所以它不会贡献任何形态，也不会误命中。
 */
export function pinyinParts(text) {
    const parts = [];
    let run = '';

    const flush = () => {
        if (!run) return;
        parts.push(run);
        run = '';
    };

    for (const char of String(text || '')) {
        if (ASCII_WORD.test(char)) {
            run += char.toLowerCase();
            continue;
        }
        flush();
        if (!HAN.test(char)) continue;
        const syllable = PINYIN[char];
        if (!syllable) continue;
        parts.push(syllable);
    }
    flush();

    return parts;
}

export function pinyinForms(text) {
    const parts = pinyinParts(text);
    return {
        full: parts.join(''),
        initials: parts.map(part => part.charAt(0)).join('')
    };
}

/**
 * 拼音通道只在「纯字母且至少两个字母」的查询上开启。
 *
 * 两个条件各有各的原因：
 *   纯字母 —— md5、base64、json2 这类关键词走原始子串匹配就够了，让它们去撞音节首字母
 *             会捞回一堆无关工具（'b64' 恰好是某些首字母序列的片段）。
 *   ≥2 字母 —— 单字母几乎必然是噪声：'a' 能撞进「二维码 erweima」，'j' 能撞进半个工具库。
 * 空格在拼音里是分隔符而不是语义（youhou jiaoben 与 youhuojiaoben 同义），所以先抹掉。
 */
export function matchPinyin(query, text) {
    const key = String(query || '').trim().toLowerCase().replace(/\s+/g, '').replace(/ü/g, 'v');
    if (!/^[a-z]{2,}$/.test(key)) return false;

    const { full, initials } = pinyinForms(text);
    return (full && full.includes(key)) || (initials && initials.includes(key));
}

export default { pinyinParts, pinyinForms, matchPinyin };
