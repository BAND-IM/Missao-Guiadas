"""calculo.py: cruza a planilha com as leituras. Sem rede e sem arquivos."""
from __future__ import annotations

from . import regras as R
from .planilha import PILARES, Alvo, Meta


def _indice(valores) -> dict:
    return {v: i for i, v in enumerate(dict.fromkeys(valores))}


def sem_eventuais(alvos: list[Alvo], cadastro: dict) -> list[Alvo]:
    return [a for a in alvos if not cadastro.get(a.cliente, ("",))[0].startswith(R.ROTA_EVENTUAL)]


def cruzar(alvos: list[Alvo], d: dict, metas: dict[str, Meta]) -> dict:
    """Uma linha por alvo, na ordem da planilha. As listas são índices, para o arquivo ficar pequeno:

    linha = [missão, produto, pdv, cumpriu (0/1)] e, em geladeira, mais [instalações, retiradas]
    meta  = [rota, segmentação, [oportunidade por pilar], [meta por pilar]]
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
    # Se a mesma rota aparecer em duas supervisões, a meta fica na que tem mais PDVs, para não somar em dobro
    pdvs_na: dict = {}
    for c in clientes:
        local = d["cadastro"].get(c, sem)
        pdvs_na[local] = pdvs_na.get(local, 0) + 1
    dona: dict = {}
    for local in sorted(pdvs_na, key=pdvs_na.get):
        dona[local[0]] = local
    pilar_da = {a.missao: PILARES.index(a.pilar) for a in alvos}
    return {"pilares": PILARES, "missao_pilar": [pilar_da[m] for m in missoes],
            "metas": [[rotas[dona[r]], m.segmentacao, m.oportunidade, m.meta] for r, m in metas.items() if r in dona],
            "missoes": list(missoes), "produtos": [list(p) for p in produtos], "rotas": [list(r) for r in rotas],
            "pdvs": [[c, rotas[d["cadastro"].get(c, sem)], *d["perfil"].get(c, ("", "", ""))] for c in clientes], "linhas": linhas}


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


def por_nivel(t: dict) -> list[dict]:
    """Meta e realizado por pilar: total, gerência, supervisão e rota."""
    nos: dict = {}

    def somar(rota: int, pilar: int, campo: str, valor: float):
        r, gc, sv = t["rotas"][rota]
        for chave in ((), (gc,), (gc, sv), (gc, sv, r)):
            no = nos.setdefault(chave, [{"alvos": 0, "meta": 0.0, "realizado": 0} for _ in t["pilares"]])
            no[pilar][campo] += valor
    for l in t["linhas"]:
        rota, pilar = t["pdvs"][l[2]][1], t["missao_pilar"][l[0]]
        somar(rota, pilar, "alvos", 1)
        somar(rota, pilar, "realizado", l[3])
    for rota, _, _, meta in t["metas"]:
        for i, m in enumerate(meta):
            somar(rota, i, "meta", m)
    niveis = ["total", "gerencia", "supervisao", "rota"]
    return [{"nivel": niveis[len(c)], **dict(zip(niveis[1:], c)),
             "pilares": {p: {**v, "meta": round(v["meta"], 2),
                             "atingimento": round(v["realizado"] / v["meta"] * 100, 2) if v["meta"] else None}
                         for p, v in zip(t["pilares"], no)}} for c, no in sorted(nos.items())]


def resumir(t: dict) -> dict:
    por_missao: dict = {i: [] for i in range(len(t["missoes"]))}
    por_gc: dict = {}
    for l in t["linhas"]:
        por_missao[l[0]].append(l)
        por_gc.setdefault(t["rotas"][t["pdvs"][l[2]][1]][1], []).append(l)

    def missoes(linhas):
        return [{"missao": m, **_bloco(s)} for i, m in enumerate(t["missoes"]) if (s := [l for l in linhas if l[0] == i])]
    return {"total": _bloco(t["linhas"]), "metas": por_nivel(t),
            "missoes": [{"missao": t["missoes"][i], **_bloco(ls)} for i, ls in por_missao.items()],
            "gerencias": [{"id": g, "nome": R.GERENCIAS.get(g, g or "Sem gerência"), **_bloco(ls), "missoes": missoes(ls)}
                          for g, ls in sorted(por_gc.items())]}


def alertas(alvos: list[Alvo], d: dict, metas: dict[str, Meta], eventuais: int) -> list[str]:
    saida = []
    if eventuais:
        saida.append(f"{eventuais} alvos ficaram fora da apuração por estarem em rotas eventuais.")
    por_rota = {(d["cadastro"][a.cliente][0]) for a in alvos if a.cliente in d["cadastro"]}
    if sem_meta := sorted(por_rota - set(metas)):
        saida.append(f"Rotas sem meta na planilha: {', '.join(sem_meta)}.")
    if sem_pdv := sorted(set(metas) - por_rota):
        saida.append(f"Rotas com meta e sem PDV, fora do total da meta: {', '.join(sem_pdv)}.")
    com_venda = {s for _, s in d["vendas"]}
    sem_venda = sorted({(a.codigo, a.produto) for a in alvos if a.tipo == "sku" and a.codigo not in com_venda})
    if sem_venda:
        saida.append("Produtos sem nenhuma venda no mês, em nenhum PDV: "
                     + ", ".join(f"{p} ({c})" for c, p in sem_venda) + ".")
    if faltam := {a.cliente for a in alvos} - set(d["cadastro"]):
        saida.append(f"{len(faltam)} PDVs da planilha não foram achados no cadastro e estão sem gerência e rota.")
    return saida
