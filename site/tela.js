"use strict";
const $ = (id) => document.getElementById(id);
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const num = (n) => n.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
// Trunca em vez de arredondar: 99,96% não pode aparecer como 100%. O 1e-9 corrige sobras do ponto flutuante.
const pct = (ok, n) => n ? (Math.floor(ok / n * 1000 + 1e-9) / 10).toLocaleString("pt-BR", { minimumFractionDigits: 1 }) + "%" : "–";
const faltam = (ok, n) => Math.max(0, Math.ceil(Math.round((n - ok) * 100) / 100));
const mesPorExtenso = (m) => `${MESES[+m.slice(4) - 1]} de ${m.slice(0, 4)}`;
const ordenar = (a, b) => a.localeCompare(b, "pt-BR", { numeric: true });
const maiusculas = (t) => t.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());
const celular = matchMedia("(max-width: 760px)");

/** Cria um elemento. Todo texto entra como texto, nunca como HTML. */
function el(tag, props = {}, ...filhos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k in e ? e[k] = v : e.setAttribute(k, v);
  e.append(...filhos.filter((f) => f !== null));
  return e;
}

/* ---------------------------------------------------------------- dados */
let D, R, alvos, porPdv, nos;
const nomeGc = (g) => g ? R.nomes_gerencias[g] || g : "Sem gerência";
const nomeSv = (s) => s ? `Supervisão ${s}` : "Sem supervisão";
const nomeRota = (r) => r ? `Rota ${r}` : "Sem rota";
const nomeMissao = (m) => m.split(" - ").slice(1).join(" - ") || m;
const nomeCliente = (a) => a.fantasia ? `${a.pdv} - ${a.fantasia}` : `Cliente ${a.pdv}`;
const diasDe = (a) => a.dia ? a.dia.split(/\s*-\s*/) : [];
const visita = (a) => diasDe(a).map((d) => d === "Sab" ? "Sáb" : d).join(", ") || "Sem dia de visita";
const simples = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const pilarDa = (i) => maiusculas(D.pilares[D.missao_pilar[i]]);

function preparar() {
  alvos = D.linhas.map(([m, p, c, ok, inst = null, ret = null]) => {
    const [pdv, r, fantasia = "", dia = "", segmento = ""] = D.pdvs[c], [rota, gc, sv] = D.rotas[r], [produto, codigo] = D.produtos[p];
    return { m, missao: D.missoes[m], produto, codigo, pdv, fantasia, dia, segmento, rota, gc, sv, ok, inst, ret };
  });
  porPdv = new Map();
  for (const a of alvos) porPdv.has(a.pdv) ? porPdv.get(a.pdv).push(a) : porPdv.set(a.pdv, [a]);
  montarArvore();
}

/** Total > gerência > supervisão > rota > PDV. `v` tem alvos, meta e realizado por pilar; `m`, [alvos, cumpridos] por missão. */
function montarArvore() {
  nos = new Map();
  const no = (chave, dados) => {
    if (!nos.has(chave)) {
      nos.set(chave, { chave, ...dados, filhos: [], v: D.pilares.map(() => ({ alvos: 0, meta: 0, real: 0 })), m: D.missoes.map(() => [0, 0]) });
      if (dados.pai !== undefined) nos.get(dados.pai).filhos.push(chave);
    }
    return nos.get(chave);
  };
  const caminho = (gc, sv, rota) => [no("total", { nivel: "total", nome: "Total" }),
    no(gc, { nivel: "gc", nome: nomeGc(gc), pai: "total", gc }),
    no(`${gc}|${sv}`, { nivel: "sv", nome: nomeSv(sv), pai: gc, gc, sv }),
    no(`${gc}|${sv}|${rota}`, { nivel: "rota", nome: nomeRota(rota), pai: `${gc}|${sv}`, gc, sv, rota })];
  for (const a of alvos) {
    const rota = `${a.gc}|${a.sv}|${a.rota}`, p = D.missao_pilar[a.m];
    const lista = [...caminho(a.gc, a.sv, a.rota), no(`${rota}|${a.pdv}`, { nivel: "pdv", nome: a.fantasia, pai: rota, gc: a.gc, sv: a.sv, rota: a.rota, pdv: a.pdv })];
    for (const n of lista) { n.v[p].alvos++; n.v[p].real += a.ok; n.m[a.m][0]++; n.m[a.m][1] += a.ok; }
    lista[4].v[p].meta++;
  }
  for (const [r, , , meta] of D.metas) {
    const [rota, gc, sv] = D.rotas[r];
    for (const n of caminho(gc, sv, rota)) meta.forEach((m, i) => { n.v[i].meta += m; });
  }
  for (const n of nos.values()) { n.filhos.sort(ordenar); for (const v of n.v) v.meta = Math.round(v.meta * 100) / 100; }
}

