#!/bin/bash
# Lado da NUVEM do envio diário do Micrologos (sessão "Dados para migração", 05/12/2026).
# Baixa do Storage (migracao-micrologos/diario/<data>/) a cópia mais nova que chegou INTEIRA (tem pronto.json),
# abre o que vier (.gz, ou o .zip do backup do Micrologos com zip dentro de zip e arquivos .FBK)
# e deixa os bancos prontos para abrir: <destino>/fdb/MLMASTER.FDB, SECURITY.FDB, MLCORREIO.FDB.
#
# Uso:  migracao/diario/preparar_copia.sh [AAAA-MM-DD]      (sem data = a mais nova)
#       DESTINO=/outra/pasta migracao/diario/preparar_copia.sh
#       SEM_BAIXAR=1 DESTINO=... preparar_copia.sh teste   (teste: usa só o que já está em DESTINO/baixado)
# Precisa: Docker de pé (dockerd) e a chave do Supabase como segredo de rede do ambiente (o Claude nunca vê o valor).
# Os dados ficam FORA do repositório (/home/user/dados-micrologos). Não imprime dados de pacientes, só nomes e contagens.
set -euo pipefail
AQUI="$(cd "$(dirname "$0")" && pwd)"
URL="https://ogflxjolbwrzayjtxvhj.supabase.co/storage/v1"
BUCKET="migracao-micrologos"
IMAGEM="firebirdsql/firebird:5.0.3"

lista() {  # lista nomes dentro de um prefixo do bucket
  curl -sSf -X POST "$URL/object/list/$BUCKET" -H "Content-Type: application/json" \
    -d "{\"prefix\":\"$1\",\"limit\":1000,\"sortBy\":{\"column\":\"name\",\"order\":\"desc\"}}" |
    python3 -I -c 'import json,sys; [print(o["name"]) for o in json.load(sys.stdin)]'
}

DATA="${1:-}"
if [ -n "${SEM_BAIXAR:-}" ]; then :   # teste: usa só o que já está em $DESTINO/baixado
elif [ -z "$DATA" ]; then
  for d in $(lista "diario/" | grep -E '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'); do
    if lista "diario/$d/" | grep -qx "pronto.json"; then DATA="$d"; break; fi
  done
fi
[ -n "$DATA" ] || { echo "Nenhuma cópia completa (com pronto.json) no Storage."; exit 1; }
[ -n "${SEM_BAIXAR:-}" ] || lista "diario/$DATA/" | grep -qx "pronto.json" || { echo "A cópia de $DATA ainda não chegou inteira (sem pronto.json)."; exit 1; }

DEST="${DESTINO:-/home/user/dados-micrologos/diario/$DATA}"
mkdir -p "$DEST/baixado" "$DEST/aberto" "$DEST/fdb"
echo "Cópia de $DATA → $DEST"

for arq in $([ -n "${SEM_BAIXAR:-}" ] || lista "diario/$DATA/"); do
  [ -s "$DEST/baixado/$arq" ] && { echo "já baixado: $arq"; continue; }
  echo "baixando $arq ..."
  curl -sSf --retry 3 -o "$DEST/baixado/$arq.parcial" "$URL/object/authenticated/$BUCKET/diario/$DATA/$arq"
  mv "$DEST/baixado/$arq.parcial" "$DEST/baixado/$arq"
done

# Confere os tamanhos com o pronto.json (tamanho do arquivo enviado)
python3 -I - "$DEST/baixado" <<'PY'
import json, os, sys
pasta = sys.argv[1]
p = json.load(open(os.path.join(pasta, "pronto.json"), encoding="utf-8-sig"))
erros = 0
for a in p.get("arquivos", []):
    enviado = a.get("enviado") or (a["arquivo"] + ".gz")
    esperado = a.get("enviado_bytes", a.get("gz_bytes"))
    real = os.path.getsize(os.path.join(pasta, enviado)) if os.path.exists(os.path.join(pasta, enviado)) else -1
    ok = esperado is None or real == esperado
    erros += not ok
    print(f"  {enviado}: {real} bytes {'ok' if ok else f'DIFERENTE (esperado {esperado})'}")
sys.exit(1 if erros else 0)
PY

# Abre: .gz vira o arquivo; .zip é aberto em todos os níveis
for f in "$DEST"/baixado/*; do
  case "${f,,}" in
    *.fdb.gz|*.fbk.gz) n="$(basename "${f%.*}")"; [ -s "$DEST/aberto/$n" ] || gunzip -c "$f" > "$DEST/aberto/$n" ;;
    *.zip) python3 -I "$AQUI/abrir_zip.py" "$f" "$DEST/aberto/$(basename "${f%.*}")" >/dev/null ;;
  esac
done

nome_final() {  # MLMASTER / SECURITY / MLCORREIO pelo nome do arquivo; senão o próprio nome
  local b; b="$(basename "$1")"; b="${b^^}"
  for n in MLMASTER SECURITY MLCORREIO; do [[ "$b" == *"$n"* ]] && { echo "$n.FDB"; return; }; done
  echo "${b%.*}.FDB"
}

encontrados=0
while IFS= read -r -d '' f; do
  encontrados=$((encontrados+1))
  final="$(nome_final "$f")"
  rel="${f#$DEST/}"
  if [ -s "$DEST/fdb/$final" ]; then echo "já pronto: $final"; continue; fi
  case "${f,,}" in
    *.fdb) mv "$f" "$DEST/fdb/$final"; echo "$final: já era FDB" ;;
    *.fbk|*.gbk)
      echo "convertendo $(basename "$f") → $final (gbak, pode levar alguns minutos)..."
      docker run --rm -v "$DEST:/w" --entrypoint /opt/firebird/bin/gbak "$IMAGEM" \
        -c -user SYSDBA "/w/$rel" "/w/fdb/$final.parcial"
      mv "$DEST/fdb/$final.parcial" "$DEST/fdb/$final"
      echo "$final pronto ($(du -h "$DEST/fdb/$final" | cut -f1))" ;;
  esac
done < <(find "$DEST/aberto" -type f \( -iname '*.fbk' -o -iname '*.gbk' -o -iname '*.fdb' \) -print0)
[ "$encontrados" -gt 0 ] || { echo "Nenhum .FBK/.FDB encontrado dentro do que chegou."; exit 1; }
[ -s "$DEST/fdb/MLMASTER.FDB" ] || { echo "ATENÇÃO: o MLMASTER (banco principal) não veio."; exit 1; }

# Conferência rápida (só contagens)
printf "set heading off;\nselect 'pacientes', count(*) from PACIENTES union all select 'agendamentos', count(*) from AGENDA;\n" |
  docker run --rm -i -v "$DEST/fdb:/dados" --entrypoint /opt/firebird/bin/isql "$IMAGEM" \
    -q -user SYSDBA /dados/MLMASTER.FDB | sed '/^\s*$/d'
# Libera espaço: os arquivos intermediários não são mais necessários
rm -rf "$DEST/aberto"
echo "PRONTO: $DEST/fdb"
