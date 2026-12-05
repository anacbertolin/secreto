# Para o MARCIO (TI da clinica) - sessao "Dados para migracao", 05/12/2026.
# Converte o backup .zip do Micrologos (zip dentro de zip, com os .FBK) nos arquivos .FDB que o envio noturno do
# computador LUCIANO ja sabe mandar (versao 1): MLMASTER.FDB, SECURITY.FDB e MLCORREIO.FDB em \\192.168.10.114\BdGelson.
#
# Onde rodar: num servidor que tenha o Firebird 5 instalado (ex.: o servidor do Micrologos), pelo Agendador de Tarefas,
# todo dia por volta das 22h30 (TEM que terminar antes das 23h30, que e quando o LUCIANO envia).
# Antes de agendar: ajustar as 3 linhas marcadas com AJUSTAR e rodar uma vez na mao.
#
# O que faz:
# 1) pega o .zip MAIS NOVO da pasta BdGelson (subpastas inclusive);
# 2) descompacta numa pasta de trabalho local (todos os niveis de zip);
# 3) para cada .FBK: gbak -c (restaura) num arquivo local temporario;
# 4) copia para a pasta BdGelson com nome temporario e so no fim troca pelo nome certo
#    (o LUCIANO nunca pega um arquivo pela metade);
# 5) apaga a pasta de trabalho. NAO apaga nada do Micrologos nem os zips.
# Registro em C:\RestauraMicrologos_log.txt
$ErrorActionPreference = "Stop"
$Pasta = "\\192.168.10.114\BdGelson"
$Gbak  = "C:\Program Files\Firebird\Firebird_5_0\gbak.exe"   # AJUSTAR se o Firebird estiver em outra pasta
$Senha = "COLOQUE_AQUI_A_SENHA_DO_SYSDBA"                      # AJUSTAR (senha do Firebird deste servidor)
$Trab  = "C:\RestauraMicrologos"                               # AJUSTAR se faltar espaco no C: (precisa ~10 GB livres)
$Log   = "C:\RestauraMicrologos_log.txt"
function Anota($t) { "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  $t" | Out-File -FilePath $Log -Append -Encoding utf8 }

try {
  $zip = Get-ChildItem -Path $Pasta -Filter *.zip -File -Recurse | Sort-Object LastWriteTime -Descending | Select-Object -First 1
  if (-not $zip) { throw "Nenhum .zip em $Pasta" }
  Anota "Zip mais novo: $($zip.FullName) ($($zip.LastWriteTime))"

  if (Test-Path $Trab) { Remove-Item $Trab -Recurse -Force }
  New-Item -ItemType Directory -Path $Trab | Out-Null
  Copy-Item $zip.FullName (Join-Path $Trab "backup.zip")
  Expand-Archive -Path (Join-Path $Trab "backup.zip") -DestinationPath (Join-Path $Trab "n1") -Force
  Remove-Item (Join-Path $Trab "backup.zip") -Force
  # zips dentro de zips (ate 5 niveis)
  for ($i = 2; $i -le 6; $i++) {
    $internos = Get-ChildItem -Path $Trab -Filter *.zip -File -Recurse
    if (-not $internos) { break }
    foreach ($z in $internos) {
      Expand-Archive -Path $z.FullName -DestinationPath (Join-Path $z.DirectoryName ($z.BaseName + "_zip")) -Force
      Remove-Item $z.FullName -Force
    }
  }

  $fbks = Get-ChildItem -Path $Trab -File -Recurse | Where-Object { $_.Extension -in ".fbk", ".FBK", ".gbk", ".GBK" }
  if (-not $fbks) { throw "Nenhum .FBK dentro do zip" }
  $feitos = @()
  foreach ($f in $fbks) {
    $n = $f.Name.ToUpper()
    $final = if ($n -like "*MLMASTER*") { "MLMASTER.FDB" } elseif ($n -like "*SECURITY*") { "SECURITY.FDB" }
             elseif ($n -like "*MLCORREIO*") { "MLCORREIO.FDB" } else { $null }
    if (-not $final) { Anota "Ignorado (nome desconhecido): $($f.Name)"; continue }
    $local = Join-Path $Trab $final
    Anota "Restaurando $($f.Name) -> $final ..."
    & $Gbak -c -user SYSDBA -password $Senha $f.FullName $local
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path $local)) { throw "gbak falhou em $($f.Name)" }
    $feitos += $final
  }
  if ($feitos -notcontains "MLMASTER.FDB") { throw "O MLMASTER (banco principal) nao veio no zip" }

  # Copia com nome temporario e troca no fim. O MLMASTER vai por ULTIMO: e a data dele que avisa o LUCIANO.
  $ordem = @("SECURITY.FDB", "MLCORREIO.FDB", "MLMASTER.FDB") | Where-Object { $feitos -contains $_ }
  foreach ($final in $ordem) {
    Copy-Item (Join-Path $Trab $final) (Join-Path $Pasta "$final.novo") -Force
    Move-Item (Join-Path $Pasta "$final.novo") (Join-Path $Pasta $final) -Force
    (Get-Item (Join-Path $Pasta $final)).LastWriteTime = Get-Date
    Anota "Pronto na pasta: $final ($([math]::Round((Get-Item (Join-Path $Pasta $final)).Length/1MB)) MB)"
  }
  Remove-Item $Trab -Recurse -Force
  Anota "OK: $($feitos -join ', ') atualizados a partir de $($zip.Name)."
} catch {
  Anota "ERRO: $($_.Exception.Message)"
  exit 1
}
