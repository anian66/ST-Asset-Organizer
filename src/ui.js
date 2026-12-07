/**
 * ST Asset Organizer v2.0.0 - 统一响应式 UI、PC/移动端自适应交互与工具面板
 */

import {
    APP_NAME,
    APP_VERSION,
    DEFAULT_SETTINGS,
    FEATURE_META,
    MODULE_NAME,
    copyText,
    deepClone,
    downloadJson,
    escapeHtml,
    estimateTokens,
    formatTime,
    getContextSafe,
    getItemMeta,
    getSettings,
    isFeatureEnabled,
    isMobileViewport,
    notify,
    pickJsonFile,
    pushSnapshot,
    saveSettings,
    setItemMeta,
    uiState,
    uid,
} from './state.js';

import {
    applyPresetByName,
    computePresetDiff,
    copyPresetPromptsToTarget,
    copyWorldEntriesToBook,
    deletePresetItems,
    deleteRegexItems,
    deleteScriptItems,
    deleteWorldInfoItems,
    extractPresetPrompts,
    fetchPresetItems,
    fetchRegexItems,
    fetchScriptItems,
    fetchWorldInfoItems,
    getActivePresetManager,
    getPresetData,
    getSortedWorldEntries,
    getWorldBookData,
    moveRegexScope,
    moveWorldEntryEdge,
    persistPresetRegexList,
    reorderWorldEntryDrag,
    restoreRecycleItem,
    rollbackSnapshot,
    runDiagnostics,
    runGlobalSearch,
    runRegexTest,
    runStScript,
    savePresetData,
    saveWorldBookData,
    setPresetPromptEnabled,
    toggleRegexItem,
    toggleWorldInfoActive,
} from './adapters.js';

const VIRTUAL_THRESHOLD = 45;
const VIRTUAL_WINDOW = 40;

/* ============================================================================
 * 滚动位置与展开状态保持 (State Persistence)
 * ========================================================================== */

function getCurrentViewKey() {
    if (uiState.activeTab === 'worldinfo' && uiState.activeWorldBook) return `wi_book:${uiState.activeWorldBook}`;
    if (uiState.activeTab === 'presets' && uiState.activePresetName) return `pr_book:${uiState.activePresetName}`;
    return `${uiState.activeTab}:${uiState.activeFolder}`;
}

function captureScrollPosition() {
    const el = document.getElementById('st-ao-content');
    if (el) {
        uiState.scrollPositions[getCurrentViewKey()] = el.scrollTop;
    }
}

function restoreScrollPosition() {
    const el = document.getElementById('st-ao-content');
    const saved = uiState.scrollPositions[getCurrentViewKey()];
    if (el && typeof saved === 'number') {
        requestAnimationFrame(() => {
            el.scrollTop = saved;
        });
    }
}

/* ============================================================================
 * 移动端手势（长按多选 + 左右滑动） & 电脑端右键菜单 / Shift 连选
 * ========================================================================== */

function closeContextMenu() {
    $('#st-ao-context-menu').remove();
}

function showContextMenu(x, y, actions) {
    closeContextMenu();
    if (!actions?.length) return;
    const $menu = $('<div id="st-ao-context-menu" class="st-ao-context-menu"></div>');
    for (const act of actions) {
        const $item = $(`
            <button class="st-ao-ctx-item ${act.danger ? 'danger' : ''}" type="button">
                <i class="fa-solid ${act.icon} fa-fw"></i>
                <span>${escapeHtml(act.label)}</span>
            </button>
        `);
        $item.on('click', () => {
            closeContextMenu();
            act.onClick();
        });
        $menu.append($item);
    }
    $('body').append($menu);
    const mw = $menu.outerWidth() || 180;
    const mh = $menu.outerHeight() || 160;
    const left = Math.min(x, window.innerWidth - mw - 10);
    const top = Math.min(y, window.innerHeight - mh - 10);
    $menu.css({ left: `${Math.max(8, left)}px`, top: `${Math.max(8, top)}px` });
}

function handleRangeSelect(key, orderedKeys, shiftKey) {
    if (shiftKey && uiState.lastSelectedKey && orderedKeys.includes(uiState.lastSelectedKey)) {
        const start = orderedKeys.indexOf(uiState.lastSelectedKey);
        const end = orderedKeys.indexOf(key);
        const [lo, hi] = start < end ? [start, end] : [end, start];
        for (let i = lo; i <= hi; i++) {
            uiState.selectedKeys.add(orderedKeys[i]);
        }
    } else {
        if (uiState.selectedKeys.has(key)) uiState.selectedKeys.delete(key);
        else uiState.selectedKeys.add(key);
    }
    uiState.lastSelectedKey = key;
}

function bindCardGestures($card, { key, onSwipeRight, onSwipeLeft }) {
    if (!isFeatureEnabled('mobileGestures')) return;
    let pressTimer = null;
    let startX = 0;
    let startY = 0;

    $card.on('touchstart', (e) => {
        const t = e.originalEvent.touches?.[0];
        if (!t) return;
        startX = t.clientX;
        startY = t.clientY;
        pressTimer = setTimeout(() => {
            if (!uiState.selectMode) {
                uiState.selectMode = true;
                uiState.selectedKeys.add(key);
                notify('info', '已长按进入多选模式');
                renderModal();
            }
        }, 520);
    });

    $card.on('touchmove', (e) => {
        const t = e.originalEvent.touches?.[0];
        if (!t) return;
        if (Math.abs(t.clientX - startX) > 12 || Math.abs(t.clientY - startY) > 12) {
            clearTimeout(pressTimer);
        }
    });

    $card.on('touchend', (e) => {
        clearTimeout(pressTimer);
        const t = e.originalEvent.changedTouches?.[0];
        if (!t) return;
        const dx = t.clientX - startX;
        const dy = t.clientY - startY;
        if (Math.abs(dx) > 75 && Math.abs(dy) < 42) {
            if (dx > 0 && typeof onSwipeRight === 'function') onSwipeRight();
            if (dx < 0 && typeof onSwipeLeft === 'function') onSwipeLeft();
        }/* ============================================================================
 * 弹窗骨架与全局快捷键
 * ========================================================================== */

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
                        <button id="st-ao-features-btn" class="st-ao-btn st-ao-btn-sm" type="button" title="功能开关与偏好设置">
                            <i class="fa-solid fa-sliders"></i><span>功能开关</span>
                        </button>
                        <button id="st-ao-export-all" class="st-ao-btn st-ao-btn-sm" type="button" title="导出整理器全部配置备份">
                            <i class="fa-solid fa-download"></i><span>备份</span>
                        </button>
                        <button id="st-ao-import-all" class="st-ao-btn st-ao-btn-sm" type="button" title="导入整理器配置备份">
                            <i class="fa-solid fa-upload"></i><span>恢复</span>
                        </button>
                        <button id="st-ao-close-btn" class="st-ao-icon-btn" type="button" title="关闭 (Esc)">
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
                        <div class="st-ao-workspace">
                            <div id="st-ao-content" class="st-ao-content"></div>
                            <aside id="st-ao-inspector" class="st-ao-inspector st-ao-hidden"></aside>
                        </div>
                    </main>
                </div>
            </div>
        </div>
    `;
    $('body').append(html);

    $('#st-ao-close-btn').on('click', closeOrganizer);
    $('#st-ao-overlay').on('click', (e) => {
        closeContextMenu();
        if (e.target.id === 'st-ao-overlay') closeOrganizer();
    });
    $(document).on('click.stAoCtx', () => closeContextMenu());

    $('#st-ao-features-btn').on('click', openFeatureTogglesModal);

    $('#st-ao-export-all').on('click', () => {
        downloadJson(`st-asset-organizer-backup-${new Date().toISOString().slice(0, 10)}.json`, getSettings());
        notify('success', '已导出整理器完整备份');
    });

    $('#st-ao-import-all').on('click', () => {
        pickJsonFile((parsed) => {
            if (!parsed || typeof parsed !== 'object' || !parsed.folders || !parsed.meta) {
                return notify('error', '备份文件格式不正确');
            }
            const ctx = getContextSafe();
            ctx.extensionSettings[MODULE_NAME] = { ...deepClone(DEFAULT_SETTINGS), ...parsed };
            saveSettings();
            notify('success', '已恢复整理器备份');
            renderModal();
        });
    });

    // 电脑端键盘快捷键：Ctrl+F 聚焦搜索、Ctrl+Z 打开快照撤销、Esc 关闭
    $(document).on('keydown.stAoKeys', (e) => {
        if (!uiState.modalOpen) return;
        if (e.key === 'Escape') {
            if ($('.st-ao-submodal-overlay').length) {
                $('.st-ao-submodal-overlay').last().remove();
            } else if (uiState.editingTarget) {
                uiState.editingTarget = null;
                renderInspector();
            } else {
                closeOrganizer();
            }
        } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
            const $search = $('#st-ao-search');
            if ($search.length) {
                e.preventDefault();
                $search.trigger('focus').trigger('select');
            }
        } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !$(e.target).is('input,textarea')) {
            if (isFeatureEnabled('autoBackup')) {
                e.preventDefault();
                uiState.activeTab = 'history';
                renderModal();
            }
        }
    });
}

/* ============================================================================
 * 功能开关弹窗（每个功能独立开关 + Token 预算）
 * ========================================================================== */

export function openFeatureTogglesModal() {
    const s = getSettings();
    const rows = FEATURE_META.map((f) => `
        <label class="st-ao-feature-row">
            <div>
                <div class="st-ao-feature-label">${escapeHtml(f.label)}</div>
                <div class="st-ao-feature-desc">${escapeHtml(f.desc)}</div>
            </div>
            <input type="checkbox" class="st-ao-feat-toggle" data-key="${escapeHtml(f.key)}" ${s.features[f.key] ? 'checked' : ''} />
        </label>
    `).join('');

    const $sub = $(`
        <div class="st-ao-submodal-overlay">
            <div class="st-ao-submodal" style="width:min(560px,100%);">
                <h4><i class="fa-solid fa-sliders" style="margin-right:6px;"></i>功能开关与预算设置</h4>
                <div class="st-ao-form-group">
                    <label>Token 预算上限（超出时变色预警）</label>
                    <input id="st-ao-token-budget" class="st-ao-input" type="number" min="500" step="500" value="${s.tokenBudget}" />
                </div>
                <div class="st-ao-feature-list">${rows}</div>
                <div class="st-ao-submodal-footer">
                    <button id="st-ao-ft-close" class="st-ao-btn st-ao-btn-primary" type="button">完成</button>
                </div>
            </div>
        </div>
    `);

    $('body').append($sub);
    $sub.find('.st-ao-feat-toggle').on('change', function () {
        const key = $(this).data('key');
        s.features[key] = $(this).is(':checked');
        saveSettings();
        if (uiState.modalOpen) renderModal();
    });
    $sub.find('#st-ao-token-budget').on('change', function () {
        const v = Number($(this).val());
        if (v > 0) {
            s.tokenBudget = v;
            saveSettings();
            if (uiState.modalOpen) renderModal();
        }
    });
    $sub.find('#st-ao-ft-close').on('click', () => $sub.remove());
}

/* ============================================================================
 * 顶部标签页
 * ========================================================================== */

function renderTabs() {
    const s = getSettings();
    const counts = {
        worldinfo: fetchWorldInfoItems().length,
        presets: fetchPresetItems().length,
        regex: fetchRegexItems().length,
        scripts: fetchScriptItems().length,
        bundles: s.bundles.length,
        history: (s.snapshots?.length || 0) + (s.recycleBin?.length || 0),
    };

    const tabs = [
        { id: 'worldinfo', icon: 'fa-book-atlas', label: '世界书', count: counts.worldinfo },
        { id: 'presets', icon: 'fa-sliders', label: '预设', count: counts.presets },
        { id: 'regex', icon: 'fa-wand-magic-sparkles', label: '正则', count: counts.regex },
        { id: 'scripts', icon: 'fa-code', label: '脚本/QR', count: counts.scripts },
        { id: 'bundles', icon: 'fa-layer-group', label: '场景套装', count: counts.bundles },
    ];

    if (isFeatureEnabled('globalSearch')) {
        tabs.push({ id: 'global', icon: 'fa-magnifying-glass', label: '全局搜索' });
    }
    if (isFeatureEnabled('diagnostics')) {
        tabs.push({ id: 'diagnostics', icon: 'fa-stethoscope', label: '问题检查', count: uiState.diagnosticIssues.length || undefined });
    }
    if (isFeatureEnabled('presetDiff')) {
        tabs.push({ id: 'diff', icon: 'fa-code-compare', label: '预设对比' });
    }
    if (isFeatureEnabled('autoBackup')) {
        tabs.push({ id: 'history', icon: 'fa-clock-rotate-left', label: '快照/回收站', count: counts.history });
    }

    const $tabs = $('#st-ao-tabs').empty();
    for (const t of tabs) {
        const $btn = $(`
            <button class="st-ao-tab ${uiState.activeTab === t.id ? 'active' : ''}" type="button">
                <i class="fa-solid ${t.icon} fa-fw"></i>
                <span>${t.label}</span>
                ${t.count !== undefined ? `<span class="st-ao-tab-count">${t.count}</span>` : ''}
            </button>
        `);
        $btn.on('click', () => {
            captureScrollPosition();
            uiState.activeTab = t.id;
            uiState.activeFolder = 'ALL';
            uiState.activeTag = '';
            uiState.selectMode = false;
            uiState.selectedKeys.clear();
            uiState.editingTarget = null;
            uiState.virtualOffset = 0;
            renderModal();
        });
        $tabs.append($btn);
    }
}

/* ============================================================================
 * 左侧分类栏
 * ========================================================================== */

function getCurrentTabItems() {
    switch (uiState.activeTab) {
        case 'worldinfo': return fetchWorldInfoItems();
        case 'presets': return fetchPresetItems();
        case 'regex': return fetchRegexItems();
        case 'scripts': return fetchScriptItems();
        default: return [];
    }
}

function filterItems(items) {
    const tab = uiState.activeTab;
    const q = uiState.searchQuery.trim().toLowerCase();

    return items.filter((item) => {
        if (uiState.statusFilter === 'ENABLED' && !item.active) return false;
        if (uiState.statusFilter === 'DISABLED' && item.active) return false;

        const meta = getItemMeta(tab, item.key);
        if (uiState.activeFolder === 'STARRED' && !meta.starred) return false;
        if (uiState.activeFolder === 'UNGROUPED' && meta.folderId) return false;
        if (
            uiState.activeFolder !== 'ALL' &&
            uiState.activeFolder !== 'STARRED' &&
            uiState.activeFolder !== 'UNGROUPED' &&
            meta.folderId !== uiState.activeFolder
        ) {
            return false;
        }
        if (uiState.activeTag && !(meta.tags || []).includes(uiState.activeTag)) return false;

        if (q) {
            const hay = [
                item.title,
                meta.note || '',
                ...(meta.tags || []),
                item.code || '',
                item.findRegex || '',
                item.replaceString || '',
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

function renderSidebar(allItems) {
    const $sidebar = $('#st-ao-sidebar').empty();
    const isStandardTab = ['worldinfo', 'presets', 'regex', 'scripts'].includes(uiState.activeTab);
    const isDrilled = (uiState.activeTab === 'worldinfo' && uiState.activeWorldBook) ||
        (uiState.activeTab === 'presets' && uiState.activePresetName);

    if (!isStandardTab || isDrilled) {
        $sidebar.addClass('st-ao-hidden');
        return;
    }
    $sidebar.removeClass('st-ao-hidden');

    const s = getSettings();
    const tab = uiState.activeTab;
    const folders = s.folders[tab] || [];

    const folderCounts = {};
    let ungroupedCount = 0;
    let starredCount = 0;
    const tagSet = new Set();

    for (const item of allItems) {
        const meta = getItemMeta(tab, item.key);
        if (meta.starred) starredCount++;
        if (meta.folderId) folderCounts[meta.folderId] = (folderCounts[meta.folderId] || 0) + 1;
        else ungroupedCount++;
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
        { id: 'ALL', icon: 'fa-border-all', name: '全部', count: allItems.length },
        { id: 'STARRED', icon: 'fa-star', name: '星标', count: starredCount },
        { id: 'UNGROUPED', icon: 'fa-inbox', name: '未分类', count: ungroupedCount },
    ];

    for (const f of fixedItems) {
        const $el = $(`
            <div class="st-ao-folder-item ${uiState.activeFolder === f.id ? 'active' : ''}">
                <span class="st-ao-folder-name"><i class="fa-solid ${f.icon} fa-fw"></i><span>${escapeHtml(f.name)}</span></span>
                <span class="st-ao-tab-count">${f.count}</span>
            </div>
        `);
        $el.on('click', () => {
            uiState.activeFolder = f.id;
            renderModal();
        });
        $list.append($el);
    }

    for (const folder of folders) {
        const $el = $(`
            <div class="st-ao-folder-item ${uiState.activeFolder === folder.id ? 'active' : ''}">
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
            uiState.activeFolder = folder.id;
            renderModal();
        });
        $el.find('.st-ao-del-folder').on('click', (e) => {
            e.stopPropagation();
            if (!confirm(`确定删除分类「${folder.name}」吗？（资源本身不会被删除）`)) return;
            s.folders[tab] = s.folders[tab].filter((x) => x.id !== folder.id);
            for (const key of Object.keys(s.meta[tab])) {
                if (s.meta[tab][key]?.folderId === folder.id) s.meta[tab][key].folderId = '';
            }
            if (uiState.activeFolder === folder.id) uiState.activeFolder = 'ALL';
            saveSettings();
            renderModal();
        });
        $list.append($el);
    }
    $sidebar.append($list);

    if (tagSet.size > 0) {
        $sidebar.append(`<div class="st-ao-sidebar-section-title"><span>标签筛选</span></div>`);
        const $cloud = $('<div class="st-ao-tag-cloud"></div>');
        for (const tg of Array.from(tagSet).sort()) {
            const $chip = $(`<span class="st-ao-tag-chip ${uiState.activeTag === tg ? 'active' : ''}">#${escapeHtml(tg)}</span>`);
            $chip.on('click', () => {
                uiState.activeTag = uiState.activeTag === tg ? '' : tg;
                renderModal();
            });
            $cloud.append($chip);
        }
        $sidebar.append($cloud);
    }

    $('#st-ao-add-folder').on('click', () => {
        const name = prompt('请输入新分类文件夹名称：');
        if (!name || !name.trim()) return;
        s.folders[tab].push({ id: uid('fld'), name: name.trim() });
        saveSettings();
        renderModal();
    });
}

