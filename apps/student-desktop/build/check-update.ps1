param(
    [version] $SetupVersion,
    [string] $InstalledVersion,
    [int] $SetupProcessId,
    [switch] $Install
)

$ErrorActionPreference = 'Stop'
$installer = Join-Path $PSScriptRoot 'update.exe'
$versionFile = Join-Path $PSScriptRoot 'update-version.txt'
$title = 'Cont/x Desktop Updates'
$upToDate = 'Your Cont/x Desktop is up to date. Click Next in Setup if you want to continue.'
Add-Type -AssemblyName System.Windows.Forms

if ($Install) {
    $completed = $false
    try {
        $version = [version] [IO.File]::ReadAllText($versionFile)
        $namedInstaller = Join-Path $PSScriptRoot "Contx-Desktop-$version-Setup-Windows-x64.exe"
        Move-Item -LiteralPath $installer -Destination $namedInstaller
        $installer = $namedInstaller
        $originalSetup = Get-Process -Id $SetupProcessId -ErrorAction SilentlyContinue
        if ($originalSetup) {
            try {
                if (!$originalSetup.WaitForExit(30000)) { throw 'The previous setup is still open.' }
            } catch {
                if (Get-Process -Id $SetupProcessId -ErrorAction SilentlyContinue) { throw }
            }
        }
        $update = Start-Process -FilePath $installer -WorkingDirectory $PSScriptRoot -PassThru
        $update.WaitForExit()
        if ($update.ExitCode -ne 0) { throw "The new installer exited with code $($update.ExitCode)." }
        $completed = $true
    } catch {
        [void] [Windows.Forms.MessageBox]::Show("The update was downloaded. Close any open Cont/x setup windows, then run the saved installer manually.`r`n`r`n$installer`r`n`r`n$($_.Exception.Message)", $title)
    } finally {
        if ($completed) { Remove-Item -LiteralPath $installer -Force -ErrorAction SilentlyContinue }
        Remove-Item -LiteralPath $versionFile, $PSCommandPath -Force -ErrorAction SilentlyContinue
        if ($completed) {
            try { [IO.Directory]::Delete($PSScriptRoot) } catch { }
        }
    }
    return
}

$release = $null
try {
    $currentVersion = $SetupVersion
    $localVersion = $null
    if ([version]::TryParse($InstalledVersion, [ref] $localVersion) -and $localVersion -gt $currentVersion) {
        $currentVersion = $localVersion
    }

    $repo = 'maelprz/cont-x'
    $release = Invoke-RestMethod -Uri "https://api.github.com/repos/$repo/releases/latest" -Headers @{ Accept = 'application/vnd.github+json' } -TimeoutSec 20
    if ($release.tag_name -cnotmatch '^v(\d+\.\d+\.\d+)$') {
        throw 'The latest release has an invalid version.'
    }
    $version = [version] $Matches[1]
    if ($version -le $currentVersion) {
        [void] [Windows.Forms.MessageBox]::Show($upToDate, $title)
        exit 0
    }

    $name = "Contx-Desktop-$version-Setup-Windows-x64.exe"
    $url = "https://github.com/$repo/releases/download/v$version/$name"
    $asset = $release.assets | Where-Object { $_.name -ceq $name -and $_.state -eq 'uploaded' }
    if (@($asset).Count -ne 1 -or $asset.browser_download_url -cne $url -or $asset.digest -cnotmatch '^sha256:([0-9a-f]{64})$') {
        throw 'The release does not contain a verifiable Windows x64 installer.'
    }
    $expectedHash = $Matches[1]
    $choice = [Windows.Forms.MessageBox]::Show("A new update is available for Cont/x Desktop (version $version). Would you like to install it?", $title, 'YesNo', 'Question')
    if ($choice -ne 'Yes') { exit 0 }

    $ProgressPreference = 'SilentlyContinue'
    Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $installer -TimeoutSec 900
    $stream = [IO.File]::OpenRead($installer)
    $sha256 = [Security.Cryptography.SHA256]::Create()
    try {
        $actualHash = [BitConverter]::ToString($sha256.ComputeHash($stream)).Replace('-', '')
    } finally {
        $stream.Dispose()
        $sha256.Dispose()
    }
    if ($actualHash -ine $expectedHash) {
        throw 'The downloaded installer failed its checksum check.'
    }

    [IO.File]::WriteAllText($versionFile, $version.ToString())
    exit 20
} catch {
    $response = $_.Exception.Response
    $message = if (!$release -and $response -and [int] $response.StatusCode -eq 404) {
        $upToDate
    } else {
        'Could not verify or download a Contx Desktop update. Check your connection and try again. You can continue with this setup.'
    }
    [void] [Windows.Forms.MessageBox]::Show($message, $title)
    exit 0
}
