/**
 * ST Asset Organizer v2.0.0 - SillyTavern 原生数据适配器、调试引擎与安全回滚
 */

import {
    deepClone,
    deleteItemMeta,
    estimateTokens,
    getAuthHeaders,
    getContextSafe,
    getItemMeta,
    getSettings,
    notify,
    pushRecycleBin,
    pushSnapshot,
    saveSettings,
    uid,
} from './state.js';

/* ============================================================================
 * 世界书 (World Info) 读写与条目级操作
 * ========================================================================== */

export function fetchWorldInfoItems() {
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

export function toggleWorldInfoActive(name) {
    const $select = $('#world_info');
    if (!$select.length) {
        notify('warning', '未找到世界书选择器，请确认酒馆界面已加载');
        return;
    }
    let toggled = false;
    $select.find('option').each(function () {
        if ($(this).text().trim() === name) {
            $(this).prop('selected', !$(this).prop('selected'));
            toggled = true;
        }
    });
    if (toggled) {
        $select.trigger('change');
        notify('success', `已切换世界书「${name}」状态`);
    }
}

export async function getWorldBookData(name) {
    const res = await fetch('/api/worldinfo/get', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ name }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!data.entries || typeof data.entries !== 'object') {
        data.entries = {};
    }
    return data;
}

export async function saveWorldBookData(name, data, snapshotLabel = '') {
    if (snapshotLabel) {
        try {
            const prev = await getWorldBookData(name);
            pushSnapshot('worldinfo_book', snapshotLabel, { name, data: prev });
        } catch { /* ignore if new */ }
    }
    const res = await fetch('/api/worldinfo/edit', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ name, data }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return true;
}

export async function deleteWorldInfoItems(items) {
    let success = 0;
    let failed = 0;
    const headers = getAuthHeaders();

    for (const item of items) {
        try {
            // 安全兜底：删除前自动备份进回收站
            try {
                const raw = await getWorldBookData(item.title);
                pushRecycleBin('worldinfo', item.title, { name: item.title, data: raw });
            } catch { /* ignore */ }

            const res = await fetch('/api/worldinfo/delete', {
                method: 'POST',
                headers,
                body: JSON.stringify({ name: item.title }),
            });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);

            $('#world_info option, #world_editor_select option').each(function () {
                if ($(this).text().trim() === item.title) $(this).remove();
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

export function getSortedWorldEntries(bookData) {
    if (!bookData?.entries) return [];
    return Object.entries(bookData.entries)
        .map(([entryKey, entry]) => ({
            entryKey,
            uid: entry.uid ?? entryKey,
            comment: entry.comment || '',
            keyList: Array.isArray(entry.key) ? entry.key : [],
            content: entry.content || '',
            enabled: !entry.disable,
            constant: Boolean(entry.constant),
            position: entry.position ?? 0,
            depth: entry.depth ?? 4,
            order: entry.order ?? 100,
            color: entry.extensions?.st_ao_color || '',
            tokens: estimateTokens(entry.content || ''),
            raw: entry,
        }))
        .sort((a, b) => (a.order - b.order) || String(a.entryKey).localeCompare(String(b.entryKey)));
}

export async function copyWorldEntriesToBook(sourceBookData, entryKeys, targetBookName) {
    const targetData = await getWorldBookData(targetBookName);
    pushSnapshot('worldinfo_book', `跨书复制到「${targetBookName}」前备份`, { name: targetBookName, data: targetData });

    const existingIds = Object.keys(targetData.entries).map((k) => Number(k)).filter((n) => !Number.isNaN(n));
    let nextUid = existingIds.length ? Math.max(...existingIds) + 1 : 0;
    let copied = 0;

    for (const ek of entryKeys) {
        const src = sourceBookData?.entries?.[ek];
        if (!src) continue;
        const cloned = deepClone(src);
        cloned.uid = nextUid;
        targetData.entries[String(nextUid)] = cloned;
        nextUid++;
        copied++;
    }

    await saveWorldBookData(targetBookName, targetData);
    return copied;
}

export async function moveWorldEntryEdge(bookName, bookData, entryKey, edge) {
    const entries = getSortedWorldEntries(bookData);
    if (!entries.length || !bookData.entries[entryKey]) return;
    const orders = entries.map((e) => Number(e.order) || 0);
    const minOrder = Math.min(...orders);
    const maxOrder = Math.max(...orders);

    bookData.entries[entryKey].order = edge === 'top' ? minOrder - 10 : maxOrder + 10;
    await saveWorldBookData(bookName, bookData, `世界书「${bookName}」排序调整`);
}

export async function reorderWorldEntryDrag(bookName, bookData, fromKey, toKey) {
    if (!fromKey || !toKey || fromKey === toKey) return;
    const entries = getSortedWorldEntries(bookData);
    const fromIdx = entries.findIndex((e) => e.entryKey === fromKey);
    const toIdx = entries.findIndex((e) => e.entryKey === toKey);
    if (fromIdx < 0 || toIdx < 0) return;

    const [moved] = entries.splice(fromIdx, 1);
    entries.splice(toIdx, 0, moved);
    entries.forEach((e, idx) => {
        bookData.entries[e.entryKey].order = (idx + 1) * 10;
    });
    await saveWorldBookData(bookName, bookData, `世界书「${bookName}」拖拽排序`);
}

/* ============================================================================
 * 预设 (Presets) 读写、提示词管理、开关方案与 Diff 对比
 * ========================================================================== */

export function getActivePresetManager() {
    const ctx = getContextSafe();
    if (typeof ctx.getPresetManager === 'function') {
        try { return ctx.getPresetManager(); } catch { return null; }
    }
    return null;
}

export function fetchPresetItems() {
    const pm = getActivePresetManager();
    const items = [];
    const seen = new Set();

    try {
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
                    source: pm.apiId || 'openai',
                    apiId: pm.apiId || 'openai',
                    deletable: true,
                });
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
                    source: apiId,
                    apiId,
                    deletable: true,
                });
            });
        }
    }

    return items;
}

