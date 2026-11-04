/**
 * XFeHelper 工具顺序计算
 *
 * 拖拽排序是纯数组操作，抽成独立模块便于直接单测。
 * options 的工具库列表和 popup 的行序读写同一份存储
 * （tool_custom_order = JSON 字符串数组，工具 key），所以两边共用这里的计算，
 * 在一边拖完，另一边就是同一个顺序。
 */

/**
 * 把被拖拽的工具移动到目标工具的位置。
 *
 * 约定与常见拖拽一致：往下拖时插到目标之后，往上拖时插到目标之前，
 * 这样松手后卡片就停在视觉上目标卡片的那个位置。
 *
 * @param {string[]} order 当前完整顺序（工具 key 数组）
 * @param {string} draggedKey 被拖拽的工具 key
 * @param {string} targetKey 落点所在的工具 key
 * @returns {string[]} 新顺序；入参非法或无需移动时原样返回
 */
export function moveToolInOrder(order, draggedKey, targetKey) {
    if (!Array.isArray(order) || !draggedKey || !targetKey) {
        return order;
    }
    if (draggedKey === targetKey) {
        return order;
    }

    const fromIndex = order.indexOf(draggedKey);
    const toIndex = order.indexOf(targetKey);
    if (fromIndex === -1 || toIndex === -1) {
        return order;
    }

    const next = order.filter(key => key !== draggedKey);
    // 移除被拖拽项后，目标的下标可能前移一位
    const targetIndex = next.indexOf(targetKey);
    next.splice(fromIndex < toIndex ? targetIndex + 1 : targetIndex, 0, draggedKey);
    return next;
}

/**
 * 把已保存的顺序套用到当前工具集合上：
 * 先按保存顺序排列，再把没出现在保存顺序里的新工具补齐到末尾。
 *
 * @param {string[]} toolKeys 当前已安装工具的 key（默认顺序）
 * @param {string[]|null|undefined} savedOrder 保存的顺序
 * @returns {string[]}
 */
export function applySavedToolOrder(toolKeys, savedOrder) {
    const keys = Array.isArray(toolKeys) ? [...toolKeys] : [];
    if (!Array.isArray(savedOrder) || savedOrder.length === 0) {
        return keys;
    }

    const ordered = [];
    const remaining = [...keys];

    savedOrder.forEach(key => {
        const index = remaining.indexOf(key);
        if (index !== -1) {
            ordered.push(remaining.splice(index, 1)[0]);
        }
    });

    // 新安装、或已不在列表里的工具保持原相对顺序补在后面
    return ordered.concat(remaining);
}

/**
 * 校验存储里读出来的顺序：必须是字符串数组，否则返回 null。
 * 存储可能被手动改坏或是旧版本写入的其它结构。
 *
 * @param {unknown} raw
 * @returns {string[]|null}
 */
export function parseSavedToolOrder(raw) {
    if (typeof raw !== 'string') {
        return null;
    }
    try {
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) {
            return null;
        }
        const keys = parsed.filter(key => typeof key === 'string' && key);
        return keys.length ? keys : null;
    } catch (e) {
        return null;
    }
}
