"""planilha.py: lê e valida o Planificador."""
from __future__ import annotations

import io
import re
from pathlib import Path
from typing import NamedTuple

import openpyxl

from . import regras as R

CABECALHO = ["Missão", "Tarefa/Produto", "Cód. Produto", "Cód. Cliente"]
PILARES = ["FAST START", "PERFORMANCE"]          # abas com as missões
ABA_META = "META ROTA"
CABECALHO_META = [["", "", "OPORTUNIDADE", "META", "OPORTUNIDADE", "META"],
                  ["ROTA", "Segmentação Atual", "FAST START", "", "PERFORMANCE", ""]]


class ErroPlanilha(Exception):
    """A planilha não está no formato esperado."""


class Alvo(NamedTuple):
    missao: str
    produto: str
    codigo: str
    cliente: str
    pilar: str = PILARES[0]

    @property
    def tipo(self) -> str:
        if self.codigo.isdigit():
            return "sku"
        if self.codigo == R.COD_B2B:
            return "b2b"
        # O texto já mudou uma vez ("Comodato GDM" -> "Novo Comodato GDM, Liquido"): vale a palavra
        return "comodato" if R.COD_COMODATO in self.codigo.lower() else ""


class Meta(NamedTuple):
    """Uma rota da aba META ROTA. As listas seguem a ordem de PILARES."""
    segmentacao: str
    oportunidade: list[int]
    meta: list[float]


def codigo(valor: object) -> str:
    """3072, 3072.0, ' 3072 ' e '0003072' -> '3072'. Textos ficam como estão."""
    if isinstance(valor, float) and valor.is_integer():
        valor = int(valor)
    texto = " ".join(str(valor if valor is not None else "").split())
    return (texto.lstrip("0") or "0") if texto.isdigit() else texto


def mais_recente(pasta: Path) -> tuple[Path, str]:
    """(arquivo, AAAAMM) do Planificador com o maior mês no nome."""
    achados = [(m[1], a) for a in pasta.glob("*.xlsx") if not a.name.startswith("~$")
               and (m := re.search(r"(20\d{2}(?:0[1-9]|1[0-2]))", a.stem))]
    if not achados:
        raise ErroPlanilha(f"Nenhum Planificador com AAAAMM no nome em {pasta}.")
    mes, arquivo = max(achados)
    return arquivo, mes


def _texto(valor: object) -> str:
    return " ".join(str(valor if valor is not None else "").split())


def _alvos(linhas, pilar: str, erros: list[str]) -> list[Alvo]:
    cab = [_texto(c) for c in next(linhas, ())][:4]
    if cab != CABECALHO:
        raise ErroPlanilha(f"Cabeçalho inesperado na aba {pilar}: {cab}. O esperado é {CABECALHO}.")
    alvos = []
    for n, linha in enumerate(linhas, 2):
        v = (tuple(linha) + (None,) * 4)[:4]
        if not any(_texto(c) for c in v):
            continue
        a = Alvo(_texto(v[0]), _texto(v[1]), codigo(v[2]), codigo(v[3]), pilar)
        if not a.missao or not a.produto or not a.cliente.isdigit() or not a.tipo:
            erros.append(f"{pilar}, linha {n}: {v}")
        alvos.append(a)
    return alvos


def _metas(linhas, erros: list[str]) -> dict[str, Meta]:
    cab = [([_texto(c) for c in next(linhas, ())] + [""] * 6)[:6] for _ in CABECALHO_META]
    if cab != CABECALHO_META:
        raise ErroPlanilha(f"Cabeçalho inesperado na aba {ABA_META}: {cab}.")
    metas: dict[str, Meta] = {}
    for n, linha in enumerate(linhas, 3):
        v = (tuple(linha) + (None,) * 6)[:6]
        if not any(_texto(c) for c in v):
            continue
        rota = _texto(v[0]).upper()
        if not rota or rota in metas or not all(isinstance(x, (int, float)) and x >= 0 for x in v[2:]):
            erros.append(f"{ABA_META}, linha {n}: {v}" + (" (rota repetida)" if rota in metas else ""))
            continue
        metas[rota] = Meta(_texto(v[1]), [round(v[2]), round(v[4])], [round(v[3], 2), round(v[5], 2)])
    return metas


def ler(arquivo: Path) -> tuple[list[Alvo], dict[str, Meta]]:
    """(alvos das abas FAST START e PERFORMANCE, {rota: meta})."""
    # Lê da memória para não prender o arquivo no Windows
    livro = openpyxl.load_workbook(io.BytesIO(arquivo.read_bytes()), read_only=True, data_only=True)
    try:
        abas = {_texto(a.title).upper(): a for a in livro.worksheets}
        if faltam := [a for a in [*PILARES, ABA_META] if a not in abas]:
            raise ErroPlanilha(f"Faltam abas na planilha: {', '.join(faltam)}. Encontradas: {', '.join(abas)}.")
        erros: list[str] = []
        alvos = [a for p in PILARES for a in _alvos(abas[p].iter_rows(values_only=True), p, erros)]
        metas = _metas(abas[ABA_META].iter_rows(values_only=True), erros)
    finally:
        livro.close()
    if erros:
        raise ErroPlanilha(f"{len(erros)} linha(s) com valor inválido. Primeiras:\n  " + "\n  ".join(erros[:5]))
    if not alvos or not metas:
        raise ErroPlanilha("A planilha não tem missões ou não tem metas.")
    return alvos, metas
