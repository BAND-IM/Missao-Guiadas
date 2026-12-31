"""gerar.py: lê o Planificador e o Datasphere e grava a API em site/api/v1/.

    python gerar.py                 mês da planilha; antes de ele começar, o mês atual em modo de teste
    python gerar.py --mes 202612    outro mês
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

from missao import regras as R
from missao.calculo import alertas, cruzar, resumir, sem_eventuais
from missao.consultas import coletar
from missao.planilha import ErroPlanilha, ler, mais_recente
from odata import ErroAutenticacao, ErroConfiguracao, ErroOData

RAIZ = Path(__file__).resolve().parent.parent
BRASILIA = timezone(timedelta(hours=-3))


def gravar(pasta: Path, arquivos: dict[str, dict]) -> None:
    """Escreve tudo em temporários e só então troca, para a tela nunca ler um arquivo pela metade."""
    pasta.mkdir(parents=True, exist_ok=True)
    tmps = []
    for nome, conteudo in arquivos.items():
        tmp = pasta / (nome + ".tmp")
        tmp.write_text(json.dumps(conteudo, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        tmps.append((tmp, pasta / nome))
    for tmp, final in tmps:
        os.replace(tmp, final)


def main() -> None:
    ap = argparse.ArgumentParser(description="Gera a API das Missões Guiadas")
    ap.add_argument("--mes", help="AAAAMM")
    a = ap.parse_args()
    agora = datetime.now(BRASILIA)
    atual = agora.strftime("%Y%m")
    arquivo, mes_planilha = mais_recente(RAIZ / "entrada")
    mes = a.mes or min(mes_planilha, atual)
    if not re.fullmatch(r"20\d{2}(0[1-9]|1[0-2])", mes) or mes > atual:
        ap.error("--mes deve ser AAAAMM e não pode ser futuro")

    alvos, metas = ler(arquivo)
    print(f"{arquivo.name}: {len(alvos)} alvos e {len(metas)} rotas com meta. Lendo {mes} no Datasphere...", flush=True)
    dados = coletar(alvos, mes)
    if not dados["vendas"] or not dados["cadastro"]:
        sys.exit("O Datasphere não devolveu vendas ou cadastro. Nada foi gravado.\n"
                 "No primeiro dia do mês isso é normal até a primeira venda.")
    validos = sem_eventuais(alvos, dados["cadastro"])
    tabela = cruzar(validos, dados, metas)
    cab = {"atualizado_em": agora.isoformat(timespec="seconds"), "mes": mes, "mes_planilha": mes_planilha,
           "teste": mes != mes_planilha}
    resumo = resumir(tabela)
    gravar(RAIZ / "site" / "api" / "v1", {
        "linhas.json": {**cab, **tabela},
        "resumo.json": {**cab, **resumo, "nomes_gerencias": R.GERENCIAS, "meta_pendente": R.META_PENDENTE,
                        "alertas": alertas(validos, dados, metas, len(alvos) - len(validos)),
                        "notas": [{"titulo": t, "texto": x} for t, x in R.NOTAS]}})
    for p, v in resumo["metas"][0]["pilares"].items():
        print(f"  {p:<34}{v['realizado']:>6} de {v['meta']:>8} de meta  {v['atingimento']}%")
    for m in resumo["missoes"]:
        print(f"  {m['missao']:<34}{m['cumpridos']:>6} de {m['alvos']:>6}  {m['percentual']:>6}%")
    print(f"  {'Total':<34}{resumo['total']['cumpridos']:>6} de {resumo['total']['alvos']:>6}")


if __name__ == "__main__":
    try:
        main()
    except (ErroAutenticacao, ErroConfiguracao, ErroOData, ErroPlanilha) as erro:
        sys.exit(f"Falha na geração. Nada foi gravado.\n{erro}")
