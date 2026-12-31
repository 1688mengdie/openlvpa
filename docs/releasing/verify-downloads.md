[中文](./verify-downloads.zh-CN.md) | **English**

# Verify OpenLVPA downloads

OpenLVPA is a community-maintained Chinese localization and integration bundle based on OpenBitFun and OpenAlgo (OpenBitFun main body under MIT, OpenAlgo parts under AGPL-3.0-only), not an official release of upstream OpenBitFun or OpenAlgo. Official bundle downloads are published only on:

- Repository: <https://github.com/1688mengdie/openlvpa>
- First release: <https://github.com/1688mengdie/openlvpa/releases/tag/v1.0.0>

Download both the installer and its checksum file only from the GitHub Releases page of `1688mengdie/openlvpa`. Do not run identically named files forwarded from chat groups, file-sharing links, or third-party mirrors.

## Release assets

For OpenLVPA `v1.0.0`, the standard Windows release assets are:

| Asset | Description |
|:--|:--|
| `OpenLVPA-Desktop-1.0.0-windows-x64.exe` | Windows x64 desktop installer (Inno Setup Installer) |
| `SHA256SUMS` | SHA-256 manifest for the release's installers (plain text, UTF-8 without BOM) |

**Naming convention**: this distribution standardizes on `SHA256SUMS` as the release checksum file. Each line is `<64 lowercase hex characters>` + two spaces + `<filename>`:

```text
<64-hex-digit-sha256>  OpenLVPA-Desktop-1.0.0-windows-x64.exe
```

Some mirrors or historical builds may carry a per-file `.sha256` asset (for example `OpenLVPA-Desktop-1.0.0-windows-x64.exe.sha256`). Its compatible format is a single line `<hash>  <filename>` or `<hash> *<filename>`; verification is identical — compare the first hex token on the matching line.

OpenLVPA installers do not use upstream OpenBitFun's minisign `.sig` signature chain and there is no pinned OpenLVPA minisign public key. Use the SHA-256 procedure below.

## Windows PowerShell verification

Create a new empty folder, place `OpenLVPA-Desktop-1.0.0-windows-x64.exe` and `SHA256SUMS` inside it, and open Windows PowerShell in that folder.

### 1. Download (optional; browser download works too)

```powershell
$Version = "v1.0.0"
$Asset = "OpenLVPA-Desktop-1.0.0-windows-x64.exe"
$Base = "https://github.com/1688mengdie/openlvpa/releases/download/$Version"

Invoke-WebRequest "$Base/$Asset" -OutFile $Asset
Invoke-WebRequest "$Base/SHA256SUMS" -OutFile "SHA256SUMS"
```

### 2. Compute the local hash and inspect the manifest

```powershell
Get-FileHash .\OpenLVPA-Desktop-1.0.0-windows-x64.exe -Algorithm SHA256
Get-Content .\SHA256SUMS
```

The first command prints a 64-character hex `Hash` value (shown below as a placeholder only, not a real checksum):

```text
SHA256          <64-hex-digit-sha256-placeholder>
```

### 3. Automated comparison

This snippet finds the matching entry in `SHA256SUMS` and fails closed if the hash differs or the entry is missing:

```powershell
$Asset = "OpenLVPA-Desktop-1.0.0-windows-x64.exe"
$Actual = (Get-FileHash ".\$Asset" -Algorithm SHA256).Hash.ToLowerInvariant()
$Line = Get-Content .\SHA256SUMS | Where-Object { $_ -match "^\s*([0-9a-fA-F]{64})\s+\*?$([regex]::Escape($Asset))\s*$" } | Select-Object -First 1
if (-not $Line) { throw "No entry for $Asset found in SHA256SUMS" }
$Expected = ([regex]::Match($Line, "[0-9a-fA-F]{64}")).Value.ToLowerInvariant()
if ($Actual -ne $Expected) { throw "SHA256 mismatch: local $Actual, expected $Expected. Delete the file and do NOT install." }
Write-Host "SHA256 verified: $Actual"
```

Proceed only when you see `SHA256 verified`. If the hash does not match, the entry is missing, or the download was interrupted, **delete the installer immediately and do not run it**, then re-download from the official Release page.

## Windows SmartScreen and code signing status

**Status disclosure**: installers produced by OpenLVPA's default local build chain (`pnpm run desktop:build`) are **not signed with a Windows Authenticode certificate** (the build scripts sign only when a signing shell/certificate is explicitly provided, which default local builds do not pass).

Consequently, Windows Defender SmartScreen may show the blue **"Windows protected your PC"** screen with publisher listed as **"Unknown publisher"** even when the SHA-256 check passes. This is expected for an unsigned installer and does not invalidate hash verification.

Only after confirming that SHA-256 matches the official `SHA256SUMS`:

1. Click **More info** on the SmartScreen dialog.
2. Confirm the program name is `OpenLVPA-Desktop-1.0.0-windows-x64.exe`.
3. Click **Run anyway**.
4. Follow the Inno Setup wizard to choose an install directory and finish installation (see [Installation and first run](../getting-started/installation.md) and [INSTALL](../../INSTALL.md)).

**Beware of impersonation**: never click **Run anyway** out of habit. If the file did not come from `1688mengdie/openlvpa` Releases or its SHA-256 differs from `SHA256SUMS`, do not run it regardless of any prompt.

## What checksum verification proves

- Matching `SHA256SUMS` hosted on the same GitHub Release proves the downloaded bytes are identical to the asset published in that release (protecting against corrupted downloads and accidental mix-ups).
- It is **not** an OS-level Authenticode signature and does not replace reviewing the source code and licenses. Full source is at <https://github.com/1688mengdie/openlvpa> and OpenAlgo upstream is at <https://github.com/marketcalls/openalgo>.

## Related links

- [Installation and first run](../getting-started/installation.md)
- [INSTALL (repository root)](../../INSTALL.md)
- [Releasing guide](./releasing.md)
- [Disclaimer](../../DISCLAIMER.md)
