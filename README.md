# 100x for Codex Desktop & Claude

<p align="center">
  <img src="./assets/readme/100x-codex-hero.svg" width="100%" alt="100x for Codex Desktop - 官方插件与创作 SKILL 概览">
</p>

让 Codex、Claude Code、Claude 桌面端和 Antigravity 对话接入 100x 图片、视频与音乐生成。登录 100x、核对连接码、确认后即可创作。账户授权与设备管理就在「充值中心」下方的「MCP / SKILL」。

**版本**：v0.3.17 · **Marketplace**：`100x` · **Plugin**：`100x` · **SKILL**：`100x:100x-creative` · **官网**：[100xspeed.app/mcp](https://100xspeed.app/mcp/)

---

## 快速安装

### 推荐：在 Codex 桌面端直接对话安装

在 Codex Desktop 任意任务中发送以下指令：

```text
请阅读 https://github.com/kezd088/100x-MCP/blob/main/INSTALL.md，按说明安装 100x MCP + SKILL 到本机 Codex，检查安装结果。不要在对话里索取或显示访问令牌。
```

### Claude 桌面端

下载扩展 [100x.mcpb](https://100xspeed.app/mcp/downloads/100x.mcpb)（也在 GitHub Releases），双击打开，在 Claude 弹出的安装窗口点「安装」。不用装 Node，Claude 自带运行环境。没弹窗就在 Claude 「设置 → 桌面应用」→「扩展」旁的「管理」→「高级设置」→「安装扩展…」，选这个文件。

装好后在对话里发「连接 100x」，打开返回的授权页核对连接码并允许，之后直接说需求。更新：下载新版 `100x.mcpb` 再装一次。

### Claude Code

在终端运行两条命令（Claude Code 桌面端的 Code 页签共用同一份插件）：

```bash
claude plugin marketplace add kezd088/100x-MCP
claude plugin install 100x@100x
```

装好后新开一个 Claude Code 会话（已开的会话运行 `/reload-plugins`），发送「连接 100x」，打开返回的授权页核对连接码并允许。之后用 `/100x:100x-creative` 或直接说需求。更新：`claude plugin marketplace update 100x` 后 `claude plugin update 100x@100x`。

### Antigravity

在终端运行一条命令（Antigravity 桌面端和 `agy` 命令行共用 `~/.gemini/config/plugins/`）：

```bash
agy plugin install https://github.com/kezd088/100x-MCP/tree/main/plugins/100x
```

装好后在 Antigravity 新开一个对话，发送「连接 100x」，打开返回的授权页核对连接码并允许。需要本机 Node.js 22+。更新：再运行一次同一条命令；卸载：`agy plugin uninstall 100x`。

### 备选：一键脚本安装（Codex）

**Windows PowerShell**（打开网页登录授权，凭据由 Windows DPAPI 本地加密保存）：

```powershell
& ([scriptblock]::Create((irm https://raw.githubusercontent.com/kezd088/100x-MCP/main/install.ps1))) -Connect
```

公司电脑开了 AppLocker 或 WDAC 时，PowerShell 处在受限语言模式（`$ExecutionContext.SessionState.LanguageMode` 显示 `ConstrainedLanguage`），上面这行会报 `Method invocation is supported only on core types`。改用这条：

```powershell
iex ('& {' + ((irm https://raw.githubusercontent.com/kezd088/100x-MCP/main/install.ps1) -replace '^\uFEFF') + '} -Connect')
```

**macOS 终端**（同一套网页授权，凭据存入当前用户的 macOS 钥匙串）：

```bash
curl -fsSL https://raw.githubusercontent.com/kezd088/100x-MCP/main/install.sh | bash -s -- --connect
```

<details>
<summary>原生 CLI 插件命令与本地开发测试</summary>

```powershell
codex plugin marketplace add kezd088/100x-MCP --json
codex plugin add 100x@100x --json

# 本地开发测试可指定源码目录：
.\install.ps1 -Source "C:\your-folder\100x-mcp" -Connect
```

```bash
# macOS 本地开发测试：
./install.sh --source "/your-folder/100x-mcp" --connect
```

环境前提：Node.js 22+、Git、Codex CLI 0.155.1+。v0.2.0 曾在 Windows Codex Desktop 0.155.1 验证 8 个工具；v0.3.0 增加网页授权工具，在 Windows 完成 9 个工具的标准输入输出验证；v0.3.1 补齐 macOS 钥匙串授权向导与 `install.sh`，**macOS 真机验收待完成**；v0.3.4 起 Windows 受限语言模式下也能保存凭据。系统兼容性与排错详见 [接入指南](./docs/codex-desktop.md)。
</details>

---

## 开始使用

在 Codex 桌面端新建任务，输入 `$100x:100x-creative` 即可开始创作：

### 1. 连接账户（不扣积分）

新任务中发送「连接 100x」。Codex 打开授权页后，核对连接码并点击「允许连接」。看到「已连接」后开始创作。设备在 100xspeed 侧栏「充值中心」下方的「MCP / SKILL」中管理，可随时撤销。

检查连接：

```text
$100x:100x-creative 检查 100x 连接，列出可用型号和余额，不生成。
```

### 2. 带预算上限生成图片（先报价确认）

```text
$100x:100x-creative 先列出当前可用的图片型号。我想生成一张 1K 分辨率的极简科技品牌海报，预算不超过 2 积分，请先告诉我具体报价，确认后再生成。
```

> **素材与产物路径**：参考本地素材时请提供真实绝对路径；生成完毕后，文件直接下载至当前工作目录绝对路径。下载预览受 Codex 宿主媒体权限约束。

---

## 生成流程

<p align="center">
  <img src="./assets/readme/100x-creative-workflow.svg" width="100%" alt="100x 创作与交付流水线示意">
</p>

1. **查型号** (`100x_list_models`)：查询当前账户实时可用型号与模式。
2. **查报价** (`100x_quote`)：获取单次准确积分，报价单有效期 15 分钟；价格变动会提示重新报价。
3. **预算提交** (`100x_generate_*`)：指定 `max_credits` 上限提交，超预算自动中止，绑定请求单号防重复计费。
4. **本地交付** (`100x_get_task`)：后台异步渲染完成后，成品自动下载到工作区。

---

## 运行时实测与生成示例

Windows Codex Desktop 0.155.1 运行时实测成功调用 100x 服务，生成 1K 图像示例（消耗 2 积分，请求约 0.52 秒返回任务号；实际桌面点按生成待用户体验）：

<p align="center">
  <img src="./assets/readme/100x-generated-cube.jpg" width="280" alt="Codex 运行时调用 100x 实际生成的 1K 蓝色玻璃立方体">
  <br>
  <sub>运行时实测生成的 1K 图像样例 · 详见 <a href="./docs/verification.md">验证记录</a></sub>
</p>

---

## 支持模型概览与计费原则

- **Google**：Nano Banana 2 / Pro、Omni
- **OpenAI**：GPT Image 2.5（1K / Flare / Sunburst）
- **xAI**：Grok Image 1.5 / 2、Grok Video 1.5
- **MiniMax**：H3（480P / 1080P）
- **Suno**：v6 / v5.5 音乐（`100x_generate_music`，一次出 2 首）；v6 可按参考音频翻唱改编

> 实际可用型号以实时目录为准。积分扣减以提交前 `100x_quote` 即时报价为准，公示页价格为内测基准价。

---

## 相关文档

- [详细安装、配置、更新与排错指南（Windows / macOS）](./docs/codex-desktop.md)
- [运行时验证记录](./docs/verification.md)
- [100x 官方网站与说明](https://100xspeed.app/mcp/)
