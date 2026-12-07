/**
 * ST Asset Organizer (v1.1.0)
 * 用于集中整理与管理 SillyTavern 的世界书、预设、正则与脚本资源
 */

const MODULE_NAME = 'st_asset_organizer';
const APP_NAME = 'ST Asset Organizer';
const APP_VERSION = 'v1.1';

const DEFAULT_SETTINGS = {
    showTopbarBtn: true,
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
    scriptVault: [],
    bundles: [],
};

const state = {
    activeTab: 'worldinfo', // worldinfo | presets | regex | scripts | bundles
    activeFolder: 'ALL',    // ALL | UNGROUPED | STARRED | <folderId>
    activeTag: '',
    searchQuery: '',
    modalOpen: false,
    selectMode: false,
    selectedKeys: new Set(),
};

/* ============================================================================
 * 工具函数
 * ========================================================================== */

function getContextSafe() {
    if (typeof SillyTavern !== 'undefined' && typeof SillyTavern.getContext === 'function') {
        return SillyTavern.getContext();
    }
    return {};
}

function getAuthHeaders() {
    const ctx = getContextSafe();
    if (typeof ctx.getRequestHeaders === 'function') {
        return ctx.getRequestHeaders();
    }
    return { 'Content-Type': 'application/json' };
}

function notify(type, message, title = APP_NAME) {
    if (typeof toastr !== 'undefined' && typeof toastr[type] === 'function') {
        toastr[type](message, title);
    } else {
        console.log(`[${title}] (${type}): ${message}`);
    }
}

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function uid(prefix = 'id') {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
}

function getSettings() {
    const ctx = getContextSafe();
    if (!ctx.extensionSettings) {
        ctx.extensionSettings = {};
    }
    if (!ctx.extensionSettings[MODULE_NAME]) {
        ctx.extensionSettings[MODULE_NAME] = deepClone(DEFAULT_SETTINGS);
    }
    const s = ctx.extensionSettings[MODULE_NAME];
    if (typeof s.showTopbarBtn !== 'boolean') s.showTopbarBtn = true;
    if (!s.folders) s.folders = deepClone(DEFAULT_SETTINGS.folders);
    if (!s.meta) s.meta = deepClone(DEFAULT_SETTINGS.meta);
    for (const tab of ['worldinfo', 'presets', 'regex', 'scripts']) {
        if (!Array.isArray(s.folders[tab])) s.folders[tab] = deepClone(DEFAULT_SETTINGS.folders[tab]);
        if (!s.meta[tab] || typeof s.meta[tab] !== 'object') s.meta[tab] = {};
    }
    if (!Array.isArray(s.scriptVault)) s.scriptVault = [];
    if (!Array.isArray(s.bundles)) s.bundles = [];
    return s;
}

function saveSettings() {
    const ctx = getContextSafe();
    if (typeof ctx.saveSettingsDebounced === 'function') {
        ctx.saveSettingsDebounced();
    }
}

function getItemMeta(tab, key) {
    const s = getSettings();
    return s.meta[tab][key] || { folderId: '', tags: [], note: '', starred: false };
}

function setItemMeta(tab, key, patch) {
    const s = getSettings();
    const cur = getItemMeta(tab, key);
    s.meta[tab][key] = { ...cur, ...patch };
    saveSettings();
}

function deleteItemMeta(tab, key) {
    const s = getSettings();
    if (s.meta[tab] && key in s.meta[tab]) {
        delete s.meta[tab][key];
    }
}

