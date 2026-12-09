# Menghubungkan HP Android (USB debugging) ke lab Gemini Live LOKAL lewat `adb reverse`.
# HP membuka http://localhost:5173 -> diteruskan ke 127.0.0.1 komputer ini (mikrofon diizinkan karena "localhost").
# Tidak ada yang dipasang/diubah di HP selain aturan reverse (hilang saat kabel dicabut / `adb reverse --remove-all`).
#   cd frontend ; powershell -ExecutionPolicy Bypass -File scripts\android-lab.ps1
$ErrorActionPreference = 'Stop'

# PATH terbaru dari Windows (terminal lama belum tahu bila adb baru saja dipasang lewat winget).
$env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
$adb = (Get-Command adb -ErrorAction SilentlyContinue).Source
if (-not $adb) {
  $adb = Get-ChildItem "$env:LOCALAPPDATA\Microsoft\WinGet\Packages" -Directory -Filter 'Google.PlatformTools*' -ErrorAction SilentlyContinue |
    ForEach-Object { Join-Path $_.FullName 'platform-tools\adb.exe' } | Where-Object { Test-Path $_ } | Select-Object -First 1
}
if (-not $adb) {
  foreach ($c in @("$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe", "$env:LOCALAPPDATA\Android\platform-tools\adb.exe",
                   "$env:LOCALAPPDATA\Microsoft\WinGet\Links\adb.exe", "C:\platform-tools\adb.exe")) {
    if (Test-Path $c) { $adb = $c; break }
  }
}
if (-not $adb) {
  Write-Host "adb belum terpasang. Pasang salah satu:" -ForegroundColor Yellow
  Write-Host "  winget install Google.PlatformTools"
  Write-Host "  atau unduh https://developer.android.com/tools/releases/platform-tools lalu ekstrak ke C:\platform-tools"
  exit 1
}
Write-Host "adb: $adb"

& $adb start-server | Out-Null
$lines = & $adb devices | Select-Object -Skip 1 | Where-Object { $_.Trim() }
if (-not $lines) {
  Write-Host "HP tidak terdeteksi. Periksa kabel USB (mode transfer file), Opsi pengembang > USB debugging aktif." -ForegroundColor Yellow
  exit 1
}
$unauth = $lines | Where-Object { $_ -match 'unauthorized' }
if ($unauth) {
  Write-Host "HP belum mengizinkan komputer ini. Buka layar HP dan ketuk 'Izinkan' pada dialog USB debugging, lalu jalankan lagi." -ForegroundColor Yellow
  exit 1
}
$serial = ($lines | Where-Object { $_ -match '\tdevice$' } | Select-Object -First 1) -split "`t" | Select-Object -First 1
$model = (& $adb -s $serial shell getprop ro.product.model).Trim()
$android = (& $adb -s $serial shell getprop ro.build.version.release).Trim()
Write-Host "HP: $model (Android $android)"

foreach ($port in 5173, 8000) {
  & $adb -s $serial reverse "tcp:$port" "tcp:$port" | Out-Null
}
Write-Host "Aturan reverse:"; & $adb -s $serial reverse --list

foreach ($p in @(@{ port = 8000; name = 'Backend lab (scripts\run_lab.py)' }, @{ port = 5173; name = 'Frontend lab (npm run dev:lab)' })) {
  $up = Get-NetTCPConnection -State Listen -LocalPort $p.port -ErrorAction SilentlyContinue
  if ($up) { Write-Host ("OK   {0} di port {1}" -f $p.name, $p.port) -ForegroundColor Green }
  else { Write-Host ("BELUM {0} di port {1} - jalankan dulu." -f $p.name, $p.port) -ForegroundColor Yellow }
}
Write-Host ""
Write-Host "Di Chrome HP buka:  http://localhost:5173/masuk   (KB-001 / 1234, akun fiktif lokal)"
Write-Host "Lalu: Kelas > Luas Permukaan Kubus > Mulai > Tanya Bu Sari > Mode Live (lab) > Mulai percakapan"
Write-Host "Selesai: cabut kabel atau jalankan  `"$adb`" reverse --remove-all"