/* ============================================================================
 * 工具栏渲染
 * ========================================================================== */

function renderToolbar() {
    const $bar = $('#st-ao-toolbar').empty();

    // 世界书条目子视图工具栏
    if (uiState.activeTab === 'worldinfo' && uiState.activeWorldBook) {
        $bar.append(`
            <div class="st-ao-toolbar-btns">
                <button id="st-ao-wi-back" class="st-ao-btn st-ao-btn-sm" type="button">
                    <i class="fa-solid fa-arrow-left"></i><span>返回世界书列表</span>
                </button>
                <strong style="font-size:0.95em;">${escapeHtml(uiState.activeWorldBook)}</strong>
            </div>
        `);
        $bar.append(`
            <div class="st-ao-search-box">
                <i class="fa-solid fa-magnifying-glass"></i>
                <input id="st-ao-search" class="st-ao-search-input" type="text" placeholder="搜索条目名称、关键词、内容..." value="${escapeHtml(uiState.searchQuery)}" />
            </div>
            <div class="st-ao-toolbar-btns">
                <select id="st-ao-status-filter" class="st-ao-select-compact">
                    <option value="ALL" ${uiState.statusFilter === 'ALL' ? 'selected' : ''}>全部状态</option>
                    <option value="ENABLED" ${uiState.statusFilter === 'ENABLED' ? 'selected' : ''}>仅已启用</option>
                    <option value="DISABLED" ${uiState.statusFilter === 'DISABLED' ? 'selected' : ''}>仅已禁用</option>
                </select>
                <select id="st-ao-wi-group" class="st-ao-select-compact">
                    <option value="none" ${uiState.wiGroupMode === 'none' ? 'selected' : ''}>不分组</option>
                    <option value="keyword" ${uiState.wiGroupMode === 'keyword' ? 'selected' : ''}>按触发词分组</option>
                    <option value="color" ${uiState.wiGroupMode === 'color' ? 'selected' : ''}>按颜色分组</option>
                </select>
                ${isFeatureEnabled('batchOps') ? `
                <button id="st-ao-toggle-select" class="st-ao-btn st-ao-btn-sm ${uiState.selectMode ? 'st-ao-btn-active' : ''}" type="button">
                    <i class="fa-solid fa-list-check"></i><span>${uiState.selectMode ? '退出多选' : '多选条目'}</span>
                </button>` : ''}
            </div>
        `);

        $('#st-ao-wi-back').on('click', () => {
            uiState.activeWorldBook = null;
            uiState.worldBookData = null;
            uiState.selectMode = false;
            uiState.selectedKeys.clear();
            uiState.editingTarget = null;
            renderModal();
        });
        $('#st-ao-wi-group').on('change', function () {
            uiState.wiGroupMode = $(this).val();
            renderContentOnly();
        });
        bindCommonToolbarHandlers();
        return;
    }

    // 预设提示词子视图工具栏
    if (uiState.activeTab === 'presets' && uiState.activePresetName) {
        $bar.append(`
            <div class="st-ao-toolbar-btns">
                <button id="st-ao-pr-back" class="st-ao-btn st-ao-btn-sm" type="button">
                    <i class="fa-solid fa-arrow-left"></i><span>返回预设列表</span>
                </button>
                <strong style="font-size:0.95em;">${escapeHtml(uiState.activePresetName)}</strong>
            </div>
            <div class="st-ao-search-box">
                <i class="fa-solid fa-magnifying-glass"></i>
                <input id="st-ao-search" class="st-ao-search-input" type="text" placeholder="搜索提示词名称或内容..." value="${escapeHtml(uiState.searchQuery)}" />
            </div>
            <div class="st-ao-toolbar-btns">
                <select id="st-ao-status-filter" class="st-ao-select-compact">
                    <option value="ALL" ${uiState.statusFilter === 'ALL' ? 'selected' : ''}>全部状态</option>
                    <option value="ENABLED" ${uiState.statusFilter === 'ENABLED' ? 'selected' : ''}>仅已启用</option>
                    <option value="DISABLED" ${uiState.statusFilter === 'DISABLED' ? 'selected' : ''}>仅已禁用</option>
                </select>
                ${isFeatureEnabled('presetSchemes') ? `
                <button id="st-ao-pr-schemes" class="st-ao-btn st-ao-btn-sm st-ao-btn-primary" type="button">
                    <i class="fa-solid fa-toggle-on"></i><span>开关方案</span>
                </button>` : ''}
                ${isFeatureEnabled('batchOps') ? `
                <button id="st-ao-toggle-select" class="st-ao-btn st-ao-btn-sm ${uiState.selectMode ? 'st-ao-btn-active' : ''}" type="button">
                    <i class="fa-solid fa-list-check"></i><span>${uiState.selectMode ? '退出多选' : '多选提示词'}</span>
                </button>` : ''}
            </div>
        `);

        $('#st-ao-pr-back').on('click', () => {
            uiState.activePresetName = null;
            uiState.presetData = null;
            uiState.selectMode = false;
            uiState.selectedKeys.clear();
            uiState.editingTarget = null;
            renderModal();
        });
        $('#st-ao-pr-schemes').on('click', openPresetSchemesModal);
        bindCommonToolbarHandlers();
        return;
    }

    // 特殊工具页工具栏
    if (uiState.activeTab === 'diagnostics') {
        $bar.append(`
            <div class="st-ao-toolbar-btns">
                <button id="st-ao-run-diag" class="st-ao-btn st-ao-btn-sm st-ao-btn-primary" type="button">
                    <i class="fa-solid fa-stethoscope"></i><span>立即扫描全部问题</span>
                </button>
                <span style="font-size:0.84em;opacity:0.75;">检查：重复关键词、空条目、顺序冲突、未闭合标签、拼错的 {{}} 宏与正则语法</span>
            </div>
        `);
        $('#st-ao-run-diag').on('click', async function () {
            $(this).prop('disabled', true).text('正在扫描...');
            uiState.diagnosticIssues = await runDiagnostics({
                activeWorldBook: uiState.activeWorldBook,
                worldBookData: uiState.worldBookData,
                activePresetName: uiState.activePresetName,
                presetData: uiState.presetData,
            });
            notify('info', `扫描完成，共发现 ${uiState.diagnosticIssues.length} 项提示`);
            renderModal();
        });
        return;
    }

    if (uiState.activeTab === 'diff') {
        const presets = fetchPresetItems();
        if (!uiState.diffLeftPreset && presets[0]) uiState.diffLeftPreset = presets[0].title;
        if (!uiState.diffRightPreset && presets[1]) uiState.diffRightPreset = presets[1].title;
        const opts = (sel) => presets.map((p) => `<option value="${escapeHtml(p.title)}" ${sel === p.title ? 'selected' : ''}>${escapeHtml(p.title)}</option>`).join('');
        $bar.append(`
            <div class="st-ao-toolbar-btns" style="width:100%;">
                <select id="st-ao-diff-left" class="st-ao-select-compact" style="flex:1;">${opts(uiState.diffLeftPreset)}</select>
                <span style="font-weight:700;opacity:0.6;">VS</span>
                <select id="st-ao-diff-right" class="st-ao-select-compact" style="flex:1;">${opts(uiState.diffRightPreset)}</select>
                <label class="st-ao-checkbox" style="font-size:0.84em;">
                    <input id="st-ao-diff-only" type="checkbox" ${uiState.diffOnlyChanges ? 'checked' : ''} />
                    <span>仅看差异</span>
                </label>
                <button id="st-ao-diff-run" class="st-ao-btn st-ao-btn-sm st-ao-btn-primary" type="button">开始对比</button>
            </div>
        `);
        $('#st-ao-diff-left').on('change', function () { uiState.diffLeftPreset = $(this).val(); });
        $('#st-ao-diff-right').on('change', function () { uiState.diffRightPreset = $(this).val(); });
        $('#st-ao-diff-only').on('change', function () {
            uiState.diffOnlyChanges = $(this).is(':checked');
            renderDiffView();
        });
        $('#st-ao-diff-run').on('click', renderDiffView);
        return;
    }

    if (uiState.activeTab === 'history') {
        $bar.append(`
            <div class="st-ao-toolbar-btns" style="width:100%;justify-content:space-between;">
                <span style="font-size:0.86em;opacity:0.8;">所有破坏性改动与删除都会自动保存在这里，可随时一键回滚或恢复。</span>
                <button id="st-ao-clear-history" class="st-ao-btn st-ao-btn-sm st-ao-btn-danger" type="button">清空回收站</button>
            </div>
        `);
        $('#st-ao-clear-history').on('click', () => {
            if (!confirm('确定清空回收站中所有已删除资源的备份？')) return;
            getSettings().recycleBin = [];
            saveSettings();
            renderModal();
        });
        return;
    }

    // 默认搜索与筛选工具栏（含全局搜索）
    $bar.append(`
        <div class="st-ao-search-box">
            <i class="fa-solid fa-magnifying-glass"></i>
            <input id="st-ao-search" class="st-ao-search-input" type="text" placeholder="${uiState.activeTab === 'global' ? '跨世界书、预设、正则、脚本全局搜索...' : '搜索名称、标签、备注或代码...'}" value="${escapeHtml(uiState.searchQuery)}" />
        </div>
    `);

    const $btns = $('<div class="st-ao-toolbar-btns"></div>');

    if (uiState.activeTab !== 'bundles') {
        $btns.append(`
            <select id="st-ao-status-filter" class="st-ao-select-compact">
                <option value="ALL" ${uiState.statusFilter === 'ALL' ? 'selected' : ''}>全部状态</option>
                <option value="ENABLED" ${uiState.statusFilter === 'ENABLED' ? 'selected' : ''}>仅已启用</option>
                <option value="DISABLED" ${uiState.statusFilter === 'DISABLED' ? 'selected' : ''}>仅已禁用</option>
            </select>
        `);
    }

    if (['worldinfo', 'presets', 'regex', 'scripts'].includes(uiState.activeTab) && isFeatureEnabled('batchOps')) {
        $btns.append(`
            <button id="st-ao-toggle-select" class="st-ao-btn st-ao-btn-sm ${uiState.selectMode ? 'st-ao-btn-active' : ''}" type="button">
                <i class="fa-solid fa-list-check"></i><span>${uiState.selectMode ? '退出多选' : '多选管理'}</span>
            </button>
        `);
    }

    if (uiState.activeTab === 'regex') {
        if (isFeatureEnabled('regexTester')) {
            $btns.append(`
                <button id="st-ao-rx-tester-btn" class="st-ao-btn st-ao-btn-sm st-ao-btn-primary" type="button">
                    <i class="fa-solid fa-flask"></i><span>正则测试器</span>
                </button>
            `);
        }
        $btns.append(`
            <button id="st-ao-rx-import" class="st-ao-btn st-ao-btn-sm" type="button">
                <i class="fa-solid fa-file-import"></i><span>选择性导入</span>
            </button>
            <button id="st-ao-rx-export" class="st-ao-btn st-ao-btn-sm" type="button">
                <i class="fa-solid fa-file-export"></i><span>导出当前</span>
            </button>
        `);
    } else if (uiState.activeTab === 'scripts') {
        $btns.append(`
            <button id="st-ao-sc-new" class="st-ao-btn st-ao-btn-sm st-ao-btn-primary" type="button">
                <i class="fa-solid fa-plus"></i><span>新建脚本</span>
            </button>
        `);
    } else if (uiState.activeTab === 'bundles') {
        $btns.append(`
            <button id="st-ao-bd-new" class="st-ao-btn st-ao-btn-sm st-ao-btn-primary" type="button">
                <i class="fa-solid fa-plus"></i><span>新建场景套装</span>
            </button>
        `);
    }

    $bar.append($btns);
    bindCommonToolbarHandlers();

    $('#st-ao-rx-tester-btn').on('click', () => openRegexTesterDrawer());
    $('#st-ao-rx-import').on('click', openSelectiveRegexImport);
    $('#st-ao-rx-export').on('click', () => {
        const all = filterItems(fetchRegexItems());
        const target = uiState.selectedKeys.size > 0
            ? all.filter((x) => uiState.selectedKeys.has(x.key))
            : all;
        if (!target.length) return notify('warning', '没有可导出的正则');
        downloadJson(`regex-export-${new Date().toISOString().slice(0, 10)}.json`, target.map((x) => x.raw));
        notify('success', `已导出 ${target.length} 条正则`);
    });
    $('#st-ao-sc-new').on('click', () => openScriptEditorModal());
    $('#st-ao-bd-new').on('click', () => openBundleEditorModal());
}

