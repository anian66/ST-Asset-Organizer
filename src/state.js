/**
 * ST Asset Organizer v2.0.0 - 状态管理、功能开关、快照/回收站与通用工具
 */

export const MODULE_NAME = 'st_asset_organizer';
export const APP_NAME = 'ST Asset Organizer';
export const APP_VERSION = 'v2.0.0';

export const DEFAULT_FEATURES = {
    globalSearch: true,     // 1. 全局跨模块搜索与筛选
    batchOps: true,         // 2. 批量操作（启用/禁用/移动/复制/位置深度顺序）
    autoBackup: true,       // 3. 自动快照备份与回收站
    tokenStats: true,       // 4. 实时 Token 统计与超预算提醒
    regexTester: true,      // 5. 正则实时测试器
    crossModule: true,      // 6. 跨书/跨预设复制 & 正则跨作用域移动
    presetSchemes: true,    // 7. 预设开关方案
    diagnostics: true,      // 8. 问题检查（重复词、空条目、冲突、标签、宏）
    presetDiff: true,       // 9. 预设 Diff 对比
    virtualScroll: true,    // 性能优化：大列表虚拟滚动
    mobileGestures: true,   // 手机端长按多选与左右滑动快捷操作
};

export const FEATURE_META = [
    { key: 'globalSearch', label: '全局跨模块搜索', desc: '跨世界书、预设、正则统一搜索名称、关键词、内容与状态' },
    { key: 'batchOps', label: '批量编辑与多选', desc: '多选后批量启用/禁用、移动、复制、修改位置/深度/顺序及删除' },
    { key: 'autoBackup', label: '自动快照与回收站', desc: '改动或删除前自动保存快照，删除进入回收站支持一键回滚' },
    { key: 'tokenStats', label: '实时 Token 统计', desc: '显示条目/提示词估算 Token 数与总预算，超预算变色提醒' },
    { key: 'regexTester', label: '正则实时测试器', desc: '粘贴样本文本高亮匹配项，实时显示替换结果与语法错误' },
    { key: 'crossModule', label: '跨书/跨预设/跨作用域迁移', desc: '世界书与预设条目跨项复制，正则在全局/预设/角色间一键移动' },
    { key: 'presetSchemes', label: '预设开关方案', desc: '保存并一键切换不同提示词的启用组合' },
    { key: 'diagnostics', label: '问题检查中心', desc: '检测重复关键词、空条目、顺序冲突、未闭合标签与拼错的 {{}} 宏' },
    { key: 'presetDiff', label: '预设对比 (Diff)', desc: '缝合或调试预设时直观对比两份预设的差异' },
    { key: 'virtualScroll', label: '虚拟滚动性能优化', desc: '条目数量较多时自动启用窗口化渲染，提升手机端流畅度' },
    { key: 'mobileGestures', label: '移动端手势交互', desc: '手机端长按进入多选、卡片左右滑动快速开关/操作' },
];

export const DEFAULT_SETTINGS = {
    showTopbarBtn: true,
    tokenBudget: 8000,
    maxSnapshots: 30,
    features: { ...DEFAULT_FEATURES },
    folders: {
        worldinfo: [
            { id: 'wi_common', name: '通用世界观' },
            { id: 'wi_char', name: '角色专属' },
            { id: 'wi_system', name: '系统/文风增强' },
        ],
        presets: [
            { id: 'pr_rp', name: '角色扮演' },
            { id: 'pr_writing', name: '文风/润色' },
            { id: 'pr_logic', name: '推理/工具' },
        ],
        regex: [
            { id: 'rx_format', name: '格式美化' },
            { id: 'rx_clean', name: '去AI味/净化' },
            { id: 'rx_status', name: '状态栏/UI' },
        ],
        scripts: [
            { id: 'sc_stscript', name: 'STscript 指令' },
            { id: 'sc_helper', name: '酒馆助手/JS脚本' },
            { id: 'sc_qr', name: '快捷回复模板' },
        ],
    },
    meta: {
        worldinfo: {},
        presets: {},
        regex: {},
        scripts: {},
    },
    // 预设开关方案: { [presetName]: [{ id, name, enabledIds: [] }] }
    presetSchemes: {},
    // 本地脚本仓库
    scriptVault: [],
    // 场景套装
    bundles: [],
    // 自动备份快照（用于一键回滚）
    snapshots: [],
    // 回收站（删除的资源备份）
    recycleBin: [],
};

