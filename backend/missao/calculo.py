"""calculo.py: cruza a planilha com as leituras. Sem rede e sem arquivos."""
from __future__ import annotations

from . import regras as R
from .planilha import Alvo


def _indice(valores) -> dict:
    return {v: i for i, v in enumerate(dict.fromkeys(valores))}


def cruzar(alvos: list[Alvo], d: dict) -> dict:
    """Uma linha por alvo, na ordem da planilha. As listas são índices, para o arquivo ficar pequeno:

    linha = [missão, produto, pdv, cumpriu (0/1)] e, em geladeira, mais [instalações, retiradas]
    """
    missoes = _indice(a.missao for a in alvos)
    produtos = _indice((a.produto, a.codigo) for a in alvos)
    clientes = _indice(a.cliente for a in alvos)
    sem = ("", "", "")
    rotas = _indice(sorted(d["cadastro"].get(c, sem) for c in clientes))
    linhas = []
    for a in alvos:
        base = [missoes[a.missao], produtos[(a.produto, a.codigo)], clientes[a.cliente]]
        if a.tipo == "comodato":
            inst, ret = d["instalacoes"].get(a.cliente, 0), d["retiradas"].get(a.cliente, 0)
            linhas.append(base + [int(inst - ret > 0), inst, ret])
        elif a.tipo == "b2b":
            linhas.append(base + [int(a.cliente in d["b2b"])])
        else:
            linhas.append(base + [int((a.cliente, a.codigo) in d["vendas"])])
    return {"missoes": list(missoes), "produtos": [list(p) for p in produtos], "rotas": [list(r) for r in rotas],
            "pdvs": [[c, rotas[d["cadastro"].get(c, sem)]] for c in clientes], "linhas": linhas}


def _bloco(linhas: list[list]) -> dict:
    n, ok = len(linhas), sum(l[3] for l in linhas)
    b = {"alvos": n, "cumpridos": ok, "percentual": round(ok / n * 100, 2) if n else None}
    gel = [l for l in linhas if len(l) > 4]
    if gel:
        # Um PDV pode estar em mais de uma lista: soma cada PDV uma vez só
        por_pdv = {l[2]: (l[4], l[5]) for l in gel}
        inst, ret = (sum(v[i] for v in por_pdv.values()) for i in (0, 1))
        b |= {"instalacoes": inst, "retiradas": ret, "liquida": inst - ret}
    return b


def resumir(t: dict) -> dict:
    por_missao: dict = {i: [] for i in range(len(t["missoes"]))}
    por_gc: dict = {}
    for l in t["linhas"]:
        por_missao[l[0]].append(l)
        por_gc.setdefault(t["rotas"][t["pdvs"][l[2]][1]][1], []).append(l)

    def missoes(linhas):
        return [{"missao": m, **_bloco(s)} for i, m in enumerate(t["missoes"]) if (s := [l for l in linhas if l[0] == i])]
    return {"total": _bloco(t["linhas"]),
            "missoes": [{"missao": t["missoes"][i], **_bloco(ls)} for i, ls in por_missao.items()],
            "gerencias": [{"id": g, "nome": R.GERENCIAS.get(g, g or "Sem gerência"), **_bloco(ls), "missoes": missoes(ls)}
                          for g, ls in sorted(por_gc.items())]}


def alertas(alvos: list[Alvo], d: dict) -> list[str]:
    saida = []
    com_venda = {s for _, s in d["vendas"]}
    sem_venda = sorted({(a.codigo, a.produto) for a in alvos if a.tipo == "sku" and a.codigo not in com_venda})
    if sem_venda:
        saida.append("Produtos sem nenhuma venda no mês, em nenhum PDV: "
                     + ", ".join(f"{p} ({c})" for c, p in sem_venda) + ".")
    if faltam := {a.cliente for a in alvos} - set(d["cadastro"]):
        saida.append(f"{len(faltam)} PDVs da planilha não foram achados no cadastro e estão sem gerência e rota.")
    return saida
