# Envio diario da copia do Micrologos para o Supabase (sessao "Dados para migracao"; versao 2 de 05/12/2026).
# Fica no computador LUCIANO da clinica, em C:\CopiaMicrologos\enviar_micrologos.ps1, e roda todo dia as 23h30
# (Agendador de Tarefas do Windows, tarefa "Envio Micrologos").
#
# O QUE FAZ
# 1) Olha a pasta do Marcio (\\192.168.10.114\BdGelson), inclusive subpastas, e pega o BACKUP .zip MAIS NOVO
#    (pela data de alteracao). Os antigos sao ignorados: nao precisa apagar nada la para funcionar.
#    O zip so e usado se estiver "parado" (mesmo tamanho por 1 minuto), para nao pegar um zip ainda sendo gravado.
# 2) Se esse zip ja foi enviado antes, nao faz nada.
# 3) Copia o zip para C:\CopiaMicrologos\copia e envia como MICROLOGOS-BACKUP.zip para o Supabase
#    (bucket privado migracao-micrologos, pasta diario/<data do zip>/), por um endereco assinado da funcao migracao-envio.
#    Na nuvem, o Claude descompacta (zip dentro de zip) e converte os .FBK em .FDB (migracao/diario/preparar_copia.sh).
# 4) Envia por ultimo o aviso pronto.json (nome, tamanho, data e SHA-256), que diz que a copia chegou inteira.
# Se NAO houver nenhum .zip na pasta, faz como a versao 1: envia MLMASTER.FDB, SECURITY.FDB e MLCORREIO.FDB (.gz).
# Nada e apagado na pasta do Marcio. Registro em C:\CopiaMicrologos\log.txt. "-forcar" envia mesmo se ja enviado.
$ErrorActionPreference = "Stop"
$Origem  = "\\192.168.10.114\BdGelson"
$Base    = "C:\CopiaMicrologos"
$Funcao  = "https://ogflxjolbwrzayjtxvhj.supabase.co/functions/v1/migracao-envio"
$Arquivos = @("MLMASTER.FDB", "SECURITY.FDB", "MLCORREIO.FDB")
$Log = Join-Path $Base "log.txt"
function Anota($t) { "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  $t" | Out-File -FilePath $Log -Append -Encoding utf8 }

