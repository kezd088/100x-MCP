[CmdletBinding()]
param([string]$Source = 'https://100xspeed.app/mcp/downloads/100x-mcp.tar.gz', [switch]$Connect)
$ErrorActionPreference = 'Stop'
# 受限语言模式（AppLocker、WDAC）不让改控制台编码，那时用系统默认编码，安装和凭据保存都不受影响。
if ($ExecutionContext.SessionState.LanguageMode -eq 'FullLanguage') { [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false) }

function Invoke-CodexJson {
    param([string[]]$Arguments)
    $result = & codex @Arguments
    if ($LASTEXITCODE -ne 0) { throw 'Codex 插件命令失败，未宣称安装成功。请查看上方错误。' }
    return ($result -join "`n" | ConvertFrom-Json)
}

foreach ($name in @('node','codex')) {
    if (-not (Get-Command $name -ErrorAction SilentlyContinue)) { throw "未找到 $name。请先安装所需工具，再重新运行；100x 不会自动改动全局软件。" }
}
$nodeVersion = & node --version
if ($LASTEXITCODE -ne 0 -or $nodeVersion -notmatch '^v(\d+)\.' -or [int]$Matches[1] -lt 22) { throw '100x 需要 Node.js 22 或更新版本。' }
& codex plugin add --help | Out-Null
if ($LASTEXITCODE -ne 0) { throw '请升级至支持 plugin 命令的 Codex CLI，然后重试。' }
$codexVersion = & codex --version
if ($LASTEXITCODE -ne 0 -or $codexVersion -notmatch '(\d+\.\d+\.\d+)' -or [version]$Matches[1] -lt [version]'0.155.1') {
    throw '100x 桌面端插件需要 Codex CLI 0.155.1 或更新版本。'
}

if ($Source -match '^https?://.+\.tar\.gz$') {
    if (-not (Get-Command tar -ErrorAction SilentlyContinue)) { throw '未找到 tar。请先安装所需工具，再重新运行；100x 不会自动改动全局软件。' }
    $dataDir = Join-Path $env:LOCALAPPDATA '100x'
    $target = Join-Path $dataDir 'marketplace'
    New-Item -ItemType Directory -Path $dataDir -Force | Out-Null
    $staging = Join-Path $dataDir ('.download-' + $PID + '-' + (Get-Random))
    New-Item -ItemType Directory -Path (Join-Path $staging 'package') -Force | Out-Null
    try {
        Write-Host ('正在下载 100x 插件包：' + $Source)
        $ProgressPreference = 'SilentlyContinue'
        try { Invoke-WebRequest -UseBasicParsing -Uri $Source -OutFile (Join-Path $staging '100x-mcp.tar.gz') }
        catch { throw ('插件包下载失败，原有安装未改动：' + $_.Exception.Message) }
        Push-Location -LiteralPath $staging
        try { & tar -xzf '100x-mcp.tar.gz' -C 'package' } finally { Pop-Location }
        if ($LASTEXITCODE -ne 0) { throw '插件包解压失败，原有安装未改动。' }
        $package = Join-Path $staging 'package'
        if (-not (Test-Path -LiteralPath (Join-Path $package '.agents/plugins/marketplace.json') -PathType Leaf) -or
            -not (Test-Path -LiteralPath (Join-Path $package 'plugins/100x/plugin.json') -PathType Leaf)) {
            throw '插件包内容不完整，原有安装未改动。'
        }
        if (Test-Path -LiteralPath $target) { Remove-Item -LiteralPath $target -Recurse -Force }
        Move-Item -LiteralPath $package -Destination $target
    } finally {
        if (Test-Path -LiteralPath $staging) { Remove-Item -LiteralPath $staging -Recurse -Force }
    }
    $Source = $target
}

Write-Host '正在为 Codex 桌面端安装 100x MCP / SKILL…'
$added = & codex plugin marketplace add $Source --json
if ($LASTEXITCODE -ne 0) {
    $known = Invoke-CodexJson -Arguments @('plugin','marketplace','list','--json')
    if (-not @($known.marketplaces | Where-Object { $_.name -eq '100x' }).Count) { throw 'Codex 插件命令失败，未宣称安装成功。请查看上方错误。' }
    Write-Host '100x 之前从别的来源登记过，先移除旧登记再重新登记。'
    & codex plugin marketplace remove 100x | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Codex 插件命令失败，未宣称安装成功。请查看上方错误。' }
    $added = & codex plugin marketplace add $Source --json
    if ($LASTEXITCODE -ne 0) { throw 'Codex 插件命令失败，未宣称安装成功。请查看上方错误。' }
}
$marketplace = $added -join "`n" | ConvertFrom-Json
if ($marketplace.marketplaceName -ne '100x') { throw '来源不是 100x 插件目录，停止安装。' }
$installed = Invoke-CodexJson -Arguments @('plugin','add','100x@100x','--json')
if ($installed.pluginId -ne '100x@100x' -or -not $installed.installedPath) { throw '未收到有效的 100x 安装回执。' }
$pluginPath = $installed.installedPath
foreach ($file in @('plugin.json','mcp.json','.codex-plugin/plugin.json','scripts/bridge.mjs','skills/100x-creative/SKILL.md')) {
    if (-not (Test-Path -LiteralPath (Join-Path $pluginPath $file) -PathType Leaf)) { throw "插件文件缺失：$file" }
}
$list = Invoke-CodexJson -Arguments @('plugin','list','--marketplace','100x','--json')
$active = @($list.installed | Where-Object { $_.pluginId -eq '100x@100x' -and $_.enabled })
if ($active.Count -ne 1) { throw '100x 尚未启用，请在 Codex 插件页核对。' }
Write-Host ('100x ' + $installed.version + ' 已安装并启用。')
if ($Connect) {
    if ($env:OS -ne 'Windows_NT') { throw '-Connect 向导目前支持 Windows；其他平台接入方式见文档。' }
    & node (Join-Path $pluginPath 'scripts/connect.mjs')
    if ($LASTEXITCODE -ne 0) { throw '插件已安装，100x 连接配置未完成。' }
} else {
    Write-Host '在 Codex 中发送「连接 100x」，打开授权页确认即可。也可在安装命令加 -Connect。'
}
Write-Host '回到 Codex 桌面端，新建任务后使用 $100x:100x-creative。安装器不会启动 CLI 聊天。'
Write-Host '使用自己的 100x 账户授权，生成消耗该账户积分。'
