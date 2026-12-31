**中文** | [English](./verify-downloads.md)

# 校验 OpenLVPA 下载文件

OpenLVPA 是社区维护的多 Agent 协同量化交易开源软件汉化整合包（基于 OpenBitFun 与 OpenAlgo；OpenBitFun 主体 MIT，OpenAlgo 部分 AGPL-3.0-only），非 OpenBitFun 或 OpenAlgo 上游官方发行版。本整合包的发布页为：

- 仓库：<https://github.com/1688mengdie/openlvpa>
- 首版 Release：<https://github.com/1688mengdie/openlvpa/releases/tag/v1.0.0>

请只从上述 `1688mengdie/openlvpa` 仓库的 GitHub Releases 页面下载安装包与校验文件，不要运行网盘、群聊转发或来历不明镜像站提供的同名文件。

## 随包发布资产

OpenLVPA `v1.0.0` 的标准 Windows 发布资产为：

| 资产 | 说明 |
|:--|:--|
| `OpenLVPA-Desktop-1.0.0-windows-x64.exe` | Windows x64 桌面安装包（Inno Setup Installer） |
| `SHA256SUMS` | 本次发布全部安装包的 SHA-256 清单（纯文本，UTF-8 无 BOM） |

**命名约定**：本发行统一以 `SHA256SUMS` 作为随包标准校验文件，每行格式为 `<64位小写十六进制哈希>` + 两个空格 + `<文件名>`：

```text
<64位SHA256小写十六进制>  OpenLVPA-Desktop-1.0.0-windows-x64.exe
```

若你从其他镜像或历史构建拿到同名 `.sha256` 文件（如 `OpenLVPA-Desktop-1.0.0-windows-x64.exe.sha256`），其兼容格式同样是单行 `<哈希>  <文件名>` 或 `<哈希> *<文件名>`；核验方法与下文完全相同，取每行第一段十六进制哈希比对即可。

OpenLVPA 安装包不使用上游 OpenBitFun 的 minisign `.sig` 签名链，也没有可固定的 minisign 发布公钥，请按本文 SHA-256 方法核验。

## Windows PowerShell 核验步骤

先新建一个空文件夹，把 `OpenLVPA-Desktop-1.0.0-windows-x64.exe` 和 `SHA256SUMS` 放进同一目录，在该目录打开 Windows PowerShell：

### 1. 下载（可选，也可直接用浏览器下载）

```powershell
$Version = "v1.0.0"
$Asset = "OpenLVPA-Desktop-1.0.0-windows-x64.exe"
$Base = "https://github.com/1688mengdie/openlvpa/releases/download/$Version"

Invoke-WebRequest "$Base/$Asset" -OutFile $Asset
Invoke-WebRequest "$Base/SHA256SUMS" -OutFile "SHA256SUMS"
```

### 2. 计算本地哈希并查看官方清单

```powershell
Get-FileHash .\OpenLVPA-Desktop-1.0.0-windows-x64.exe -Algorithm SHA256
Get-Content .\SHA256SUMS
```

第一条命令输出形如：

```text
Algorithm       Hash                                                                   Path
---------       ----                                                                   ----
SHA256          <64位SHA256小写十六进制，此处仅为格式示意，非真实哈希值>                ...\OpenLVPA-Desktop-1.0.0-windows-x64.exe
```

### 3. 自动比对

下面这段脚本从 `SHA256SUMS` 中找出对应安装包的那一行并精确比对，不一致会直接报错中止：

```powershell
$Asset = "OpenLVPA-Desktop-1.0.0-windows-x64.exe"
$Actual = (Get-FileHash ".\$Asset" -Algorithm SHA256).Hash.ToLowerInvariant()
$Line = Get-Content .\SHA256SUMS | Where-Object { $_ -match "^\s*([0-9a-fA-F]{64})\s+\*?$([regex]::Escape($Asset))\s*$" } | Select-Object -First 1
if (-not $Line) { throw "SHA256SUMS 中找不到 $Asset 对应的条目" }
$Expected = ([regex]::Match($Line, "[0-9a-fA-F]{64}")).Value.ToLowerInvariant()
if ($Actual -ne $Expected) { throw "SHA256 不匹配：本地 $Actual，官方 $Expected。请删除该文件并停止安装！" }
Write-Host "SHA256 校验通过：$Actual"
```

只有输出 `SHA256 校验通过` 才继续安装；任何哈希不匹配、找不到条目或下载中断的情况，**一律删除该安装包、不要运行**，重新从官方 Release 页面下载。

## 关于 Windows SmartScreen 与代码签名

**如实说明**：OpenLVPA 本地默认构建链（`pnpm run desktop:build`）产出的 `OpenLVPA-Desktop-1.0.0-windows-x64.exe` **未做 Windows Authenticode 代码签名**（种子构建脚本只有在显式提供签名环境/签名壳时才调用签名，默认构建不签名）。

因此，即使 `SHA256` 校验完全通过，Windows 仍可能弹出蓝色的「Windows 已保护你的电脑」（Microsoft Defender SmartScreen）提示，并显示发布者为「未知发布者」。这是未购买/未配置 Authenticode 证书的正常表现，**不**代表哈希校验失效。

在**已经确认 SHA256 与官方 `SHA256SUMS` 完全一致**的前提下，继续运行的步骤：

1. 在 SmartScreen 窗口点击「**更多信息**」（More info）。
2. 核对弹出的程序名称是否为 `OpenLVPA-Desktop-1.0.0-windows-x64.exe`。
3. 点击「**仍要运行**」（Run anyway）。
4. 随后在 Inno Setup 安装向导中选择安装目录并完成安装（安装路径默认与上游 NSH 桌面端一致，详见 [安装与首启](../getting-started/installation.md)）。

**警惕冒充包**：不要因为遇到 SmartScreen 就习惯性点「仍要运行」。若文件来自非 `1688mengdie/openlvpa` Release 渠道、或哈希与官方 `SHA256SUMS` 不一致，无论 SmartScreen 怎么提示都不要运行。

## 校验文件能证明什么、不能证明什么

- `SHA256SUMS` 与安装包同时托管在 GitHub Release 上，哈希匹配证明你下载到的文件字节与该次 Release 发布的文件完全一致（排除下载损坏、传输篡改或拿错版本）。
- 它不是操作系统级 Authenticode 签名，也不替代你对软件源码与许可证的正常审查。完整源码公开在 <https://github.com/1688mengdie/openlvpa>，OpenAlgo 上游源码公开在 <https://github.com/marketcalls/openalgo>。

## 相关链接

- [安装与首启指南](../getting-started/installation.md)
- [安装说明（仓库根）](../../INSTALL.md)
- [发布手册](./releasing.md)
- [免责声明](../../DISCLAIMER.md)