/* ---------------------------------------------------------------- endereço: #gc=G1&sv=G1.1&rota=111&missao=...&pdv=... */
const GUARDADO = "missao-guiadas-local";
let aba = "equipe", aqui, missao = -1, localAtual = null, abriuAqui = false;     // aqui: nó escolhido; missao: posição em D.missoes ou -1
let lugarDaAba, missaoDaAba = -1;
const abertas = new Set();

function endereco(no, { m = missao, pdv = null } = {}) {
  const p = new URLSearchParams();
  for (const k of ["gc", "sv", "rota"]) if (no[k] !== undefined) p.set(k, no[k]);
  if (m >= 0) p.set("missao", D.missoes[m]);
  if (pdv) p.set("pdv", pdv);
  return "#" + (p.toString() || "inicio");
}
const ir = (no, opcoes) => { location.hash = endereco(no, opcoes); };

function lerEndereco() {
  const p = new URLSearchParams(location.hash.slice(1));
  const partes = [];
  for (const k of ["gc", "sv", "rota"]) { if (!p.has(k)) break; partes.push(p.get(k)); }
  // Se a rota mudou de supervisão ou saiu da base, sobe até o nível que ainda existe
  while (partes.length && !nos.has(partes.join("|"))) partes.pop();
  aqui = nos.get(partes.length ? partes.join("|") : "total");
  missao = D.missoes.indexOf(p.get("missao"));
  const local = endereco(aqui);
  if (local !== localAtual) {
    const primeira = localAtual === null, chave = aqui.chave;
    if (chave !== lugarDaAba) { lugarDaAba = chave; aba = aqui.nivel === "rota" ? "clientes" : "equipe"; }
    if (missao !== missaoDaAba) { missaoDaAba = missao; if (missao >= 0) aba = "clientes"; }
    localAtual = local;
    try { localStorage.setItem(GUARDADO, endereco(aqui, { m: -1 })); } catch { /* navegação privada */ }
    limite = 0; $("busca").value = busca = "";
    desenhar();
    if (!primeira && celular.matches) { scrollTo(0, 0); $(aqui.pai ? "lugar" : "titulo").focus({ preventScroll: true }); }
  }
  const pdv = p.get("pdv");
  if (pdv && porPdv.has(pdv)) abrirPdv(pdv);
  else if ($("detalhe").open) $("detalhe").close();
}

/* ---------------------------------------------------------------- tela */
const barra = (ok, n, classe = "") => { const i = el("i"); i.style.width = (n ? Math.min(100, ok / n * 100) : 0) + "%"; return el("span", { className: `barra ${classe}`, "aria-hidden": "true" }, i); };

/** O que mostrar de um nó: os dois pilares contra a meta ou, com missão escolhida, cumpridos contra alvos. */
function medidas(n) {
  if (missao >= 0) return [{ titulo: nomeMissao(D.missoes[missao]), real: n.m[missao][1], base: n.m[missao][0] }];
  return n.v.map((v, i) => ({ titulo: maiusculas(D.pilares[i]), real: v.real, base: v.meta }));
}

function desenhar() {
  const pai = nos.get(aqui.pai), cel = celular.matches;
  $("onde").hidden = !pai;
  $("lugar").textContent = pai ? aqui.nome : "";
  $("local").textContent = !cel ? mesPorExtenso(D.mes).replace(/^./, (c) => c.toUpperCase())
    : aqui.nivel === "total" ? "Todas as gerências" : aqui.nivel === "gc" ? "Gerência" : aqui.nivel === "sv" ? nomeGc(aqui.gc) : `${nomeSv(aqui.sv)}, ${nomeGc(aqui.gc)}`;
  if (pai) { $("voltar").href = endereco(pai); $("voltar").setAttribute("aria-label", `Voltar para ${pai.nivel === "total" ? "todas as gerências" : pai.nome}`); }
  $("sem-missao").hidden = missao < 0;
  if (missao >= 0) $("sem-missao").textContent = `${nomeMissao(D.missoes[missao])}: limpar filtro`;
  $("filtros").classList.toggle("na-rota", aqui.nivel === "rota");
  desenharAbas(); desenharFiltros(); desenharCartoes(cel); desenharEquipe(cel); desenharMissoes(cel); desenharClientes();
}