export const uiState = {
    activeTab: 'worldinfo', // worldinfo | presets | regex | scripts | bundles | global | diagnostics | diff | history
    activeFolder: 'ALL',
    activeTag: '',
    statusFilter: 'ALL',    // ALL | ENABLED | DISABLED
    searchQuery: '',
    modalOpen: false,
    selectMode: false,
    selectedKeys: new Set(),
    lastSelectedKey: null,  // 用于电脑端 Shift 连选

    // 钻取子视图状态（世界书条目管理 / 预设提示词管理）
    activeWorldBook: null,  // 当前展开管理条目的世界书名
    worldBookData: null,    // 缓存当前世界书 JSON
    wiGroupMode: 'none',    // none | keyword | color
    activePresetName: null, // 当前展开管理提示词的预设名
    presetData: null,       // 缓存当前预设 JSON

    // 状态保持（保存后不跳回顶部，保留展开条目）
    scrollPositions: {},    // { [viewKey]: scrollTop }
    expandedKeys: new Set(),

    // 分栏/抽屉编辑态
    editingTarget: null,    // { type, data, meta }

    // 虚拟滚动状态
    virtualOffset: 0,

    // 正则测试器状态
    regexTestSample: '这里是一段示例对话：*她微笑着看向你*，"你好，{{user}}！" <status>HP: 100/100</status>',
    regexTestTargetKey: '',

    // 预设 Diff 对比状态
    diffLeftPreset: '',
    diffRightPreset: '',
    diffOnlyChanges: true,

    // 问题检查结果缓存
    diagnosticIssues: [],
};

export function getContextSafe() {
    if (typeof SillyTavern !== 'undefined' && typeof SillyTavern.getContext === 'function') {
        return SillyTavern.getContext();
    }
    return {};
}

export function getAuthHeaders() {
    const ctx = getContextSafe();
    if (typeof ctx.getRequestHeaders === 'function') {
        return ctx.getRequestHeaders();
    }
    return { 'Content-Type': 'application/json' };
}

export function notify(type, message, title = APP_NAME) {
    if (typeof toastr !== 'undefined' && typeof toastr[type] === 'function') {
        toastr[type](message, title);
    } else {
        console.log(`[${title}] (${type}): ${message}`);
    }
}

export function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

export function uid(prefix = 'id') {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
}

export function isMobileViewport() {
    return window.innerWidth <= 768;
}

export function getSettings() {
    const ctx = getContextSafe();
    if (!ctx.extensionSettings) ctx.extensionSettings = {};
    if (!ctx.extensionSettings[MODULE_NAME]) {
        ctx.extensionSettings[MODULE_NAME] = deepClone(DEFAULT_SETTINGS);
    }
    const s = ctx.extensionSettings[MODULE_NAME];
    if (typeof s.showTopbarBtn !== 'boolean') s.showTopbarBtn = true;
    if (typeof s.tokenBudget !== 'number' || s.tokenBudget <= 0) s.tokenBudget = DEFAULT_SETTINGS.tokenBudget;
    if (typeof s.maxSnapshots !== 'number' || s.maxSnapshots <= 0) s.maxSnapshots = DEFAULT_SETTINGS.maxSnapshots;
    s.features = { ...DEFAULT_FEATURES, ...(s.features || {}) };
    if (!s.folders) s.folders = deepClone(DEFAULT_SETTINGS.folders);
    if (!s.meta) s.meta = deepClone(DEFAULT_SETTINGS.meta);
    for (const tab of ['worldinfo', 'presets', 'regex', 'scripts']) {
        if (!Array.isArray(s.folders[tab])) s.folders[tab] = deepClone(DEFAULT_SETTINGS.folders[tab]);
        if (!s.meta[tab] || typeof s.meta[tab] !== 'object') s.meta[tab] = {};
    }
    if (!s.presetSchemes || typeof s.presetSchemes !== 'object') s.presetSchemes = {};
    if (!Array.isArray(s.scriptVault)) s.scriptVault = [];
    if (!Array.isArray(s.bundles)) s.bundles = [];
    if (!Array.isArray(s.snapshots)) s.snapshots = [];
    if (!Array.isArray(s.recycleBin)) s.recycleBin = [];
    return s;
}