try {
  $Token = (Get-Content (Join-Path $Base "token.txt") -Raw).Trim()
  $ultimoArq = Join-Path $Base "ultimo_enviado.txt"
  $ultimo = if (Test-Path $ultimoArq) { (Get-Content $ultimoArq -Raw).Trim() } else { "" }
  $forcar = $args -contains "-forcar"
  $Copia = Join-Path $Base "copia"
  New-Item -ItemType Directory -Force -Path $Copia | Out-Null

  function Envia($nome, $caminhoLocal, $data) {
    $corpo = @{ arquivo = $nome; data = $data } | ConvertTo-Json -Compress
    $r = Invoke-RestMethod -Method Post -Uri $Funcao -Headers @{ "x-envio-token" = $Token } -ContentType "application/json" -Body $corpo
    $code = & curl.exe -s -o NUL -w "%{http_code}" -X PUT -H "x-upsert: true" -H "Content-Type: application/octet-stream" --retry 3 --upload-file $caminhoLocal $r.url
    if ($code -ne "200") { throw "Envio de $nome falhou (HTTP $code)" }
    Anota "Enviado $nome ($([math]::Round((Get-Item $caminhoLocal).Length/1MB)) MB) -> $($r.caminho)"
  }

  $zip = Get-ChildItem -Path $Origem -Filter *.zip -File -Recurse | Sort-Object LastWriteTime -Descending | Select-Object -First 1

  if ($zip) {
    # ---------- Versao 2: backup .zip do Micrologos ----------
    $marca = "zip|$($zip.FullName)|$($zip.LastWriteTime.ToString('yyyy-MM-dd HH:mm:ss'))|$($zip.Length)"
    if ($ultimo -eq $marca -and -not $forcar) { Anota "Sem backup novo ($($zip.Name) ja enviado)."; exit 0 }
    # Espera o zip ficar parado (ate 30 min), caso ainda esteja sendo gravado
    for ($i = 0; $i -lt 30; $i++) {
      $t1 = (Get-Item $zip.FullName).Length; Start-Sleep -Seconds 60; $t2 = (Get-Item $zip.FullName).Length
      if ($t1 -eq $t2) { break }
      Anota "Zip ainda sendo gravado, aguardando..."
    }
    $zip = Get-Item $zip.FullName
    $data = $zip.LastWriteTime.ToString("yyyy-MM-dd")
    Get-ChildItem $Copia -File | Remove-Item -Force
    $local = Join-Path $Copia "MICROLOGOS-BACKUP.zip"
    Copy-Item $zip.FullName $local -Force
    $hash = (Get-FileHash $local -Algorithm SHA256).Hash.ToLower()
    $info = @([ordered]@{ arquivo = $zip.Name; enviado = "MICROLOGOS-BACKUP.zip"; bytes = $zip.Length;
                          enviado_bytes = (Get-Item $local).Length; alterado = $zip.LastWriteTime.ToString("s"); sha256 = $hash })
    Envia "MICROLOGOS-BACKUP.zip" $local $data
    $pronto = Join-Path $Copia "pronto.json"
    @{ tipo = "zip"; computador = $env:COMPUTERNAME; enviado_em = (Get-Date).ToString("s"); data = $data; arquivos = $info } |
      ConvertTo-Json -Depth 4 | Out-File -FilePath $pronto -Encoding utf8
    Envia "pronto.json" $pronto $data
    $marca | Out-File -FilePath $ultimoArq -Encoding ascii -NoNewline
    Get-ChildItem $Copia -File | Remove-Item -Force
    Anota "OK: backup $($zip.Name) de $data enviado."
    exit 0
  }

  # ---------- Versao 1 (sem zip na pasta): os arquivos .FDB ----------
  $principal = Get-Item (Join-Path $Origem "MLMASTER.FDB")
  $marca = $principal.LastWriteTime.ToString("yyyy-MM-dd HH:mm:ss")
  if ($ultimo -eq $marca -and -not $forcar) { Anota "Sem copia nova (MLMASTER de $marca ja enviado)."; exit 0 }
  $data = $principal.LastWriteTime.ToString("yyyy-MM-dd")
  Get-ChildItem $Copia -File | Remove-Item -Force
  $info = @()
  foreach ($a in $Arquivos) {
    $o = Get-Item (Join-Path $Origem $a)
    Copy-Item $o.FullName (Join-Path $Copia $a) -Force
    $ent = [IO.File]::OpenRead((Join-Path $Copia $a))
    $sai = [IO.File]::Create((Join-Path $Copia "$a.gz"))
    $gz  = New-Object IO.Compression.GZipStream($sai, [IO.Compression.CompressionLevel]::Optimal)
    $ent.CopyTo($gz); $gz.Dispose(); $sai.Dispose(); $ent.Dispose()
    Remove-Item (Join-Path $Copia $a) -Force
    $info += [ordered]@{ arquivo = $a; bytes = $o.Length; alterado = $o.LastWriteTime.ToString("s");
                         gz_bytes = (Get-Item (Join-Path $Copia "$a.gz")).Length }
  }
  foreach ($a in $Arquivos) { Envia "$a.gz" (Join-Path $Copia "$a.gz") $data }
  $pronto = Join-Path $Copia "pronto.json"
  @{ computador = $env:COMPUTERNAME; enviado_em = (Get-Date).ToString("s"); data = $data; arquivos = $info } |
    ConvertTo-Json -Depth 4 | Out-File -FilePath $pronto -Encoding utf8
  Envia "pronto.json" $pronto $data
  $marca | Out-File -FilePath $ultimoArq -Encoding ascii -NoNewline
  Get-ChildItem $Copia -Filter *.gz | Remove-Item -Force
  Anota "OK: copia de $data enviada."
} catch {
  Anota "ERRO: $($_.Exception.Message)"
  exit 1
}