/** No celular, uma parte de cada vez. No computador, o CSS mostra todas. */
function desenharAbas() {
  $("conteudo").dataset.aba = aba;
  for (const b of $("abas").children) {
    b.setAttribute("aria-pressed", String(b.dataset.aba === aba));
    if (b.dataset.aba === "equipe") { b.hidden = aqui.nivel === "rota"; b.textContent = { total: "Gerências", gc: "Supervisões", sv: "Rotas", rota: "" }[aqui.nivel]; }
  }
}

function opcoes(id, primeira, itens, valor) {
  $(id).replaceChildren(el("option", { value: "", textContent: primeira }), ...itens.map(([v, t]) => el("option", { value: v, textContent: t })));
  $(id).value = valor;
}
function desenharFiltros() {
  const { gc, sv, rota } = aqui;
  const lista = (nivel) => [...nos.values()].filter((n) => n.nivel === nivel && (gc === undefined || n.gc === gc) && (nivel !== "rota" || sv === undefined || n.sv === sv))
    .sort((a, b) => ordenar(a.nome, b.nome)).map((n) => [`n${n.chave}`, n[nivel] || n.nome]);        // o campo já diz se é supervisão ou rota
  opcoes("f-gc", "Todas", nos.get("total").filhos.map((c) => [`n${c}`, nos.get(c).nome]), gc === undefined ? "" : `n${gc}`);
  opcoes("f-sv", "Todas", lista("sv"), sv === undefined ? "" : `n${gc}|${sv}`);
  opcoes("f-rota", "Todas", lista("rota"), rota === undefined ? "" : `n${gc}|${sv}|${rota}`);
  opcoes("f-missao", "Todas", D.missoes.map((m, i) => [String(i), nomeMissao(m)]), missao < 0 ? "" : String(missao));
}

function desenharCartoes(cel) {
  $("cartoes").replaceChildren(...medidas(aqui).map(({ titulo, real, base }) => {
    const comMeta = missao < 0, valor = el("span", { className: `valor ${base && real >= base ? "sim" : ""}`, textContent: pct(real, base) });
    const bateu = base > 0 && real >= base;
    const frase = !base ? "Sem meta" : bateu ? (comMeta ? "Meta batida!" : "Tudo cumprido!") : null;
    const recado = el("p", { className: `recado ${bateu ? "sim" : ""}` }, ...(frase ? [frase] : ["Faltam ", el("strong", { textContent: num(faltam(real, base)) }), comMeta && !cel ? " para a meta" : ""]));
    if (cel) return el("section", { className: "cartao" }, el("h2", { textContent: titulo }), valor, barra(real, base),
      el("p", { className: "apoio" }, el("strong", { textContent: num(real) }), base ? ` de ${num(base)}` : ""), recado);
    return el("section", { className: "cartao" },
      el("div", { className: "cartao-linha" }, el("h2", { textContent: titulo }), el("span", { className: "apoio", textContent: comMeta ? "" : pilarDa(missao) })),
      el("div", { className: "cartao-linha" }, valor, el("span", { className: "apoio" }, el("strong", { textContent: num(real) }), base ? ` de ${num(base)}${comMeta ? " da meta" : ""}` : " sem meta")),
      barra(real, base), recado);
  }));
}

