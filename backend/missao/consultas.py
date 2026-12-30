"""consultas.py: leituras do Datasphere (somente GET). Qualquer falha interrompe: nunca há resultado parcial."""
from __future__ import annotations

import re
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor

from odata import ErroOData, carregar_config, iterar_paginas

from . import regras as R
from .planilha import Alvo, codigo

SIMULTANEAS = 3
LOTES_VENDA = 8                 # consultas menores: o Datasphere às vezes responde 500 nas grandes
ESPERAS = (5, 20)               # segundos antes de recomeçar uma consulta que falhou no servidor


def igual(coluna: str, valor: str) -> str:
    return f"{coluna} eq '" + str(valor).replace("'", "''") + "'"


def um_de(coluna: str, valores: list[str]) -> str:
    return "(" + " or ".join(igual(coluna, v) for v in valores) + ")"


def codigo_gc(texto: object) -> str:
    """'Gc. An' -> 'AN'."""
    return re.sub(r"^GC\.", "", re.sub(r"\s+", "", str(texto or "")).upper()).strip("-")


def codigo_sv(texto: object) -> str:
    """'Sv. G3. 1' -> 'G3.1'."""
    m = re.match(r"^SV\.([A-Z0-9]+)\.(\d+)$", re.sub(r"\s+", "", str(texto or "")).upper())
    return f"{m[1]}.{m[2]}" if m else ""


def _linhas(objeto: str, select: list[str], filtro: str, parametros: str = "") -> list[dict]:
    fim = f"{objeto}({parametros})/Set" if parametros else objeto
    url = f"{carregar_config().url_analitica}/{objeto}/{fim}"
    for espera in (*ESPERAS, None):
        try:
            return [l for pagina in iterar_paginas(url, {"$select": ",".join(select), "$filter": filtro}) for l in pagina]
        except ErroOData as erro:
            # O cliente já repete a página que falhou; aqui a consulta recomeça da primeira
            if espera is None or erro.status not in (500, 502, 503, 504):
                raise
            print(f"  {objeto}: HTTP {erro.status}, recomeçando em {espera}s", flush=True)
            time.sleep(espera)


def _venda(mes: str, colunas: list[str], extra: str) -> list[dict]:
    linhas = _linhas(R.VENDA, colunas + [R.V_COBERTURA],
                     " and ".join([igual("ANOMES_REF", mes), R.FILTRO_VENDA, extra]),
                     f"P_DATA_INICIAL={mes[:4]}-{mes[4:]}-01")
    return [l for l in linhas if float(l[R.V_COBERTURA] or 0) > 0]


def vendas(mes: str, skus: list[str]) -> set[tuple[str, str]]:
    """{(cliente, sku)} com venda no mês."""
    return {(codigo(l[R.V_CLIENTE]), codigo(l[R.V_PRODUTO]))
            for l in _venda(mes, [R.V_CLIENTE, R.V_PRODUTO], um_de(R.V_PRODUTO, skus))}


def b2b(mes: str) -> set[str]:
    return {codigo(l[R.V_CLIENTE]) for l in _venda(mes, [R.V_CLIENTE], R.FILTRO_B2B)}


def comodato(mes: str, medida: str) -> dict[str, int]:
    """{cliente: geladeiras instaladas (ou retiradas) no mês}."""
    soma: dict[str, float] = defaultdict(float)
    for l in _linhas(R.COMODATO, [R.C_CONTRATO, R.C_CLIENTE, R.C_QTD],
                     f"{R.C_FILTRO} and {um_de('STATUS_COMODATO', R.C_STATUS[medida])} and {igual(R.C_MES[medida], mes)}"):
        soma[codigo(l[R.C_CLIENTE])] += float(l[R.C_QTD] or 0)
    return {c: round(q) for c, q in soma.items()}


def _texto(valor: object) -> str:
    """Sem espaços sobrando. O Datasphere usa '--' para vazio."""
    texto = " ".join(str(valor or "").split())
    return "" if texto == "--" else texto


def _cadastro(filtro: str) -> dict[str, tuple[str, ...]]:
    sel = ["CD_CLIENTE", "CD_ROTA", "DS_GERENCIA_COMERCIAL_ATUAL", "DS_SUPERVISOR_ATUAL", *R.PERFIL, "QUANTIDADE"]
    return {codigo(l["CD_CLIENTE"]): (str(l["CD_ROTA"] or "").strip().upper(), codigo_gc(l["DS_GERENCIA_COMERCIAL_ATUAL"]),
                                      codigo_sv(l["DS_SUPERVISOR_ATUAL"]), *(_texto(l[c]) for c in R.PERFIL))
            for l in _linhas(R.CLIENTES, sel, "FL_CORRENTE eq 'S' and " + filtro)}


def cadastro(clientes: set[str]) -> dict[str, tuple[str, ...]]:
    """{cliente: (rota, gerência, supervisão, nome fantasia, dia de visita, segmento)}. Lê os ativos de uma vez e busca os que faltarem pelo código."""
    achados = _cadastro("STATUS_CLIENTE eq 'Ativo'")
    faltam = sorted(clientes - set(achados))
    for i in range(0, len(faltam), 80):
        achados |= _cadastro(um_de("CD_CLIENTE", faltam[i:i + 80]))
    return {c: achados[c] for c in clientes if c in achados}


def coletar(alvos: list[Alvo], mes: str) -> dict:
    skus = sorted({a.codigo for a in alvos if a.tipo == "sku"})
    lotes = [l for i in range(LOTES_VENDA) if (l := skus[i::LOTES_VENDA])]
    # As vendas são as mais demoradas: começam primeiro
    tarefas = {f"vendas{i}": (vendas, mes, l) for i, l in enumerate(lotes)}
    tarefas |= {"cadastro": (cadastro, {a.cliente for a in alvos}), "b2b": (b2b, mes),
               "instalacoes": (comodato, mes, "instalacoes"), "retiradas": (comodato, mes, "retiradas")}
    with ThreadPoolExecutor(SIMULTANEAS) as ex:
        futuros = {n: ex.submit(t[0], *t[1:]) for n, t in tarefas.items()}
        r = {n: f.result() for n, f in futuros.items()}
    r["vendas"] = set().union(*(r.pop(f"vendas{i}") for i in range(len(lotes))))
    r["perfil"] = {c: v[3:] for c, v in r["cadastro"].items()}
    r["cadastro"] = {c: v[:3] for c, v in r["cadastro"].items()}
    return r