export function applyPresetByName(name) {
    const pm = getActivePresetManager();
    try {
        if (pm && typeof pm.selectPreset === 'function') {
            pm.selectPreset(name);
            notify('success', `已切换预设「${name}」`);
            return true;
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

export async function getPresetData(name, apiId = '') {
    const pm = getActivePresetManager();
    const resolvedApiId = apiId || pm?.apiId || 'openai';

    if (pm && typeof pm.getPresetSettings === 'function') {
        try {
            const data = pm.getPresetSettings(name);
            if (data && typeof data === 'object') return deepClone(data);
        } catch { /* fallback to API */ }
    }

    const res = await fetch('/api/presets/get', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ name, apiId: resolvedApiId }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
}

export async function savePresetData(name, presetObj, apiId = '', snapshotLabel = '') {
    const pm = getActivePresetManager();
    const resolvedApiId = apiId || pm?.apiId || 'openai';

    if (snapshotLabel) {
        try {
            const prev = await getPresetData(name, resolvedApiId);
            pushSnapshot('preset', snapshotLabel, { name, apiId: resolvedApiId, data: prev });
        } catch { /* ignore */ }
    }

    const res = await fetch('/api/presets/save', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ name, apiId: resolvedApiId, preset: presetObj }),
    });
    if (!res.ok) {
        if (pm && typeof pm.savePreset === 'function') {
            await pm.savePreset(name, presetObj);
            return true;
        }
        throw new Error(`HTTP ${res.status}`);
    }
    return true;
}

export async function deletePresetItems(items) {
    const pm = getActivePresetManager();
    const headers = getAuthHeaders();
    let success = 0;
    let failed = 0;

    for (const item of items) {
        const apiId = item.apiId || pm?.apiId || 'openai';

        // 安全兜底：删除前移入回收站
        try {
            const raw = await getPresetData(item.title, apiId);
            pushRecycleBin('preset', item.title, { name: item.title, apiId, data: raw });
        } catch { /* ignore */ }

        let ok = false;
        try {
            const res = await fetch('/api/presets/delete', {
                method: 'POST',
                headers,
                body: JSON.stringify({ name: item.title, apiId }),
            });
            if (res.ok) ok = true;
        } catch { /* fallback */ }

        if (!ok && pm && typeof pm.deletePreset === 'function') {
            try {
                await pm.deletePreset(item.title);
                ok = true;
            } catch { /* ignore */ }
        }

        if (ok) {
            const selectTargets = ['#settings_preset_openai', '#settings_perset_text', '#settings_preset_novel'];
            for (const sel of selectTargets) {
                $(`${sel} option`).each(function () {
                    if ($(this).text().trim() === item.title) $(this).remove();
                });
            }
            deleteItemMeta('presets', item.key);
            success++;
        } else {
            failed++;
        }
    }

    if (success > 0) saveSettings();
    return { success, failed };
}