function desenharEquipe(cel) {
  const rota = aqui.nivel === "rota";
  $("secao-equipe").hidden = rota;
  $("colunas").classList.toggle("uma", rota);
  if (rota) return;
  $("titulo-equipe").textContent = { total: "Gerências", gc: cel ? "Supervisões" : "Supervisões e rotas", sv: "Rotas" }[aqui.nivel];
  $("apoio-equipe").textContent = missao < 0 ? "realizado de meta" : "cumpridos de total";
  const deBase = (x) => `${num(x.real)} de ${x.base ? num(x.base) : "–"}`;
  if (cel) {
    $("equipe").replaceChildren(el("ul", { className: "itens" }, ...aqui.filhos.map((k) => nos.get(k)).map((n) => el("li", {}, el("a", { href: endereco(n) },
      el("span", { className: "linha nome" }, n.nome, el("span", { className: "nao", "aria-hidden": "true", textContent: "›" })),
      el("span", { className: "par" }, ...medidas(n).map((x) => el("span", {}, el("span", { className: "linha" }, el("small", { textContent: x.titulo }), el("strong", { className: x.base && x.real >= x.base ? "sim" : "", textContent: pct(x.real, x.base) })),
        barra(x.real, x.base, "fina"), el("small", { textContent: deBase(x) })))))))));
    return;
  }
  const foco = document.activeElement?.dataset?.no, linhas = [];
  const incluir = (k, recuo) => {
    const n = nos.get(k), aberta = abertas.has(k);
    let nome;
    if (n.nivel === "rota") nome = el("a", { href: endereco(n), textContent: n.nome });
    else {
      nome = el("button", { type: "button", textContent: n.nome, "aria-expanded": String(aberta) });
      nome.dataset.no = k;
      nome.onclick = () => { aberta ? abertas.delete(k) : abertas.add(k); desenharEquipe(false); };
    }
    linhas.push(el("tr", { className: `nivel-${n.nivel} recuo-${recuo}` }, el("th", { scope: "row" }, nome),
      ...medidas(n).flatMap((x) => [el("td", { textContent: deBase(x) }), el("td", { className: `forte ${x.base && x.real >= x.base ? "sim" : ""}`, textContent: pct(x.real, x.base) })])));
    if (aberta && n.nivel !== "rota") n.filhos.forEach((f) => incluir(f, recuo + 1));
  };
  aqui.filhos.forEach((k) => incluir(k, 0));
  $("equipe").replaceChildren(el("div", { className: "rolagem" }, el("table", {}, el("thead", {}, el("tr", {}, el("th", { scope: "col", textContent: "Equipe" }),
    ...medidas(aqui).flatMap((x) => [el("th", { scope: "col", className: "num", textContent: x.titulo }), el("th", { scope: "col", className: "num", textContent: missao < 0 ? "Atingimento" : "%" })]))), el("tbody", {}, ...linhas))));
  if (foco !== undefined) [...document.querySelectorAll("#equipe [data-no]")].find((b) => b.dataset.no === foco)?.focus();
}

function desenharMissoes(cel) {
  const foco = document.activeElement?.dataset?.missao;
  const botao = (i, ...filhos) => { const b = el("button", { type: "button", "aria-pressed": String(i === missao), onclick: () => ir(aqui, { m: i === missao ? -1 : i }) }, ...filhos); b.dataset.missao = i; return b; };
  const lista = aqui.m.map(([n, ok], i) => ({ i, n, ok, nome: nomeMissao(D.missoes[i]) })).filter((x) => x.n);
  if (cel) $("missoes").replaceChildren(el("ul", { className: "itens" }, ...lista.map((x) => el("li", {}, botao(x.i,
    el("span", { className: "linha" }, el("span", { className: "nome" }, x.nome, " ", el("small", { textContent: pilarDa(x.i) })), el("span", {}, el("strong", { textContent: num(x.ok) }), ` de ${num(x.n)}`)), barra(x.ok, x.n, "fina"))))));
  else $("missoes").replaceChildren(el("table", {}, el("thead", {}, el("tr", {}, el("th", { scope: "col", textContent: "Missão" }), ...["Alvos", "Cumpridos", "%"].map((t) => el("th", { scope: "col", className: "num", textContent: t })))),
    el("tbody", {}, ...lista.map((x) => el("tr", { className: x.i === missao ? "ativa" : "" }, el("th", { scope: "row" }, botao(x.i, x.nome)), el("td", { textContent: num(x.n) }), el("td", { textContent: num(x.ok) }), el("td", { className: "forte", textContent: pct(x.ok, x.n) }))))));
  if (foco !== undefined) document.querySelector(`#missoes [data-missao="${foco}"]`)?.focus({ preventScroll: true });
}

