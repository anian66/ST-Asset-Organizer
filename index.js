/**
 * ST Asset Organizer (v2.0.0) - 入口文件
 */

import { APP_NAME, APP_VERSION, getContextSafe, getSettings, saveSettings } from './src/state.js';
import { openFeatureTogglesModal, openOrganizer } from './src/ui.js';

function syncWandButton() {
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
        $item.on('click', openOrganizer);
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
                helpString: `打开 ${APP_NAME} (${APP_VERSION}) 面板`,
            }));
        }
    } catch (err) {
        console.warn(`[${APP_NAME}] 注册 /organizer 命令失败:`, err);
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
        console.warn(`[${APP_NAME}] 加载 settings.html 失败:`, err);
    }

    $('#st-ao-open-btn').on('click', openOrganizer);
    $('#st-ao-open-features-btn').on('click', openFeatureTogglesModal);
    $('#st-ao-show-topbar-btn')
        .prop('checked', s.showTopbarBtn)
        .on('change', function () {
            s.showTopbarBtn = $(this).is(':checked');
            saveSettings();
            syncWandButton();
        });

    syncWandButton();
    registerSlashCommand();
    console.log(`[${APP_NAME}] ${APP_VERSION} 已加载`);
}

jQuery(async () => {
    await initExtension();
});
