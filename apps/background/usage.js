/**
 * 本地工具使用记录
 *
 * 只在本地 storage 记录"哪天用了哪个工具"，用于 options 页的
 * 最近使用视图；不采集、不上报任何数据。
 */
import Awesome from './awesome.js';

const USAGE_DATA_KEY = 'JH_USER_USAGE_DATA';

let usageData = null;

const todayStr = () => {
    const now = new Date();
    const pad = n => String(n).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

const normalize = data => {
    const base = data && typeof data === 'object' ? data : {};
    return {
        tools: base.tools && typeof base.tools === 'object' ? base.tools : {},
        dailyUsage: base.dailyUsage && typeof base.dailyUsage === 'object' ? base.dailyUsage : {}
    };
};

const loadUsageData = async () => {
    if (usageData) return usageData;
    try {
        const data = await Awesome.StorageMgr.get(USAGE_DATA_KEY);
        usageData = normalize(data ? JSON.parse(data) : null);
    } catch (error) {
        usageData = normalize(null);
    }
    return usageData;
};

const saveUsageData = async () => {
    try {
        await Awesome.StorageMgr.set(USAGE_DATA_KEY, JSON.stringify(usageData));
    } catch (error) {
        // 记录失败不影响工具使用
    }
};

const recordToolUsage = async toolName => {
    if (!toolName) return;
    await loadUsageData();

    const day = todayStr();
    if (!usageData.dailyUsage[day]) {
        usageData.dailyUsage[day] = { date: day, tools: {} };
    }
    usageData.tools[toolName] = (usageData.tools[toolName] || 0) + 1;
    usageData.dailyUsage[day].tools[toolName] = (usageData.dailyUsage[day].tools[toolName] || 0) + 1;

    await saveUsageData();
};

const getRecentUsedTools = async (limit = 10) => {
    await loadUsageData();

    const dates = Object.keys(usageData.dailyUsage).sort((a, b) => b.localeCompare(a));
    const recent = [];
    for (const date of dates) {
        const tools = Object.keys(usageData.dailyUsage[date].tools || {});
        for (const tool of tools) {
            if (!recent.includes(tool)) {
                recent.push(tool);
                if (recent.length >= limit) {
                    return recent;
                }
            }
        }
    }
    return recent;
};

export default { recordToolUsage, getRecentUsedTools };
