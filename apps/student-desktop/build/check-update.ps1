param(
    [version] $SetupVersion,
    [string] $InstalledVersion,
    [int] $SetupProcessId,
    [switch] $Install
)

$ErrorActionPreference = 'Stop'
$installer = Join-Path $PSScriptRoot 'update.exe'
$title = 'Contx Desktop Updates'
Add-Type -AssemblyName System.Windows.Forms

if ($Install) {
    try {
        $originalSetup = Get-Process -Id $SetupProcessId -ErrorAction SilentlyContinue
        if ($originalSetup -and !$originalSetup.WaitForExit(15000)) {
            throw 'The previous setup is still open.'
        }
        Start-Process -FilePath $installer -Wait
    } catch {
        [void] [Windows.Forms.MessageBox]::Show('Could not open the update. Please reopen setup and try again.', $title)
    } finally {
        Remove-Item -LiteralPath $installer, $PSCommandPath -Force -ErrorAction SilentlyContinue
        Remove-Item -LiteralPath $PSScriptRoot -ErrorAction SilentlyContinue
    }
    return
}

try {
    $currentVersion = $SetupVersion
    $localVersion = $null
    if ([version]::TryParse($InstalledVersion, [ref] $localVersion) -and $localVersion -gt $currentVersion) {
        $currentVersion = $localVersion
    }

    Write-Host 'Checking for Contx Desktop updates...'
    $repo = 'maelprz/cont-x'
    $release = Invoke-RestMethod -Uri "https://api.github.com/repos/$repo/releases/latest" -Headers @{ Accept = 'application/vnd.github+json' } -TimeoutSec 20
    if ($release.tag_name -cnotmatch '^v(\d+\.\d+\.\d+)$') {
        throw 'The latest release has an invalid version.'
    }
    $version = [version] $Matches[1]
    if ($version -le $currentVersion) {
        [void] [Windows.Forms.MessageBox]::Show("No newer Contx Desktop release is available than $currentVersion.", $title)
        exit 0
    }

    $name = "Contx-Desktop-$version-Setup-Windows-x64.exe"
    $url = "https://github.com/$repo/releases/download/v$version/$name"
    $asset = $release.assets | Where-Object { $_.name -ceq $name -and $_.state -eq 'uploaded' }
    if (@($asset).Count -ne 1 -or $asset.browser_download_url -cne $url -or $asset.digest -cnotmatch '^sha256:([0-9a-f]{64})$') {
        throw 'The release does not contain a verifiable Windows x64 installer.'
    }
    $expectedHash = $Matches[1]
    $choice = [Windows.Forms.MessageBox]::Show("Version $version is available. Download and open its installer now?", $title, 'YesNo', 'Question')
    if ($choice -ne 'Yes') { exit 0 }

    Write-Host "Downloading Contx Desktop $version..."
    Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $installer -TimeoutSec 900
    if ((Get-FileHash -LiteralPath $installer -Algorithm SHA256).Hash -ine $expectedHash) {
        throw 'The downloaded installer failed its checksum check.'
    }

    # Let the original setup exit and release its single-instance lock before starting the verified file.
    Start-Process -FilePath "$PSHOME\powershell.exe" -WindowStyle Hidden -WorkingDirectory "$env:SystemRoot" -ArgumentList @(
        '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$PSCommandPath`"", '-Install', '-SetupProcessId', $SetupProcessId
    )
    exit 20
} catch {
    $response = $_.Exception.Response
    $message = if ($response -and [int] $response.StatusCode -eq 404) {
        'There is no published Contx Desktop update available. You can continue with this setup.'
    } else {
        'Could not verify or download a Contx Desktop update. Check your connection and try again. You can continue with this setup.'
    }
    [void] [Windows.Forms.MessageBox]::Show($message, $title)
    exit 0
}