export function extractPresetPrompts(presetData) {
    if (!presetData || !Array.isArray(presetData.prompts)) return [];
    const orderMap = new Map();
    if (Array.isArray(presetData.prompt_order)) {
        // 兼容 character_id: 100001 全局顺序或首项
        const targetBlock = presetData.prompt_order.find((x) => x.character_id === 100001) || presetData.prompt_order[0];
        if (targetBlock && Array.isArray(targetBlock.order)) {
            targetBlock.order.forEach((o, idx) => {
                orderMap.set(o.identifier, { idx, enabled: o.enabled });
            });
        }
    }

    return presetData.prompts
        .map((p, idx) => {
            const ord = orderMap.get(p.identifier);
            const enabled = ord !== undefined ? Boolean(ord.enabled) : (p.enabled !== false);
            return {
                identifier: p.identifier || `prompt_${idx}`,
                name: p.name || p.identifier || `提示词 #${idx + 1}`,
                role: p.role || 'system',
                content: p.content || '',
                enabled,
                orderIndex: ord ? ord.idx : idx + 1000,
                injection_depth: p.injection_depth ?? 4,
                injection_position: p.injection_position ?? 0,
                tokens: estimateTokens(p.content || ''),
                raw: p,
            };
        })
        .sort((a, b) => a.orderIndex - b.orderIndex);
}

export function setPresetPromptEnabled(presetData, identifier, enabled) {
    if (!presetData) return;
    const p = (presetData.prompts || []).find((x) => x.identifier === identifier);
    if (p) p.enabled = enabled;
    if (Array.isArray(presetData.prompt_order)) {
        for (const block of presetData.prompt_order) {
            if (!Array.isArray(block.order)) continue;
            const entry = block.order.find((o) => o.identifier === identifier);
            if (entry) entry.enabled = enabled;
        }
    }
}

export async function copyPresetPromptsToTarget(sourcePresetData, identifiers, targetPresetName) {
    const targetData = await getPresetData(targetPresetName);
    if (!Array.isArray(targetData.prompts)) targetData.prompts = [];
    pushSnapshot('preset', `跨预设复制到「${targetPresetName}」前备份`, { name: targetPresetName, data: targetData });

    let copied = 0;
    for (const id of identifiers) {
        const src = (sourcePresetData.prompts || []).find((p) => p.identifier === id);
        if (!src) continue;
        const cloned = deepClone(src);
        const exists = targetData.prompts.some((p) => p.identifier === cloned.identifier);
        if (exists) {
            cloned.identifier = `${cloned.identifier}_${uid('cp')}`;
            cloned.name = `${cloned.name || '提示词'} (复制)`;
        }
        targetData.prompts.push(cloned);
        if (Array.isArray(targetData.prompt_order)) {
            for (const block of targetData.prompt_order) {
                if (Array.isArray(block.order)) {
                    block.order.push({ identifier: cloned.identifier, enabled: cloned.enabled !== false });
                }
            }
        }
        copied++;
    }

    await savePresetData(targetPresetName, targetData);
    return copied;
}

export function computePresetDiff(leftData, rightData) {
    const diffs = [];
    if (!leftData || !rightData) return diffs;

    // 1. 采样与基础参数对比
    const scalarKeys = [
        'temperature', 'top_p', 'top_k', 'min_p', 'frequency_penalty', 'presence_penalty',
        'repetition_penalty', 'openai_max_context', 'openai_max_tokens', 'wi_format', 'scenario_format',
    ];
    for (const k of scalarKeys) {
        const lv = leftData[k];
        const rv = rightData[k];
        if (lv === undefined && rv === undefined) continue;
        const changed = JSON.stringify(lv) !== JSON.stringify(rv);
        diffs.push({
            category: '参数设置',
            key: k,
            status: changed ? 'modified' : 'same',
            left: lv === undefined ? '（无）' : String(lv),
            right: rv === undefined ? '（无）' : String(rv),
        });
    }

    // 2. 提示词条目对比
    const leftPrompts = extractPresetPrompts(leftData);
    const rightPrompts = extractPresetPrompts(rightData);
    const leftMap = new Map(leftPrompts.map((p) => [p.identifier, p]));
    const rightMap = new Map(rightPrompts.map((p) => [p.identifier, p]));
    const allIds = Array.from(new Set([...leftMap.keys(), ...rightMap.keys()]));

    for (const id of allIds) {
        const lp = leftMap.get(id);
        const rp = rightMap.get(id);
        if (lp && !rp) {
            diffs.push({
                category: '提示词',
                key: `${lp.name} (${id})`,
                status: 'removed',
                left: `[${lp.enabled ? '启用' : '禁用'}] ${lp.content}`,
                right: '（右侧不存在）',
            });
        } else if (!lp && rp) {
            diffs.push({
                category: '提示词',
                key: `${rp.name} (${id})`,
                status: 'added',
                left: '（左侧不存在）',
                right: `[${rp.enabled ? '启用' : '禁用'}] ${rp.content}`,
            });
        } else {
            const same = lp.enabled === rp.enabled && lp.content === rp.content && lp.name === rp.name && lp.role === rp.role;
            diffs.push({
                category: '提示词',
                key: `${lp.name || rp.name} (${id})`,
                status: same ? 'same' : 'modified',
                left: `[${lp.enabled ? '启用' : '禁用'} | ${lp.role}] ${lp.content}`,
                right: `[${rp.enabled ? '启用' : '禁用'} | ${rp.role}] ${rp.content}`,
            });
        }
    }

    return diffs;
}