function bindCommonToolbarHandlers() {
    $('#st-ao-search').on('input', function () {
        uiState.searchQuery = $(this).val();
        uiState.virtualOffset = 0;
        renderBulkBar();
        renderContentOnly();
    });
    $('#st-ao-status-filter').on('change', function () {
        uiState.statusFilter = $(this).val();
        uiState.virtualOffset = 0;
        renderBulkBar();
        renderContentOnly();
    });
    $('#st-ao-toggle-select').on('click', () => {
        uiState.selectMode = !uiState.selectMode;
        if (!uiState.selectMode) uiState.selectedKeys.clear();
        renderModal();
    });
}

/* ============================================================================
 * 批量操作栏 (支持启用/禁用、归类、跨书/跨预设复制、修改位置深度顺序、删除)
 * ========================================================================== */

function renderBulkBar() {
    const $wrap = $('#st-ao-bulk-bar-wrap').empty();
    if (!uiState.selectMode) return;

    // 1. 世界书条目批量栏
    if (uiState.activeTab === 'worldinfo' && uiState.activeWorldBook && uiState.worldBookData) {
        const entries = getSortedWorldEntries(uiState.worldBookData);
        const sel = entries.filter((e) => uiState.selectedKeys.has(e.entryKey));
        const count = sel.length;

        const $bar = $(`
            <div class="st-ao-bulk-bar">
                <div class="st-ao-bulk-info"><i class="fa-solid fa-check-double"></i><span>已选 <b>${count}</b> 条世界书条目</span></div>
                <div class="st-ao-toolbar-btns">
                    <button id="st-ao-b-all" class="st-ao-btn st-ao-btn-sm" type="button">全选 (${entries.length})</button>
                    <button id="st-ao-b-on" class="st-ao-btn st-ao-btn-sm" type="button" ${!count ? 'disabled' : ''}>批量启用</button>
                    <button id="st-ao-b-off" class="st-ao-btn st-ao-btn-sm" type="button" ${!count ? 'disabled' : ''}>批量禁用</button>
                    <button id="st-ao-b-pos" class="st-ao-btn st-ao-btn-sm" type="button" ${!count ? 'disabled' : ''}>改位置/深度/顺序</button>
                    ${isFeatureEnabled('crossModule') ? `<button id="st-ao-b-copy" class="st-ao-btn st-ao-btn-sm" type="button" ${!count ? 'disabled' : ''}>跨书复制</button>` : ''}
                    <button id="st-ao-b-del" class="st-ao-btn st-ao-btn-sm st-ao-btn-danger" type="button" ${!count ? 'disabled' : ''}>删除 (${count})</button>
                </div>
            </div>
        `);

        $bar.find('#st-ao-b-all').on('click', () => {
            entries.forEach((e) => uiState.selectedKeys.add(e.entryKey));
            renderBulkBar();
            renderContentOnly();
        });
        $bar.find('#st-ao-b-on').on('click', async () => {
            sel.forEach((e) => { uiState.worldBookData.entries[e.entryKey].disable = false; });
            await saveWorldBookData(uiState.activeWorldBook, uiState.worldBookData, `批量启用 ${count} 条条目`);
            notify('success', `已启用 ${count} 条条目`);
            renderModal();
        });
        $bar.find('#st-ao-b-off').on('click', async () => {
            sel.forEach((e) => { uiState.worldBookData.entries[e.entryKey].disable = true; });
            await saveWorldBookData(uiState.activeWorldBook, uiState.worldBookData, `批量禁用 ${count} 条条目`);
            notify('success', `已禁用 ${count} 条条目`);
            renderModal();
        });
        $bar.find('#st-ao-b-pos').on('click', () => openBatchWorldEntryPositionModal(sel));
        $bar.find('#st-ao-b-copy').on('click', () => openCrossBookCopyModal(sel));
        $bar.find('#st-ao-b-del').on('click', async () => {
            if (!confirm(`确定删除选中的 ${count} 条世界书条目？（删除前会自动保存快照）`)) return;
            await saveWorldBookData(uiState.activeWorldBook, uiState.worldBookData, `删除 ${count} 条条目之前`);
            sel.forEach((e) => { delete uiState.worldBookData.entries[e.entryKey]; });
            await saveWorldBookData(uiState.activeWorldBook, uiState.worldBookData);
            uiState.selectedKeys.clear();
            notify('success', `已删除 ${count} 条条目`);
            renderModal();
        });
        $wrap.append($bar);
        return;
    }

    // 2. 预设提示词批量栏
    if (uiState.activeTab === 'presets' && uiState.activePresetName && uiState.presetData) {
        const prompts = extractPresetPrompts(uiState.presetData);
        const sel = prompts.filter((p) => uiState.selectedKeys.has(p.identifier));
        const count = sel.length;

        const $bar = $(`
            <div class="st-ao-bulk-bar">
                <div class="st-ao-bulk-info"><i class="fa-solid fa-check-double"></i><span>已选 <b>${count}</b> 条提示词</span></div>
                <div class="st-ao-toolbar-btns">
                    <button id="st-ao-bp-all" class="st-ao-btn st-ao-btn-sm" type="button">全选 (${prompts.length})</button>
                    <button id="st-ao-bp-on" class="st-ao-btn st-ao-btn-sm" type="button" ${!count ? 'disabled' : ''}>批量启用</button>
                    <button id="st-ao-bp-off" class="st-ao-btn st-ao-btn-sm" type="button" ${!count ? 'disabled' : ''}>批量禁用</button>
                    ${isFeatureEnabled('crossModule') ? `<button id="st-ao-bp-copy" class="st-ao-btn st-ao-btn-sm" type="button" ${!count ? 'disabled' : ''}>跨预设复制</button>` : ''}
                </div>
            </div>
        `);

        $bar.find('#st-ao-bp-all').on('click', () => {
            prompts.forEach((p) => uiState.selectedKeys.add(p.identifier));
            renderBulkBar();
            renderContentOnly();
        });
        $bar.find('#st-ao-bp-on').on('click', async () => {
            sel.forEach((p) => setPresetPromptEnabled(uiState.presetData, p.identifier, true));
            await savePresetData(uiState.activePresetName, uiState.presetData, '', `批量启用 ${count} 条提示词`);
            notify('success', `已启用 ${count} 条提示词`);
            renderModal();
        });
        $bar.find('#st-ao-bp-off').on('click', async () => {
            sel.forEach((p) => setPresetPromptEnabled(uiState.presetData, p.identifier, false));
            await savePresetData(uiState.activePresetName, uiState.presetData, '', `批量禁用 ${count} 条提示词`);
            notify('success', `已禁用 ${count} 条提示词`);
            renderModal();
        });
        $bar.find('#st-ao-bp-copy').on('click', () => openCrossPresetCopyModal(sel));
        $wrap.append($bar);
        return;
    }

    // 3. 顶层资源批量栏（世界书/预设/正则/脚本）
    if (!['worldinfo', 'presets', 'regex', 'scripts'].includes(uiState.activeTab)) return;
    const allItems = getCurrentTabItems();
    const filtered = filterItems(allItems);
    const selectedItems = allItems.filter((x) => uiState.selectedKeys.has(x.key));
    const count = selectedItems.length;

    const $bar = $(`
        <div class="st-ao-bulk-bar">
            <div class="st-ao-bulk-info"><i class="fa-solid fa-check-double"></i><span>已选 <b>${count}</b> 项</span></div>
            <div class="st-ao-toolbar-btns">
                <button id="st-ao-bulk-select-all" class="st-ao-btn st-ao-btn-sm" type="button">全选 (${filtered.length})</button>
                <button id="st-ao-bulk-clear" class="st-ao-btn st-ao-btn-sm" type="button" ${!count ? 'disabled' : ''}>清空</button>
                ${uiState.activeTab === 'regex' ? `
                    <button id="st-ao-bulk-on" class="st-ao-btn st-ao-btn-sm" type="button" ${!count ? 'disabled' : ''}>批量启用</button>
                    <button id="st-ao-bulk-off" class="st-ao-btn st-ao-btn-sm" type="button" ${!count ? 'disabled' : ''}>批量禁用</button>
                ` : ''}
                <button id="st-ao-bulk-move" class="st-ao-btn st-ao-btn-sm" type="button" ${!count ? 'disabled' : ''}>批量归类</button>
                <button id="st-ao-bulk-delete" class="st-ao-btn st-ao-btn-sm st-ao-btn-danger" type="button" ${!count ? 'disabled' : ''}>批量删除 (${count})</button>
            </div>
        </div>
    `);

    $bar.find('#st-ao-bulk-select-all').on('click', () => {
        filtered.forEach((it) => uiState.selectedKeys.add(it.key));
        renderBulkBar();
        renderContentOnly();
    });
    $bar.find('#st-ao-bulk-clear').on('click', () => {
        uiState.selectedKeys.clear();
        renderBulkBar();
        renderContentOnly();
    });
    $bar.find('#st-ao-bulk-on').on('click', async () => {
        for (const it of selectedItems) await toggleRegexItem(it, true);
        notify('success', `已启用 ${count} 条正则`);
        renderModal();
    });
    $bar.find('#st-ao-bulk-off').on('click', async () => {
        for (const it of selectedItems) await toggleRegexItem(it, false);
        notify('success', `已禁用 ${count} 条正则`);
        renderModal();
    });
    $bar.find('#st-ao-bulk-move').on('click', () => openBatchMoveFolderModal(uiState.activeTab, selectedItems));
    $bar.find('#st-ao-bulk-delete').on('click', () => confirmAndDeleteItems(uiState.activeTab, selectedItems));
    $wrap.append($bar);
}

/* ============================================================================
 * Token 预算条（实时统计 + 超预算变色提醒）
 * ========================================================================== */

function renderTokenBudgetBar($container, totalTokens, enabledTokens, label = '当前视图') {
    if (!isFeatureEnabled('tokenStats')) return;
    const budget = getSettings().tokenBudget || 8000;
    const pct = Math.min(100, Math.round((enabledTokens / budget) * 100));
    const over = enabledTokens > budget;
    const warn = !over && pct >= 80;
    const cls = over ? 'over' : (warn ? 'warn' : 'ok');

    $container.append(`
        <div class="st-ao-token-bar ${cls}">
            <div class="st-ao-token-bar-text">
                <span><i class="fa-solid fa-coins"></i> ${escapeHtml(label)}已启用估算：<b>${enabledTokens}</b> / 预算 ${budget} tokens（总计 ${totalTokens}）</span>
                <span>${over ? '已超预算！' : `${pct}%`}</span>
            </div>
            <div class="st-ao-token-progress"><div class="st-ao-token-fill" style="width:${pct}%"></div></div>
        </div>
    `);
}

/* ============================================================================
 * 主内容渲染路由
 * ========================================================================== */

function renderContentOnly() {
    captureScrollPosition();
    const $content = $('#st-ao-content').empty();

    if (uiState.activeTab === 'worldinfo' && uiState.activeWorldBook && uiState.worldBookData) {
        renderWorldBookEntriesView($content);
        restoreScrollPosition();
        return;
    }
    if (uiState.activeTab === 'presets' && uiState.activePresetName && uiState.presetData) {
        renderPresetPromptsView($content);
        restoreScrollPosition();
        return;
    }
    if (uiState.activeTab === 'bundles') {
        renderBundlesView($content);
        restoreScrollPosition();
        return;
    }
    if (uiState.activeTab === 'global') {
        renderGlobalSearchView($content);
        restoreScrollPosition();
        return;
    }
    if (uiState.activeTab === 'diagnostics') {
        renderDiagnosticsView($content);
        restoreScrollPosition();
        return;
    }
    if (uiState.activeTab === 'diff') {
        renderDiffView();
        return;
    }
    if (uiState.activeTab === 'history') {
        renderHistoryView($content);
        restoreScrollPosition();
        return;
    }

    renderStandardGrid($content);
    restoreScrollPosition();
}

/* ============================================================================
 * 标准卡片网格（世界书 / 预设 / 正则 / 脚本）+ 虚拟滚动
 * ========================================================================== */

