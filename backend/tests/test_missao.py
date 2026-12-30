"""python tests/test_missao.py: regras de cálculo e leitura da planilha, sem rede."""
import hashlib
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import openpyxl

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from missao import consultas as Q, regras as R  # noqa: E402
from missao.calculo import alertas, cruzar, resumir, sem_eventuais  # noqa: E402
from missao.planilha import CABECALHO, CABECALHO_META, Alvo, ErroPlanilha, Meta, codigo, ler, mais_recente  # noqa: E402

GEL = "Novo Comodato GDM, Liquido"
METAS = {"111": Meta("Mista", [3, 3], [2.1, 2.1]), "210": Meta("Mista", [2, 1], [1.4, .7]), "999": Meta("Mista", [9, 9], [9, 9])}
ALVOS = [Alvo("Coca", "Coca 2L", "3072", "1"), Alvo("Coca", "Coca 2L", "3072", "2"), Alvo("Coca", "Zero", "1510", "1"),
         Alvo("Digital", "B2B", R.COD_B2B, "2"), Alvo("Gel", "KO", GEL, "1", "PERFORMANCE"),
         Alvo("Gel", "KO", GEL, "2", "PERFORMANCE"), Alvo("Gel", "Ret", GEL, "1", "PERFORMANCE"),
         Alvo("Gel", "KO", GEL, "3", "PERFORMANCE")]
DADOS = {"vendas": {("1", "3072")}, "b2b": {"2"}, "instalacoes": {"1": 2, "2": 1}, "retiradas": {"1": 1, "2": 1, "3": 1},
         "cadastro": {"1": ("111", "AN", "AN.1"), "2": ("210", "AP", "AP.2")}, "perfil": {"1": ("Bar 1", "Ter - Qui", "Boteco")}}


class Calculo(unittest.TestCase):
    def test_cumprimento(self):
        self.assertEqual([l[3:] for l in cruzar(ALVOS, DADOS, METAS)["linhas"]],
                         [[1], [0], [0], [1], [1, 2, 1], [0, 1, 1], [1, 2, 1], [0, 0, 1]])

    def test_perfil_do_cliente(self):
        self.assertEqual([[p[0], *p[2:]] for p in cruzar(ALVOS, DADOS, METAS)["pdvs"]], [["1", "Bar 1", "Ter - Qui", "Boteco"], ["2", "", "", ""], ["3", "", "", ""]])

    def test_resumo_nao_repete_geladeira_do_pdv(self):
        r = resumir(cruzar(ALVOS, DADOS, METAS))
        gel = r["missoes"][2]
        self.assertEqual((gel["alvos"], gel["cumpridos"], gel["instalacoes"], gel["retiradas"], gel["liquida"]), (4, 2, 3, 3, 0))
        self.assertEqual(sum(g["alvos"] for g in r["gerencias"]), len(ALVOS))
        self.assertEqual(sum(g["cumpridos"] for g in r["gerencias"]), r["total"]["cumpridos"])

    def test_metas_por_nivel(self):
        m = resumir(cruzar(ALVOS, DADOS, METAS))["metas"]
        no = {(x["nivel"], x.get("gerencia"), x.get("rota")): x["pilares"] for x in m}
        self.assertEqual(no["rota", "AN", "111"]["FAST START"], {"alvos": 2, "meta": 2.1, "realizado": 1, "atingimento": 47.62})
        self.assertEqual(no["gerencia", "AP", None]["PERFORMANCE"], {"alvos": 1, "meta": .7, "realizado": 0, "atingimento": 0})
        self.assertEqual(no["total", None, None]["FAST START"]["meta"], 3.5)     # a rota 999, sem PDV, não entra
        self.assertEqual(no["gerencia", "", None]["PERFORMANCE"]["atingimento"], None)

    def test_meta_nao_dobra_com_rota_em_duas_supervisoes(self):
        d = {**DADOS, "cadastro": {"1": ("111", "AN", "AN.1"), "2": ("111", "AN", "AN.2"), "3": ("111", "AN", "AN.2")}}
        self.assertEqual(resumir(cruzar(ALVOS, d, METAS))["metas"][0]["pilares"]["FAST START"]["meta"], 2.1)

    def test_eventuais_ficam_fora(self):
        self.assertEqual({a.cliente for a in sem_eventuais(ALVOS, {**DADOS["cadastro"], "2": ("EVO", "PO", "")})}, {"1", "3"})

    def test_alertas(self):
        a = " ".join(alertas(ALVOS, DADOS, {"111": METAS["111"], "999": METAS["999"]}, 4))
        for t in ("4 alvos", "sem meta na planilha: 210", "sem PDV, fora do total da meta: 999", "Zero (1510)", "1 PDVs"):
            self.assertIn(t, a)