/* ============================================================================
 * 正则 (Regex) 三作用域读取、跨作用域迁移、实时测试器
 * ========================================================================== */

export function fetchRegexItems() {
    const ctx = getContextSafe();
    const items = [];

    // 1. 全局正则 (Global)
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
                scopeType: 'global',
                minDepth: script.minDepth ?? null,
                maxDepth: script.maxDepth ?? null,
                placement: Array.isArray(script.placement) ? script.placement : [],
                findRegex: script.findRegex || '',
                replaceString: script.replaceString || '',
                raw: script,
                refIndex: idx,
                deletable: true,
            });
        });
    }

    // 2. 预设正则 (Preset)
    const pm = getActivePresetManager();
    if (pm && typeof pm.readPresetExtensionField === 'function') {
        try {
            const presetRegex = pm.readPresetExtensionField({ path: 'regex_scripts' });
            const presetName = typeof pm.getSelectedPresetName === 'function' ? pm.getSelectedPresetName() : '当前预设';
            if (Array.isArray(presetRegex)) {
                presetRegex.forEach((script, idx) => {
                    if (!script) return;
                    const id = script.id || `preset_${idx}_${script.scriptName || 'unnamed'}`;
                    items.push({
                        key: `preset:${presetName}:${id}`,
                        title: script.scriptName || `预设正则 #${idx + 1}`,
                        active: !script.disabled,
                        scope: `预设:${presetName}`,
                        scopeType: 'preset',
                        minDepth: script.minDepth ?? null,
                        maxDepth: script.maxDepth ?? null,
                        placement: Array.isArray(script.placement) ? script.placement : [],
                        findRegex: script.findRegex || '',
                        replaceString: script.replaceString || '',
                        raw: script,
                        refIndex: idx,
                        deletable: true,
                    });
                });
            }
        } catch { /* preset extension field unavailable */ }
    }

    // 3. 角色局部正则 (Scoped)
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
                scopeType: 'scoped',
                minDepth: script.minDepth ?? null,
                maxDepth: script.maxDepth ?? null,
                placement: Array.isArray(script.placement) ? script.placement : [],
                findRegex: script.findRegex || '',
                replaceString: script.replaceString || '',
                raw: script,
                refIndex: idx,
                deletable: true,
            });
        });
    }

    return items;
}

export async function persistPresetRegexList(list) {
    const pm = getActivePresetManager();
    if (pm && typeof pm.writePresetExtensionField === 'function') {
        await pm.writePresetExtensionField({ path: 'regex_scripts', value: list });
        return true;
    }
    return false;
}

export async function toggleRegexItem(item, forceEnabled = null) {
    if (!item?.raw) return;
    item.raw.disabled = forceEnabled === null ? !item.raw.disabled : !forceEnabled;
    const ctx = getContextSafe();
    if (item.scopeType === 'scoped' && typeof ctx.saveCharacterDebounced === 'function') {
        ctx.saveCharacterDebounced();
    } else if (item.scopeType === 'preset') {
        const pm = getActivePresetManager();
        const list = pm?.readPresetExtensionField?.({ path: 'regex_scripts' });
        if (Array.isArray(list)) await persistPresetRegexList(list);
    }
    saveSettings();
}

