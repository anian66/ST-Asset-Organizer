# 酒馆资源整理器 (ST Asset Organizer)

一个专为 **SillyTavern（酒馆）** 打造的前端扩展插件，用于集中整理、分类、搜索、备注与批量管理你的 **世界书（World Info）**、**预设（Presets）**、**正则脚本（Regex）** 以及 **快捷脚本 / STscript（Scripts & Quick Replies）**。

## 核心功能

1. **四维资源分类整理**
   - **世界书（World Info）**：读取酒馆中的世界书列表，支持文件夹归类、标签筛选、星标置顶、备注说明、快速启用/禁用全局世界书，以及直接查看/导出世界书 JSON。
   - **预设（Presets）**：读取当前 API 预设管理器中的预设列表（支持 Chat Completion / Text Completion 等），支持分类整理、备注用途，以及一键切换预设。
   - **正则（Regex）**：读取全局正则（Global）与当前角色局部正则（Scoped），支持按分类文件夹归类、**按文件夹一键批量启用/禁用**、导出为标准 `.json` 正则包，或直接导入 `.json` 正则脚本到酒馆。
   - **脚本（Scripts & Quick Replies）**：读取酒馆快速回复（Quick Replies）集合，并内置**脚本仓库（Script Vault）**，可存放 STscript 指令、酒馆助手脚本或常用文本模板，支持一键复制与聊天框直接执行。

2. **场景套装（Scene Profiles）**
   - 将常用的「世界书 + 预设 + 正则分类」打包为一个场景方案（例如：`西幻RPG模式`、`现代日常`、`硬核推理`），需要时**一键整套切换**。

3. **全量备份与迁移**
   - 支持将整理器的所有文件夹结构、标签、备注、脚本仓库与场景方案导出为单个 `.json` 备份文件，随时导入恢复。

## 安装方法

### 方式一：本地手动安装（推荐）
1. 解压 `ST-Asset-Organizer.zip`。
2. 将整个 `ST-Asset-Organizer` 文件夹放入 SillyTavern 目录下的第三方扩展路径：
   ```
   SillyTavern/public/scripts/extensions/third-party/ST-Asset-Organizer
   ```
   （确保文件夹内直接包含 `manifest.json`、`index.js`、`style.css`、`settings.html`）。
3. 重启或刷新 SillyTavern 网页即可。

### 方式二：通过 Git 仓库安装
如果你将插件上传到了自己的 GitHub 仓库，可在 SillyTavern 右上角 **扩展（Extensions）→ 安装扩展（Install Extension）** 中填入仓库地址安装。

## 使用方式

- 点击扩展设置面板中的 **「打开资源整理面板」** 按钮；
- 或点击顶部菜单栏 / 魔法棒扩展菜单中的 **资源整理器** 图标；
- 或在聊天输入框直接发送命令：`/organizer`。