/* ---------------------------------------------------------------- clientes */
let busca = "", dia = "", produto = "", situacaoCliente = "oportunidade", limite = 0, listados = [];
function desenharClientes() {
  const noDia = (a) => !dia || busca || (dia === "sem" ? !a.dia : diasDe(a).includes(dia));
  const base = alvos.filter((a) => noDia(a) && (aqui.gc === undefined || a.gc === aqui.gc) && (aqui.sv === undefined || a.sv === aqui.sv) && (aqui.rota === undefined || a.rota === aqui.rota) && (missao < 0 || a.m === missao));
  const produtos = [...new Set(base.map((a) => a.produto))].sort(ordenar);
  if (!produtos.includes(produto)) produto = "";
  opcoes("f-produto", "Todos", produtos.map((p) => [p, p]), produto);
  const grupos = new Map();
  for (const a of base) if ((!produto || a.produto === produto) && (!busca || a.pdv.includes(busca) || simples(a.fantasia).includes(busca))) grupos.has(a.pdv) ? grupos.get(a.pdv).push(a) : grupos.set(a.pdv, [a]);
  const todos = [...grupos].map(([pdv, lista]) => ({ pdv, lista, faltam: lista.filter((a) => !a.ok) }));
  // Quem busca um código ou nome quer achar o cliente, mesmo com tudo cumprido
  listados = todos.filter((c) => busca || !situacaoCliente || (situacaoCliente === "oportunidade") === c.faltam.length > 0).sort((a, b) => b.faltam.length - a.faltam.length || ordenar(a.pdv, b.pdv));
  $("titulo-clientes").textContent = busca || !situacaoCliente ? "Clientes" : situacaoCliente === "oportunidade" ? "Clientes com oportunidades" : "Clientes com tudo cumprido";
  $("contagem").textContent = `${num(listados.length)} de ${num(todos.length)}`;
  $("exportar-lista").disabled = !listados.length;
  limite = limite || (celular.matches ? 5 : 10);
  $("clientes").replaceChildren(...listados.slice(0, limite).map(({ pdv, lista, faltam: f }) => el("li", {}, el("a", { href: endereco(aqui, { pdv }), onclick: () => { abriuAqui = true; } },
    el("span", { className: "linha" }, el("span", { className: "nome" }, nomeCliente(lista[0]), " ", el("small", { textContent: [visita(lista[0]), lista[0].segmento].filter(Boolean).join(" · ") })), el("span", { className: f.length ? "itens-faltam" : "sim", textContent: f.length ? `${f.length} ${f.length === 1 ? "item" : "itens"}` : "Tudo cumprido" })),
    el("span", { className: "etiquetas" }, aqui.nivel === "rota" ? null : el("span", { className: "da-rota", textContent: nomeRota(lista[0].rota) }),
      ...[...new Set((f.length ? f : lista).map((a) => nomeMissao(a.missao)))].map((m) => el("span", { textContent: m })))))),
    ...(listados.length ? [] : [el("li", { className: "vazio", textContent: busca ? `Nenhum cliente com esse código ou nome${aqui.nivel === "total" ? "" : ` em ${aqui.nome}`}.` : "Nenhum cliente com esses filtros." })]));
  const resto = listados.length - limite;
  $("mais").hidden = resto <= 0;
  $("mais").textContent = listados.length <= 150 ? `Ver todos os ${num(listados.length)} clientes` : `Ver mais ${num(Math.min(50, resto))} clientes`;
}