export async function deleteRegexItems(items) {
    const ctx = getContextSafe();
    const globalTargets = new Set(items.filter((x) => x.scopeType === 'global').map((x) => x.raw));
    const presetTargets = new Set(items.filter((x) => x.scopeType === 'preset').map((x) => x.raw));
    const scopedTargets = new Set(items.filter((x) => x.scopeType === 'scoped').map((x) => x.raw));

    // 安全兜底：移入回收站 + 快照
    for (const it of items) {
        pushRecycleBin('regex', it.title, { scopeType: it.scopeType, raw: it.raw });
    }
    if (globalTargets.size > 0 && Array.isArray(ctx.extensionSettings?.regex)) {
        pushSnapshot('regex_all', `删除 ${globalTargets.size} 条全局正则前备份`, { global: ctx.extensionSettings.regex });
    }

    let success = 0;

    if (globalTargets.size > 0 && Array.isArray(ctx.extensionSettings?.regex)) {
        const before = ctx.extensionSettings.regex.length;
        ctx.extensionSettings.regex = ctx.extensionSettings.regex.filter((r) => !globalTargets.has(r));
        success += before - ctx.extensionSettings.regex.length;
    }

    if (presetTargets.size > 0) {
        const pm = getActivePresetManager();
        const list = pm?.readPresetExtensionField?.({ path: 'regex_scripts' });
        if (Array.isArray(list)) {
            const next = list.filter((r) => !presetTargets.has(r));
            success += list.length - next.length;
            await persistPresetRegexList(next);
        }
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

    for (const item of items) deleteItemMeta('regex', item.key);
    if (success > 0) saveSettings();
    return { success, failed: Math.max(0, items.length - success) };
}

/**
 * 正则跨作用域一键移动（Global <-> Preset <-> Scoped）
 */
export async function moveRegexScope(item, targetScope) {
    if (!item?.raw || item.scopeType === targetScope) return false;
    const ctx = getContextSafe();
    const cloned = deepClone(item.raw);
    cloned.id = cloned.id || uid('rx');

    // 先添加到目标作用域
    if (targetScope === 'global') {
        if (!ctx.extensionSettings) ctx.extensionSettings = {};
        if (!Array.isArray(ctx.extensionSettings.regex)) ctx.extensionSettings.regex = [];
        ctx.extensionSettings.regex.push(cloned);
    } else if (targetScope === 'preset') {
        const pm = getActivePresetManager();
        if (!pm || typeof pm.writePresetExtensionField !== 'function') {
            notify('warning', '当前酒馆版本或 API 不支持预设级正则');
            return false;
        }
        const cur = pm.readPresetExtensionField?.({ path: 'regex_scripts' }) || [];
        const next = Array.isArray(cur) ? [...cur, cloned] : [cloned];
        await persistPresetRegexList(next);
    } else if (targetScope === 'scoped') {
        const charId = ctx.characterId;
        const charObj = charId !== undefined ? ctx.characters?.[charId] : null;
        if (!charObj) {
            notify('warning', '请先打开一个角色聊天后再移入角色局部正则');
            return false;
        }
        if (!charObj.data) charObj.data = {};
        if (!charObj.data.extensions) charObj.data.extensions = {};
        if (!Array.isArray(charObj.data.extensions.regex_scripts)) charObj.data.extensions.regex_scripts = [];
        charObj.data.extensions.regex_scripts.push(cloned);
        if (typeof ctx.saveCharacterDebounced === 'function') ctx.saveCharacterDebounced();
    }

    // 再从原作用域移除
    await deleteRegexItems([item]);
    saveSettings();
    return true;
}

/**
 * 正则实时测试引擎：解析 /pattern/flags，返回高亮片段、替换结果与语法错误
 */
export function runRegexTest(findRegexStr, replaceStr, sampleText) {
    if (!findRegexStr) {
        return { error: '', matchCount: 0, highlighted: sampleText, replaced: sampleText };
    }
    try {
        let pattern = findRegexStr;
        let flags = 'g';
        const m = findRegexStr.match(/^\/([\s\S]*)\/([gimsuyd]*)$/);
        if (m) {
            pattern = m[1];
            flags = m[2].includes('g') ? m[2] : `${m[2]}g`;
        }
        const re = new RegExp(pattern, flags);
        let matchCount = 0;
        const matches = [];
        let exec;
        while ((exec = re.exec(sampleText)) !== null) {
            matchCount++;
            matches.push({ start: exec.index, end: exec.index + exec[0].length, text: exec[0] });
            if (exec[0].length === 0) re.lastIndex++;
            if (matchCount > 500) break;
        }
        const replaced = sampleText.replace(new RegExp(pattern, flags), replaceStr ?? '');
        return { error: '', matchCount, matches, replaced };
    } catch (err) {
        return { error: err.message, matchCount: 0, matches: [], replaced: sampleText };
    }
}

/* ============================================================================
 * 脚本仓库 & Quick Replies
 * ========================================================================== */

export function fetchScriptItems() {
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
            tokens: estimateTokens(entry.code || ''),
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
            const code = (setLink?.set?.qrList || []).map((q) => `/${q.label}: ${q.message}`).join('\n');
            items.push({
                key: `qr:${setName}`,
                title: `[QR集合] ${setName}`,
                scriptType: `QuickReply (${qrCount}条)`,
                code,
                tokens: estimateTokens(code),
                active: Boolean(setLink?.isVisible),
                isVault: false,
                deletable: false,
            });
        }
    }

    return items;
}

