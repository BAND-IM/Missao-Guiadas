"""python tests/test_missao.py: regras de cálculo e leitura da planilha, sem rede."""
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import openpyxl

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from missao import consultas as Q, regras as R  # noqa: E402
from missao.calculo import alertas, cruzar, resumir  # noqa: E402
from missao.planilha import CABECALHO, Alvo, ErroPlanilha, codigo, ler, mais_recente  # noqa: E402

ALVOS = [Alvo("Coca", "Coca 2L", "3072", "1"), Alvo("Coca", "Coca 2L", "3072", "2"), Alvo("Coca", "Zero", "1510", "1"),
         Alvo("Digital", "B2B", R.COD_B2B, "2"), Alvo("Gel", "KO", R.COD_COMODATO, "1"),
         Alvo("Gel", "KO", R.COD_COMODATO, "2"), Alvo("Gel", "Ret", R.COD_COMODATO, "1"),
         Alvo("Gel", "KO", R.COD_COMODATO, "3")]
DADOS = {"vendas": {("1", "3072")}, "b2b": {"2"}, "instalacoes": {"1": 2, "2": 1}, "retiradas": {"1": 1, "2": 1, "3": 1},
         "cadastro": {"1": ("111", "AN", "AN.1"), "2": ("210", "AP", "AP.2")}}


class Calculo(unittest.TestCase):
    def test_cumprimento(self):
        self.assertEqual([l[3:] for l in cruzar(ALVOS, DADOS)["linhas"]],
                         [[1], [0], [0], [1], [1, 2, 1], [0, 1, 1], [1, 2, 1], [0, 0, 1]])

    def test_resumo_nao_repete_geladeira_do_pdv(self):
        r = resumir(cruzar(ALVOS, DADOS))
        gel = r["missoes"][2]
        self.assertEqual((gel["alvos"], gel["cumpridos"], gel["instalacoes"], gel["retiradas"], gel["liquida"]), (4, 2, 3, 3, 0))
        self.assertEqual(sum(g["alvos"] for g in r["gerencias"]), len(ALVOS))
        self.assertEqual(sum(g["cumpridos"] for g in r["gerencias"]), r["total"]["cumpridos"])

    def test_alertas(self):
        a = alertas(ALVOS, DADOS)
        self.assertIn("Zero (1510)", a[0])
        self.assertIn("1 PDVs", a[1])


class Planilha(unittest.TestCase):
    def _ler(self, linhas, cab=CABECALHO):
        with tempfile.TemporaryDirectory() as p:
            wb = openpyxl.Workbook()
            for l in [cab, *linhas]:
                wb.active.append(l)
            wb.save(Path(p) / "Planificador 202701.xlsx")
            wb.close()
            arq, mes = mais_recente(Path(p))
            self.assertEqual(mes, "202701")
            return ler(arq)

    def test_leitura(self):
        a = self._ler([["M", "P", 3072, 1000001], [None] * 4, ["M", "G", "Comodato GDM", "0001000002"]])
        self.assertEqual([(x.codigo, x.cliente, x.tipo) for x in a], [("3072", "1000001", "sku"), ("Comodato GDM", "1000002", "comodato")])

    def test_recusa(self):
        for linhas, cab in ([[["M", "P", "outro texto", 1]], CABECALHO], [[["M", "P", 1, None]], CABECALHO],
                            [[["M", "P", 1, 1]], ["A", "B", "C", "D"]], [[], CABECALHO]):
            with self.assertRaises(ErroPlanilha):
                self._ler(linhas, cab)

    def test_codigo(self):
        self.assertEqual([codigo(v) for v in (3072, 3072.0, " 003072 ", "Origem  B2B", None)], ["3072"] * 3 + ["Origem B2B", ""])


class Consultas(unittest.TestCase):
    def test_venda_filtra_meta_e_cobertura_zero(self):
        linhas = [{R.V_CLIENTE: "0000001", R.V_PRODUTO: "3072", R.V_COBERTURA: 1},
                  {R.V_CLIENTE: "0000002", R.V_PRODUTO: "3072", R.V_COBERTURA: 0}]
        with mock.patch.object(Q, "_linhas", return_value=linhas) as m:
            self.assertEqual(Q.vendas("202701", ["3072"]), {("1", "3072")})
        _, _, filtro, parametro = m.call_args.args
        self.assertEqual(parametro, "P_DATA_INICIAL=2027-01-01")
        self.assertIn("ANOMES_REF eq '202701'", filtro)
        self.assertIn(R.FILTRO_VENDA, filtro)

    def test_falha_interrompe(self):
        with mock.patch.object(Q, "_linhas", side_effect=RuntimeError("caiu")), self.assertRaises(RuntimeError):
            Q.coletar(ALVOS, "202701")

    def test_codigos(self):
        self.assertEqual((Q.codigo_gc("Gc. An"), Q.codigo_gc("--"), Q.codigo_sv("Sv. G3. 1"), Q.codigo_sv("Balcão")), ("AN", "", "G3.1", ""))


if __name__ == "__main__":
    unittest.main()
