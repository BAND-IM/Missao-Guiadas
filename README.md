# Missão Guiadas

Cruza o Planificador de Missões com o SAP Datasphere (somente leitura) e mostra se cada PDV cumpriu a missão no mês.

## Uso local

```
pip install -r backend/requirements.txt
python backend/gerar.py                                        # lê o Datasphere e grava site/api/v1/
python -m http.server 8028 --bind 127.0.0.1 --directory site   # tela em http://localhost:8028
python backend/tests/test_missao.py                            # testes
```

As credenciais ficam em `backend/.env` (modelo em `backend/.env.example`). Para usar um `.env` de outra pasta, defina `DATASPHERE_ENV_FILE` com o caminho dele.

## Trocar o mês

Coloque o novo Planificador em `entrada/`, com o mês no nome (ex.: `Planificador Missões 202702.xlsx`). Vale sempre o de maior mês. Antes de o mês começar, a leitura usa o mês atual e a tela avisa que são dados de teste.

Abas esperadas:

- **FAST START** e **PERFORMANCE**: Missão, Tarefa/Produto, Cód. Produto e Cód. Cliente. O código do produto pode ser um SKU, `Origem B2B` ou um texto com a palavra "Comodato".
- **META ROTA**: rota, segmentação, oportunidade e meta de cada pilar.

PDVs em rotas eventuais (EV) ficam fora da apuração.

## API

| Arquivo | Conteúdo |
|---|---|
| `api/v1/resumo.json` | Totais por missão e por gerência, regras e alertas. Em `metas`, alvos, meta e realizado por gerência, supervisão e rota |
| `api/v1/linhas.json` | Um registro por linha da planilha, com listas de apoio |

Em `linhas.json`, cada item de `linhas` é `[missão, produto, pdv, cumpriu]`. Os três primeiros são posições em `missoes`, `produtos` e `pdvs`. Geladeira traz mais dois valores: instalações e retiradas. Cada item de `pdvs` é `[código, posição em rotas]`, e cada item de `rotas` é `[rota, gerência, supervisão]`. Em `metas`, cada item é `[posição em rotas, segmentação, [oportunidade], [meta]]`, na ordem de `pilares`.

## Regras

Todos os modelos e filtros estão em `backend/missao/regras.py`. O texto exibido em "Como calculamos" fica no mesmo arquivo.

## GitHub

O workflow `.github/workflows/atualizar.yml` lê os dados e publica a tela. O acionamento é manual: **Actions > Atualizar e publicar > Run workflow**. Ele precisa dos Secrets `DATASPHERE_*` e do Pages com a origem na branch `gh-pages`.

**Repositório e página públicos expõem os códigos dos clientes**, inclusive a planilha em `entrada/`.
