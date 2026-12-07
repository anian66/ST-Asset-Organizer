# ST Asset Organizer

一个专为 **SillyTavern（酒馆）** 打造的前端扩展插件，用于集中整理、分类、搜索、备注、多选批量删除以及场景套装切换管理你的 **世界书（World Info）**、**预设（Presets）**、**正则脚本（Regex）** 与 **快捷脚本 / STscript（Scripts & Quick Replies）**。

## 核心功能

1. **四维资源分类整理**
   - **世界书（World Info）**：分类归档、标签筛选、星标置顶、备注说明、快速启用/禁用、导出 JSON、单选/多选删除。
   - **预设（Presets）**：分类归档、备注用途、一键切换预设、单选/多选删除。
   - **正则（Regex）**：同时管理全局正则与当前角色局部正则，支持按分类一键批量启用/禁用、导出/导入 JSON、单选/多选删除。
   - **脚本（Scripts & Quick Replies）**：查看 Quick Replies 集合并内置本地脚本仓库，支持存放、编辑、复制、直接执行 STscript 及多选删除。

2. **多选批量管理**
   - 点击工具栏「多选管理」即可勾选多个资源，支持 **全选当前列表**、**批量归类到文件夹** 与 **批量永久删除**（带二次确认清单）。

3. **场景套装（Scene Profiles）**
   - 将常用的「世界书 + 预设 + 正则分类」组合保存为一个方案，一键整套切换。

4. **全量备份与恢复**
   - 支持将所有文件夹结构、标签、备注、脚本仓库与场景方案导出为单个 `.json` 文件，随时迁移或恢复。

## 安装方法

1. 解压 `ST-Asset-Organizer.zip`。
2. 将 `ST-Asset-Organizer` 文件夹放入：
   ```
   SillyTavern/public/scripts/extensions/third-party/ST-Asset-Organizer
   ```
3. 刷新 SillyTavern 页面即可生效。

## 打开方式

- 点击左下角魔法棒菜单中的 **ST Asset Organizer**；
- 或在扩展设置面板点击 **打开 ST Asset Organizer**；
- 或在聊天框输入 `/organizer`。