function renderStandardGrid($content) {
    const s = getSettings();
    const tab = uiState.activeTab;
    const allItems = getCurrentTabItems();
    const filtered = filterItems(allItems);

    if (filtered.length === 0) {
        $content.html(`<div class="st-ao-empty"><i class="fa-regular fa-folder-open"></i><div>当前条件下没有找到资源</div></div>`);
        return;
    }

    const useVirtual = isFeatureEnabled('virtualScroll') && filtered.length > VIRTUAL_THRESHOLD;
    const startIdx = useVirtual ? Math.min(uiState.virtualOffset, Math.max(0, filtered.length - VIRTUAL_WINDOW)) : 0;
    const slice = useVirtual ? filtered.slice(startIdx, startIdx + VIRTUAL_WINDOW) : filtered;
    const orderedKeys = filtered.map((x) => x.key);

    if (useVirtual) {
        $content.append(`
            <div class="st-ao-virtual-bar">
                <span>虚拟滚动已启用：显示第 ${startIdx + 1}–${startIdx + slice.length} / 共 ${filtered.length} 项</span>
                <div class="st-ao-toolbar-btns">
                    <button id="st-ao-v-prev" class="st-ao-btn st-ao-btn-sm" type="button" ${startIdx === 0 ? 'disabled' : ''}>上一页</button>
                    <button id="st-ao-v-next" class="st-ao-btn st-ao-btn-sm" type="button" ${startIdx + VIRTUAL_WINDOW >= filtered.length ? 'disabled' : ''}>下一页</button>
                </div>
            </div>
        `);
        $content.find('#st-ao-v-prev').on('click', () => {
            uiState.virtualOffset = Math.max(0, startIdx - VIRTUAL_WINDOW);
            renderContentOnly();
        });
        $content.find('#st-ao-v-next').on('click', () => {
            uiState.virtualOffset = Math.min(filtered.length - VIRTUAL_WINDOW, startIdx + VIRTUAL_WINDOW);
            renderContentOnly();
        });
    }

    const folderMap = Object.fromEntries((s.folders[tab] || []).map((f) => [f.id, f.name]));
    const $grid = $('<div class="st-ao-grid"></div>');

    for (const item of slice) {
        const meta = getItemMeta(tab, item.key);
        const folderName = meta.folderId ? (folderMap[meta.folderId] || '已删除分类') : '未分类';
        const isSelected = uiState.selectedKeys.has(item.key);

        const statusBadge = item.active
            ? '<span class="st-ao-pill status-on">已启用</span>'
            : '<span class="st-ao-pill status-off">未启用</span>';

        const scopeBadge = item.scope ? `<span class="st-ao-pill pill-scope">${escapeHtml(item.scope)}</span>` : '';
        const depthBadge = tab === 'regex' && (item.minDepth !== null || item.maxDepth !== null)
            ? `<span class="st-ao-pill">深度 ${item.minDepth ?? 0}~${item.maxDepth ?? '∞'}</span>`
            : '';
        const tokenBadge = isFeatureEnabled('tokenStats') && item.tokens
            ? `<span class="st-ao-pill">${item.tokens} tok</span>`
            : '';
        const typeBadge = item.scriptType ? `<span class="st-ao-pill">${escapeHtml(item.scriptType)}</span>` : '';
        const tagsHtml = (meta.tags || []).map((t) => `<span class="st-ao-pill">#${escapeHtml(t)}</span>`).join('');

        let previewHtml = '';
        if (tab === 'regex' && item.findRegex) {
            previewHtml = `<div class="st-ao-card-code" title="${escapeHtml(item.findRegex)}">/${escapeHtml(item.findRegex)}/</div>`;
        } else if (tab === 'scripts' && item.code) {
            previewHtml = `<div class="st-ao-card-code" title="${escapeHtml(item.code)}">${escapeHtml(item.code)}</div>`;
        }

        const $card = $(`
            <div class="st-ao-card ${item.active ? 'is-active' : ''} ${uiState.selectMode ? 'is-selectable' : ''} ${isSelected ? 'is-selected' : ''}">
                <div class="st-ao-card-head">
                    <div class="st-ao-card-title-wrap">
                        ${uiState.selectMode ? `<input type="checkbox" class="st-ao-card-checkbox" ${isSelected ? 'checked' : ''} />` : ''}
                        <div class="st-ao-card-title">${escapeHtml(item.title)}</div>
                    </div>
                    <button class="st-ao-star-btn ${meta.starred ? 'starred' : ''}" type="button" title="星标置顶">
                        <i class="fa-${meta.starred ? 'solid' : 'regular'} fa-star"></i>
                    </button>
                </div>
                <div class="st-ao-card-meta">
                    ${statusBadge}
                    <span class="st-ao-pill"><i class="fa-regular fa-folder fa-xs"></i>${escapeHtml(folderName)}</span>
                    ${scopeBadge}${depthBadge}${typeBadge}${tokenBadge}${tagsHtml}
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
                        <button class="st-ao-icon-btn danger st-ao-del-single" type="button" title="删除（自动备份到回收站）">
                            <i class="fa-solid fa-trash-can"></i>
                        </button>` : ''}
                    </div>
                </div>
            </div>
        `);

        // 电脑端 Shift 连选 + 多选点击
        if (uiState.selectMode) {
            $card.on('click', (e) => {
                if ($(e.target).closest('button').length) return;
                handleRangeSelect(item.key, orderedKeys, e.shiftKey);
                renderBulkBar();
                renderContentOnly();
            });
        }

        // 电脑端右键菜单
        $card.on('contextmenu', (e) => {
            if (isMobileViewport()) return;
            e.preventDefault();
            const ctxActions = [
                { icon: 'fa-pen-to-square', label: '编辑分类/标签/备注', onClick: () => openMetaEditorModal(tab, item) },
                { icon: 'fa-star', label: meta.starred ? '取消星标' : '星标置顶', onClick: () => { setItemMeta(tab, item.key, { starred: !meta.starred }); renderModal(); } },
            ];
            if (tab === 'worldinfo') {
                ctxActions.unshift({ icon: 'fa-list', label: '管理世界书条目', onClick: () => openWorldBookDrilldown(item.title) });
            } else if (tab === 'presets') {
                ctxActions.unshift({ icon: 'fa-list', label: '管理预设提示词', onClick: () => openPresetDrilldown(item.title, item.apiId) });
            } else if (tab === 'regex' && isFeatureEnabled('regexTester')) {
                ctxActions.unshift({ icon: 'fa-flask', label: '在测试器中打开', onClick: () => openRegexTesterDrawer(item) });
            }
            if (item.deletable !== false) {
                ctxActions.push({ icon: 'fa-trash-can', label: '删除资源', danger: true, onClick: () => confirmAndDeleteItems(tab, [item]) });
            }
            showContextMenu(e.clientX, e.clientY, ctxActions);
        });

        // 手机端长按多选 + 左右滑动快捷操作
        bindCardGestures($card, {
            key: item.key,
            onSwipeRight: async () => {
                if (tab === 'worldinfo') { toggleWorldInfoActive(item.title); renderModal(); }
                else if (tab === 'presets') { applyPresetByName(item.title); renderModal(); }
                else if (tab === 'regex') { await toggleRegexItem(item); renderModal(); }
            },
            onSwipeLeft: () => {
                if (item.deletable !== false) confirmAndDeleteItems(tab, [item]);
            },
        });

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
            $pa.append(`<button class="st-ao-btn st-ao-btn-sm st-ao-btn-primary st-ao-wi-open" type="button"><i class="fa-solid fa-folder-open"></i><span>条目</span></button>`);
            $pa.append(`<button class="st-ao-btn st-ao-btn-sm st-ao-act-toggle" type="button">${item.active ? '禁用' : '启用'}</button>`);
            $pa.find('.st-ao-wi-open').on('click', (e) => { e.stopPropagation(); openWorldBookDrilldown(item.title); });
            $pa.find('.st-ao-act-toggle').on('click', (e) => { e.stopPropagation(); toggleWorldInfoActive(item.title); renderModal(); });
        } else if (tab === 'presets') {
            $pa.append(`<button class="st-ao-btn st-ao-btn-sm st-ao-btn-primary st-ao-pr-open" type="button"><i class="fa-solid fa-list-ul"></i><span>提示词</span></button>`);
            $pa.append(`<button class="st-ao-btn st-ao-btn-sm ${item.active ? 'st-ao-btn-active' : ''} st-ao-act-apply" type="button">${item.active ? '使用中' : '应用'}</button>`);
            $pa.find('.st-ao-pr-open').on('click', (e) => { e.stopPropagation(); openPresetDrilldown(item.title, item.apiId); });
            $pa.find('.st-ao-act-apply').on('click', (e) => { e.stopPropagation(); applyPresetByName(item.title); renderModal(); });
        } else if (tab === 'regex') {
            $pa.append(`<button class="st-ao-btn st-ao-btn-sm st-ao-act-rx-toggle" type="button">${item.active ? '禁用' : '启用'}</button>`);
            if (isFeatureEnabled('crossModule')) {
                $pa.append(`<button class="st-ao-btn st-ao-btn-sm st-ao-rx-scope" type="button" title="跨作用域一键移动"><i class="fa-solid fa-right-left"></i><span>迁移</span></button>`);
            }
            if (isFeatureEnabled('regexTester')) {
                $pa.append(`<button class="st-ao-icon-btn st-ao-rx-test" type="button" title="实时测试此正则"><i class="fa-solid fa-flask"></i></button>`);
            }
            $pa.find('.st-ao-act-rx-toggle').on('click', async (e) => { e.stopPropagation(); await toggleRegexItem(item); renderModal(); });
            $pa.find('.st-ao-rx-scope').on('click', (e) => { e.stopPropagation(); openRegexMoveScopeModal(item); });
            $pa.find('.st-ao-rx-test').on('click', (e) => { e.stopPropagation(); openRegexTesterDrawer(item); });
        } else if (tab === 'scripts') {
            $pa.append(`<button class="st-ao-btn st-ao-btn-sm st-ao-act-copy" type="button"><i class="fa-regular fa-copy"></i><span>复制</span></button>`);
            if (item.isVault) {
                $pa.append(`<button class="st-ao-btn st-ao-btn-sm st-ao-act-run" type="button"><i class="fa-solid fa-play"></i><span>执行</span></button>`);
                $pa.append(`<button class="st-ao-icon-btn st-ao-act-edit-sc" type="button" title="编辑脚本"><i class="fa-solid fa-code"></i></button>`);
            }
            $pa.find('.st-ao-act-copy').on('click', (e) => { e.stopPropagation(); copyText(item.code); });
            $pa.find('.st-ao-act-run').on('click', (e) => { e.stopPropagation(); runStScript(item.code); });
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

/* ============================================================================
 * 世界书条目管理视图（分组折叠、置顶/置底、PC拖拽排序、Token 预算、编辑分栏）
 * ========================================================================== */

async function openWorldBookDrilldown(bookName) {
    try {
        const data = await getWorldBookData(bookName);
        uiState.activeWorldBook = bookName;
        uiState.worldBookData = data;
        uiState.selectMode = false;
        uiState.selectedKeys.clear();
        uiState.editingTarget = null;
        uiState.virtualOffset = 0;
        renderModal();
    } catch (err) {
        notify('error', `读取世界书「${bookName}」失败：${err.message}`);
    }
}

function renderWorldBookEntriesView($content) {
    const entriesAll = getSortedWorldEntries(uiState.worldBookData);
    const totalTok = entriesAll.reduce((acc, e) => acc + e.tokens, 0);
    const enabledTok = entriesAll.filter((e) => e.enabled).reduce((acc, e) => acc + e.tokens, 0);
    renderTokenBudgetBar($content, totalTok, enabledTok, `世界书「${uiState.activeWorldBook}」`);

    const q = uiState.searchQuery.trim().toLowerCase();
    const filtered = entriesAll.filter((e) => {
        if (uiState.statusFilter === 'ENABLED' && !e.enabled) return false;
        if (uiState.statusFilter === 'DISABLED' && e.enabled) return false;
        if (q) {
            const hay = `${e.comment} ${e.keyList.join(' ')} ${e.content}`.toLowerCase();
            if (!hay.includes(q)) return false;
        }
        return true;
    });

    if (!filtered.length) {
        $content.append(`<div class="st-ao-empty"><i class="fa-regular fa-file-lines"></i><div>没有匹配的世界书条目</div></div>`);
        return;
    }

    const orderedKeys = filtered.map((e) => e.entryKey);
    const groups = new Map();
    for (const e of filtered) {
        let gName = '全部条目';
        if (uiState.wiGroupMode === 'keyword') gName = e.keyList[0] ? `触发词：${e.keyList[0]}` : '无触发词 / 常驻';
        else if (uiState.wiGroupMode === 'color') gName = e.color ? `颜色：${e.color}` : '默认颜色';
        if (!groups.has(gName)) groups.set(gName, []);
        groups.get(gName).push(e);
    }

    let draggedKey = null;

    for (const [gName, gEntries] of groups.entries()) {
        const groupKey = `wi_grp:${gName}`;
        const isCollapsed = uiState.wiGroupMode !== 'none' && uiState.expandedKeys.has(`collapsed:${groupKey}`);
        if (uiState.wiGroupMode !== 'none') {
            const $gh = $(`
                <div class="st-ao-group-header">
                    <span><i class="fa-solid fa-chevron-${isCollapsed ? 'right' : 'down'} fa-fw"></i> ${escapeHtml(gName)} (${gEntries.length})</span>
                </div>
            `);
            $gh.on('click', () => {
                const ck = `collapsed:${groupKey}`;
                if (uiState.expandedKeys.has(ck)) uiState.expandedKeys.delete(ck);
                else uiState.expandedKeys.add(ck);
                renderContentOnly();
            });
            $content.append($gh);
            if (isCollapsed) continue;
        }

        const $list = $('<div class="st-ao-entry-list"></div>');
        const useVirtual = uiState.wiGroupMode === 'none' && isFeatureEnabled('virtualScroll') && gEntries.length > VIRTUAL_THRESHOLD;
        const startIdx = useVirtual ? Math.min(uiState.virtualOffset, Math.max(0, gEntries.length - VIRTUAL_WINDOW)) : 0;
        const slice = useVirtual ? gEntries.slice(startIdx, startIdx + VIRTUAL_WINDOW) : gEntries;

        for (const e of slice) {
            const isSel = uiState.selectedKeys.has(e.entryKey);
            const isExp = uiState.expandedKeys.has(`wi_ent:${e.entryKey}`);
            const colorDot = e.color ? `<span class="st-ao-color-dot" style="background:${escapeHtml(e.color)}"></span>` : '';

            const $row = $(`
                <div class="st-ao-entry-card ${e.enabled ? 'is-active' : ''} ${isSel ? 'is-selected' : ''}" draggable="${!isMobileViewport()}">
                    <div class="st-ao-entry-head">
                        <div class="st-ao-card-title-wrap">
                            ${uiState.selectMode ? `<input type="checkbox" class="st-ao-card-checkbox" ${isSel ? 'checked' : ''} />` : ''}
                            ${!isMobileViewport() ? '<i class="fa-solid fa-grip-vertical st-ao-drag-handle" title="拖拽调整顺序"></i>' : ''}
                            ${colorDot}
                            <span class="st-ao-card-title">${escapeHtml(e.comment || `条目 #${e.entryKey}`)}</span>
                        </div>
                        <div class="st-ao-entry-badges">
                            ${isFeatureEnabled('tokenStats') ? `<span class="st-ao-pill">${e.tokens} tok</span>` : ''}
                            <span class="st-ao-pill">顺序 ${e.order}</span>
                            <span class="st-ao-pill">深度 ${e.depth}</span>
                            <span class="st-ao-pill ${e.enabled ? 'status-on' : 'status-off'}">${e.enabled ? '启用' : '禁用'}</span>
                        </div>
                    </div>
                    ${e.keyList.length ? `<div class="st-ao-entry-keys">关键词：${escapeHtml(e.keyList.join(', '))}</div>` : ''}
                    ${isExp ? `<div class="st-ao-entry-preview">${escapeHtml(e.content || '（空内容）')}</div>` : ''}
                    <div class="st-ao-card-actions">
                        <div class="st-ao-card-actions-left">
                            <button class="st-ao-btn st-ao-btn-sm st-ao-e-toggle" type="button">${e.enabled ? '禁用' : '启用'}</button>
                            <button class="st-ao-btn st-ao-btn-sm st-ao-e-edit" type="button"><i class="fa-solid fa-pen"></i><span>编辑</span></button>
                            <button class="st-ao-btn st-ao-btn-sm st-ao-e-exp" type="button">${isExp ? '收起' : '展开'}</button>
                        </div>
                        <div class="st-ao-card-actions-right">
                            <button class="st-ao-icon-btn st-ao-e-top" type="button" title="移到最前"><i class="fa-solid fa-angles-up"></i></button>
                            <button class="st-ao-icon-btn st-ao-e-bottom" type="button" title="移到最后"><i class="fa-solid fa-angles-down"></i></button>
                        </div>
                    </div>
                </div>
            `);

            // 电脑端拖拽排序
            $row.on('dragstart', () => { draggedKey = e.entryKey; $row.addClass('dragging'); });
            $row.on('dragend', () => { $row.removeClass('dragging'); });
            $row.on('dragover', (ev) => { ev.preventDefault(); });
            $row.on('drop', async (ev) => {
                ev.preventDefault();
                if (draggedKey && draggedKey !== e.entryKey) {
                    await reorderWorldEntryDrag(uiState.activeWorldBook, uiState.worldBookData, draggedKey, e.entryKey);
                    notify('success', '已更新条目顺序');
                    renderContentOnly();
                }
            });

            if (uiState.selectMode) {
                $row.on('click', (ev) => {
                    if ($(ev.target).closest('button').length) return;
                    handleRangeSelect(e.entryKey, orderedKeys, ev.shiftKey);
                    renderBulkBar();
                    renderContentOnly();
                });
            }

            $row.find('.st-ao-e-toggle').on('click', async (ev) => {
                ev.stopPropagation();
                uiState.worldBookData.entries[e.entryKey].disable = e.enabled;
                await saveWorldBookData(uiState.activeWorldBook, uiState.worldBookData, `切换条目「${e.comment || e.entryKey}」状态`);
                renderContentOnly();
            });
            $row.find('.st-ao-e-exp').on('click', (ev) => {
                ev.stopPropagation();
                const ek = `wi_ent:${e.entryKey}`;
                if (uiState.expandedKeys.has(ek)) uiState.expandedKeys.delete(ek);
                else uiState.expandedKeys.add(ek);
                renderContentOnly();
            });
            $row.find('.st-ao-e-top').on('click', async (ev) => {
                ev.stopPropagation();
                await moveWorldEntryEdge(uiState.activeWorldBook, uiState.worldBookData, e.entryKey, 'top');
                notify('success', '已移到最前');
                renderContentOnly();
            });
            $row.find('.st-ao-e-bottom').on('click', async (ev) => {
                ev.stopPropagation();
                await moveWorldEntryEdge(uiState.activeWorldBook, uiState.worldBookData, e.entryKey, 'bottom');
                notify('success', '已移到最后');
                renderContentOnly();
            });
            $row.find('.st-ao-e-edit').on('click', (ev) => {
                ev.stopPropagation();
                uiState.editingTarget = { type: 'wi_entry', entryKey: e.entryKey };
                renderInspector();
            });

            $list.append($row);
        }
        $content.append($list);
    }
}

/* ============================================================================
 * 预设提示词管理视图（Token 统计、开关方案、跨预设复制、分栏/抽屉编辑）
 * ========================================================================== */

async function openPresetDrilldown(presetName, apiId = '') {
    try {
        const data = await getPresetData(presetName, apiId);
        uiState.activePresetName = presetName;
        uiState.presetData = data;
        uiState.selectMode = false;
        uiState.selectedKeys.clear();
        uiState.editingTarget = null;
        renderModal();
    } catch (err) {
        notify('error', `读取预设「${presetName}」失败：${err.message}`);
    }
}

function renderPresetPromptsView($content) {
    const promptsAll = extractPresetPrompts(uiState.presetData);
    const totalTok = promptsAll.reduce((acc, p) => acc + p.tokens, 0);
    const enabledTok = promptsAll.filter((p) => p.enabled).reduce((acc, p) => acc + p.tokens, 0);
    renderTokenBudgetBar($content, totalTok, enabledTok, `预设「${uiState.activePresetName}」`);

    const q = uiState.searchQuery.trim().toLowerCase();
    const filtered = promptsAll.filter((p) => {
        if (uiState.statusFilter === 'ENABLED' && !p.enabled) return false;
        if (uiState.statusFilter === 'DISABLED' && p.enabled) return false;
        if (q && !`${p.name} ${p.identifier} ${p.content}`.toLowerCase().includes(q)) return false;
        return true;
    });

    if (!filtered.length) {
        $content.append(`<div class="st-ao-empty"><i class="fa-regular fa-file-lines"></i><div>该预设中没有匹配的提示词条目</div></div>`);
        return;
    }

    const orderedKeys = filtered.map((p) => p.identifier);
    const $list = $('<div class="st-ao-entry-list"></div>');

    for (const p of filtered) {
        const isSel = uiState.selectedKeys.has(p.identifier);
        const isExp = uiState.expandedKeys.has(`pr_ent:${p.identifier}`);

        const $row = $(`
            <div class="st-ao-entry-card ${p.enabled ? 'is-active' : ''} ${isSel ? 'is-selected' : ''}">
                <div class="st-ao-entry-head">
                    <div class="st-ao-card-title-wrap">
                        ${uiState.selectMode ? `<input type="checkbox" class="st-ao-card-checkbox" ${isSel ? 'checked' : ''} />` : ''}
                        <span class="st-ao-card-title">${escapeHtml(p.name)}</span>
                    </div>
                    <div class="st-ao-entry-badges">
                        <span class="st-ao-pill">${escapeHtml(p.role)}</span>
                        ${isFeatureEnabled('tokenStats') ? `<span class="st-ao-pill">${p.tokens} tok</span>` : ''}
                        <span class="st-ao-pill ${p.enabled ? 'status-on' : 'status-off'}">${p.enabled ? '启用' : '禁用'}</span>
                    </div>
                </div>
                ${isExp ? `<div class="st-ao-entry-preview">${escapeHtml(p.content || '（系统占位符 / 空内容）')}</div>` : ''}
                <div class="st-ao-card-actions">
                    <div class="st-ao-card-actions-left">
                        <button class="st-ao-btn st-ao-btn-sm st-ao-p-toggle" type="button">${p.enabled ? '禁用' : '启用'}</button>
                        <button class="st-ao-btn st-ao-btn-sm st-ao-p-edit" type="button"><i class="fa-solid fa-pen"></i><span>编辑</span></button>
                        <button class="st-ao-btn st-ao-btn-sm st-ao-p-exp" type="button">${isExp ? '收起' : '展开'}</button>
                    </div>
                </div>
            </div>
        `);

        if (uiState.selectMode) {
            $row.on('click', (ev) => {
                if ($(ev.target).closest('button').length) return;
                handleRangeSelect(p.identifier, orderedKeys, ev.shiftKey);
                renderBulkBar();
                renderContentOnly();
            });
        }

        $row.find('.st-ao-p-toggle').on('click', async (ev) => {
            ev.stopPropagation();
            setPresetPromptEnabled(uiState.presetData, p.identifier, !p.enabled);
            await savePresetData(uiState.activePresetName, uiState.presetData, '', `切换提示词「${p.name}」状态`);
            renderContentOnly();
        });
        $row.find('.st-ao-p-exp').on('click', (ev) => {
            ev.stopPropagation();
            const pk = `pr_ent:${p.identifier}`;
            if (uiState.expandedKeys.has(pk)) uiState.expandedKeys.delete(pk);
            else uiState.expandedKeys.add(pk);
            renderContentOnly();
        });
        $row.find('.st-ao-p-edit').on('click', (ev) => {
            ev.stopPropagation();
            uiState.editingTarget = { type: 'preset_prompt', identifier: p.identifier };
            renderInspector();
        });

        $list.append($row);
    }

    $content.append($list);
}

/* ============================================================================
 * 响应式编辑器：电脑端右侧分栏 / 手机端底部全屏抽屉
 * ========================================================================== */

function renderInspector() {
    const $ins = $('#st-ao-inspector').empty();
    if (!uiState.editingTarget) {
        $ins.addClass('st-ao-hidden');
        return;
    }
    $ins.removeClass('st-ao-hidden');

    if (uiState.editingTarget.type === 'wi_entry' && uiState.worldBookData) {
        const key = uiState.editingTarget.entryKey;
        const entry = uiState.worldBookData.entries[key];
        if (!entry) return $ins.addClass('st-ao-hidden');

        const colors = ['', '#ef4444', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6', '#ec4899'];
        const curColor = entry.extensions?.st_ao_color || '';

        $ins.html(`
            <div class="st-ao-inspector-head">
                <strong>编辑世界书条目</strong>
                <button id="st-ao-ins-close" class="st-ao-icon-btn" type="button"><i class="fa-solid fa-xmark"></i></button>
            </div>
            <div class="st-ao-inspector-body">
                <div class="st-ao-form-group">
                    <label>条目标题 / 备注</label>
                    <input id="st-ao-ie-comment" class="st-ao-input" value="${escapeHtml(entry.comment || '')}" />
                </div>
                <div class="st-ao-form-group">
                    <label>触发关键词（英文逗号分隔）</label>
                    <input id="st-ao-ie-keys" class="st-ao-input" value="${escapeHtml((entry.key || []).join(', '))}" />
                </div>
                <div class="st-ao-form-row">
                    <div class="st-ao-form-group"><label>位置 (Position)</label><input id="st-ao-ie-pos" class="st-ao-input" type="number" value="${entry.position ?? 0}" /></div>
                    <div class="st-ao-form-group"><label>深度 (Depth)</label><input id="st-ao-ie-depth" class="st-ao-input" type="number" value="${entry.depth ?? 4}" /></div>
                    <div class="st-ao-form-group"><label>顺序 (Order)</label><input id="st-ao-ie-order" class="st-ao-input" type="number" value="${entry.order ?? 100}" /></div>
                </div>
                <div class="st-ao-form-group">
                    <label>颜色标签（用于分组）</label>
                    <select id="st-ao-ie-color" class="st-ao-select">
                        ${colors.map((c) => `<option value="${c}" ${curColor === c ? 'selected' : ''}>${c || '默认无色'}</option>`).join('')}
                    </select>
                </div>
                <div class="st-ao-form-group">
                    <label>条目内容（估算 <span id="st-ao-ie-tok">${estimateTokens(entry.content || '')}</span> tokens）</label>
                    <textarea id="st-ao-ie-content" class="st-ao-textarea" style="min-height:200px;"></textarea>
                </div>
            </div>
            <div class="st-ao-inspector-foot">
                <button id="st-ao-ie-save" class="st-ao-btn st-ao-btn-primary" type="button">保存修改</button>
            </div>
        `);

        $ins.find('#st-ao-ie-content').val(entry.content || '').on('input', function () {
            $ins.find('#st-ao-ie-tok').text(estimateTokens($(this).val()));
        });
        $ins.find('#st-ao-ins-close').on('click', () => { uiState.editingTarget = null; renderInspector(); });
        $ins.find('#st-ao-ie-save').on('click', async () => {
            entry.comment = $ins.find('#st-ao-ie-comment').val().trim();
            entry.key = $ins.find('#st-ao-ie-keys').val().split(/[,，]/).map((s) => s.trim()).filter(Boolean);
            entry.position = Number($ins.find('#st-ao-ie-pos').val()) || 0;
            entry.depth = Number($ins.find('#st-ao-ie-depth').val()) || 4;
            entry.order = Number($ins.find('#st-ao-ie-order').val()) || 100;
            if (!entry.extensions) entry.extensions = {};
            entry.extensions.st_ao_color = $ins.find('#st-ao-ie-color').val() || '';
            entry.content = $ins.find('#st-ao-ie-content').val();
            await saveWorldBookData(uiState.activeWorldBook, uiState.worldBookData, `编辑条目「${entry.comment || key}」`);
            notify('success', '条目已保存（已自动备份快照）');
            renderContentOnly();
        });
    } else if (uiState.editingTarget.type === 'preset_prompt' && uiState.presetData) {
        const id = uiState.editingTarget.identifier;
        const promptObj = (uiState.presetData.prompts || []).find((p) => p.identifier === id);
        if (!promptObj) return $ins.addClass('st-ao-hidden');

        $ins.html(`
            <div class="st-ao-inspector-head">
                <strong>编辑提示词</strong>
                <button id="st-ao-ins-close" class="st-ao-icon-btn" type="button"><i class="fa-solid fa-xmark"></i></button>
            </div>
            <div class="st-ao-inspector-body">
                <div class="st-ao-form-group">
                    <label>名称</label>
                    <input id="st-ao-ip-name" class="st-ao-input" value="${escapeHtml(promptObj.name || '')}" />
                </div>
                <div class="st-ao-form-row">
                    <div class="st-ao-form-group">
                        <label>角色 (Role)</label>
                        <select id="st-ao-ip-role" class="st-ao-select">
                            <option value="system" ${promptObj.role === 'system' ? 'selected' : ''}>system</option>
                            <option value="user" ${promptObj.role === 'user' ? 'selected' : ''}>user</option>
                            <option value="assistant" ${promptObj.role === 'assistant' ? 'selected' : ''}>assistant</option>
                        </select>
                    </div>
                    <div class="st-ao-form-group"><label>深度</label><input id="st-ao-ip-depth" class="st-ao-input" type="number" value="${promptObj.injection_depth ?? 4}" /></div>
                </div>
                <div class="st-ao-form-group">
                    <label>内容（估算 <span id="st-ao-ip-tok">${estimateTokens(promptObj.content || '')}</span> tokens）</label>
                    <textarea id="st-ao-ip-content" class="st-ao-textarea" style="min-height:240px;"></textarea>
                </div>
            </div>
            <div class="st-ao-inspector-foot">
                <button id="st-ao-ip-save" class="st-ao-btn st-ao-btn-primary" type="button">保存提示词</button>
            </div>
        `);

        $ins.find('#st-ao-ip-content').val(promptObj.content || '').on('input', function () {
            $ins.find('#st-ao-ip-tok').text(estimateTokens($(this).val()));
        });
        $ins.find('#st-ao-ins-close').on('click', () => { uiState.editingTarget = null; renderInspector(); });
        $ins.find('#st-ao-ip-save').on('click', async () => {
            promptObj.name = $ins.find('#st-ao-ip-name').val().trim();
            promptObj.role = $ins.find('#st-ao-ip-role').val();
            promptObj.injection_depth = Number($ins.find('#st-ao-ip-depth').val()) || 4;
            promptObj.content = $ins.find('#st-ao-ip-content').val();
            await savePresetData(uiState.activePresetName, uiState.presetData, '', `编辑提示词「${promptObj.name}」`);
            notify('success', '提示词已保存（已自动备份快照）');
            renderContentOnly();
        });
    }
}

/* ============================================================================
 * 1. 全局搜索视图 / 8. 问题检查视图 / 9. 预设 Diff 视图 / 3. 快照回收站视图
 * ========================================================================== */

function renderGlobalSearchView($content) {
    const hits = runGlobalSearch(uiState.searchQuery, uiState.statusFilter);
    if (!hits.length) {
        $content.html(`<div class="st-ao-empty"><i class="fa-solid fa-magnifying-glass"></i><div>未找到匹配项，试试输入名称、标签或正则关键词</div></div>`);
        return;
    }

    const $list = $('<div class="st-ao-entry-list"></div>');
    for (const h of hits) {
        const $row = $(`
            <div class="st-ao-entry-card ${h.item.active ? 'is-active' : ''}">
                <div class="st-ao-entry-head">
                    <div class="st-ao-card-title-wrap">
                        <span class="st-ao-pill pill-scope">${escapeHtml(h.moduleLabel)}</span>
                        <span class="st-ao-card-title">${escapeHtml(h.item.title)}</span>
                    </div>
                    <span class="st-ao-pill ${h.item.active ? 'status-on' : 'status-off'}">${h.item.active ? '已启用' : '未启用'}</span>
                </div>
                ${h.snippet ? `<div class="st-ao-card-code">${escapeHtml(h.snippet)}</div>` : ''}
                <div class="st-ao-card-actions">
                    <button class="st-ao-btn st-ao-btn-sm st-ao-gs-jump" type="button">跳转到所在模块</button>
                </div>
            </div>
        `);
        $row.find('.st-ao-gs-jump').on('click', () => {
            uiState.activeTab = h.module;
            uiState.activeFolder = 'ALL';
            uiState.searchQuery = h.item.title;
            renderModal();
        });
        $list.append($row);
    }
    $content.append($list);
}

function renderDiagnosticsView($content) {
    if (!uiState.diagnosticIssues.length) {
        $content.html(`<div class="st-ao-empty"><i class="fa-solid fa-circle-check"></i><div>点击上方「立即扫描全部问题」开始检查，或当前未发现明显问题</div></div>`);
        return;
    }

    const $list = $('<div class="st-ao-entry-list"></div>');
    for (const iss of uiState.diagnosticIssues) {
        const sevCls = iss.severity === 'error' ? 'st-ao-sev-err' : (iss.severity === 'warn' ? 'st-ao-sev-warn' : 'st-ao-sev-info');
        $list.append(`
            <div class="st-ao-entry-card ${sevCls}">
                <div class="st-ao-entry-head">
                    <span class="st-ao-card-title">${escapeHtml(iss.category)} · ${escapeHtml(iss.source)}</span>
                    <span class="st-ao-pill">${escapeHtml(iss.severity.toUpperCase())}</span>
                </div>
                <div class="st-ao-card-note" style="-webkit-line-clamp:none;">${escapeHtml(iss.detail)}</div>
            </div>
        `);
    }
    $content.append($list);
}

async function renderDiffView() {
    const $content = $('#st-ao-content').empty();
    if (!uiState.diffLeftPreset || !uiState.diffRightPreset) {
        $content.html(`<div class="st-ao-empty"><i class="fa-solid fa-code-compare"></i><div>请在上方选择两份预设进行对比</div></div>`);
        return;
    }
    $content.html(`<div class="st-ao-empty"><i class="fa-solid fa-spinner fa-spin"></i><div>正在加载两份预设并计算差异...</div></div>`);

    try {
        const [leftData, rightData] = await Promise.all([
            getPresetData(uiState.diffLeftPreset),
            getPresetData(uiState.diffRightPreset),
        ]);
        const diffs = computePresetDiff(leftData, rightData)
            .filter((d) => !uiState.diffOnlyChanges || d.status !== 'same');

        $content.empty();
        if (!diffs.length) {
            $content.html(`<div class="st-ao-empty"><i class="fa-solid fa-equals"></i><div>两份预设在当前筛选条件下完全一致</div></div>`);
            return;
        }

        const $list = $('<div class="st-ao-diff-list"></div>');
        for (const d of diffs) {
            $list.append(`
                <div class="st-ao-diff-item diff-${d.status}">
                    <div class="st-ao-diff-head">
                        <strong>[${escapeHtml(d.category)}] ${escapeHtml(d.key)}</strong>
                        <span class="st-ao-pill">${d.status === 'added' ? '仅右侧有' : d.status === 'removed' ? '仅左侧有' : d.status === 'modified' ? '有差异' : '相同'}</span>
                    </div>
                    <div class="st-ao-diff-cols">
                        <div class="st-ao-diff-col"><small>${escapeHtml(uiState.diffLeftPreset)}</small><pre>${escapeHtml(d.left)}</pre></div>
                        <div class="st-ao-diff-col"><small>${escapeHtml(uiState.diffRightPreset)}</small><pre>${escapeHtml(d.right)}</pre></div>
                    </div>
                </div>
            `);
        }
        $content.append($list);
    } catch (err) {
        $content.html(`<div class="st-ao-empty"><i class="fa-solid fa-triangle-exclamation"></i><div>对比失败：${escapeHtml(err.message)}</div></div>`);
    }
}

function renderHistoryView($content) {
    const s = getSettings();
    $content.append(`<h4 class="st-ao-section-h4"><i class="fa-solid fa-clock-rotate-left"></i> 自动修改快照 (${s.snapshots.length})</h4>`);
    if (!s.snapshots.length) {
        $content.append(`<p style="opacity:0.6;font-size:0.86em;">暂无自动快照，编辑世界书/预设或批量改动时会自动记录。</p>`);
    } else {
        const $snapList = $('<div class="st-ao-entry-list"></div>');
        for (const snap of s.snapshots) {
            const $row = $(`
                <div class="st-ao-entry-card">
                    <div class="st-ao-entry-head">
                        <span class="st-ao-card-title">${escapeHtml(snap.label)}</span>
                        <span class="st-ao-pill">${escapeHtml(formatTime(snap.timestamp))}</span>
                    </div>
                    <div class="st-ao-card-actions">
                        <button class="st-ao-btn st-ao-btn-sm st-ao-btn-primary st-ao-snap-rb" type="button"><i class="fa-solid fa-rotate-left"></i><span>一键回滚</span></button>
                    </div>
                </div>
            `);
            $row.find('.st-ao-snap-rb').on('click', async () => {
                if (!confirm(`确定回滚到快照「${snap.label}」？`)) return;
                await rollbackSnapshot(snap.id);
                renderModal();
            });
            $snapList.append($row);
        }
        $content.append($snapList);
    }

    $content.append(`<h4 class="st-ao-section-h4" style="margin-top:18px;"><i class="fa-solid fa-trash-arrow-up"></i> 回收站 (${s.recycleBin.length})</h4>`);
    if (!s.recycleBin.length) {
        $content.append(`<p style="opacity:0.6;font-size:0.86em;">回收站为空。</p>`);
    } else {
        const $binList = $('<div class="st-ao-entry-list"></div>');
        for (const b of s.recycleBin) {
            const $row = $(`
                <div class="st-ao-entry-card">
                    <div class="st-ao-entry-head">
                        <span class="st-ao-card-title">[${escapeHtml(b.type)}] ${escapeHtml(b.title)}</span>
                        <span class="st-ao-pill">${escapeHtml(formatTime(b.deletedAt))}</span>
                    </div>
                    <div class="st-ao-card-actions">
                        <button class="st-ao-btn st-ao-btn-sm st-ao-btn-primary st-ao-bin-res" type="button"><i class="fa-solid fa-trash-arrow-up"></i><span>恢复资源</span></button>
                    </div>
                </div>
            `);
            $row.find('.st-ao-bin-res').on('click', async () => {
                await restoreRecycleItem(b.id);
                renderModal();
            });
            $binList.append($row);
        }
        $content.append($binList);
    }
}

/* ============================================================================
 * 5. 正则实时测试器 / 6. 跨作用域移动 / 选择性导入
 * ========================================================================== */

function openRegexTesterDrawer(initialItem = null) {
    const allRegex = fetchRegexItems();
    const initialFind = initialItem?.findRegex || allRegex[0]?.findRegex || '/\\*(.*?)\\*/g';
    const initialRep = initialItem?.replaceString ?? allRegex[0]?.replaceString ?? '<em>$1</em>';

    const $sub = $(`
        <div class="st-ao-submodal-overlay">
            <div class="st-ao-submodal" style="width:min(680px,100%);">
                <h4><i class="fa-solid fa-flask" style="margin-right:6px;"></i>正则实时测试器</h4>
                <div class="st-ao-form-group">
                    <label>快速载入已有正则</label>
                    <select id="st-ao-rt-pick" class="st-ao-select">
                        <option value="">（手动输入）</option>
                        ${allRegex.map((r) => `<option value="${escapeHtml(r.key)}" ${initialItem?.key === r.key ? 'selected' : ''}>[${escapeHtml(r.scope)}] ${escapeHtml(r.title)}</option>`).join('')}
                    </select>
                </div>
                <div class="st-ao-form-row">
                    <div class="st-ao-form-group" style="flex:1;">
                        <label>查找正则 (Find Regex)</label>
                        <input id="st-ao-rt-find" class="st-ao-input" style="font-family:monospace;" value="${escapeHtml(initialFind)}" />
                    </div>
                    <div class="st-ao-form-group" style="flex:1;">
                        <label>替换为 (Replace With)</label>
                        <input id="st-ao-rt-rep" class="st-ao-input" style="font-family:monospace;" value="${escapeHtml(initialRep)}" />
                    </div>
                </div>
                <div class="st-ao-form-group">
                    <label>测试样本文本</label>
                    <textarea id="st-ao-rt-sample" class="st-ao-textarea" style="min-height:90px;"></textarea>
                </div>
                <div id="st-ao-rt-status" class="st-ao-rt-status"></div>
                <div class="st-ao-form-group">
                    <label>匹配高亮预览</label>
                    <div id="st-ao-rt-highlight" class="st-ao-rt-box"></div>
                </div>
                <div class="st-ao-form-group">
                    <label>替换后输出</label>
                    <pre id="st-ao-rt-output" class="st-ao-rt-box"></pre>
                </div>
                <div class="st-ao-submodal-footer">
                    <button id="st-ao-rt-close" class="st-ao-btn st-ao-btn-primary" type="button">关闭</button>
                </div>
            </div>
        </div>
    `);

    $sub.find('#st-ao-rt-sample').val(uiState.regexTestSample);
    $('body').append($sub);

    function runLive() {
        const find = $sub.find('#st-ao-rt-find').val();
        const rep = $sub.find('#st-ao-rt-rep').val();
        const sample = $sub.find('#st-ao-rt-sample').val();
        uiState.regexTestSample = sample;

        const res = runRegexTest(find, rep, sample);
        if (res.error) {
            $sub.find('#st-ao-rt-status').html(`<span style="color:#dc2626;"><i class="fa-solid fa-circle-xmark"></i> 语法错误：${escapeHtml(res.error)}</span>`);
            $sub.find('#st-ao-rt-highlight').text(sample);
            $sub.find('#st-ao-rt-output').text(sample);
            return;
        }
        $sub.find('#st-ao-rt-status').html(`<span style="color:#16a34a;"><i class="fa-solid fa-circle-check"></i> 匹配成功：共命中 <b>${res.matchCount}</b> 处</span>`);
        let html = '';
        let last = 0;
        for (const m of res.matches) {
            html += escapeHtml(sample.slice(last, m.start));
            html += `<mark class="st-ao-mark">${escapeHtml(m.text)}</mark>`;
            last = m.end;
        }
        html += escapeHtml(sample.slice(last));
        $sub.find('#st-ao-rt-highlight').html(html);
        $sub.find('#st-ao-rt-output').text(res.replaced);
    }

    $sub.find('#st-ao-rt-pick').on('change', function () {
        const found = allRegex.find((r) => r.key === $(this).val());
        if (found) {
            $sub.find('#st-ao-rt-find').val(found.findRegex);
            $sub.find('#st-ao-rt-rep').val(found.replaceString);
            runLive();
        }
    });
    $sub.find('#st-ao-rt-find, #st-ao-rt-rep, #st-ao-rt-sample').on('input', runLive);
    $sub.find('#st-ao-rt-close').on('click', () => $sub.remove());
    runLive();
}

function openRegexMoveScopeModal(item) {
    const $sub = $(`
        <div class="st-ao-submodal-overlay">
            <div class="st-ao-submodal">
                <h4>跨作用域移动正则：${escapeHtml(item.title)}</h4>
                <div style="font-size:0.86em;opacity:0.8;">当前作用域：<b>${escapeHtml(item.scope)}</b></div>
                <div class="st-ao-form-group">
                    <label>选择目标作用域</label>
                    <select id="st-ao-rm-target" class="st-ao-select">
                        <option value="global" ${item.scopeType === 'global' ? 'disabled' : ''}>全局正则 (Global)</option>
                        <option value="preset" ${item.scopeType === 'preset' ? 'disabled' : ''}>当前预设正则 (Preset)</option>
                        <option value="scoped" ${item.scopeType === 'scoped' ? 'disabled' : ''}>当前角色局部正则 (Scoped)</option>
                    </select>
                </div>
                <div class="st-ao-submodal-footer">
                    <button id="st-ao-rm-cancel" class="st-ao-btn" type="button">取消</button>
                    <button id="st-ao-rm-ok" class="st-ao-btn st-ao-btn-primary" type="button">一键移动</button>
                </div>
            </div>
        </div>
    `);
    $('body').append($sub);
    $sub.find('#st-ao-rm-cancel').on('click', () => $sub.remove());
    $sub.find('#st-ao-rm-ok').on('click', async () => {
        const target = $sub.find('#st-ao-rm-target').val();
        const ok = await moveRegexScope(item, target);
        $sub.remove();
        if (ok) {
            notify('success', `已将「${item.title}」移动到目标作用域`);
            renderModal();
        }
    });
}

function openSelectiveRegexImport() {
    pickJsonFile((parsed) => {
        const list = (Array.isArray(parsed) ? parsed : [parsed]).filter((x) => x && typeof x === 'object' && 'findRegex' in x);
        if (!list.length) return notify('warning', 'JSON 中未发现有效正则脚本');

        const rows = list.map((r, i) => `
            <label class="checkbox_label" style="display:flex;align-items:center;gap:8px;padding:4px 0;">
                <input type="checkbox" class="st-ao-sri-chk" value="${i}" checked />
                <span>${escapeHtml(r.scriptName || `正则 #${i + 1}`)} <small style="opacity:0.65;">/${escapeHtml(r.findRegex)}/</small></span>
            </label>
        `).join('');

        const $sub = $(`
            <div class="st-ao-submodal-overlay">
                <div class="st-ao-submodal">
                    <h4>选择性导入正则（共 ${list.length} 条）</h4>
                    <div class="st-ao-form-group">
                        <label>导入到哪个作用域</label>
                        <select id="st-ao-sri-scope" class="st-ao-select">
                            <option value="global">全局正则 (Global)</option>
                            <option value="preset">当前预设正则 (Preset)</option>
                            <option value="scoped">当前角色局部正则 (Scoped)</option>
                        </select>
                    </div>
                    <div style="max-height:220px;overflow-y:auto;border:1px solid color-mix(in srgb,currentColor 14%,transparent);border-radius:7px;padding:8px;">
                        ${rows}
                    </div>
                    <div class="st-ao-submodal-footer">
                        <button id="st-ao-sri-cancel" class="st-ao-btn" type="button">取消</button>
                        <button id="st-ao-sri-ok" class="st-ao-btn st-ao-btn-primary" type="button">导入已选</button>
                    </div>
                </div>
            </div>
        `);
        $('body').append($sub);
        $sub.find('#st-ao-sri-cancel').on('click', () => $sub.remove());
        $sub.find('#st-ao-sri-ok').on('click', async () => {
            const scope = $sub.find('#st-ao-sri-scope').val();
            const indices = $sub.find('.st-ao-sri-chk:checked').map((_, el) => Number($(el).val())).get();
            const picked = indices.map((i) => ({ ...deepClone(list[i]), id: uid('rx') }));
            if (!picked.length) return notify('warning', '请至少勾选一条正则');

            const ctx = getContextSafe();
            if (scope === 'global') {
                if (!Array.isArray(ctx.extensionSettings.regex)) ctx.extensionSettings.regex = [];
                ctx.extensionSettings.regex.push(...picked);
            } else if (scope === 'preset') {
                const pm = getActivePresetManager();
                const cur = pm?.readPresetExtensionField?.({ path: 'regex_scripts' }) || [];
                await persistPresetRegexList([...(Array.isArray(cur) ? cur : []), ...picked]);
            } else if (scope === 'scoped') {
                const charObj = ctx.characterId !== undefined ? ctx.characters?.[ctx.characterId] : null;
                if (!charObj) return notify('warning', '请先打开一个角色聊天');
                if (!charObj.data.extensions) charObj.data.extensions = {};
                if (!Array.isArray(charObj.data.extensions.regex_scripts)) charObj.data.extensions.regex_scripts = [];
                charObj.data.extensions.regex_scripts.push(...picked);
                if (typeof ctx.saveCharacterDebounced === 'function') ctx.saveCharacterDebounced();
            }
            saveSettings();
            $sub.remove();
            notify('success', `成功导入 ${picked.length} 条正则`);
            renderModal();
        });
    });
}

/* ============================================================================
 * 预设开关方案 / 跨书复制 / 跨预设复制 / 批量改位置深度顺序
 * ========================================================================== */

function openPresetSchemesModal() {
    const s = getSettings();
    const pName = uiState.activePresetName;
    if (!pName || !uiState.presetData) return;
    if (!Array.isArray(s.presetSchemes[pName])) s.presetSchemes[pName] = [];
    const schemes = s.presetSchemes[pName];

    const renderList = () => schemes.length
        ? schemes.map((sc) => `
            <div class="st-ao-entry-card" style="padding:10px;">
                <div class="st-ao-entry-head">
                    <strong>${escapeHtml(sc.name)}</strong>
                    <span class="st-ao-pill">启用 ${sc.enabledIds.length} 项</span>
                </div>
                <div class="st-ao-card-actions">
                    <button class="st-ao-btn st-ao-btn-sm st-ao-btn-primary st-ao-sc-apply" data-id="${sc.id}" type="button">一键应用</button>
                    <button class="st-ao-icon-btn danger st-ao-sc-del" data-id="${sc.id}" type="button"><i class="fa-solid fa-trash-can"></i></button>
                </div>
            </div>
        `).join('')
        : '<small style="opacity:0.65;">暂无已保存的开关方案，可将当前勾选状态保存为方案。</small>';

    const $sub = $(`
        <div class="st-ao-submodal-overlay">
            <div class="st-ao-submodal">
                <h4>预设「${escapeHtml(pName)}」开关方案</h4>
                <div class="st-ao-form-row">
                    <input id="st-ao-ps-name" class="st-ao-input" placeholder="输入方案名（如：纯剧情模式 / 破甲全开）" />
                    <button id="st-ao-ps-save" class="st-ao-btn st-ao-btn-primary" type="button">保存当前组合</button>
                </div>
                <div id="st-ao-ps-list" class="st-ao-entry-list">${renderList()}</div>
                <div class="st-ao-submodal-footer">
                    <button id="st-ao-ps-close" class="st-ao-btn" type="button">关闭</button>
                </div>
            </div>
        </div>
    `);
    $('body').append($sub);

    $sub.find('#st-ao-ps-save').on('click', () => {
        const name = $sub.find('#st-ao-ps-name').val().trim();
        if (!name) return notify('warning', '请填写方案名称');
        const enabledIds = extractPresetPrompts(uiState.presetData).filter((p) => p.enabled).map((p) => p.identifier);
        schemes.push({ id: uid('sch'), name, enabledIds });
        saveSettings();
        $sub.find('#st-ao-ps-name').val('');
        $sub.find('#st-ao-ps-list').html(renderList());
        notify('success', `已保存开关方案「${name}」`);
    });

    $sub.on('click', '.st-ao-sc-apply', async function () {
        const id = $(this).data('id');
        const sc = schemes.find((x) => x.id === id);
        if (!sc) return;
        const set = new Set(sc.enabledIds);
        for (const p of extractPresetPrompts(uiState.presetData)) {
            setPresetPromptEnabled(uiState.presetData, p.identifier, set.has(p.identifier));
        }
        await savePresetData(pName, uiState.presetData, '', `应用开关方案「${sc.name}」`);
        notify('success', `已一键切换为「${sc.name}」`);
        $sub.remove();
        renderModal();
    });

    $sub.on('click', '.st-ao-sc-del', function () {
        const id = $(this).data('id');
        s.presetSchemes[pName] = schemes.filter((x) => x.id !== id);
        saveSettings();
        $sub.remove();
        openPresetSchemesModal();
    });

    $sub.find('#st-ao-ps-close').on('click', () => $sub.remove());
}

function openBatchWorldEntryPositionModal(selectedEntries) {
    const $sub = $(`
        <div class="st-ao-submodal-overlay">
            <div class="st-ao-submodal">
                <h4>批量修改 ${selectedEntries.length} 条条目的位置/深度/顺序</h4>
                <small style="opacity:0.7;">留空表示不修改该字段</small>
                <div class="st-ao-form-row">
                    <div class="st-ao-form-group"><label>位置 (Position)</label><input id="st-ao-bp-pos" class="st-ao-input" type="number" placeholder="留空不改" /></div>
                    <div class="st-ao-form-group"><label>深度 (Depth)</label><input id="st-ao-bp-depth" class="st-ao-input" type="number" placeholder="留空不改" /></div>
                    <div class="st-ao-form-group"><label>顺序 (Order)</label><input id="st-ao-bp-order" class="st-ao-input" type="number" placeholder="留空不改" /></div>
                </div>
                <div class="st-ao-submodal-footer">
                    <button id="st-ao-bp-cancel" class="st-ao-btn" type="button">取消</button>
                    <button id="st-ao-bp-ok" class="st-ao-btn st-ao-btn-primary" type="button">应用修改</button>
                </div>
            </div>
        </div>
    `);
    $('body').append($sub);
    $sub.find('#st-ao-bp-cancel').on('click', () => $sub.remove());
    $sub.find('#st-ao-bp-ok').on('click', async () => {
        const pos = $sub.find('#st-ao-bp-pos').val();
        const depth = $sub.find('#st-ao-bp-depth').val();
        const order = $sub.find('#st-ao-bp-order').val();
        for (const e of selectedEntries) {
            const raw = uiState.worldBookData.entries[e.entryKey];
            if (!raw) continue;
            if (pos !== '') raw.position = Number(pos);
            if (depth !== '') raw.depth = Number(depth);
            if (order !== '') raw.order = Number(order);
        }
        await saveWorldBookData(uiState.activeWorldBook, uiState.worldBookData, `批量修改 ${selectedEntries.length} 条位置/深度/顺序`);
        $sub.remove();
        notify('success', '批量修改已保存');
        renderContentOnly();
    });
}

function openCrossBookCopyModal(selectedEntries) {
    const books = fetchWorldInfoItems().filter((b) => b.title !== uiState.activeWorldBook);
    if (!books.length) return notify('warning', '没有其他可复制的目标世界书');
    const $sub = $(`
        <div class="st-ao-submodal-overlay">
            <div class="st-ao-submodal">
                <h4>跨世界书复制 ${selectedEntries.length} 条条目</h4>
                <div class="st-ao-form-group">
                    <label>选择目标世界书</label>
                    <select id="st-ao-cb-target" class="st-ao-select">
                        ${books.map((b) => `<option value="${escapeHtml(b.title)}">${escapeHtml(b.title)}</option>`).join('')}
                    </select>
                </div>
                <div class="st-ao-submodal-footer">
                    <button id="st-ao-cb-cancel" class="st-ao-btn" type="button">取消</button>
                    <button id="st-ao-cb-ok" class="st-ao-btn st-ao-btn-primary" type="button">立即复制</button>
                </div>
            </div>
        </div>
    `);
    $('body').append($sub);
    $sub.find('#st-ao-cb-cancel').on('click', () => $sub.remove());
    $sub.find('#st-ao-cb-ok').on('click', async () => {
        const target = $sub.find('#st-ao-cb-target').val();
        const n = await copyWorldEntriesToBook(uiState.worldBookData, selectedEntries.map((e) => e.entryKey), target);
        $sub.remove();
        notify('success', `已成功复制 ${n} 条条目到「${target}」`);
    });
}

function openCrossPresetCopyModal(selectedPrompts) {
    const presets = fetchPresetItems().filter((p) => p.title !== uiState.activePresetName);
    if (!presets.length) return notify('warning', '没有其他可复制的目标预设');
    const $sub = $(`
        <div class="st-ao-submodal-overlay">
            <div class="st-ao-submodal">
                <h4>跨预设复制 ${selectedPrompts.length} 条提示词</h4>
                <div class="st-ao-form-group">
                    <label>选择目标预设</label>
                    <select id="st-ao-cp-target" class="st-ao-select">
                        ${presets.map((p) => `<option value="${escapeHtml(p.title)}">${escapeHtml(p.title)}</option>`).join('')}
                    </select>
                </div>
                <div class="st-ao-submodal-footer">
                    <button id="st-ao-cp-cancel" class="st-ao-btn" type="button">取消</button>
                    <button id="st-ao-cp-ok" class="st-ao-btn st-ao-btn-primary" type="button">立即复制</button>
                </div>
            </div>
        </div>
    `);
    $('body').append($sub);
    $sub.find('#st-ao-cp-cancel').on('click', () => $sub.remove());
    $sub.find('#st-ao-cp-ok').on('click', async () => {
        const target = $sub.find('#st-ao-cp-target').val();
        const n = await copyPresetPromptsToTarget(uiState.presetData, selectedPrompts.map((p) => p.identifier), target);
        $sub.remove();
        notify('success', `已复制 ${n} 条提示词到预设「${target}」`);
    });
}

/* ============================================================================
 * 场景套装 / 元数据 / 脚本 / 删除确认 通用弹窗
 * ========================================================================== */

function renderBundlesView($content) {
    const s = getSettings();
    const q = uiState.searchQuery.trim().toLowerCase();
    const list = s.bundles.filter((b) => !q || (b.name + ' ' + (b.note || '')).toLowerCase().includes(q));
    if (!list.length) {
        $content.html(`<div class="st-ao-empty"><i class="fa-solid fa-layer-group"></i><div>还没有创建场景套装</div></div>`);
        return;
    }
    const rxFolderMap = Object.fromEntries((s.folders.regex || []).map((f) => [f.id, f.name]));
    const $grid = $('<div class="st-ao-grid"></div>');
    for (const b of list) {
        const $card = $(`
            <div class="st-ao-card">
                <div class="st-ao-card-head">
                    <div class="st-ao-card-title">${escapeHtml(b.name)}</div>
                    <button class="st-ao-icon-btn danger st-ao-del-bd" type="button"><i class="fa-solid fa-trash-can"></i></button>
                </div>
                <div class="st-ao-card-meta">
                    <span class="st-ao-pill">预设: ${escapeHtml(b.presetName || '不更改')}</span>
                    <span class="st-ao-pill">正则分类: ${escapeHtml(b.regexFolderId ? (rxFolderMap[b.regexFolderId] || '未知') : '不更改')}</span>
                </div>
                <div class="st-ao-card-note">世界书: ${escapeHtml(b.worldInfos?.length ? b.worldInfos.join(', ') : '不更改')}${b.note ? `\n${escapeHtml(b.note)}` : ''}</div>
                <div class="st-ao-card-actions">
                    <button class="st-ao-btn st-ao-btn-sm st-ao-btn-primary st-ao-apply-bd" type="button"><i class="fa-solid fa-bolt"></i><span>一键切换</span></button>
                    <button class="st-ao-icon-btn st-ao-edit-bd" type="button"><i class="fa-solid fa-pen-to-square"></i></button>
                </div>
            </div>
        `);
        $card.find('.st-ao-apply-bd').on('click', async () => {
            if (b.presetName) applyPresetByName(b.presetName);
            if (b.worldInfos?.length) {
                const set = new Set(b.worldInfos);
                $('#world_info option').each(function () { $(this).prop('selected', set.has($(this).text().trim())); });
                $('#world_info').trigger('change');
            }
            if (b.regexFolderId) {
                for (const item of fetchRegexItems()) {
                    const meta = getItemMeta('regex', item.key);
                    if (meta.folderId) await toggleRegexItem(item, meta.folderId === b.regexFolderId);
                }
            }
            notify('success', `已应用方案「${b.name}」`);
            renderModal();
        });
        $card.find('.st-ao-edit-bd').on('click', () => openBundleEditorModal(b));
        $card.find('.st-ao-del-bd').on('click', () => {
            if (!confirm(`删除方案「${b.name}」？`)) return;
            s.bundles = s.bundles.filter((x) => x.id !== b.id);
            saveSettings();
            renderModal();
        });
        $grid.append($card);
    }
    $content.append($grid);
}

function confirmAndDeleteItems(tab, items) {
    const deletable = items.filter((x) => x.deletable !== false);
    if (!deletable.length) return notify('warning', '所选项目中没有支持直接删除的资源');

    const preview = deletable.slice(0, 10).map((x) => `• ${escapeHtml(x.title)}`).join('<br/>');
    const $sub = $(`
        <div class="st-ao-submodal-overlay">
            <div class="st-ao-submodal">
                <h4><i class="fa-solid fa-triangle-exclamation" style="color:#dc2626;margin-right:6px;"></i>确认删除 ${deletable.length} 项资源？</h4>
                <div style="font-size:0.85em;opacity:0.82;">安全兜底已开启：删除前会自动备份到「快照/回收站」，随时可恢复。</div>
                <div class="st-ao-delete-preview">${preview}${deletable.length > 10 ? `<br/>… 等共 ${deletable.length} 项` : ''}</div>
                <div class="st-ao-submodal-footer">
                    <button id="st-ao-dc-cancel" class="st-ao-btn" type="button">取消</button>
                    <button id="st-ao-dc-ok" class="st-ao-btn st-ao-btn-danger-solid" type="button">确认删除</button>
                </div>
            </div>
        </div>
    `);
    $('body').append($sub);
    $sub.find('#st-ao-dc-cancel').on('click', () => $sub.remove());
    $sub.find('#st-ao-dc-ok').on('click', async function () {
        $(this).prop('disabled', true).text('正在备份并删除...');
        let res = { success: 0, failed: 0 };
        if (tab === 'worldinfo') res = await deleteWorldInfoItems(deletable);
        else if (tab === 'presets') res = await deletePresetItems(deletable);
        else if (tab === 'regex') res = await deleteRegexItems(deletable);
        else if (tab === 'scripts') res = deleteScriptItems(deletable);
        deletable.forEach((it) => uiState.selectedKeys.delete(it.key));
        $sub.remove();
        notify(res.failed ? 'warning' : 'success', `已删除 ${res.success} 项${res.failed ? `，失败 ${res.failed} 项` : ''}（已备份至回收站）`);
        renderModal();
    });
}

function openBatchMoveFolderModal(tab, selectedItems) {
    const folders = getSettings().folders[tab] || [];
    const $sub = $(`
        <div class="st-ao-submodal-overlay">
            <div class="st-ao-submodal">
                <h4>批量归类 ${selectedItems.length} 项资源</h4>
                <select id="st-ao-bm-f" class="st-ao-select">
                    <option value="">（未分类）</option>
                    ${folders.map((f) => `<option value="${escapeHtml(f.id)}">${escapeHtml(f.name)}</option>`).join('')}
                </select>
                <div class="st-ao-submodal-footer">
                    <button id="st-ao-bm-c" class="st-ao-btn" type="button">取消</button>
                    <button id="st-ao-bm-s" class="st-ao-btn st-ao-btn-primary" type="button">确定</button>
                </div>
            </div>
        </div>
    `);
    $('body').append($sub);
    $sub.find('#st-ao-bm-c').on('click', () => $sub.remove());
    $sub.find('#st-ao-bm-s').on('click', () => {
        const folderId = $sub.find('#st-ao-bm-f').val() || '';
        selectedItems.forEach((it) => setItemMeta(tab, it.key, { folderId }));
        $sub.remove();
        notify('success', '已完成批量归类');
        renderModal();
    });
}

function openMetaEditorModal(tab, item) {
    const folders = getSettings().folders[tab] || [];
    const meta = getItemMeta(tab, item.key);
    const $sub = $(`
        <div class="st-ao-submodal-overlay">
            <div class="st-ao-submodal">
                <h4>整理资源：${escapeHtml(item.title)}</h4>
                <div class="st-ao-form-group"><label>分类文件夹</label>
                    <select id="st-ao-m-f" class="st-ao-select">
                        <option value="">（未分类）</option>
                        ${folders.map((f) => `<option value="${escapeHtml(f.id)}" ${meta.folderId === f.id ? 'selected' : ''}>${escapeHtml(f.name)}</option>`).join('')}
                    </select>
                </div>
                <div class="st-ao-form-group"><label>标签（逗号分隔）</label><input id="st-ao-m-t" class="st-ao-input" value="${escapeHtml((meta.tags || []).join(', '))}" /></div>
                <div class="st-ao-form-group"><label>备注</label><textarea id="st-ao-m-n" class="st-ao-textarea">${escapeHtml(meta.note || '')}</textarea></div>
                <div class="st-ao-submodal-footer">
                    <button id="st-ao-m-c" class="st-ao-btn" type="button">取消</button>
                    <button id="st-ao-m-s" class="st-ao-btn st-ao-btn-primary" type="button">保存</button>
                </div>
            </div>
        </div>
    `);
    $('body').append($sub);
    $sub.find('#st-ao-m-c').on('click', () => $sub.remove());
    $sub.find('#st-ao-m-s').on('click', () => {
        const folderId = $sub.find('#st-ao-m-f').val() || '';
        const tags = Array.from(new Set($sub.find('#st-ao-m-t').val().split(/[,，]/).map((x) => x.trim()).filter(Boolean)));
        const note = $sub.find('#st-ao-m-n').val().trim();
        setItemMeta(tab, item.key, { folderId, tags, note });
        $sub.remove();
        renderModal();
    });
}

function openScriptEditorModal(existing = null) {
    const s = getSettings();
    const $sub = $(`
        <div class="st-ao-submodal-overlay">
            <div class="st-ao-submodal">
                <h4>${existing ? '编辑脚本' : '新建 / 存放脚本'}</h4>
                <div class="st-ao-form-group"><label>名称</label><input id="st-ao-sc-t" class="st-ao-input" value="${escapeHtml(existing?.title || '')}" /></div>
                <div class="st-ao-form-group"><label>类型</label>
                    <select id="st-ao-sc-ty" class="st-ao-select">
                        <option value="STscript" ${existing?.scriptType === 'STscript' ? 'selected' : ''}>STscript</option>
                        <option value="酒馆助手/JS" ${existing?.scriptType === '酒馆助手/JS' ? 'selected' : ''}>酒馆助手 / JS</option>
                        <option value="Prompt模板" ${existing?.scriptType === 'Prompt模板' ? 'selected' : ''}>Prompt 模板</option>
                    </select>
                </div>
                <div class="st-ao-form-group"><label>代码内容</label><textarea id="st-ao-sc-c" class="st-ao-textarea" style="min-height:140px;font-family:monospace;"></textarea></div>
                <div class="st-ao-submodal-footer">
                    <button id="st-ao-sc-x" class="st-ao-btn" type="button">取消</button>
                    <button id="st-ao-sc-ok" class="st-ao-btn st-ao-btn-primary" type="button">保存</button>
                </div>
            </div>
        </div>
    `);
    $sub.find('#st-ao-sc-c').val(existing?.code || '');
    $('body').append($sub);
    $sub.find('#st-ao-sc-x').on('click', () => $sub.remove());
    $sub.find('#st-ao-sc-ok').on('click', () => {
        const title = $sub.find('#st-ao-sc-t').val().trim();
        if (!title) return notify('warning', '请填写名称');
        if (existing) {
            existing.title = title;
            existing.scriptType = $sub.find('#st-ao-sc-ty').val();
            existing.code = $sub.find('#st-ao-sc-c').val();
        } else {
            s.scriptVault.push({ id: uid('sc'), title, scriptType: $sub.find('#st-ao-sc-ty').val(), code: $sub.find('#st-ao-sc-c').val() });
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
    const selWi = new Set(existing?.worldInfos || []);

    const $sub = $(`
        <div class="st-ao-submodal-overlay">
            <div class="st-ao-submodal">
                <h4>${existing ? '编辑场景套装' : '新建场景套装'}</h4>
                <div class="st-ao-form-group"><label>名称</label><input id="st-ao-bd-n" class="st-ao-input" value="${escapeHtml(existing?.name || '')}" /></div>
                <div class="st-ao-form-group"><label>绑定预设</label>
                    <select id="st-ao-bd-p" class="st-ao-select">
                        <option value="">（不更改）</option>
                        ${presets.map((p) => `<option value="${escapeHtml(p.title)}" ${existing?.presetName === p.title ? 'selected' : ''}>${escapeHtml(p.title)}</option>`).join('')}
                    </select>
                </div>
                <div class="st-ao-form-group"><label>绑定正则分类</label>
                    <select id="st-ao-bd-r" class="st-ao-select">
                        <option value="">（不更改）</option>
                        ${rxFolders.map((f) => `<option value="${escapeHtml(f.id)}" ${existing?.regexFolderId === f.id ? 'selected' : ''}>${escapeHtml(f.name)}</option>`).join('')}
                    </select>
                </div>
                <div class="st-ao-form-group"><label>绑定全局世界书</label>
                    <div style="max-height:120px;overflow-y:auto;border:1px solid color-mix(in srgb,currentColor 14%,transparent);border-radius:7px;padding:8px;">
                        ${worldInfos.map((w) => `<label style="display:flex;gap:6px;font-size:0.85em;"><input type="checkbox" class="st-ao-bd-w" value="${escapeHtml(w.title)}" ${selWi.has(w.title) ? 'checked' : ''} /><span>${escapeHtml(w.title)}</span></label>`).join('') || '<small>无世界书</small>'}
                    </div>
                </div>
                <div class="st-ao-form-group"><label>备注</label><input id="st-ao-bd-nt" class="st-ao-input" value="${escapeHtml(existing?.note || '')}" /></div>
                <div class="st-ao-submodal-footer">
                    <button id="st-ao-bd-c" class="st-ao-btn" type="button">取消</button>
                    <button id="st-ao-bd-s" class="st-ao-btn st-ao-btn-primary" type="button">保存</button>
                </div>
            </div>
        </div>
    `);
    $('body').append($sub);
    $sub.find('#st-ao-bd-c').on('click', () => $sub.remove());
    $sub.find('#st-ao-bd-s').on('click', () => {
        const name = $sub.find('#st-ao-bd-n').val().trim();
        if (!name) return notify('warning', '请填写名称');
        const payload = {
            id: existing?.id || uid('bd'),
            name,
            presetName: $sub.find('#st-ao-bd-p').val() || '',
            regexFolderId: $sub.find('#st-ao-bd-r').val() || '',
            worldInfos: $sub.find('.st-ao-bd-w:checked').map((_, el) => $(el).val()).get(),
            note: $sub.find('#st-ao-bd-nt').val().trim(),
        };
        if (existing) Object.assign(existing, payload);
        else s.bundles.push(payload);
        saveSettings();
        $sub.remove();
        renderModal();
    });
}

/* ============================================================================
 * 入口导出
 * ========================================================================== */

export function renderModal() {
    if (!uiState.modalOpen) return;
    const allItems = getCurrentTabItems();
    renderTabs();
    renderSidebar(allItems);
    renderToolbar();
    renderBulkBar();
    renderContentOnly();
    renderInspector();
}

export function openOrganizer() {
    ensureModalDom();
    uiState.modalOpen = true;
    $('#st-ao-overlay').removeClass('st-ao-hidden');
    renderModal();
}

export function closeOrganizer() {
    captureScrollPosition();
    uiState.modalOpen = false;
    uiState.selectMode = false;
    uiState.selectedKeys.clear();
    uiState.editingTarget = null;
    closeContextMenu();
    $('#st-ao-overlay').addClass('st-ao-hidden');
}
