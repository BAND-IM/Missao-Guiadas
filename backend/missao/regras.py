"""regras.py: único arquivo com modelos, colunas e filtros."""
from __future__ import annotations

# ---- Venda (cobertura)
VENDA = "AM_FAT_BND_MOV_VENDA"
V_CLIENTE = "CD_CLIENTE_Cliente"
V_PRODUTO = "CD_PRODUTO_Produto"
V_COBERTURA = "FX_COBERTURA"
# Só isto é venda. Sem o filtro, o modelo conta também Meta NEG (cliente com meta, sem compra), notas canceladas e
# pedidos online cancelados ou reprovados.
FILTRO_VENDA = ("((FONTE eq 'Basis' and (NF_STATUS_Nota_Fiscal eq 'Acertado' or NF_STATUS_Nota_Fiscal eq 'Em Aberto'))"
                " or (FONTE eq 'WF Online' and SITUACAO_Pedido eq 'Inc. e Exp.'))")
FILTRO_B2B = "ORIGEM_Pedido eq 'B2B'"

# ---- Comodato: mesmas regras da Missão Zero Grau (backend/missao/regras.py daquele projeto)
COMODATO = "AM_FAT_BND_COMODATO"
# O contrato entra em toda consulta: o modelo soma diferente conforme o detalhe pedido.
C_CONTRATO = "ID_FAT_BND_COMODATO"
C_CLIENTE = "CD_CLIENTE_Clien"
C_QTD = "QTD_ENTREGUE"
C_MES = {"instalacoes": "CALMONTH_Data_Incio_Con", "retiradas": "CALMONTH_Data_Fim_Contr"}
# Grafia exata do Datasphere (um dos textos vem cortado na origem)
C_STATUS = {"instalacoes": ["Concluído(Contrato)", "Falta Assinatura", "Concluído Aditivo(Contrato)",
                            "Falta Assinatura Aditivo(Con", "Falta Assinatura(Alt.Cont.)"],
            "retiradas": ["Concluído(Distrato)", "Falta Assinatura(Distrato)"]}
C_FILTRO = ("AGRUPADOR_EQPTO eq 'Total Ko' and CLASSE_MATERIAL_Produto eq 'Geladeira'"
            " and DS_SEGMENTACAO_ATUAL_Clien ne 'Eventual' and DIA_VIS_Clien ne '--'")

# ---- Cadastro
CLIENTES = "AM_BND_BASE_CLIENTE"
# O que aparece ao lado do código do cliente: nome fantasia, dia de visita ("Ter - Qui") e segmento ("Boteco")
PERFIL = ["NM_NOME_FANTASIA", "DIA_VIS", "DS_SEGMENTO"]

# ---- Planilha: textos da coluna "Cód. Produto" que não são SKU
COD_COMODATO = "comodato"          # basta conter a palavra
COD_B2B = "Origem B2B"

ROTA_EVENTUAL = "EV"                # rotas EV1, EVO, EVU...: sem meta, ficam fora da apuração

GERENCIAS = {"AN": "Anápolis", "AP": "Aparecida", "AT": "Atacados", "DI": "Dianópolis", "G1": "Goiânia 01",
             "G2": "Goiânia 02", "G3": "Goiânia 03", "GU": "Gurupi", "IT": "Itumbiara", "MO": "Morrinhos",
             "PA": "Palmas", "PO": "Porangatu", "RI": "Rialma", "RV": "Rio Verde", "SL": "São Luís", "UR": "Uruaçu"}

# Enquanto a área responsável não validar os 70%, "Como calculamos" avisa. Depois da validação, troque para False.
META_PENDENTE = True

# Textos do "Como calculamos". Ao mudar um filtro acima, atualize aqui.
NOTAS = [
    ("Alvo", "Cada linha da planilha: um PDV com um produto ou tarefa. O mesmo PDV pode ter vários alvos."),
    ("Venda", "O PDV comprou aquele produto no mês: notas acertadas ou em aberto e pedidos online do dia. "
              "Notas canceladas, pedidos cancelados ou reprovados e linhas de Meta NEG não contam."),
    ("Digitalização", "O PDV fez pelo menos uma compra com origem B2B no mês."),
    ("Geladeira", "Instalação líquida = instalações menos retiradas do mês. A missão é cumprida com líquida maior que "
                  "zero. Conta geladeiras Total Ko, sem rotas eventuais e sem clientes sem dia de visita. As listas "
                  "KO, Powerade e Retornáveis usam a mesma conta."),
    ("Meta", "Da rota para cima, é a da aba META ROTA do Planificador, somada por supervisão e gerência. A planilha não "
             "tem meta por PDV: no Excel exportado, a meta do PDV é o número de alvos dele."),
    ("Meta por missão", "A planilha não tem. Ao escolher uma missão, o percentual é cumpridos ÷ alvos."),
    ("Realizado", "Alvos cumpridos. Atingimento = realizado ÷ meta."),
    ("Rotas eventuais", "PDVs que hoje estão em rotas EV ficam fora da apuração."),
    ("Gerência, supervisão e rota", "São as atuais do cliente no cadastro, assim como o nome, o dia de visita e o segmento."),
]