function downloadJson(filename, data) {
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

function pickJsonFile(onLoad) {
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

async function copyText(text) {
    try {
        await navigator.clipboard.writeText(text);
        notify('success', '已复制到剪贴板');
    } catch {
        notify('warning', '复制失败，请手动复制');
    }
}

/* ============================================================================
 * 酒馆原生数据读取与操作适配器
 * ========================================================================== */

function fetchWorldInfoItems() {
    const items = [];
    const activeSet = new Set();

    $('#world_info option:selected').each(function () {
        const val = $(this).text().trim();
        if (val) activeSet.add(val);
    });

    const seen = new Set();
    $('#world_info option').each(function () {
        const name = $(this).text().trim();
        const value = $(this).val();
        if (!name || seen.has(name)) return;
        seen.add(name);
        items.push({
            key: name,
            title: name,
            value: value ?? name,
            active: activeSet.has(name),
            source: '世界书',
            deletable: true,
        });
    });

    return items;
}

function toggleWorldInfoActive(name) {
    const $select = $('#world_info');
    if (!$select.length) {
        notify('warning', '未找到世界书选择器，请确认酒馆界面已加载');
        return;
    }
    let toggled = false;
    $select.find('option').each(function () {
        if ($(this).text().trim() === name) {
            const cur = $(this).prop('selected');
            $(this).prop('selected', !cur);
            toggled = true;
        }
    });
    if (toggled) {
        $select.trigger('change');
        notify('success', `已切换世界书「${name}」状态`);
    } else {
        notify('warning', `未在列表中找到世界书「${name}」`);
    }
}

async function exportWorldInfoJson(name) {
    try {
        const res = await fetch('/api/worldinfo/get', {
            method: 'POST',
            headers: getAuthHeaders(),
            body: JSON.stringify({ name }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        downloadJson(`${name}.json`, data);
        notify('success', `已导出世界书「${name}」`);
    } catch (err) {
        notify('error', `导出世界书失败：${err.message}`);
    }
}

async function deleteWorldInfoItems(items) {
    let success = 0;
    let failed = 0;
    const headers = getAuthHeaders();

    for (const item of items) {
        try {
            const res = await fetch('/api/worldinfo/delete', {
                method: 'POST',
                headers,
                body: JSON.stringify({ name: item.title }),
            });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);

            // 同步移除酒馆原生世界书下拉选项
            $('#world_info option, #world_editor_select option').each(function () {
                if ($(this).text().trim() === item.title) {
                    $(this).remove();
                }
            });
            deleteItemMeta('worldinfo', item.key);
            success++;
        } catch (err) {
            console.warn(`[ST Asset Organizer] 删除世界书 ${item.title} 失败:`, err);
            failed++;
        }
    }

    if (success > 0) {
        $('#world_info').trigger('change');
        const ctx = getContextSafe();
        if (typeof ctx.updateWorldInfoList === 'function') {
            try { await ctx.updateWorldInfoList(); } catch { /* ignore */ }
        }
        saveSettings();
    }
    return { success, failed };
}

function fetchPresetItems() {
    const ctx = getContextSafe();
    const items = [];
    const seen = new Set();

    try {
        if (typeof ctx.getPresetManager === 'function') {
            const pm = ctx.getPresetManager();
            if (pm) {
                const selected = typeof pm.getSelectedPresetName === 'function' ? pm.getSelectedPresetName() : '';
                const all = typeof pm.getAllPresets === 'function' ? pm.getAllPresets() : [];
                for (const p of all) {
                    const name = typeof p === 'string' ? p : (p?.name || '');
                    if (!name || seen.has(name)) continue;
                    seen.add(name);
                    items.push({
                        key: name,
                        title: name,
                        active: name === selected,
                        source: pm.apiId || '当前 API 预设',
                        apiId: pm.apiId || '',
                        deletable: true,
                    });
                }
            }
        }
    } catch (err) {
        console.warn('[ST Asset Organizer] getPresetManager 读取异常:', err);
    }

    if (items.length === 0) {
        const selectors = [
            { sel: '#settings_preset_openai', apiId: 'openai' },
            { sel: '#settings_perset_text', apiId: 'textgenerationwebui' },
            { sel: '#settings_preset_novel', apiId: 'novel' },
        ];
        for (const { sel, apiId } of selectors) {
            const $sel = $(sel);
            if (!$sel.length) continue;
            const currentVal = $sel.find('option:selected').text().trim();
            $sel.find('option').each(function () {
                const name = $(this).text().trim();
                if (!name || seen.has(name)) return;
                seen.add(name);
                items.push({
                    key: name,
                    title: name,
                    active: name === currentVal,
                    source: '预设列表',
                    apiId,
                    deletable: true,
                });
            });
        }
    }

    return items;
}

function applyPresetByName(name) {
    const ctx = getContextSafe();
    try {
        if (typeof ctx.getPresetManager === 'function') {
            const pm = ctx.getPresetManager();
            if (pm && typeof pm.selectPreset === 'function') {
                pm.selectPreset(name);
                notify('success', `已切换预设「${name}」`);
                return true;
            }
        }
    } catch (err) {
        console.warn('[ST Asset Organizer] selectPreset 失败:', err);
    }

    const selectors = ['#settings_preset_openai', '#settings_perset_text', '#settings_preset_novel'];
    for (const sel of selectors) {
        const $sel = $(sel);
        if (!$sel.length) continue;
        const $opt = $sel.find('option').filter(function () {
            return $(this).text().trim() === name;
        });
        if ($opt.length) {
            $sel.val($opt.val()).trigger('change');
            notify('success', `已切换预设「${name}」`);
            return true;
        }
    }

    notify('warning', `未找到可切换的预设「${name}」`);
    return false;
}

async function deletePresetItems(items) {
    const ctx = getContextSafe();
    const pm = typeof ctx.getPresetManager === 'function' ? ctx.getPresetManager() : null;
    const headers = getAuthHeaders();
    let success = 0;
    let failed = 0;

    for (const item of items) {
        const apiId = item.apiId || pm?.apiId || 'openai';
        let ok = false;

        // 优先走后端 /api/presets/delete，避免批量删除时连续弹出多个原生确认框
        try {
            const res = await fetch('/api/presets/delete', {
                method: 'POST',
                headers,
                body: JSON.stringify({ name: item.title, apiId }),
            });
            if (res.ok) {
                ok = true;
            }
        } catch (err) {
            console.warn(`[ST Asset Organizer] /api/presets/delete 失败 (${item.title}):`, err);
        }

        // 兜底调用 PresetManager.deletePreset
        if (!ok && pm && typeof pm.deletePreset === 'function') {
            try {
                await pm.deletePreset(item.title);
                ok = true;
            } catch (err) {
                console.warn(`[ST Asset Organizer] pm.deletePreset 失败 (${item.title}):`, err);
            }
        }

        if (ok) {
            // 同步移除下拉框中的该预设选项
            const selectTargets = ['#settings_preset_openai', '#settings_perset_text', '#settings_preset_novel'];
            for (const sel of selectTargets) {
                $(`${sel} option`).each(function () {
                    if ($(this).text().trim() === item.title) {
                        $(this).remove();
                    }
                });
            }
            if (pm && typeof pm.findPreset === 'function' && pm.select) {
                $(pm.select).find('option').each(function () {
                    if ($(this).text().trim() === item.title) {
                        $(this).remove();
                    }
                });
            }
            deleteItemMeta('presets', item.key);
            success++;
        } else {
            failed++;
        }
    }

    if (success > 0) {
        saveSettings();
    }
    return { success, failed };
}

function fetchRegexItems() {
    const ctx = getContextSafe();
    const items = [];

    const globalRegex = ctx.extensionSettings?.regex;
    if (Array.isArray(globalRegex)) {
        globalRegex.forEach((script, idx) => {
            if (!script) return;
            const id = script.id || `global_${idx}_${script.scriptName || 'unnamed'}`;
            items.push({
                key: `global:${id}`,
                title: script.scriptName || `未命名正则 #${idx + 1}`,
                active: !script.disabled,
                scope: '全局',
                findRegex: script.findRegex || '',
                replaceString: script.replaceString || '',
                raw: script,
                refType: 'global',
                refIndex: idx,
                deletable: true,
            });
        });
    }

    const charId = ctx.characterId;
    const charObj = charId !== undefined ? ctx.characters?.[charId] : null;
    const scopedRegex = charObj?.data?.extensions?.regex_scripts;
    if (Array.isArray(scopedRegex)) {
        scopedRegex.forEach((script, idx) => {
            if (!script) return;
            const id = script.id || `scoped_${idx}_${script.scriptName || 'unnamed'}`;
            items.push({
                key: `scoped:${charObj.name || charId}:${id}`,
                title: script.scriptName || `角色正则 #${idx + 1}`,
                active: !script.disabled,
                scope: `角色:${charObj.name || '当前角色'}`,
                findRegex: script.findRegex || '',
                replaceString: script.replaceString || '',
                raw: script,
                refType: 'scoped',
                refIndex: idx,
                deletable: true,
            });
        });
    }

    return items;
}

function toggleRegexItem(item, forceEnabled = null) {
    if (!item?.raw) return;
    item.raw.disabled = forceEnabled === null ? !item.raw.disabled : !forceEnabled;
    saveSettings();
    const ctx = getContextSafe();
    if (item.refType === 'scoped' && typeof ctx.saveCharacterDebounced === 'function') {
        ctx.saveCharacterDebounced();
    }
}

function deleteRegexItems(items) {
    const ctx = getContextSafe();
    const globalTargets = new Set(items.filter((x) => x.refType === 'global').map((x) => x.raw));
    const scopedTargets = new Set(items.filter((x) => x.refType === 'scoped').map((x) => x.raw));
    let success = 0;

    if (globalTargets.size > 0 && Array.isArray(ctx.extensionSettings?.regex)) {
        const before = ctx.extensionSettings.regex.length;
        ctx.extensionSettings.regex = ctx.extensionSettings.regex.filter((r) => !globalTargets.has(r));
        success += before - ctx.extensionSettings.regex.length;
    }

    const charId = ctx.characterId;
    const charObj = charId !== undefined ? ctx.characters?.[charId] : null;
    if (scopedTargets.size > 0 && Array.isArray(charObj?.data?.extensions?.regex_scripts)) {
        const before = charObj.data.extensions.regex_scripts.length;
        charObj.data.extensions.regex_scripts = charObj.data.extensions.regex_scripts.filter((r) => !scopedTargets.has(r));
        const removed = before - charObj.data.extensions.regex_scripts.length;
        success += removed;
        if (removed > 0 && typeof ctx.saveCharacterDebounced === 'function') {
            ctx.saveCharacterDebounced();
        }
    }

    for (const item of items) {
        deleteItemMeta('regex', item.key);
    }
    if (success > 0) saveSettings();
    return { success, failed: Math.max(0, items.length - success) };
}

function batchToggleRegexFolder(folderId, enable) {
    const items = fetchRegexItems();
    let count = 0;
    for (const item of items) {
        const meta = getItemMeta('regex', item.key);
        if (meta.folderId === folderId) {
            toggleRegexItem(item, enable);
            count++;
        }
    }
    notify('info', `已${enable ? '启用' : '禁用'}该分类下 ${count} 条正则`);
    renderModal();
}

function importRegexJsonToGlobal() {
    pickJsonFile((parsed) => {
        const ctx = getContextSafe();
        if (!ctx.extensionSettings) ctx.extensionSettings = {};
        if (!Array.isArray(ctx.extensionSettings.regex)) ctx.extensionSettings.regex = [];
        const list = Array.isArray(parsed) ? parsed : [parsed];
        let added = 0;
        for (const entry of list) {
            if (!entry || typeof entry !== 'object' || !('findRegex' in entry)) continue;
            const cloned = deepClone(entry);
            cloned.id = uid('rx');
            ctx.extensionSettings.regex.push(cloned);
            added++;
        }
        saveSettings();
        notify('success', `成功导入 ${added} 条正则到全局正则`);
        renderModal();
    });
}

function fetchScriptItems() {
    const ctx = getContextSafe();
    const s = getSettings();
    const items = [];

    for (const entry of s.scriptVault) {
        items.push({
            key: `vault:${entry.id}`,
            id: entry.id,
            title: entry.title,
            scriptType: entry.scriptType || 'STscript',
            code: entry.code || '',
            active: true,
            isVault: true,
            deletable: true,
        });
    }

    const qrSets = ctx.extensionSettings?.quickReply?.config?.setList;
    if (Array.isArray(qrSets)) {
        for (const setLink of qrSets) {
            const setName = setLink?.set?.name || setLink?.name;
            if (!setName) continue;
            const qrCount = setLink?.set?.qrList?.length ?? 0;
            items.push({
                key: `qr:${setName}`,
                title: `[QR集合] ${setName}`,
                scriptType: `QuickReply (${qrCount}条)`,
                code: (setLink?.set?.qrList || []).map((q) => `/${q.label}: ${q.message}`).join('\n'),
                active: Boolean(setLink?.isVisible),
                isVault: false,
                deletable: false,
            });
        }
    }

    return items;
}

function deleteScriptItems(items) {
    const s = getSettings();
    const deletableIds = new Set(items.filter((x) => x.isVault).map((x) => x.id));
    const skipped = items.filter((x) => !x.isVault).length;
    const before = s.scriptVault.length;
    s.scriptVault = s.scriptVault.filter((x) => !deletableIds.has(x.id));
    const success = before - s.scriptVault.length;
    for (const item of items) {
        if (item.isVault) deleteItemMeta('scripts', item.key);
    }
    if (success > 0) saveSettings();
    return { success, failed: 0, skipped };
}

async function runStScript(code) {
    if (!code?.trim()) {
        notify('warning', '脚本内容为空');
        return;
    }
    const ctx = getContextSafe();
    try {
        if (typeof ctx.executeSlashCommandsWithOptions === 'function') {
            await ctx.executeSlashCommandsWithOptions(code);
            notify('success', '已执行 STscript');
            return;
        }
        if (typeof ctx.executeSlashCommands === 'function') {
            await ctx.executeSlashCommands(code);
            notify('success', '已执行 STscript');
            return;
        }
        notify('warning', '当前酒馆版本不支持直接调用 executeSlashCommands，已为你复制脚本');
        await copyText(code);
    } catch (err) {
        notify('error', `脚本执行失败：${err.message}`);
    }
}

/* ============================================================================
 * 统一删除确认与执行
 * ========================================================================== */

function confirmAndDeleteItems(tab, items) {
    const deletableItems = items.filter((x) => x.deletable !== false);
    if (deletableItems.length === 0) {
        notify('warning', '所选项目中没有支持直接删除的资源（QuickReply 集合请在原生 QR 面板删除）');
        return;
    }

    const tabLabelMap = {
        worldinfo: '世界书',
        presets: '预设',
        regex: '正则脚本',
        scripts: '仓库脚本',
    };
    const label = tabLabelMap[tab] || '资源';
    const previewNames = deletableItems.slice(0, 12).map((x) => `• ${escapeHtml(x.title)}`).join('<br/>');
    const moreHint = deletableItems.length > 12 ? `<br/>… 等共 ${deletableItems.length} 项` : '';

    const $sub = $(`
        <div class="st-ao-submodal-overlay">
            <div class="st-ao-submodal">
                <h4><i class="fa-solid fa-triangle-exclamation" style="color:#dc2626;margin-right:6px;"></i>确认永久删除 ${deletableItems.length} 项${label}？</h4>
                <div style="font-size:0.86em;opacity:0.85;line-height:1.5;">
                    此操作会直接从 SillyTavern 中永久删除以下资源，删除后无法撤销：
                </div>
                <div class="st-ao-delete-preview">${previewNames}${moreHint}</div>
                <div class="st-ao-submodal-footer">
                    <button id="st-ao-del-cancel" class="st-ao-btn" type="button">取消</button>
                    <button id="st-ao-del-confirm" class="st-ao-btn st-ao-btn-danger-solid" type="button">
                        <i class="fa-solid fa-trash-can"></i> 确认删除 (${deletableItems.length})
                    </button>
                </div>
            </div>
        </div>
    `);

    $('body').append($sub);
    $sub.find('#st-ao-del-cancel').on('click', () => $sub.remove());
    $sub.find('#st-ao-del-confirm').on('click', async function () {
        $(this).prop('disabled', true).text('正在删除...');
        let result = { success: 0, failed: 0, skipped: 0 };

        if (tab === 'worldinfo') {
            result = await deleteWorldInfoItems(deletableItems);
        } else if (tab === 'presets') {
            result = await deletePresetItems(deletableItems);
        } else if (tab === 'regex') {
            result = deleteRegexItems(deletableItems);
        } else if (tab === 'scripts') {
            result = deleteScriptItems(items);
        }

        for (const it of deletableItems) {
            state.selectedKeys.delete(it.key);
        }

        $sub.remove();

        if (result.success > 0 && result.failed === 0) {
            notify('success', `已成功删除 ${result.success} 项${label}`);
        } else if (result.success > 0 && result.failed > 0) {
            notify('warning', `已删除 ${result.success} 项，${result.failed} 项删除失败`);
        } else {
            notify('error', `删除失败，请检查控制台日志或刷新酒馆后重试`);
        }
        renderModal();
    });
}

function openBatchMoveFolderModal(tab, selectedItems) {
    const s = getSettings();
    const folders = s.folders[tab] || [];
    const optionsHtml = [
        '<option value="">（移至未分类）</option>',
        ...folders.map((f) => `<option value="${escapeHtml(f.id)}">${escapeHtml(f.name)}</option>`),
    ].join('');

    const $sub = $(`
        <div class="st-ao-submodal-overlay">
            <div class="st-ao-submodal">
                <h4>批量归类已选的 ${selectedItems.length} 项资源</h4>
                <div class="st-ao-form-group">
                    <label>目标分类文件夹</label>
                    <select id="st-ao-bm-folder" class="st-ao-select">${optionsHtml}</select>
                </div>
                <div class="st-ao-submodal-footer">
                    <button id="st-ao-bm-cancel" class="st-ao-btn" type="button">取消</button>
                    <button id="st-ao-bm-save" class="st-ao-btn st-ao-btn-primary" type="button">应用归类</button>
                </div>
            </div>
        </div>
    `);

    $('body').append($sub);
    $sub.find('#st-ao-bm-cancel').on('click', () => $sub.remove());
    $sub.find('#st-ao-bm-save').on('click', () => {
        const folderId = $sub.find('#st-ao-bm-folder').val() || '';
        for (const item of selectedItems) {
            setItemMeta(tab, item.key, { folderId });
        }
        $sub.remove();
        notify('success', `已将 ${selectedItems.length} 项资源归类`);
        renderModal();
    });
}

/* ============================================================================
 * 场景套装 (Bundles) 应用
 * ========================================================================== */

function applyBundle(bundle) {
    if (!bundle) return;
    if (bundle.presetName) {
        applyPresetByName(bundle.presetName);
    }
    if (Array.isArray(bundle.worldInfos) && bundle.worldInfos.length > 0) {
        const $select = $('#world_info');
        if ($select.length) {
            const targetSet = new Set(bundle.worldInfos);
            $select.find('option').each(function () {
                const name = $(this).text().trim();
                $(this).prop('selected', targetSet.has(name));
            });
            $select.trigger('change');
        }
    }
    if (bundle.regexFolderId) {
        const items = fetchRegexItems();
        for (const item of items) {
            const meta = getItemMeta('regex', item.key);
            if (!meta.folderId) continue;
            toggleRegexItem(item, meta.folderId === bundle.regexFolderId);
        }
    }
    notify('success', `已一键应用方案「${bundle.name}」`);
    renderModal();
}

/* ============================================================================
 * UI 渲染与交互
 * ========================================================================== */

function getCurrentTabItems() {
    switch (state.activeTab) {
        case 'worldinfo': return fetchWorldInfoItems();
        case 'presets': return fetchPresetItems();
        case 'regex': return fetchRegexItems();
        case 'scripts': return fetchScriptItems();
        default: return [];
    }
}

function filterItems(items) {
    const tab = state.activeTab;
    const q = state.searchQuery.trim().toLowerCase();

    return items.filter((item) => {
        const meta = getItemMeta(tab, item.key);
        if (state.activeFolder === 'STARRED' && !meta.starred) return false;
        if (state.activeFolder === 'UNGROUPED' && meta.folderId) return false;
        if (
            state.activeFolder !== 'ALL' &&
            state.activeFolder !== 'STARRED' &&
            state.activeFolder !== 'UNGROUPED' &&
            meta.folderId !== state.activeFolder
        ) {
            return false;
        }
        if (state.activeTag && !(meta.tags || []).includes(state.activeTag)) return false;

        if (q) {
            const hay = [
                item.title,
                meta.note || '',
                ...(meta.tags || []),
                item.code || '',
                item.findRegex || '',
                item.scope || '',
            ].join(' ').toLowerCase();
            if (!hay.includes(q)) return false;
        }
        return true;
    }).sort((a, b) => {
        const ma = getItemMeta(tab, a.key);
        const mb = getItemMeta(tab, b.key);
        if (ma.starred !== mb.starred) return ma.starred ? -1 : 1;
        return a.title.localeCompare(b.title, 'zh-CN');
    });
}

function ensureModalDom() {
    if ($('#st-ao-overlay').length) return;
    const html = `
        <div id="st-ao-overlay" class="st-ao-overlay st-ao-hidden">
            <div class="st-ao-modal" role="dialog" aria-modal="true" aria-label="${APP_NAME}">
                <div class="st-ao-header">
                    <div class="st-ao-title-wrap">
                        <span class="st-ao-title-icon"><i class="fa-solid fa-boxes-stacked"></i></span>
                        <h3>${APP_NAME}</h3>
                        <span class="st-ao-version-pill">${APP_VERSION}</span>
                    </div>
                    <div class="st-ao-header-actions">
                        <button id="st-ao-export-all" class="st-ao-btn st-ao-btn-sm" type="button" title="导出整理器全部配置备份">
                            <i class="fa-solid fa-download"></i><span>备份配置</span>
                        </button>
                        <button id="st-ao-import-all" class="st-ao-btn st-ao-btn-sm" type="button" title="导入整理器配置备份">
                            <i class="fa-solid fa-upload"></i><span>恢复备份</span>
                        </button>
                        <button id="st-ao-close-btn" class="st-ao-icon-btn" type="button" title="关闭">
                            <i class="fa-solid fa-xmark fa-lg"></i>
                        </button>
                    </div>
                </div>
                <div id="st-ao-tabs" class="st-ao-tabs"></div>
                <div class="st-ao-body">
                    <aside id="st-ao-sidebar" class="st-ao-sidebar"></aside>
                    <main class="st-ao-main">
                        <div id="st-ao-toolbar" class="st-ao-toolbar"></div>
                        <div id="st-ao-bulk-bar-wrap"></div>
                        <div id="st-ao-content" class="st-ao-content"></div>
                    </main>
                </div>
            </div>
        </div>
    `;
    $('body').append(html);

    $('#st-ao-close-btn').on('click', closeOrganizer);
    $('#st-ao-overlay').on('click', (e) => {
        if (e.target.id === 'st-ao-overlay') closeOrganizer();
    });

    $('#st-ao-export-all').on('click', () => {
        const s = getSettings();
        downloadJson(`st-asset-organizer-backup-${new Date().toISOString().slice(0, 10)}.json`, s);
        notify('success', '已导出整理器完整备份');
    });

    $('#st-ao-import-all').on('click', () => {
        pickJsonFile((parsed) => {
            if (!parsed || typeof parsed !== 'object' || !parsed.folders || !parsed.meta) {
                notify('error', '备份文件格式不正确');
                return;
            }
            const ctx = getContextSafe();
            ctx.extensionSettings[MODULE_NAME] = { ...deepClone(DEFAULT_SETTINGS), ...parsed };
            saveSettings();
            notify('success', '已恢复整理器备份');
            renderModal();
        });
    });
}

function renderTabs() {
    const s = getSettings();
    const counts = {
        worldinfo: fetchWorldInfoItems().length,
        presets: fetchPresetItems().length,
        regex: fetchRegexItems().length,
        scripts: fetchScriptItems().length,
        bundles: s.bundles.length,
    };

    const tabs = [
        { id: 'worldinfo', icon: 'fa-book-atlas', label: '世界书' },
        { id: 'presets', icon: 'fa-sliders', label: '预设' },
        { id: 'regex', icon: 'fa-wand-magic-sparkles', label: '正则' },
        { id: 'scripts', icon: 'fa-code', label: '脚本 / QR' },
        { id: 'bundles', icon: 'fa-layer-group', label: '场景套装' },
    ];

    const $tabs = $('#st-ao-tabs').empty();
    for (const t of tabs) {
        const $btn = $(`
            <button class="st-ao-tab ${state.activeTab === t.id ? 'active' : ''}" type="button">
                <i class="fa-solid ${t.icon} fa-fw"></i>
                <span>${t.label}</span>
                <span class="st-ao-tab-count">${counts[t.id]}</span>
            </button>
        `);
        $btn.on('click', () => {
            state.activeTab = t.id;
            state.activeFolder = 'ALL';
            state.activeTag = '';
            state.searchQuery = '';
            state.selectMode = false;
            state.selectedKeys.clear();
            renderModal();
        });
        $tabs.append($btn);
    }
}

function renderSidebar(allItems) {
    const $sidebar = $('#st-ao-sidebar').empty();
    if (state.activeTab === 'bundles') {
        $sidebar.html(`
            <div class="st-ao-sidebar-section-title"><span>场景套装说明</span></div>
            <p style="font-size:0.84em;opacity:0.78;line-height:1.55;margin:2px 4px;">
                将常用的「世界书 + 预设 + 正则分类」组合保存为一个方案，适合在西幻、现代、推理等不同玩法间一键切换。
            </p>
        `);
        return;
    }

    const s = getSettings();
    const tab = state.activeTab;
    const folders = s.folders[tab] || [];

    const folderCounts = {};
    let ungroupedCount = 0;
    let starredCount = 0;
    const tagSet = new Set();

    for (const item of allItems) {
        const meta = getItemMeta(tab, item.key);
        if (meta.starred) starredCount++;
        if (meta.folderId) {
            folderCounts[meta.folderId] = (folderCounts[meta.folderId] || 0) + 1;
        } else {
            ungroupedCount++;
        }
        for (const tg of meta.tags || []) tagSet.add(tg);
    }

    $sidebar.append(`
        <div class="st-ao-sidebar-section-title">
            <span>分类文件夹</span>
            <button id="st-ao-add-folder" class="st-ao-icon-btn" type="button" title="新建分类">
                <i class="fa-solid fa-folder-plus"></i>
            </button>
        </div>
    `);

    const $list = $('<div class="st-ao-folder-list"></div>');
    const fixedItems = [
        { id: 'ALL', icon: 'fa-border-all', name: '全部资源', count: allItems.length },
        { id: 'STARRED', icon: 'fa-star', name: '星标收藏', count: starredCount },
        { id: 'UNGROUPED', icon: 'fa-inbox', name: '未分类', count: ungroupedCount },
    ];

    for (const f of fixedItems) {
        const $el = $(`
            <div class="st-ao-folder-item ${state.activeFolder === f.id ? 'active' : ''}">
                <span class="st-ao-folder-name"><i class="fa-solid ${f.icon} fa-fw"></i><span>${escapeHtml(f.name)}</span></span>
                <span class="st-ao-tab-count">${f.count}</span>
            </div>
        `);
        $el.on('click', () => {
            state.activeFolder = f.id;
            renderModal();
        });
        $list.append($el);
    }

    for (const folder of folders) {
        const $el = $(`
            <div class="st-ao-folder-item ${state.activeFolder === folder.id ? 'active' : ''}">
                <span class="st-ao-folder-name"><i class="fa-regular fa-folder fa-fw"></i><span>${escapeHtml(folder.name)}</span></span>
                <span class="st-ao-folder-actions">
                    <span class="st-ao-tab-count">${folderCounts[folder.id] || 0}</span>
                    <button class="st-ao-icon-btn danger st-ao-del-folder" type="button" title="删除分类">
                        <i class="fa-solid fa-trash-can fa-xs"></i>
                    </button>
                </span>
            </div>
        `);
        $el.on('click', (e) => {
            if ($(e.target).closest('.st-ao-del-folder').length) return;
            state.activeFolder = folder.id;
            renderModal();
        });
        $el.find('.st-ao-del-folder').on('click', (e) => {
            e.stopPropagation();
            if (!confirm(`确定删除分类「${folder.name}」吗？（资源本身不会被删除，仅移回未分类）`)) return;
            s.folders[tab] = s.folders[tab].filter((x) => x.id !== folder.id);
            for (const key of Object.keys(s.meta[tab])) {
                if (s.meta[tab][key]?.folderId === folder.id) {
                    s.meta[tab][key].folderId = '';
                }
            }
            if (state.activeFolder === folder.id) state.activeFolder = 'ALL';
            saveSettings();
            renderModal();
        });
        $list.append($el);
    }
    $sidebar.append($list);

    $sidebar.append(`<div class="st-ao-sidebar-section-title"><span>标签筛选</span></div>`);
    const $cloud = $('<div class="st-ao-tag-cloud"></div>');
    if (tagSet.size === 0) {
        $cloud.append('<small style="opacity:0.55;padding:0 4px;">暂无标签，可在卡片中编辑添加</small>');
    } else {
        for (const tg of Array.from(tagSet).sort()) {
            const $chip = $(`<span class="st-ao-tag-chip ${state.activeTag === tg ? 'active' : ''}">#${escapeHtml(tg)}</span>`);
            $chip.on('click', () => {
                state.activeTag = state.activeTag === tg ? '' : tg;
                renderModal();
            });
            $cloud.append($chip);
        }
    }
    $sidebar.append($cloud);

    $('#st-ao-add-folder').on('click', () => {
        const name = prompt('请输入新分类文件夹名称：');
        if (!name || !name.trim()) return;
        s.folders[tab].push({ id: uid('fld'), name: name.trim() });
        saveSettings();
        renderModal();
    });
}

function renderToolbar() {
    const $bar = $('#st-ao-toolbar').empty();
    const $search = $(`
        <div class="st-ao-search-box">
            <i class="fa-solid fa-magnifying-glass"></i>
            <input id="st-ao-search" class="st-ao-search-input" type="text" placeholder="搜索名称、标签、备注或代码..." value="${escapeHtml(state.searchQuery)}" />
        </div>
    `);
    $bar.append($search);

    const $btns = $('<div class="st-ao-toolbar-btns"></div>');

    if (state.activeTab !== 'bundles') {
        $btns.append(`
            <button id="st-ao-toggle-select" class="st-ao-btn st-ao-btn-sm ${state.selectMode ? 'st-ao-btn-active' : ''}" type="button">
                <i class="fa-solid fa-list-check"></i><span>${state.selectMode ? '退出多选' : '多选管理'}</span>
            </button>
        `);
    }

    if (state.activeTab === 'regex') {
        if (state.activeFolder && !['ALL', 'STARRED', 'UNGROUPED'].includes(state.activeFolder)) {
            $btns.append(`
                <button id="st-ao-rx-batch-on" class="st-ao-btn st-ao-btn-sm" type="button">
                    <i class="fa-solid fa-toggle-on"></i><span>启用本类</span>
                </button>
                <button id="st-ao-rx-batch-off" class="st-ao-btn st-ao-btn-sm" type="button">
                    <i class="fa-solid fa-toggle-off"></i><span>禁用本类</span>
                </button>
            `);
        }
        $btns.append(`
            <button id="st-ao-rx-import" class="st-ao-btn st-ao-btn-sm" type="button">
                <i class="fa-solid fa-file-import"></i><span>导入正则</span>
            </button>
            <button id="st-ao-rx-export" class="st-ao-btn st-ao-btn-sm" type="button">
                <i class="fa-solid fa-file-export"></i><span>导出当前</span>
            </button>
        `);
    } else if (state.activeTab === 'scripts') {
        $btns.append(`
            <button id="st-ao-sc-new" class="st-ao-btn st-ao-btn-sm st-ao-btn-primary" type="button">
                <i class="fa-solid fa-plus"></i><span>新建脚本</span>
            </button>
            <button id="st-ao-sc-import" class="st-ao-btn st-ao-btn-sm" type="button">
                <i class="fa-solid fa-file-import"></i><span>导入脚本</span>
            </button>
        `);
    } else if (state.activeTab === 'bundles') {
        $btns.append(`
            <button id="st-ao-bd-new" class="st-ao-btn st-ao-btn-sm st-ao-btn-primary" type="button">
                <i class="fa-solid fa-plus"></i><span>新建场景套装</span>
            </button>
        `);
    }

    $bar.append($btns);

    $('#st-ao-search').on('input', function () {
        state.searchQuery = $(this).val();
        renderBulkBar();
        renderContentOnly();
    });

    $('#st-ao-toggle-select').on('click', () => {
        state.selectMode = !state.selectMode;
        if (!state.selectMode) state.selectedKeys.clear();
        renderModal();
    });

    $('#st-ao-rx-batch-on').on('click', () => batchToggleRegexFolder(state.activeFolder, true));
    $('#st-ao-rx-batch-off').on('click', () => batchToggleRegexFolder(state.activeFolder, false));
    $('#st-ao-rx-import').on('click', importRegexJsonToGlobal);
    $('#st-ao-rx-export').on('click', () => {
        const list = filterItems(fetchRegexItems()).map((x) => x.raw);
        if (!list.length) return notify('warning', '当前列表没有可导出的正则');
        downloadJson(`regex-bundle-${new Date().toISOString().slice(0, 10)}.json`, list);
        notify('success', `已导出 ${list.length} 条正则`);
    });

    $('#st-ao-sc-new').on('click', () => openScriptEditorModal());
    $('#st-ao-sc-import').on('click', () => {
        pickJsonFile((parsed, filename) => {
            const s = getSettings();
            const entries = Array.isArray(parsed) ? parsed : [parsed];
            let added = 0;
            for (const item of entries) {
                if (!item || typeof item !== 'object') continue;
                s.scriptVault.push({
                    id: uid('sc'),
                    title: item.title || item.name || item.label || filename.replace(/\.json$/i, ''),
                    scriptType: item.scriptType || 'STscript',
                    code: item.code || item.message || JSON.stringify(item, null, 2),
                });
                added++;
            }
            saveSettings();
            notify('success', `已导入 ${added} 条脚本到仓库`);
            renderModal();
        });
    });

    $('#st-ao-bd-new').on('click', () => openBundleEditorModal());
}

function renderBulkBar() {
    const $wrap = $('#st-ao-bulk-bar-wrap').empty();
    if (!state.selectMode || state.activeTab === 'bundles') return;

    const allItems = getCurrentTabItems();
    const filtered = filterItems(allItems);
    const selectedItems = allItems.filter((x) => state.selectedKeys.has(x.key));
    const count = selectedItems.length;

    const $bar = $(`
        <div class="st-ao-bulk-bar">
            <div class="st-ao-bulk-info">
                <i class="fa-solid fa-check-double"></i>
                <span>已选择 <b>${count}</b> 项</span>
            </div>
            <div class="st-ao-toolbar-btns">
                <button id="st-ao-bulk-select-all" class="st-ao-btn st-ao-btn-sm" type="button">全选当前 (${filtered.length})</button>
                <button id="st-ao-bulk-clear" class="st-ao-btn st-ao-btn-sm" type="button" ${count === 0 ? 'disabled' : ''}>取消全选</button>
                <button id="st-ao-bulk-move" class="st-ao-btn st-ao-btn-sm" type="button" ${count === 0 ? 'disabled' : ''}>
                    <i class="fa-regular fa-folder-open"></i><span>批量归类</span>
                </button>
                <button id="st-ao-bulk-delete" class="st-ao-btn st-ao-btn-sm st-ao-btn-danger" type="button" ${count === 0 ? 'disabled' : ''}>
                    <i class="fa-solid fa-trash-can"></i><span>批量删除 (${count})</span>
                </button>
            </div>
        </div>
    `);

    $bar.find('#st-ao-bulk-select-all').on('click', () => {
        for (const it of filtered) state.selectedKeys.add(it.key);
        renderBulkBar();
        renderContentOnly();
    });

    $bar.find('#st-ao-bulk-clear').on('click', () => {
        state.selectedKeys.clear();
        renderBulkBar();
        renderContentOnly();
    });

    $bar.find('#st-ao-bulk-move').on('click', () => {
        if (selectedItems.length > 0) openBatchMoveFolderModal(state.activeTab, selectedItems);
    });

    $bar.find('#st-ao-bulk-delete').on('click', () => {
        if (selectedItems.length > 0) confirmAndDeleteItems(state.activeTab, selectedItems);
    });

    $wrap.append($bar);
}

function renderContentOnly() {
    const $content = $('#st-ao-content').empty();

    if (state.activeTab === 'bundles') {
        renderBundlesContent($content);
        return;
    }

    const s = getSettings();
    const tab = state.activeTab;
    const allItems = getCurrentTabItems();
    const filtered = filterItems(allItems);

    if (filtered.length === 0) {
        $content.html(`
            <div class="st-ao-empty">
                <i class="fa-regular fa-folder-open"></i>
                <div>当前分类或搜索条件下没有找到资源</div>
            </div>
        `);
        return;
    }

    const folderMap = Object.fromEntries((s.folders[tab] || []).map((f) => [f.id, f.name]));
    const $grid = $('<div class="st-ao-grid"></div>');

    for (const item of filtered) {
        const meta = getItemMeta(tab, item.key);
        const folderName = meta.folderId ? (folderMap[meta.folderId] || '已删除分类') : '未分类';
        const isSelected = state.selectedKeys.has(item.key);

        const statusBadge = item.active
            ? '<span class="st-ao-pill status-on">已启用</span>'
            : '<span class="st-ao-pill status-off">未启用</span>';

        const scopeBadge = item.scope ? `<span class="st-ao-pill">${escapeHtml(item.scope)}</span>` : '';
        const typeBadge = item.scriptType ? `<span class="st-ao-pill">${escapeHtml(item.scriptType)}</span>` : '';
        const tagsHtml = (meta.tags || []).map((t) => `<span class="st-ao-pill">#${escapeHtml(t)}</span>`).join('');

        let previewHtml = '';
        if (tab === 'regex' && item.findRegex) {
            previewHtml = `<div class="st-ao-card-code" title="${escapeHtml(item.findRegex)}">/${escapeHtml(item.findRegex)}/</div>`;
        } else if (tab === 'scripts' && item.code) {
            previewHtml = `<div class="st-ao-card-code" title="${escapeHtml(item.code)}">${escapeHtml(item.code)}</div>`;
        }

        const checkboxHtml = state.selectMode
            ? `<input type="checkbox" class="st-ao-card-checkbox" ${isSelected ? 'checked' : ''} />`
            : '';

        const $card = $(`
            <div class="st-ao-card ${item.active ? 'is-active' : ''} ${state.selectMode ? 'is-selectable' : ''} ${isSelected ? 'is-selected' : ''}">
                <div class="st-ao-card-head">
                    <div class="st-ao-card-title-wrap">
                        ${checkboxHtml}
                        <div class="st-ao-card-title">${escapeHtml(item.title)}</div>
                    </div>
                    <button class="st-ao-star-btn ${meta.starred ? 'starred' : ''}" type="button" title="星标置顶">
                        <i class="fa-${meta.starred ? 'solid' : 'regular'} fa-star"></i>
                    </button>
                </div>
                <div class="st-ao-card-meta">
                    ${statusBadge}
                    <span class="st-ao-pill"><i class="fa-regular fa-folder fa-xs"></i>${escapeHtml(folderName)}</span>
                    ${scopeBadge}
                    ${typeBadge}
                    ${tagsHtml}
                </div>
                ${meta.note ? `<div class="st-ao-card-note">${escapeHtml(meta.note)}</div>` : ''}
                ${previewHtml}
                <div class="st-ao-card-actions">
                    <div class="st-ao-card-actions-left" data-primary-actions></div>
                    <div class="st-ao-card-actions-right">
                        <button class="st-ao-icon-btn st-ao-edit-meta" type="button" title="分类 / 标签 / 备注">
                            <i class="fa-solid fa-pen-to-square"></i>
                        </button>
                        ${item.deletable !== false ? `
                        <button class="st-ao-icon-btn danger st-ao-del-single" type="button" title="删除此资源">
                            <i class="fa-solid fa-trash-can"></i>
                        </button>` : ''}
                    </div>
                </div>
            </div>
        `);

        if (state.selectMode) {
            $card.on('click', (e) => {
                if ($(e.target).closest('button').length) return;
                if (state.selectedKeys.has(item.key)) {
                    state.selectedKeys.delete(item.key);
                } else {
                    state.selectedKeys.add(item.key);
                }
                renderBulkBar();
                renderContentOnly();
            });
        }

        $card.find('.st-ao-star-btn').on('click', (e) => {
            e.stopPropagation();
            setItemMeta(tab, item.key, { starred: !meta.starred });
            renderModal();
        });

        $card.find('.st-ao-edit-meta').on('click', (e) => {
            e.stopPropagation();
            openMetaEditorModal(tab, item);
        });

        $card.find('.st-ao-del-single').on('click', (e) => {
            e.stopPropagation();
            confirmAndDeleteItems(tab, [item]);
        });

        const $pa = $card.find('[data-primary-actions]');
        if (tab === 'worldinfo') {
            $pa.append(`<button class="st-ao-btn st-ao-btn-sm st-ao-act-toggle" type="button">${item.active ? '禁用' : '启用'}</button>`);
            $pa.append(`<button class="st-ao-btn st-ao-btn-sm st-ao-act-export" type="button"><i class="fa-solid fa-download"></i><span>导出</span></button>`);
            $pa.find('.st-ao-act-toggle').on('click', (e) => {
                e.stopPropagation();
                toggleWorldInfoActive(item.title);
                renderModal();
            });
            $pa.find('.st-ao-act-export').on('click', (e) => {
                e.stopPropagation();
                exportWorldInfoJson(item.title);
            });
        } else if (tab === 'presets') {
            $pa.append(`<button class="st-ao-btn st-ao-btn-sm ${item.active ? 'st-ao-btn-active' : ''} st-ao-act-apply" type="button"><i class="fa-solid fa-check"></i><span>${item.active ? '当前使用中' : '应用预设'}</span></button>`);
            $pa.find('.st-ao-act-apply').on('click', (e) => {
                e.stopPropagation();
                applyPresetByName(item.title);
                renderModal();
            });
        } else if (tab === 'regex') {
            $pa.append(`<button class="st-ao-btn st-ao-btn-sm st-ao-act-rx-toggle" type="button">${item.active ? '禁用' : '启用'}</button>`);
            $pa.append(`<button class="st-ao-btn st-ao-btn-sm st-ao-act-rx-export" type="button"><i class="fa-solid fa-download"></i><span>导出</span></button>`);
            $pa.find('.st-ao-act-rx-toggle').on('click', (e) => {
                e.stopPropagation();
                toggleRegexItem(item);
                renderModal();
            });
            $pa.find('.st-ao-act-rx-export').on('click', (e) => {
                e.stopPropagation();
                downloadJson(`${item.title}.json`, item.raw);
            });
        } else if (tab === 'scripts') {
            $pa.append(`<button class="st-ao-btn st-ao-btn-sm st-ao-act-copy" type="button"><i class="fa-regular fa-copy"></i><span>复制</span></button>`);
            if (item.isVault) {
                $pa.append(`<button class="st-ao-btn st-ao-btn-sm st-ao-act-run" type="button"><i class="fa-solid fa-play"></i><span>执行</span></button>`);
                $pa.append(`<button class="st-ao-icon-btn st-ao-act-edit-sc" type="button" title="编辑脚本内容"><i class="fa-solid fa-code"></i></button>`);
            }
            $pa.find('.st-ao-act-copy').on('click', (e) => {
                e.stopPropagation();
                copyText(item.code);
            });
            $pa.find('.st-ao-act-run').on('click', (e) => {
                e.stopPropagation();
                runStScript(item.code);
            });
            $pa.find('.st-ao-act-edit-sc').on('click', (e) => {
                e.stopPropagation();
                const entry = s.scriptVault.find((x) => x.id === item.id);
                if (entry) openScriptEditorModal(entry);
            });
        }

        $grid.append($card);
    }

    $content.append($grid);
}

function renderBundlesContent($content) {
    const s = getSettings();
    const q = state.searchQuery.trim().toLowerCase();
    const list = s.bundles.filter((b) => !q || (b.name + ' ' + (b.note || '')).toLowerCase().includes(q));

    if (list.length === 0) {
        $content.html(`
            <div class="st-ao-empty">
                <i class="fa-solid fa-layer-group"></i>
                <div>还没有创建场景套装，点击右上角「新建场景套装」开始组合吧！</div>
            </div>
        `);
        return;
    }

    const rxFolderMap = Object.fromEntries((s.folders.regex || []).map((f) => [f.id, f.name]));
    const $grid = $('<div class="st-ao-grid"></div>');

    for (const b of list) {
        const wiText = b.worldInfos?.length ? b.worldInfos.join(', ') : '不更改';
        const prText = b.presetName || '不更改';
        const rxText = b.regexFolderId ? (rxFolderMap[b.regexFolderId] || '未知分类') : '不更改';

        const $card = $(`
            <div class="st-ao-card">
                <div class="st-ao-card-head">
                    <div class="st-ao-card-title">${escapeHtml(b.name)}</div>
                    <button class="st-ao-icon-btn danger st-ao-del-bd" type="button" title="删除套装">
                        <i class="fa-solid fa-trash-can"></i>
                    </button>
                </div>
                <div class="st-ao-card-meta">
                    <span class="st-ao-pill">预设: ${escapeHtml(prText)}</span>
                    <span class="st-ao-pill">正则分类: ${escapeHtml(rxText)}</span>
                </div>
                <div class="st-ao-card-note">世界书: ${escapeHtml(wiText)}${b.note ? `\n备注: ${escapeHtml(b.note)}` : ''}</div>
                <div class="st-ao-card-actions">
                    <div class="st-ao-card-actions-left">
                        <button class="st-ao-btn st-ao-btn-sm st-ao-btn-primary st-ao-apply-bd" type="button">
                            <i class="fa-solid fa-bolt"></i><span>一键切换方案</span>
                        </button>
                    </div>
                    <div class="st-ao-card-actions-right">
                        <button class="st-ao-icon-btn st-ao-edit-bd" type="button" title="编辑套装">
                            <i class="fa-solid fa-pen-to-square"></i>
                        </button>
                    </div>
                </div>
            </div>
        `);

        $card.find('.st-ao-apply-bd').on('click', () => applyBundle(b));
        $card.find('.st-ao-edit-bd').on('click', () => openBundleEditorModal(b));
        $card.find('.st-ao-del-bd').on('click', () => {
            if (!confirm(`确定删除场景套装「${b.name}」？`)) return;
            s.bundles = s.bundles.filter((x) => x.id !== b.id);
            saveSettings();
            renderModal();
        });
        $grid.append($card);
    }

    $content.append($grid);
}

function renderModal() {
    if (!state.modalOpen) return;
    const allItems = getCurrentTabItems();
    renderTabs();
    renderSidebar(allItems);
    renderToolbar();
    renderBulkBar();
    renderContentOnly();
}

function openOrganizer() {
    ensureModalDom();
    state.modalOpen = true;
    $('#st-ao-overlay').removeClass('st-ao-hidden');
    renderModal();
}

function closeOrganizer() {
    state.modalOpen = false;
    state.selectMode = false;
    state.selectedKeys.clear();
    $('#st-ao-overlay').addClass('st-ao-hidden');
}

/* ============================================================================
 * 二级编辑弹窗（分类/标签/备注、脚本编辑器、场景套装编辑器）
 * ========================================================================== */

function openMetaEditorModal(tab, item) {
    const s = getSettings();
    const meta = getItemMeta(tab, item.key);
    const folders = s.folders[tab] || [];

    const optionsHtml = [
        '<option value="">（未分类）</option>',
        ...folders.map((f) => `<option value="${escapeHtml(f.id)}" ${meta.folderId === f.id ? 'selected' : ''}>${escapeHtml(f.name)}</option>`),
    ].join('');

    const $sub = $(`
        <div class="st-ao-submodal-overlay">
            <div class="st-ao-submodal">
                <h4>整理资源：${escapeHtml(item.title)}</h4>
                <div class="st-ao-form-group">
                    <label>所属分类文件夹</label>
                    <select id="st-ao-m-folder" class="st-ao-select">${optionsHtml}</select>
                </div>
                <div class="st-ao-form-group">
                    <label>标签（多个标签用逗号分隔）</label>
                    <input id="st-ao-m-tags" class="st-ao-input" type="text" value="${escapeHtml((meta.tags || []).join(', '))}" placeholder="例如：西幻, 高质量, 破甲" />
                </div>
                <div class="st-ao-form-group">
                    <label>备注说明</label>
                    <textarea id="st-ao-m-note" class="st-ao-textarea" placeholder="记录适用模型、搭配建议或注意事项...">${escapeHtml(meta.note || '')}</textarea>
                </div>
                <div class="st-ao-submodal-footer">
                    <button id="st-ao-m-cancel" class="st-ao-btn" type="button">取消</button>
                    <button id="st-ao-m-save" class="st-ao-btn st-ao-btn-primary" type="button">保存</button>
                </div>
            </div>
        </div>
    `);

    $('body').append($sub);
    $sub.find('#st-ao-m-cancel').on('click', () => $sub.remove());
    $sub.find('#st-ao-m-save').on('click', () => {
        const folderId = $sub.find('#st-ao-m-folder').val() || '';
        const tags = $sub.find('#st-ao-m-tags').val()
            .split(/[,，]/)
            .map((t) => t.trim())
            .filter(Boolean);
        const note = $sub.find('#st-ao-m-note').val().trim();
        setItemMeta(tab, item.key, { folderId, tags: Array.from(new Set(tags)), note });
        $sub.remove();
        renderModal();
    });
}

function openScriptEditorModal(existing = null) {
    const s = getSettings();
    const isEdit = Boolean(existing);

    const $sub = $(`
        <div class="st-ao-submodal-overlay">
            <div class="st-ao-submodal">
                <h4>${isEdit ? '编辑脚本' : '新建 / 存放脚本'}</h4>
                <div class="st-ao-form-group">
                    <label>脚本名称</label>
                    <input id="st-ao-sc-title" class="st-ao-input" type="text" value="${escapeHtml(existing?.title || '')}" placeholder="例如：自动总结记忆 / 清空状态栏" />
                </div>
                <div class="st-ao-form-group">
                    <label>脚本类型</label>
                    <select id="st-ao-sc-type" class="st-ao-select">
                        <option value="STscript" ${existing?.scriptType === 'STscript' ? 'selected' : ''}>STscript 指令</option>
                        <option value="酒馆助手/JS" ${existing?.scriptType === '酒馆助手/JS' ? 'selected' : ''}>酒馆助手 / JS 代码</option>
                        <option value="Prompt模板" ${existing?.scriptType === 'Prompt模板' ? 'selected' : ''}>常用文本 / Prompt 模板</option>
                    </select>
                </div>
                <div class="st-ao-form-group">
                    <label>脚本内容</label>
                    <textarea id="st-ao-sc-code" class="st-ao-textarea" style="min-height:150px;font-family:monospace;" placeholder="/echo 你好世界"></textarea>
                </div>
                <div class="st-ao-submodal-footer">
                    ${isEdit ? '<button id="st-ao-sc-del" class="st-ao-btn st-ao-btn-danger" type="button" style="margin-right:auto;">删除</button>' : ''}
                    <button id="st-ao-sc-cancel" class="st-ao-btn" type="button">取消</button>
                    <button id="st-ao-sc-save" class="st-ao-btn st-ao-btn-primary" type="button">保存</button>
                </div>
            </div>
        </div>
    `);

    $sub.find('#st-ao-sc-code').val(existing?.code || '');
    $('body').append($sub);

    $sub.find('#st-ao-sc-cancel').on('click', () => $sub.remove());
    $sub.find('#st-ao-sc-del').on('click', () => {
        if (!confirm('确定从脚本仓库删除此脚本？')) return;
        s.scriptVault = s.scriptVault.filter((x) => x.id !== existing.id);
        saveSettings();
        $sub.remove();
        renderModal();
    });
    $sub.find('#st-ao-sc-save').on('click', () => {
        const title = $sub.find('#st-ao-sc-title').val().trim();
        const scriptType = $sub.find('#st-ao-sc-type').val();
        const code = $sub.find('#st-ao-sc-code').val();
        if (!title) return notify('warning', '请填写脚本名称');

        if (isEdit) {
            existing.title = title;
            existing.scriptType = scriptType;
            existing.code = code;
        } else {
            s.scriptVault.push({ id: uid('sc'), title, scriptType, code });
        }
        saveSettings();
        $sub.remove();
        renderModal();
    });
}

function openBundleEditorModal(existing = null) {
    const s = getSettings();
    const presets = fetchPresetItems();
    const worldInfos = fetchWorldInfoItems();
    const rxFolders = s.folders.regex || [];
    const selectedWi = new Set(existing?.worldInfos || []);

    const presetOpts = [
        '<option value="">（不更改当前预设）</option>',
        ...presets.map((p) => `<option value="${escapeHtml(p.title)}" ${existing?.presetName === p.title ? 'selected' : ''}>${escapeHtml(p.title)}</option>`),
    ].join('');

    const rxOpts = [
        '<option value="">（不更改当前正则）</option>',
        ...rxFolders.map((f) => `<option value="${escapeHtml(f.id)}" ${existing?.regexFolderId === f.id ? 'selected' : ''}>${escapeHtml(f.name)}</option>`),
    ].join('');

    const wiCheckboxes = worldInfos.length
        ? worldInfos.map((w) => `
            <label class="checkbox_label" style="display:flex;align-items:center;gap:6px;font-size:0.86em;">
                <input type="checkbox" class="st-ao-bd-wi" value="${escapeHtml(w.title)}" ${selectedWi.has(w.title) ? 'checked' : ''} />
                <span>${escapeHtml(w.title)}</span>
            </label>
        `).join('')
        : '<small style="opacity:0.6">未检测到世界书</small>';

    const $sub = $(`
        <div class="st-ao-submodal-overlay">
            <div class="st-ao-submodal">
                <h4>${existing ? '编辑场景套装' : '新建场景套装'}</h4>
                <div class="st-ao-form-group">
                    <label>套装名称</label>
                    <input id="st-ao-bd-name" class="st-ao-input" type="text" value="${escapeHtml(existing?.name || '')}" placeholder="例如：西幻长对话模式" />
                </div>
                <div class="st-ao-form-group">
                    <label>绑定预设</label>
                    <select id="st-ao-bd-preset" class="st-ao-select">${presetOpts}</select>
                </div>
                <div class="st-ao-form-group">
                    <label>绑定正则分类（应用时仅启用该分类正则）</label>
                    <select id="st-ao-bd-rx" class="st-ao-select">${rxOpts}</select>
                </div>
                <div class="st-ao-form-group">
                    <label>绑定全局世界书（留空则不更改）</label>
                    <div style="max-height:130px;overflow-y:auto;border:1px solid color-mix(in srgb, currentColor 15%, transparent);border-radius:7px;padding:8px;display:flex;flex-direction:column;gap:4px;">
                        ${wiCheckboxes}
                    </div>
                </div>
                <div class="st-ao-form-group">
                    <label>备注</label>
                    <input id="st-ao-bd-note" class="st-ao-input" type="text" value="${escapeHtml(existing?.note || '')}" placeholder="适用模型或说明" />
                </div>
                <div class="st-ao-submodal-footer">
                    <button id="st-ao-bd-cancel" class="st-ao-btn" type="button">取消</button>
                    <button id="st-ao-bd-save" class="st-ao-btn st-ao-btn-primary" type="button">保存</button>
                </div>
            </div>
        </div>
    `);

    $('body').append($sub);
    $sub.find('#st-ao-bd-cancel').on('click', () => $sub.remove());
    $sub.find('#st-ao-bd-save').on('click', () => {
        const name = $sub.find('#st-ao-bd-name').val().trim();
        if (!name) return notify('warning', '请填写套装名称');
        const presetName = $sub.find('#st-ao-bd-preset').val() || '';
        const regexFolderId = $sub.find('#st-ao-bd-rx').val() || '';
        const worldInfosPicked = $sub.find('.st-ao-bd-wi:checked').map((_, el) => $(el).val()).get();
        const note = $sub.find('#st-ao-bd-note').val().trim();

        if (existing) {
            existing.name = name;
            existing.presetName = presetName;
            existing.regexFolderId = regexFolderId;
            existing.worldInfos = worldInfosPicked;
            existing.note = note;
        } else {
            s.bundles.push({
                id: uid('bd'),
                name,
                presetName,
                regexFolderId,
                worldInfos: worldInfosPicked,
                note,
            });
        }
        saveSettings();
        $sub.remove();
        renderModal();
    });
}

/* ============================================================================
 * 入口注入：设置面板、魔法棒菜单（与原生扩展风格一致）、Slash 命令
 * ========================================================================== */

function syncTopbarButton() {
    const s = getSettings();
    $('#st-ao-wand-btn').remove();
    if (!s.showTopbarBtn) return;

    const $wandMenu = $('#extensionsMenu');
    if ($wandMenu.length) {
        const $item = $(`
            <div id="st-ao-wand-btn" class="list-group-item flex-container flexGap5 interactable" tabindex="0">
                <i class="fa-solid fa-boxes-stacked fa-fw extensionsMenuExtensionButton"></i>
                <span>${APP_NAME}</span>
            </div>
        `);
        $item.on('click', () => {
            openOrganizer();
        });
        $wandMenu.append($item);
    } else if ($('#top-settings-holder').length) {
        const $btn = $(`
            <div id="st-ao-wand-btn" class="drawer-icon fa-solid fa-boxes-stacked fa-fw" title="${APP_NAME}"></div>
        `);
        $btn.on('click', openOrganizer);
        $('#top-settings-holder').append($btn);
    }
}

function registerSlashCommand() {
    const ctx = getContextSafe();
    try {
        if (ctx.SlashCommandParser && ctx.SlashCommand) {
            ctx.SlashCommandParser.addCommandObject(ctx.SlashCommand.fromProps({
                name: 'organizer',
                callback: () => {
                    openOrganizer();
                    return '';
                },
                helpString: `打开 ${APP_NAME} 面板（整理世界书、预设、正则与脚本）`,
            }));
        }
    } catch (err) {
        console.warn('[ST Asset Organizer] 注册 /organizer 命令失败:', err);
    }
}

async function initExtension() {
    const s = getSettings();

    try {
        const settingsUrl = new URL('./settings.html', import.meta.url);
        const res = await fetch(settingsUrl);
        if (res.ok) {
            const html = await res.text();
            $('#extensions_settings2, #extensions_settings').first().append(html);
        }
    } catch (err) {
        console.warn('[ST Asset Organizer] 加载 settings.html 失败:', err);
    }

    $('#st-ao-open-btn').on('click', openOrganizer);
    $('#st-ao-show-topbar-btn')
        .prop('checked', s.showTopbarBtn)
        .on('change', function () {
            s.showTopbarBtn = $(this).is(':checked');
            saveSettings();
            syncTopbarButton();
        });

    syncTopbarButton();
    registerSlashCommand();
    console.log(`[${APP_NAME}] ${APP_VERSION} 已加载`);
}

jQuery(async () => {
    await initExtension();
});
