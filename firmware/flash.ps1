[CmdletBinding()]
param(
    [ValidateSet('camera_node', 'smoke_test')]
    [string]$Sketch = 'camera_node',

    [ValidatePattern('^COM[1-9][0-9]*$')]
    [string]$Port
)

$ErrorActionPreference = 'Stop'
$cli = Join-Path $PSScriptRoot '.tools/arduino-cli.exe'
$config = Join-Path $PSScriptRoot 'arduino-cli.yaml'

if (-not (Test-Path -LiteralPath $cli -PathType Leaf)) {
    throw "Arduino CLI is missing at $cli. Extract the Windows x64 ZIP into firmware/.tools."
}

if (-not $Port) {
    & $cli --config-file $config board list
    exit $LASTEXITCODE
}

$sketchPath = Join-Path $PSScriptRoot $Sketch
$fqbn = 'esp32:esp32:esp32cam:PartitionScheme=huge_app'
$buildPath = Join-Path $PSScriptRoot ".arduino/build/$Sketch"
$tempPath = Join-Path $PSScriptRoot '.arduino/tmp'

if (-not (Test-Path -LiteralPath (Join-Path $sketchPath 'secrets.h') -PathType Leaf)) {
    throw "Copy $Sketch/secrets.example.h to $Sketch/secrets.h and fill in your settings."
}

$previousTemp = $env:TEMP
$previousTmp = $env:TMP
try {
    New-Item -ItemType Directory -Path $tempPath -Force | Out-Null
    $env:TEMP = $tempPath
    $env:TMP = $tempPath

    & $cli --config-file $config compile --fqbn $fqbn --build-path $buildPath $sketchPath
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

    Write-Host 'Jumper IO0 to GND and press RST now, then press Enter'
    [void](Read-Host)
    & $cli --config-file $config upload --fqbn $fqbn --port $Port --input-dir $buildPath $sketchPath
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

    Write-Host 'Remove IO0 jumper, press RST'
    & $cli --config-file $config monitor -p $Port -c baudrate=115200
    exit $LASTEXITCODE
} finally {
    $env:TEMP = $previousTemp
    $env:TMP = $previousTmp
}
