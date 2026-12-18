# dsh-connect-open-design

把 OpenDesign（Vela）的模型 API 接入 DeepSeek Harness 的本地 bundle 插件：多账号切换、5h / 7d Coding Plan 额度悬浮胶囊和设置页。

> 非 DeepSeek、OpenDesign 官方项目。使用 OpenDesign 账号、接口与 `vela` CLI 时，请遵守对应服务条款。

## 功能

- **模型 provider**：注册 `open-design` provider；从账号的 `runtimeKey` 同步 DSH 凭据；动态发现模型目录，发现失败时回退到内置模型。
- **多账号**：每个账号使用一份独立的 Vela 登录态；在设置页或悬浮卡的「添加账号（浏览器登录）」里完成登录即可新增账号，悬停胶囊或设置页可随时切换。
- **额度悬浮胶囊**：显示当前账号 5h 剩余额度与重置倒计时，`shell.overlay` 右上角悬浮；可拖动，自动限制在窗口内并记住位置。
- **悬停详情**：5h / 7d 额度进度、已用 / 上限 / 剩余、重置时间、钱包余额、账号状态、全部账号切换和浏览器登录添加入口。
- **额度历史**：悬停卡展示近 24 小时 5h 剩余额度 sparkline。
- **自动换号**：当前账号 5h 额度用尽时自动切到下一个有余额的账号（可在设置中关闭）。
- **设置页**：账号卡片、重命名、移除、手动刷新、多 workspace 切换、自动换号开关。
- **额度提醒**：5h 剩余不超过 10% 或耗尽时弹出顶部 toast，同一额度周期只提醒一次。

## 环境要求

- 安装有插件管理器的 DeepSeek Harness。
- 一个 OpenDesign / Vela 账号，以及可用的 `vela` CLI。
- 目前主要在 macOS 上验证；其他平台需保证 `vela` 可通过 `OPEN_DESIGN_VELA_BIN` 或 `PATH` 找到。

macOS 上默认寻找：

```text
/Applications/Open Design.app/Contents/Resources/open-design/bin/vela
```

可用环境变量 `OPEN_DESIGN_VELA_BIN` 指定其他路径。

## 安装

```bash
git clone https://github.com/xingmanshuai/dsh-connect-open-design.git ~/dsh-connect-open-design
```

然后在 DeepSeek Harness 中打开「插件 → 添加插件」，选择该目录；或者在会话里让 agent 执行：

```text
plugin_manager install_bundle target=/absolute/path/to/dsh-connect-open-design
```

安装后打开「设置 → OpenDesign」，按页面提示添加账号或登录。插件使用账号的 Vela 登录态，不会把 API Key 写进仓库。

### 更新 / 重载

```bash
cd ~/dsh-connect-open-design
git pull
```

然后在 DSH 中重载插件（entry: `include:dsh-connect-open-design`）：

```text
plugin_manager set_plugin enabled=true target=include:dsh-connect-open-design
```

## 数据与隐私

- 插件源码不包含账号凭据、API Key 或 token。
- 默认账号读取 `~/.amr/config.json`；额外账号存放在 `~/.dsh/open-design/accounts/<id>/.amr/config.json`。
- 账号列表、额度缓存和历史保存在 `~/.dsh/open-design/`；DSH 凭据由 `credentials` 服务管理。
- 胶囊位置和额度提醒记录保存在浏览器 `localStorage`：
  - `dsh-connect-open-design:pill-offset`
  - `dsh-connect-open-design:quota-alerts`
- 不要把 `~/.dsh/open-design/`、`~/.amr/`、日志或任何登录态提交到仓库。

## 配置

| 环境变量 | 默认值 | 说明 |
| --- | --- | --- |
| `OPEN_DESIGN_VELA_BIN` | macOS 应用内 `vela` 路径；其他平台为 `vela` | 指定 `vela` CLI 可执行文件 |

## 文件

- `index.js` — host：账号发现、凭据同步、provider 动态注册、额度查询、HTTP 路由
- `client.js` — client：悬浮胶囊、悬停卡、设置页
- `cordis.patch.yml` — provider 与插件入口
- `package.json` — DSH bundle manifest

## 开发与校验

```bash
node --check index.js
node --check client.js
```

修改正在运行的本地插件后，可用 `plugin_manager set_plugin enabled=true target=include:dsh-connect-open-design` 触发重载。

## 许可证

[MIT](./LICENSE)