export function deleteScriptItems(items) {
    const s = getSettings();
    const deletable = items.filter((x) => x.isVault);
    for (const it of deletable) {
        const entry = s.scriptVault.find((x) => x.id === it.id);
        if (entry) pushRecycleBin('script', entry.title, entry);
    }
    const deletableIds = new Set(deletable.map((x) => x.id));
    const before = s.scriptVault.length;
    s.scriptVault = s.scriptVault.filter((x) => !deletableIds.has(x.id));
    const success = before - s.scriptVault.length;
    for (const it of deletable) deleteItemMeta('scripts', it.key);
    if (success > 0) saveSettings();
    return { success, failed: 0 };
}

export async function runStScript(code) {
    if (!code?.trim()) return notify('warning', '脚本内容为空');
    const ctx = getContextSafe();
    try {
        if (typeof ctx.executeSlashCommandsWithOptions === 'function') {
            await ctx.executeSlashCommandsWithOptions(code);
            return notify('success', '已执行 STscript');
        }
        if (typeof ctx.executeSlashCommands === 'function') {
            await ctx.executeSlashCommands(code);
            return notify('success', '已执行 STscript');
        }
        notify('warning', '当前酒馆版本不支持直接调用 executeSlashCommands');
    } catch (err) {
        notify('error', `脚本执行失败：${err.message}`);
    }
}

/* ============================================================================
 * 1. 全局跨模块搜索（世界书 + 预设 + 正则 + 脚本，按名称/关键词/内容/状态）
 * ========================================================================== */

export function runGlobalSearch(query, statusFilter = 'ALL') {
    const q = (query || '').trim().toLowerCase();
    const results = [];

    const matchStatus = (active) => {
        if (statusFilter === 'ENABLED') return Boolean(active);
        if (statusFilter === 'DISABLED') return !active;
        return true;
    };

    for (const item of fetchWorldInfoItems()) {
        if (!matchStatus(item.active)) continue;
        const meta = getItemMeta('worldinfo', item.key);
        const hay = [item.title, meta.note, ...(meta.tags || [])].join(' ').toLowerCase();
        if (!q || hay.includes(q)) {
            results.push({ module: 'worldinfo', moduleLabel: '世界书', item, meta, snippet: meta.note || '' });
        }
    }

    for (const item of fetchPresetItems()) {
        if (!matchStatus(item.active)) continue;
        const meta = getItemMeta('presets', item.key);
        const hay = [item.title, meta.note, ...(meta.tags || [])].join(' ').toLowerCase();
        if (!q || hay.includes(q)) {
            results.push({ module: 'presets', moduleLabel: '预设', item, meta, snippet: meta.note || '' });
        }
    }

    for (const item of fetchRegexItems()) {
        if (!matchStatus(item.active)) continue;
        const meta = getItemMeta('regex', item.key);
        const hay = [item.title, item.findRegex, item.replaceString, item.scope, meta.note, ...(meta.tags || [])].join(' ').toLowerCase();
        if (!q || hay.includes(q)) {
            results.push({ module: 'regex', moduleLabel: '正则', item, meta, snippet: item.findRegex ? `/${item.findRegex}/` : '' });
        }
    }

    for (const item of fetchScriptItems()) {
        if (!matchStatus(item.active)) continue;
        const meta = getItemMeta('scripts', item.key);
        const hay = [item.title, item.code, item.scriptType, meta.note, ...(meta.tags || [])].join(' ').toLowerCase();
        if (!q || hay.includes(q)) {
            results.push({ module: 'scripts', moduleLabel: '脚本', item, meta, snippet: (item.code || '').slice(0, 90) });
        }
    }

    return results;
}

/* ============================================================================
 * 8. 问题检查中心 (Diagnostics)
 *    检查：重复关键词、空条目、顺序冲突、未闭合标签、拼错的 {{}} 宏
 * ========================================================================== */

const KNOWN_MACROS = new Set([
    'user', 'char', 'persona', 'personality', 'description', 'scenario', 'system',
    'original', 'input', 'lastmessage', 'lastusermessage', 'lastcharmessage',
    'time', 'date', 'weekday', 'isotime', 'isodate', 'idle_duration',
    'charversion', 'charifnotgroup', 'group', 'groupnotmuted', 'model', 'maxprompt',
    'random', 'roll', 'pick', 'getvar', 'setvar', 'addvar', 'incvar', 'decvar',
    'getglobalvar', 'setglobalvar', 'newline', 'trim', 'noop', 'comment', '//',
]);