function situacao(a) {
  if (a.inst === null) return { texto: a.ok ? "Cumprido" : "Oportunidade", classe: a.ok ? "sim" : "falta" };
  const liq = a.inst - a.ret;
  return { texto: `Líquida ${liq > 0 ? "+" : liq < 0 ? "−" : ""}${Math.abs(liq)}`, classe: liq > 0 ? "sim" : "falta" };
}
function abrirPdv(pdv) {
  const lista = porPdv.get(pdv), { gc, sv, rota } = lista[0], ok = lista.filter((a) => a.ok).length;
  $("detalhe-titulo").textContent = nomeCliente(lista[0]);
  $("detalhe-local").textContent = [`Visita: ${visita(lista[0])}`, lista[0].segmento].filter(Boolean).join(" · ");
  $("detalhe-rota").textContent = [nomeRota(rota), nomeSv(sv), nomeGc(gc)].join(", ");
  const itens = [...lista].sort((a, b) => a.ok - b.ok).map((a) => {
    const s = situacao(a);
    return el("li", {}, el("span", {}, el("strong", { textContent: a.produto }), el("small", { textContent: nomeMissao(a.missao) + (a.inst === null && /^\d+$/.test(a.codigo) ? `, código ${a.codigo}` : "") })),
      el("span", { className: s.classe }, s.texto, a.inst === null ? null : el("small", { textContent: `Instalações ${a.inst}, retiradas ${a.ret}` })));
  });
  $("detalhe-corpo").replaceChildren(el("p", { textContent: `${ok} de ${lista.length} ${lista.length === 1 ? "item cumprido" : "itens cumpridos"}` }), el("ul", {}, ...itens));
  if (!$("detalhe").open) $("detalhe").showModal();
  $("detalhe").scrollTop = 0;
}
function aoFecharPdv() {
  if (!new URLSearchParams(location.hash.slice(1)).has("pdv")) return;
  if (abriuAqui) history.back(); else history.replaceState(null, "", localAtual);
  abriuAqui = false;
}