export function isFeatureEnabled(key) {
    return Boolean(getSettings().features[key]);
}

export function saveSettings() {
    const ctx = getContextSafe();
    if (typeof ctx.saveSettingsDebounced === 'function') {
        ctx.saveSettingsDebounced();
    }
}

export function getItemMeta(tab, key) {
    const s = getSettings();
    return s.meta[tab]?.[key] || { folderId: '', tags: [], note: '', starred: false, color: '' };
}

export function setItemMeta(tab, key, patch) {
    const s = getSettings();
    if (!s.meta[tab]) s.meta[tab] = {};
    const cur = getItemMeta(tab, key);
    s.meta[tab][key] = { ...cur, ...patch };
    saveSettings();
}

export function deleteItemMeta(tab, key) {
    const s = getSettings();
    if (s.meta[tab] && key in s.meta[tab]) {
        delete s.meta[tab][key];
    }
}

/**
 * 实时 Token 估算（兼容中英文混合，优先调用酒馆原生 getTokenCount 同步方法或高精度本地估算）
 */
export function estimateTokens(text) {
    if (!text) return 0;
    const str = String(text);
    // CJK 字符约 0.65~0.85 token/字，英文约 4 chars/token
    let cjk = 0;
    let other = 0;
    for (let i = 0; i < str.length; i++) {
        const code = str.charCodeAt(i);
        if (code >= 0x4e00 && code <= 0x9fff) {
            cjk++;
        } else {
            other++;
        }
    }
    return Math.ceil(cjk * 0.75 + other * 0.28);
}

/**
 * 记录自动快照（所有破坏性修改/删除前调用）
 */
export function pushSnapshot(type, label, payload) {
    if (!isFeatureEnabled('autoBackup')) return;
    const s = getSettings();
    s.snapshots.unshift({
        id: uid('snap'),
        type, // worldinfo_book | preset | regex_all | scripts
        label,
        timestamp: new Date().toISOString(),
        payload: deepClone(payload),
    });
    if (s.snapshots.length > s.maxSnapshots) {
        s.snapshots.length = s.maxSnapshots;
    }
    saveSettings();
}

/**
 * 移入回收站（删除资源时自动备份）
 */
export function pushRecycleBin(type, title, payload) {
    if (!isFeatureEnabled('autoBackup')) return;
    const s = getSettings();
    s.recycleBin.unshift({
        id: uid('bin'),
        type, // worldinfo | preset | regex | script | wi_entry | preset_prompt
        title,
        deletedAt: new Date().toISOString(),
        payload: deepClone(payload),
    });
    if (s.recycleBin.length > 50) {
        s.recycleBin.length = 50;
    }
    saveSettings();
}

export function formatTime(iso) {
    try {
        const d = new Date(iso);
        const pad = (n) => String(n).padStart(2, '0');
        return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
    } catch {
        return iso || '';
    }
}

export function downloadJson(filename, data) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
}

export function pickJsonFile(onLoad) {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = async () => {
        const file = input.files?.[0];
        if (!file) return;
        try {
            const text = await file.text();
            const parsed = JSON.parse(text);
            onLoad(parsed, file.name);
        } catch (err) {
            notify('error', `JSON 解析失败：${err.message}`);
        }
    };
    input.click();
}

export async function copyText(text) {
    try {
        await navigator.clipboard.writeText(text);
        notify('success', '已复制到剪贴板');
    } catch {
        notify('warning', '复制失败，请手动复制');
    }
}