function checkTextSyntaxIssues(text, sourceLabel, moduleType) {
    const found = [];
    if (!text) return found;

    // 检查未闭合 {{ 或 }} 宏 & 常见拼写错误
    const openDouble = (text.match(/\{\{/g) || []).length;
    const closeDouble = (text.match(/\}\}/g) || []).length;
    if (openDouble !== closeDouble) {
        found.push({
            severity: 'error',
            category: '宏语法错误',
            module: moduleType,
            source: sourceLabel,
            detail: `花括号数量不匹配：找到 ${openDouble} 个 "{{" 与 ${closeDouble} 个 "}}"`,
        });
    }

    const macroMatches = text.match(/\{\{([^}]+)\}\}/g) || [];
    for (const rawMacro of macroMatches) {
        const inner = rawMacro.slice(2, -2).trim();
        const head = inner.split(/[:：\s]/)[0].toLowerCase();
        if (!head || head.startsWith('//')) continue;
        // 常见拼写错误检测
        if (['chr', 'cahr', 'chra', 'usr', 'uesr', 'suer', 'presona', 'sceanrio'].includes(head)) {
            found.push({
                severity: 'error',
                category: '拼错的 {{}} 宏',
                module: moduleType,
                source: sourceLabel,
                detail: `疑似拼写错误宏 ${rawMacro}（你可能想写 {{char}} / {{user}} / {{persona}} / {{scenario}}）`,
            });
        } else if (!KNOWN_MACROS.has(head) && /^[a-z_]+$/i.test(head) && head.length <= 16) {
            found.push({
                severity: 'warn',
                category: '未知 {{}} 宏',
                module: moduleType,
                source: sourceLabel,
                detail: `检测到非常见宏 ${rawMacro}，请确认是否为自定义宏或拼写错误`,
            });
        }
    }

    // 检查未闭合的常见 XML/HTML 成对标签
    const tagStack = [];
    const voidTags = new Set(['br', 'hr', 'img', 'input', 'meta', 'link', 'area', 'base', 'col', 'embed', 'source', 'track', 'wbr']);
    const tagRegex = /<\/?([a-zA-Z][a-zA-Z0-9_-]*)(?:\s[^<>]*?)?\/?>/g;
    let m;
    while ((m = tagRegex.exec(text)) !== null) {
        const full = m[0];
        const tagName = m[1].toLowerCase();
        if (full.endsWith('/>') || voidTags.has(tagName)) continue;
        if (full.startsWith('</')) {
            const idx = tagStack.lastIndexOf(tagName);
            if (idx === -1) {
                found.push({
                    severity: 'warn',
                    category: '未闭合标签',
                    module: moduleType,
                    source: sourceLabel,
                    detail: `存在多余的闭合标签 </${tagName}>`,
                });
            } else {
                tagStack.splice(idx, 1);
            }
        } else {
            tagStack.push(tagName);
        }
    }
    if (tagStack.length > 0) {
        found.push({
            severity: 'warn',
            category: '未闭合标签',
            module: moduleType,
            source: sourceLabel,
            detail: `以下标签未闭合：${tagStack.map((t) => `<${t}>`).join(', ')}`,
        });
    }

    return found;
}