/* ---------------------------------------------------------------- Excel */
function baixar(partes, nome) {
  const url = URL.createObjectURL(new Blob(partes, { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  el("a", { href: url, download: `Missoes Guiadas ${nome}${D.mes}${D.teste ? " TESTE" : ""}.xlsx` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
function exportarMetas() {
  const NIVEL = { total: "Total", gc: "Gerência", sv: "Supervisão", rota: "Rota", pdv: "PDV" }, linhas = [];
  const incluir = (k) => {
    const n = nos.get(k);
    linhas.push([NIVEL[n.nivel], n.gc ?? null, n.sv ?? null, n.rota ?? null, n.pdv ? +n.pdv : null, n.pdv ? n.nome : null,
      ...n.v.flatMap((v) => [v.alvos, v.meta, v.real, v.meta ? Math.floor(v.real / v.meta * 10000 + 1e-9) / 100 : null])]);
    n.filhos.forEach(incluir);
  };
  incluir(aqui.chave);
  baixar(montarXlsx(["Nível", "Gerência", "Supervisão", "Rota", "Cód. Cliente", "Nome Fantasia", ...D.pilares.flatMap((p) => ["Alvos", "Meta", "Realizado", "Atingimento %"].map((c) => `${c} ${p}`))],
    linhas, [12, 11, 12, 9, 13, 34, 18, 18, 22, 26, 20, 20, 24, 28], "Metas"), "metas ");
}
function exportarLista() {
  const linhas = listados.flatMap((c) => c.lista).map((a) => [a.missao, a.produto, /^\d+$/.test(a.codigo) ? +a.codigo : a.codigo, +a.pdv, a.fantasia, a.dia, a.segmento, a.gc, a.sv, a.rota, a.ok ? "Cumpriu" : "Não cumpriu",
    a.inst, a.ret, a.inst === null ? null : a.inst - a.ret]);
  baixar(montarXlsx(["Missão", "Tarefa/Produto", "Cód. Produto", "Cód. Cliente", "Nome Fantasia", "Dia de Visita", "Segmento", "Gerência", "Supervisão", "Rota", "Situação", "Instalações", "Retiradas", "Instalação líquida"],
    linhas, [32, 38, 16, 13, 34, 20, 18, 11, 12, 9, 14, 12, 11, 18]), "");
}

/* ---------------------------------------------------------------- início e atualização */
function ligar() {
  const pais = { "f-gc": () => "total", "f-sv": () => aqui.gc ?? "total", "f-rota": () => aqui.sv === undefined ? aqui.gc ?? "total" : `${aqui.gc}|${aqui.sv}` };
  for (const [id, pai] of Object.entries(pais)) $(id).onchange = (e) => ir(nos.get(e.target.value ? e.target.value.slice(1) : pai()));
  $("f-missao").onchange = (e) => ir(aqui, { m: e.target.value === "" ? -1 : +e.target.value });
  $("sem-missao").onclick = () => ir(aqui, { m: -1 });
  const refazer = () => { limite = 0; desenharClientes(); };
  let espera;
  $("busca").oninput = (e) => { clearTimeout(espera); espera = setTimeout(() => { busca = simples(e.target.value.trim()); refazer(); }, 120); };
  $("f-dia").onchange = (e) => { dia = e.target.value; refazer(); };
  $("f-produto").onchange = (e) => { produto = e.target.value; refazer(); };
  $("f-situacao").onchange = (e) => { situacaoCliente = e.target.value; refazer(); };
  $("filtrar").onclick = () => $("filtrar").setAttribute("aria-expanded", String($("filtrar").parentElement.classList.toggle("aberto")));
  $("abas").onclick = (e) => { const b = e.target.closest("button"); if (b) { aba = b.dataset.aba; desenharAbas(); } };
  $("mais").onclick = () => { const antes = limite; limite = listados.length <= 150 ? listados.length : limite + 50; desenharClientes(); $("clientes").children[antes]?.firstElementChild.focus({ preventScroll: true }); };
  $("exportar").onclick = exportarMetas;
  $("exportar-lista").onclick = exportarLista;
  $("fechar").onclick = () => $("detalhe").close();
  $("detalhe").onclose = aoFecharPdv;
  $("detalhe").onclick = (e) => { if (e.target === $("detalhe") && e.clientX < $("detalhe").getBoundingClientRect().left) $("detalhe").close(); };
  addEventListener("hashchange", lerEndereco);
  celular.addEventListener("change", desenhar);
}

function cabecalho() {
  $("teste").hidden = !D.teste;
  const situacaoDosDados = [];
  if (D.teste) situacaoDosDados.push({ titulo: "Dados Teste", texto: `A lista é de ${mesPorExtenso(D.mes_planilha)}, mas o realizado é de ${mesPorExtenso(D.mes)}.` });
  if (R.meta_pendente) situacaoDosDados.push({ titulo: "Meta de 70%", texto: "Pendente de validação." });
  $("atualizado").textContent = `Atualizado em ${new Date(D.atualizado_em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }).replace(", ", " às ")}`;
  $("notas").replaceChildren(...[...situacaoDosDados, { titulo: "Fonte", texto: "SAP Datasphere e Planificador de Missões." }, ...R.notas, ...R.alertas.map((texto) => ({ titulo: "Atenção", texto }))]
    .flatMap((n) => [el("dt", { textContent: n.titulo }), el("dd", { textContent: n.texto })]));
}

const ler = async (n) => { const r = await fetch(`api/v1/${n}.json`, { cache: "no-cache" }); if (!r.ok) throw new Error(`${n}: HTTP ${r.status}`); return r.json(); };

/** Com a tela aberta, procura dados novos e troca sem recarregar a página. */
let ultimaBusca = Date.now();
async function buscarNovos() {
  if (document.hidden || Date.now() - ultimaBusca < 4 * 60000) return;
  ultimaBusca = Date.now();
  try {
    const r = await ler("resumo");
    if (r.atualizado_em === D.atualizado_em) return;
    const d = await ler("linhas");
    if (d.atualizado_em !== r.atualizado_em) return;      // publicação pela metade: tenta na próxima
    [D, R] = [d, r];
    preparar(); cabecalho();
    const quantos = limite, texto = busca, digitado = $("busca").value;
    localAtual = null;
    lerEndereco();
    limite = quantos; $("busca").value = digitado; busca = texto;
    desenharClientes();
  } catch (erro) { console.error(erro); }                  // sem rede: continua com os dados que já tem
}

async function iniciar() {
  try { [D, R] = await Promise.all([ler("linhas"), ler("resumo")]); }
  catch (erro) {
    console.error(erro);
    $("atualizado").textContent = "Sem dados";
    $("aviso").textContent = location.protocol === "file:" ? "Abra esta tela pelo servidor local (veja o README), e não com duplo clique no arquivo." : "Não foi possível carregar os dados. Recarregue a página em alguns instantes.";
    $("aviso").hidden = false;
    return;
  }
  preparar(); cabecalho(); ligar();
  $("conteudo").hidden = false;
  $("exportar").disabled = false;
  // Quem já escolheu a rota neste aparelho volta direto para ela
  if (!location.hash) { try { const g = localStorage.getItem(GUARDADO); if (g) history.replaceState(null, "", g); } catch { /* navegação privada */ } }
  lerEndereco();
  setInterval(buscarNovos, 5 * 60000);
  document.addEventListener("visibilitychange", buscarNovos);
}
iniciar();
