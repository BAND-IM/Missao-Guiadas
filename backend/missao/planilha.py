"""planilha.py: lê e valida o Planificador."""
from __future__ import annotations

import io
import re
from pathlib import Path
from typing import NamedTuple

import openpyxl

from . import regras as R

CABECALHO = ["Missão", "Tarefa/Produto", "Cód. Produto", "Cód. Cliente"]


class ErroPlanilha(Exception):
    """A planilha não está no formato esperado."""


class Alvo(NamedTuple):
    missao: str
    produto: str
    codigo: str
    cliente: str

    @property
    def tipo(self) -> str:
        return {R.COD_COMODATO: "comodato", R.COD_B2B: "b2b"}.get(self.codigo, "sku")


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


def ler(arquivo: Path) -> list[Alvo]:
    # Lê da memória para não prender o arquivo no Windows
    livro = openpyxl.load_workbook(io.BytesIO(arquivo.read_bytes()), read_only=True, data_only=True)
    try:
        linhas = livro.worksheets[0].iter_rows(values_only=True)
        cab = [" ".join(str(c or "").split()) for c in next(linhas, ())][:4]
        if cab != CABECALHO:
            raise ErroPlanilha(f"Cabeçalho inesperado: {cab}. O esperado é {CABECALHO}.")
        alvos, erros = [], []
        for n, linha in enumerate(linhas, 2):
            v = (tuple(linha) + (None,) * 4)[:4]
            if all(c is None or not str(c).strip() for c in v):
                continue
            a = Alvo(" ".join(str(v[0] or "").split()), " ".join(str(v[1] or "").split()), codigo(v[2]), codigo(v[3]))
            if not a.missao or not a.produto or not a.cliente.isdigit() or (a.tipo == "sku" and not a.codigo.isdigit()):
                erros.append(f"linha {n}: {v}")
            alvos.append(a)
    finally:
        livro.close()
    if erros:
        raise ErroPlanilha(f"{len(erros)} linha(s) com valor inválido. Primeiras:\n  " + "\n  ".join(erros[:5]))
    if not alvos:
        raise ErroPlanilha("A planilha não tem linhas.")
    return alvos
