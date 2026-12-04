# Envio diario da copia do Micrologos para o Supabase (sessao "Dados para migracao", 04/12/2026).
# Fica no computador LUCIANO da clinica, em C:\CopiaMicrologos\enviar_micrologos.ps1, e roda todo dia as 23h30
# (Agendador de Tarefas do Windows, tarefa "Envio Micrologos").
# 1) Olha a pasta do Marcio (\\192.168.10.114\BdGelson). Se o MLMASTER.FDB nao mudou desde o ultimo envio, nao faz nada.
# 2) Copia os 3 arquivos para C:\CopiaMicrologos\copia, compacta (.gz) e envia cada um para o Supabase
#    (bucket privado migracao-micrologos, pasta diario/<data>/), por um endereco assinado da funcao migracao-envio.
# 3) Envia por ultimo o aviso pronto.json (tamanhos e datas), que diz ao Claude que a copia do dia chegou inteira.
# Nada e apagado no servidor do Micrologos. Registro em C:\CopiaMicrologos\log.txt.
$ErrorActionPreference = "Stop"
$Origem  = "\\192.168.10.114\BdGelson"
$Base    = "C:\CopiaMicrologos"
$Funcao  = "https://ogflxjolbwrzayjtxvhj.supabase.co/functions/v1/migracao-envio"
$Arquivos = @("MLMASTER.FDB", "SECURITY.FDB", "MLCORREIO.FDB")
$Log = Join-Path $Base "log.txt"
function Anota($t) { "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  $t" | Out-File -FilePath $Log -Append -Encoding utf8 }

try {
  $Token = (Get-Content (Join-Path $Base "token.txt") -Raw).Trim()
  $principal = Get-Item (Join-Path $Origem "MLMASTER.FDB")
  $marca = $principal.LastWriteTime.ToString("yyyy-MM-dd HH:mm:ss")
  $ultimoArq = Join-Path $Base "ultimo_enviado.txt"
  $ultimo = if (Test-Path $ultimoArq) { (Get-Content $ultimoArq -Raw).Trim() } else { "" }
  if ($ultimo -eq $marca -and -not ($args -contains "-forcar")) { Anota "Sem copia nova (MLMASTER de $marca ja enviado)."; exit 0 }

  $data = $principal.LastWriteTime.ToString("yyyy-MM-dd")
  $Copia = Join-Path $Base "copia"
  New-Item -ItemType Directory -Force -Path $Copia | Out-Null
  Get-ChildItem $Copia -File | Remove-Item -Force
  $info = @()
  foreach ($a in $Arquivos) {
    $o = Get-Item (Join-Path $Origem $a)
    Copy-Item $o.FullName (Join-Path $Copia $a) -Force
    # compacta com gzip (nativo do Windows)
    $ent = [IO.File]::OpenRead((Join-Path $Copia $a))
    $sai = [IO.File]::Create((Join-Path $Copia "$a.gz"))
    $gz  = New-Object IO.Compression.GZipStream($sai, [IO.Compression.CompressionLevel]::Optimal)
    $ent.CopyTo($gz); $gz.Dispose(); $sai.Dispose(); $ent.Dispose()
    Remove-Item (Join-Path $Copia $a) -Force
    $info += [ordered]@{ arquivo = $a; bytes = $o.Length; alterado = $o.LastWriteTime.ToString("s");
                         gz_bytes = (Get-Item (Join-Path $Copia "$a.gz")).Length }
  }
  function Envia($nome, $caminhoLocal) {
    $corpo = @{ arquivo = $nome; data = $data } | ConvertTo-Json -Compress
    $r = Invoke-RestMethod -Method Post -Uri $Funcao -Headers @{ "x-envio-token" = $Token } -ContentType "application/json" -Body $corpo
    $code = & curl.exe -s -o NUL -w "%{http_code}" -X PUT -H "x-upsert: true" -H "Content-Type: application/octet-stream" --retry 3 --upload-file $caminhoLocal $r.url
    if ($code -ne "200") { throw "Envio de $nome falhou (HTTP $code)" }
    Anota "Enviado $nome ($([math]::Round((Get-Item $caminhoLocal).Length/1MB)) MB) -> $($r.caminho)"
  }
  foreach ($a in $Arquivos) { Envia "$a.gz" (Join-Path $Copia "$a.gz") }
  $pronto = Join-Path $Copia "pronto.json"
  @{ computador = $env:COMPUTERNAME; enviado_em = (Get-Date).ToString("s"); data = $data; arquivos = $info } |
    ConvertTo-Json -Depth 4 | Out-File -FilePath $pronto -Encoding utf8
  Envia "pronto.json" $pronto
  $marca | Out-File -FilePath $ultimoArq -Encoding ascii -NoNewline
  Get-ChildItem $Copia -Filter *.gz | Remove-Item -Force
  Anota "OK: copia de $data enviada."
} catch {
  Anota "ERRO: $($_.Exception.Message)"
  exit 1
}