export async function runDiagnostics({ activeWorldBook, worldBookData, activePresetName, presetData }) {
    const issues = [];

    // 1. 检查当前加载或已启用的世界书
    const booksToCheck = [];
    if (activeWorldBook && worldBookData) {
        booksToCheck.push({ name: activeWorldBook, data: worldBookData });
    } else {
        const activeBooks = fetchWorldInfoItems().filter((x) => x.active).slice(0, 5);
        for (const b of activeBooks) {
            try {
                const d = await getWorldBookData(b.title);
                booksToCheck.push({ name: b.title, data: d });
            } catch { /* ignore */ }
        }
    }

    for (const book of booksToCheck) {
        const entries = getSortedWorldEntries(book.data);
        const keywordOwners = new Map();
        const orderBuckets = new Map();

        for (const e of entries) {
            const src = `世界书「${book.name}」> ${e.comment || `#${e.entryKey}`}`;
            // 空条目
            if (!e.content.trim()) {
                issues.push({
                    severity: 'warn',
                    category: '空条目',
                    module: 'worldinfo',
                    source: src,
                    detail: '条目内容为空',
                });
            }
            // 重复关键词
            for (const kw of e.keyList) {
                const norm = String(kw).trim().toLowerCase();
                if (!norm) continue;
                if (keywordOwners.has(norm)) {
                    issues.push({
                        severity: 'warn',
                        category: '重复关键词',
                        module: 'worldinfo',
                        source: src,
                        detail: `关键词「${kw}」与条目「${keywordOwners.get(norm)}」重复`,
                    });
                } else {
                    keywordOwners.set(norm, e.comment || `#${e.entryKey}`);
                }
            }
            // 顺序冲突（同 position + 同 depth + 同 order）
            const bucketKey = `${e.position}:${e.depth}:${e.order}`;
            if (orderBuckets.has(bucketKey)) {
                issues.push({
                    severity: 'info',
                    category: '顺序冲突',
                    module: 'worldinfo',
                    source: src,
                    detail: `与「${orderBuckets.get(bucketKey)}」具有相同的位置/深度/顺序 (${bucketKey})`,
                });
            } else {
                orderBuckets.set(bucketKey, e.comment || `#${e.entryKey}`);
            }

            issues.push(...checkTextSyntaxIssues(e.content, src, 'worldinfo'));
        }
    }

    // 2. 检查当前预设提示词
    let pData = presetData;
    let pName = activePresetName;
    if (!pData) {
        const curPreset = fetchPresetItems().find((x) => x.active);
        if (curPreset) {
            pName = curPreset.title;
            try { pData = await getPresetData(pName, curPreset.apiId); } catch { /* ignore */ }
        }
    }
    if (pData && pName) {
        const prompts = extractPresetPrompts(pData);
        for (const p of prompts) {
            const src = `预设「${pName}」> ${p.name}`;
            if (p.enabled && !p.content.trim() && !['chatHistory', 'worldInfoBefore', 'worldInfoAfter', 'personaDescription', 'charDescription', 'charPersonality', 'scenario', 'dialogueExamples'].includes(p.identifier)) {
                issues.push({
                    severity: 'warn',
                    category: '空条目',
                    module: 'presets',
                    source: src,
                    detail: '已启用的自定义提示词内容为空',
                });
            }
            issues.push(...checkTextSyntaxIssues(p.content, src, 'presets'));
        }
    }

    // 3. 检查所有正则语法错误
    for (const rx of fetchRegexItems()) {
        const src = `正则「${rx.title}」(${rx.scope})`;
        if (!rx.findRegex.trim()) {
            issues.push({
                severity: 'warn',
                category: '空条目',
                module: 'regex',
                source: src,
                detail: '查找正则表达式为空',
            });
            continue;
        }
        const test = runRegexTest(rx.findRegex, rx.replaceString, 'test');
        if (test.error) {
            issues.push({
                severity: 'error',
                category: '正则语法错误',
                module: 'regex',
                source: src,
                detail: test.error,
            });
        }
    }

    return issues;
}

/* ============================================================================
 * 3. 快照一键回滚 & 回收站一键恢复
 * ========================================================================== */

export async function rollbackSnapshot(snapshotId) {
    const s = getSettings();
    const snap = s.snapshots.find((x) => x.id === snapshotId);
    if (!snap) return false;

    if (snap.type === 'worldinfo_book') {
        await saveWorldBookData(snap.payload.name, snap.payload.data);
        notify('success', `已回滚世界书「${snap.payload.name}」到快照状态`);
        return true;
    }
    if (snap.type === 'preset') {
        await savePresetData(snap.payload.name, snap.payload.data, snap.payload.apiId || '');
        notify('success', `已回滚预设「${snap.payload.name}」到快照状态`);
        return true;
    }
    if (snap.type === 'regex_all') {
        const ctx = getContextSafe();
        if (Array.isArray(snap.payload.global)) {
            ctx.extensionSettings.regex = deepClone(snap.payload.global);
            saveSettings();
            notify('success', '已回滚全局正则到快照状态');
            return true;
        }
    }
    notify('warning', '该快照类型暂不支持自动回滚');
    return false;
}

export async function restoreRecycleItem(binId) {
    const s = getSettings();
    const idx = s.recycleBin.findIndex((x) => x.id === binId);
    if (idx < 0) return false;
    const item = s.recycleBin[idx];

    if (item.type === 'worldinfo') {
        await saveWorldBookData(item.payload.name, item.payload.data);
        const ctx = getContextSafe();
        if (typeof ctx.updateWorldInfoList === 'function') {
            try { await ctx.updateWorldInfoList(); } catch { /* ignore */ }
        }
    } else if (item.type === 'preset') {
        await savePresetData(item.payload.name, item.payload.data, item.payload.apiId || '');
    } else if (item.type === 'regex') {
        const ctx = getContextSafe();
        if (!Array.isArray(ctx.extensionSettings.regex)) ctx.extensionSettings.regex = [];
        ctx.extensionSettings.regex.push(deepClone(item.payload.raw));
        saveSettings();
    } else if (item.type === 'script') {
        s.scriptVault.push(deepClone(item.payload));
        saveSettings();
    } else {
        notify('warning', '暂不支持自动恢复该类型');
        return false;
    }

    s.recycleBin.splice(idx, 1);
    saveSettings();
    notify('success', `已从回收站恢复「${item.title}」`);
    return true;
}
    estimateTokens,
    getAuthHeaders,
    getContextSafe,
    getItemMeta,
    getSettings,
    notify,
    pushRecycleBin,
    pushSnapshot,
    saveSettings,
    uid,
} from './state.js';
