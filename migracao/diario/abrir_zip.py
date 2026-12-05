#!/usr/bin/env python3
"""
Abre o backup do Micrologos que o Marcio deixa em \\\\192.168.10.114\\BdGelson (sessão "Dados para migração", 05/12/2026).
O backup é um .zip que pode ter OUTRO .zip dentro, e dentro dele uma pasta com os arquivos .FBK (backup do Firebird).
Este script descompacta tudo, em quantos níveis houver, e lista os .FBK / .FDB encontrados.

Uso:  python3 -I abrir_zip.py <arquivo.zip> <pasta-destino>
Saída (stdout): um caminho por linha, de cada .FBK ou .FDB encontrado.

Segurança: o zip é tratado como dado não confiável. Nenhum arquivo é gravado fora da pasta-destino
(nomes com "..", caminhos absolutos ou links são recusados) e nada de dentro dele é executado.
"""
import os
import sys
import zipfile

LIMITE_NIVEIS = 5


def extrair(zip_path: str, destino: str) -> None:
    raiz = os.path.realpath(destino)
    with zipfile.ZipFile(zip_path) as z:
        for info in z.infolist():
            nome = info.filename.replace("\\", "/")
            alvo = os.path.realpath(os.path.join(raiz, nome))
            if not (alvo == raiz or alvo.startswith(raiz + os.sep)):
                raise SystemExit(f"Nome suspeito dentro do zip, recusado: {nome!r}")
            if (info.external_attr >> 16) & 0o170000 == 0o120000:
                raise SystemExit(f"Link simbólico dentro do zip, recusado: {nome!r}")
            if nome.endswith("/"):
                os.makedirs(alvo, exist_ok=True)
                continue
            os.makedirs(os.path.dirname(alvo), exist_ok=True)
            with z.open(info) as ent, open(alvo, "wb") as sai:
                while True:
                    bloco = ent.read(16 * 1024 * 1024)
                    if not bloco:
                        break
                    sai.write(bloco)


def main() -> None:
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    zip_inicial, destino = sys.argv[1], sys.argv[2]
    os.makedirs(destino, exist_ok=True)
    pendentes = [(zip_inicial, os.path.join(destino, "n1"), 1)]
    while pendentes:
        zp, pasta, nivel = pendentes.pop()
        if nivel > LIMITE_NIVEIS:
            raise SystemExit("Zips demais um dentro do outro (mais de 5 níveis).")
        print(f"descompactando nível {nivel}: {os.path.basename(zp)}", file=sys.stderr)
        extrair(zp, pasta)
        if nivel > 1:
            os.remove(zp)  # o zip interno já foi aberto: libera espaço
        for r, _, arqs in os.walk(pasta):
            for a in arqs:
                if a.lower().endswith(".zip"):
                    p = os.path.join(r, a)
                    pendentes.append((p, os.path.join(r, a[:-4] + "_zip"), nivel + 1))
    achados = []
    for r, _, arqs in os.walk(destino):
        for a in arqs:
            if a.lower().endswith((".fbk", ".fdb", ".gbk")):
                achados.append(os.path.join(r, a))
    for p in sorted(achados):
        print(p)


if __name__ == "__main__":
    main()