class Planilha(unittest.TestCase):
    BOA = ["M", "P", 3072, 1000001]
    META = [111, "Mista", 50, 35, 100, 24.499999]

    def _ler(self, fast=(BOA,), perf=(["M", "G", GEL, "0001000002"],), meta=(META,), cab=CABECALHO, abas=("FAST START", "Performance ", "META ROTA")):
        with tempfile.TemporaryDirectory() as p:
            wb = openpyxl.Workbook()
            wb.remove(wb.active)
            for nome, linhas in zip(abas, ([cab, *fast], [CABECALHO, *perf], [*CABECALHO_META, *meta])):
                ws = wb.create_sheet(nome)
                for l in linhas:
                    ws.append([c if c != "" else None for c in l])
            wb.save(Path(p) / "Planificador 202701.xlsx")
            wb.close()
            arq, mes = mais_recente(Path(p))
            self.assertEqual(mes, "202701")
            return ler(arq)

    def test_leitura(self):
        a, m = self._ler(fast=(self.BOA, [None] * 4))
        self.assertEqual([(x.codigo, x.cliente, x.tipo, x.pilar) for x in a],
                         [("3072", "1000001", "sku", "FAST START"), (GEL, "1000002", "comodato", "PERFORMANCE")])
        self.assertEqual(m, {"111": Meta("Mista", [50, 100], [35, 24.5])})

    def test_recusa(self):
        for caso in ({"fast": (["M", "P", "outro texto", 1],)}, {"fast": (["M", "P", 1, None],)}, {"cab": ["A", "B", "C", "D"]},
                     {"meta": (self.META, self.META)}, {"meta": ([111, "Mista", 50, None, 100, 70],)}, {"meta": ()},
                     {"abas": ("FAST START", "PERFORMANCE", "Outra")}):
            with self.subTest(caso), self.assertRaises(ErroPlanilha):
                self._ler(**caso)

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

    def test_recomeca_consulta_apos_erro_do_servidor(self):
        def paginas(falhas, status):
            restantes = [falhas]

            def gerar(*_):
                yield [{"n": 1}]
                if restantes[0]:
                    restantes[0] -= 1
                    raise Q.ErroOData("erro", status)
                yield [{"n": 2}]
            return gerar
        with mock.patch.object(Q, "carregar_config"), mock.patch.object(Q.time, "sleep"), mock.patch("builtins.print"):
            with mock.patch.object(Q, "iterar_paginas", paginas(2, 500)):
                self.assertEqual(Q._linhas("O", ["n"], "f"), [{"n": 1}, {"n": 2}])      # sem linhas repetidas
            for falhas, status in ((3, 500), (1, 400)):
                with mock.patch.object(Q, "iterar_paginas", paginas(falhas, status)), self.assertRaises(Q.ErroOData):
                    Q._linhas("O", ["n"], "f")

    def test_coletar_separa_perfil_e_local(self):
        linha = {"CD_CLIENTE": "0001", "CD_ROTA": "111", "DS_GERENCIA_COMERCIAL_ATUAL": "Gc. An", "DS_SUPERVISOR_ATUAL": "Sv. An. 1",
                 **dict(zip(R.PERFIL, (" Bar  do Zé ", "--", "Boteco")))}
        with mock.patch.object(Q, "_linhas", side_effect=lambda objeto, *_: [linha] if objeto == R.CLIENTES else []):
            d = Q.coletar(ALVOS[:1], "202701")
        self.assertEqual((d["cadastro"], d["perfil"]), ({"1": ("111", "AN", "AN.1")}, {"1": ("Bar do Zé", "", "Boteco")}))

    def test_falha_interrompe(self):
        with mock.patch.object(Q, "_linhas", side_effect=RuntimeError("caiu")), self.assertRaises(RuntimeError):
            Q.coletar(ALVOS, "202701")

    def test_codigos(self):
        self.assertEqual((Q.codigo_gc("Gc. An"), Q.codigo_gc("--"), Q.codigo_sv("Sv. G3. 1"), Q.codigo_sv("Balcão")), ("AN", "", "G3.1", ""))


class Tela(unittest.TestCase):
    def test_versao_dos_arquivos(self):
        """O navegador guarda CSS e JS por minutos. O ?v= muda junto com o arquivo e evita página nova com estilo antigo."""
        site = Path(__file__).resolve().parents[2] / "site"
        pagina = (site / "index.html").read_text(encoding="utf-8")
        for nome in ("estilo.css", "planilha.js", "tela.js"):
            versao = hashlib.sha256((site / nome).read_bytes().replace(b"\r\n", b"\n")).hexdigest()[:8]
            self.assertIn(f'"{nome}?v={versao}"', pagina, f"Em site/index.html, use {nome}?v={versao}")


if __name__ == "__main__":
    unittest.main()
