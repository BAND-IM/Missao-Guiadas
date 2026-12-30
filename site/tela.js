"use strict";
const $ = (id) => document.getElementById(id);
const POR_PAGINA = 50;
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const num = (n) => n.toLocaleString("pt-BR");
// Trunca em vez de arredondar: 99,96% não pode aparecer como 100%
const pct = (ok, n) => n ? (Math.floor(ok / n * 1000) / 10).toLocaleString("pt-BR", { minimumFractionDigits: 1 }) + "%" : "–";
const mesPorExtenso = (m) => `${MESES[+m.slice(4) - 1]} de ${m.slice(0, 4)}`;

/** Cria um elemento. Todo texto entra como texto, nunca como HTML. */
function el(tag, props = {}, ...filhos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k in e ? e[k] = v : e.setAttribute(k, v);
  e.append(...filhos.filter((f) => f !== null));
  return e;
}

let D, R, alvos = [], porPdv = new Map(), visiveis = [], pagina = 0;
const f = { missao: "", busca: "", produto: "", gc: "", sv: "", rota: "", situacao: "" };
const CAMPOS = { produto: "f-produto", gc: "f-gc", sv: "f-sv", rota: "f-rota", situacao: "f-situacao" };

const nomeGc = (g) => g ? `${g} · ${R.nomes_gerencias[g] || g}` : "Sem gerência";
const nomeCurto = (m) => m.split(" - ").slice(1).join(" - ") || m;
const grupo = (m) => m.includes(" - ") ? m.split(" - ")[0].toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase()) : "";
const ordenar = (a, b) => a.localeCompare(b, "pt-BR", { numeric: true });

function situacao(a) {
  if (a.inst === null) return { texto: a.ok ? "Cumpriu" : "Não cumpriu", classe: a.ok ? "sim" : "nao" };
  const liq = a.inst - a.ret;
  return { texto: `Líquida ${liq > 0 ? "+" : liq < 0 ? "−" : ""}${Math.abs(liq)}`, classe: liq > 0 ? "sim" : liq < 0 ? "neg" : "nao" };
}

function preparar() {
  alvos = D.linhas.map(([m, p, c, ok, inst = null, ret = null]) => {
    const [pdv, r] = D.pdvs[c], [rota, gc, sv] = D.rotas[r], [produto, codigo] = D.produtos[p];
    return { missao: D.missoes[m], produto, codigo, pdv, rota, gc, sv, ok, inst, ret };
  });
  for (const a of alvos) porPdv.has(a.pdv) ? porPdv.get(a.pdv).push(a) : porPdv.set(a.pdv, [a]);
}

const noLocal = (a) => (!f.gc || a.gc === f.gc) && (!f.sv || a.sv === f.sv) && (!f.rota || a.rota === f.rota);
const passa = (a) => noLocal(a) && (!f.missao || a.missao === f.missao) && (!f.produto || a.produto === f.produto)
  && (!f.situacao || a.ok === +f.situacao) && (!f.busca || a.pdv.includes(f.busca));

function opcoes(campo, rotulo, nome = (v) => v) {
  // Cada lista mostra só o que existe nas escolhas anteriores (gerência > supervisão > rota)
  const base = alvos.filter((a) => campo === "produto" ? !f.missao || a.missao === f.missao
    : campo === "gc" || ((!f.gc || a.gc === f.gc) && (campo === "sv" || !f.sv || a.sv === f.sv)));
  const valores = [...new Set(base.map((a) => a[campo]))].filter(Boolean).sort(ordenar);
  if (!valores.includes(f[campo])) f[campo] = "";
  $(CAMPOS[campo]).replaceChildren(el("option", { value: "", textContent: rotulo }), ...valores.map((v) => el("option", { value: v, textContent: nome(v) })));
  $(CAMPOS[campo]).value = f[campo];
}

function atualizar({ manterPagina = false } = {}) {
  opcoes("gc", "Todas", nomeGc); opcoes("sv", "Todas"); opcoes("rota", "Todas"); opcoes("produto", "Todos");
  $("f-situacao").value = f.situacao;
  visiveis = alvos.filter(passa);
  if (!manterPagina) pagina = 0;
  desenharResumo(); desenharLista();
  const ativos = Object.keys(CAMPOS).filter((k) => f[k]).length;
  $("abrir-filtros").textContent = ativos ? `Filtros (${ativos})` : "Filtros";
  $("limpar").disabled = !Object.values(f).some(Boolean);
}

function desenharResumo() {
  const soma = new Map(D.missoes.map((m) => [m, [0, 0]]));
  const total = [0, 0];
  for (const a of alvos) if (noLocal(a)) { const s = soma.get(a.missao); s[0]++; s[1] += a.ok; total[0]++; total[1] += a.ok; }
  const foco = document.activeElement?.dataset?.missao;
  const linha = (missao, nome, [n, ok]) => {
    const barra = el("i"); barra.style.width = (n ? ok / n * 100 : 0) + "%";
    const b = el("button", { type: "button", "aria-pressed": String(f.missao === missao) }, nome, missao ? el("span", { className: "grupo", textContent: grupo(missao) }) : null);
    b.dataset.missao = missao;
    const tr = el("tr", { className: f.missao === missao ? "ativa" : "" }, el("td", {}, b), el("td", { className: "num", textContent: num(n) }),
      el("td", { className: "num", textContent: num(ok) }), el("td", { className: "num pct", textContent: pct(ok, n) }),
      el("td", { className: "col-barra" }, el("div", { className: "barra" }, barra)));
    tr.onclick = () => { f.missao = f.missao === missao ? "" : missao; atualizar(); };
    return tr;
  };
  const corpo = $("resumo").tBodies[0];
  corpo.replaceChildren(linha("", "Todas as missões", total), ...D.missoes.map((m) => linha(m, nomeCurto(m), soma.get(m))));
  if (foco !== undefined) [...corpo.querySelectorAll("button")].find((b) => b.dataset.missao === foco)?.focus();
  $("escopo").textContent = f.rota ? `Rota ${f.rota}` : f.sv ? `Supervisão ${f.sv}` : f.gc ? nomeGc(f.gc) : "Todas as gerências";
}

function desenharLista() {
  const paginas = Math.max(1, Math.ceil(visiveis.length / POR_PAGINA));
  pagina = Math.min(pagina, paginas - 1);
  const linhas = visiveis.slice(pagina * POR_PAGINA, (pagina + 1) * POR_PAGINA).map((a) => {
    const s = situacao(a);
    const tr = el("tr", {}, el("td", {}, el("button", { type: "button", textContent: a.pdv, "aria-label": `Ver missões do PDV ${a.pdv}` })), el("td", { textContent: a.produto }),
      el("td", { textContent: nomeCurto(a.missao) }), el("td", { textContent: a.sv }), el("td", { textContent: a.rota }), el("td", { className: s.classe, textContent: s.texto }));
    tr.onclick = () => abrirPdv(a.pdv);
    return tr;
  });
  $("lista").tBodies[0].replaceChildren(...(linhas.length ? linhas : [el("tr", {}, el("td", { colSpan: 6, className: "vazio", textContent: "Nenhum PDV com esses filtros. Limpe os filtros ou busque outro código." }))]));
  $("titulo-lista").textContent = f.missao ? `PDVs: ${nomeCurto(f.missao)}` : "PDVs";
  const pdvs = new Set(visiveis.map((a) => a.pdv)).size;
  $("contagem").textContent = `${num(visiveis.length)} ${visiveis.length === 1 ? "alvo" : "alvos"} em ${num(pdvs)} ${pdvs === 1 ? "PDV" : "PDVs"}`;
  $("pagina").textContent = `Página ${num(pagina + 1)} de ${num(paginas)}`;
  $("anterior").disabled = pagina === 0;
  $("proxima").disabled = pagina >= paginas - 1;
  $("exportar").disabled = !visiveis.length;
}

function abrirPdv(pdv) {
  const lista = porPdv.get(pdv), { gc, sv, rota } = lista[0], ok = lista.filter((a) => a.ok).length;
  $("detalhe-titulo").textContent = `PDV ${pdv}`;
  $("detalhe-local").textContent = [nomeGc(gc), sv && `Supervisão ${sv}`, rota && `Rota ${rota}`].filter(Boolean).join(", ");
  const corpo = [el("p", { textContent: `${ok} de ${lista.length} ${lista.length === 1 ? "alvo cumprido" : "alvos cumpridos"}` })];
  for (const m of new Set(lista.map((a) => a.missao))) {
    corpo.push(el("h3", { textContent: m }), el("ul", {}, ...lista.filter((a) => a.missao === m).map((a) => {
      const s = situacao(a);
      return el("li", {}, el("span", {}, a.produto, a.inst === null ? el("small", { textContent: a.codigo }) : null),
        el("span", { className: s.classe }, s.texto, a.inst === null ? null : el("small", { textContent: `Instalações ${a.inst}, retiradas ${a.ret}` })));
    })));
  }
  $("detalhe-corpo").replaceChildren(...corpo);
  $("detalhe").showModal();
  $("detalhe").scrollTop = 0;
}

/* ---------------------------------------------------------------- gerências */
const abertas = new Set();
function desenharMatriz() {
  const nos = new Map();
  const somar = (chave, dados, a) => {
    if (!nos.has(chave)) nos.set(chave, { ...dados, total: [0, 0], missoes: new Map() });
    const n = nos.get(chave);
    if (!n.missoes.has(a.missao)) n.missoes.set(a.missao, [0, 0]);
    for (const s of [n.total, n.missoes.get(a.missao)]) { s[0]++; s[1] += a.ok; }
  };
  for (const a of alvos) {
    somar(a.gc, { nivel: "gc", nome: nomeGc(a.gc), local: { gc: a.gc } }, a);
    somar(`${a.gc}|${a.sv}`, { nivel: "sv", nome: a.sv || "Sem supervisão", local: { gc: a.gc, sv: a.sv }, pai: a.gc }, a);
    somar(`${a.gc}|${a.sv}|${a.rota}`, { nivel: "rota", nome: a.rota || "Sem rota", local: { gc: a.gc, sv: a.sv, rota: a.rota }, pai: `${a.gc}|${a.sv}` }, a);
  }
  $("matriz").tHead.replaceChildren(el("tr", {}, el("th", { scope: "col", textContent: "Gerência" }), el("th", { scope: "col", className: "num", textContent: "Todas" }),
    ...D.missoes.map((m) => el("th", { scope: "col", className: "num", textContent: nomeCurto(m), title: m }))));
  const visivel = (n) => !n.pai && n.pai !== "" ? true : abertas.has(n.pai) && visivel(nos.get(n.pai));
  const celula = (n, s, missao) => {
    if (!s) return el("td", { className: "sem", textContent: "–" });
    const b = el("button", { type: "button", textContent: pct(s[1], s[0]), title: `${num(s[1])} de ${num(s[0])}`,
      "aria-label": `${n.nome}, ${missao || "todas as missões"}: ${pct(s[1], s[0])}, ${s[1]} de ${s[0]}` });
    b.style.setProperty("--f", (s[1] / s[0] * .55).toFixed(3));
    b.onclick = () => { Object.assign(f, { missao, busca: "", produto: "", gc: "", sv: "", rota: "", situacao: "" }, n.local); $("busca").value = ""; atualizar(); mostrarAba("missoes"); $("titulo-lista").scrollIntoView({ block: "start" }); $("aba-missoes").focus({ preventScroll: true }); };
    return el("td", {}, b);
  };
  const foco = document.activeElement?.dataset?.no;
  const chaves = [...nos.keys()].sort(ordenar).filter((k) => visivel(nos.get(k)));
  $("matriz").tBodies[0].replaceChildren(...chaves.map((k) => {
    const n = nos.get(k);
    const th = el("th", { scope: "row" });
    if (n.nivel === "rota") th.textContent = n.nome;
    else {
      const b = el("button", { type: "button", textContent: n.nome, "aria-expanded": String(abertas.has(k)) });
      b.dataset.no = k;
      b.onclick = () => { abertas.has(k) ? abertas.delete(k) : abertas.add(k); desenharMatriz(); };
      th.append(b);
    }
    return el("tr", { className: `nivel-${n.nivel}` }, th, celula(n, n.total, ""), ...D.missoes.map((m) => celula(n, n.missoes.get(m), m)));
  }));
  if (foco !== undefined) [...document.querySelectorAll("#matriz [data-no]")].find((b) => b.dataset.no === foco)?.focus();
}

/* ---------------------------------------------------------------- metas */
const metasAbertas = new Set();
let nosMeta = null;
/** Total > gerência > supervisão > rota > PDV. Da rota para cima, meta da planilha; no PDV, o número de alvos dele. */
function arvoreDeMetas() {
  if (nosMeta) return nosMeta;
  const pilar = new Map(D.missoes.map((m, i) => [m, D.missao_pilar[i]]));
  nosMeta = new Map();
  const no = (chave, dados) => {
    if (!nosMeta.has(chave)) {
      nosMeta.set(chave, { ...dados, filhos: [], v: D.pilares.map(() => ({ alvos: 0, meta: 0, real: 0 })) });
      if (dados.pai !== undefined) nosMeta.get(dados.pai).filhos.push(chave);
    }
    return nosMeta.get(chave);
  };
  const caminho = (gc, sv, rota) => [no("total", { nivel: "total", nome: "Total" }),
    no(gc, { nivel: "gc", nome: nomeGc(gc), pai: "total", gc }),
    no(`${gc}|${sv}`, { nivel: "sv", nome: sv || "Sem supervisão", pai: gc, gc, sv }),
    no(`${gc}|${sv}|${rota}`, { nivel: "rota", nome: rota || "Sem rota", pai: `${gc}|${sv}`, gc, sv, rota })];
  for (const a of alvos) {
    const rota = `${a.gc}|${a.sv}|${a.rota}`, p = pilar.get(a.missao);
    const nos = [...caminho(a.gc, a.sv, a.rota), no(`${rota}|${a.pdv}`, { nivel: "pdv", nome: a.pdv, pai: rota, gc: a.gc, sv: a.sv, rota: a.rota, pdv: a.pdv })];
    for (const n of nos) { n.v[p].alvos++; n.v[p].real += a.ok; }
    nos[4].v[p].meta++;
  }
  for (const [r, segmentacao, , meta] of D.metas) {
    const [rota, gc, sv] = D.rotas[r], nos = caminho(gc, sv, rota);
    nos[3].segmentacao = segmentacao;
    for (const n of nos) meta.forEach((m, i) => { n.v[i].meta += m; });
  }
  for (const n of nosMeta.values()) { n.filhos.sort(ordenar); for (const v of n.v) v.meta = Math.round(v.meta * 100) / 100; }
  return nosMeta;
}

function desenharMetas() {
  const nos = arvoreDeMetas(), decimal = (n) => n.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
  const titulo = (p) => p.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());
  $("metas").tHead.replaceChildren(
    el("tr", {}, el("td"), ...D.pilares.map((p) => el("th", { scope: "colgroup", colSpan: 4, className: "inicio", textContent: titulo(p) }))),
    el("tr", {}, el("th", { scope: "col", textContent: "Gerência, supervisão, rota e PDV" }), ...D.pilares.flatMap(() => [["Alvos", "alvos inicio"], ["Meta", ""], ["Realizado", ""], ["Ating.", ""]]
      .map(([t, c]) => el("th", { scope: "col", className: `num ${c}`, textContent: t })))));
  const foco = document.activeElement?.dataset?.no, linhas = [];
  const incluir = (k) => {
    const n = nos.get(k), aberta = n.nivel === "total" || metasAbertas.has(k), th = el("th", { scope: "row" });
    if (n.nivel === "total") th.textContent = n.nome;
    else {
      const b = el("button", { type: "button", textContent: n.nome });
      b.dataset.no = k;
      if (n.nivel === "pdv") { b.setAttribute("aria-label", `Ver missões do PDV ${n.pdv}`); b.onclick = () => abrirPdv(n.pdv); }
      else { b.setAttribute("aria-expanded", String(aberta)); b.onclick = () => { aberta ? metasAbertas.delete(k) : metasAbertas.add(k); desenharMetas(); }; }
      th.append(b);
      if (n.segmentacao) th.append(el("small", { textContent: n.segmentacao }));
    }
    linhas.push(el("tr", { className: `nivel-${n.nivel}` }, th, ...n.v.flatMap((v) => [
      el("td", { className: "alvos inicio", textContent: v.alvos ? num(v.alvos) : "–" }), el("td", { textContent: v.meta ? decimal(v.meta) : "–" }),
      el("td", { className: "forte", textContent: v.alvos ? num(v.real) : "–" }), el("td", { className: v.meta && v.real >= v.meta ? "forte sim" : "", textContent: pct(v.real, v.meta) })])));
    if (aberta) n.filhos.forEach(incluir);
  };
  incluir("total");
  $("metas").tBodies[0].replaceChildren(...linhas);
  if (foco !== undefined) [...document.querySelectorAll("#metas [data-no]")].find((b) => b.dataset.no === foco)?.focus();
}

function metasDoExcel() {
  const nos = arvoreDeMetas(), NIVEL = { total: "Total", gc: "Gerência", sv: "Supervisão", rota: "Rota", pdv: "PDV" }, linhas = [];
  const incluir = (k) => {
    const n = nos.get(k);
    linhas.push([NIVEL[n.nivel], n.gc ?? null, n.sv ?? null, n.rota ?? null, n.pdv ? +n.pdv : null,
      ...n.v.flatMap((v) => [v.alvos, v.meta, v.real, v.meta ? Math.floor(v.real / v.meta * 10000) / 100 : null])]);
    n.filhos.forEach(incluir);
  };
  incluir("total");
  return linhas;
}

const ABAS = ["missoes", "metas", "gerencias"];
let abaAtual = "missoes";
function mostrarAba(nome) {
  abaAtual = nome;
  for (const n of ABAS) {
    $(`aba-${n}`).setAttribute("aria-selected", String(n === nome));
    $(`aba-${n}`).tabIndex = n === nome ? 0 : -1;
    $(`painel-${n}`).hidden = n !== nome;
  }
  $("exportar").hidden = nome === "gerencias";      // exporta a lista de PDVs ou a tabela de metas
  $("exportar").disabled = nome === "missoes" && !visiveis.length;
  if (nome === "gerencias") desenharMatriz();
  if (nome === "metas") desenharMetas();
}

function linhasDoExcel() {
  return visiveis.map((a) => [a.missao, a.produto, /^\d+$/.test(a.codigo) ? +a.codigo : a.codigo, +a.pdv, a.gc, a.sv, a.rota, a.ok ? "Cumpriu" : "Não cumpriu",
    a.inst, a.ret, a.inst === null ? null : a.inst - a.ret]);
}
function exportar() {
  const metas = abaAtual === "metas";
  const partes = metas ? montarXlsx(["Nível", "Gerência", "Supervisão", "Rota", "Cód. Cliente", ...D.pilares.flatMap((p) => ["Alvos", "Meta", "Realizado", "Atingimento %"].map((c) => `${c} ${p}`))],
    metasDoExcel(), [12, 11, 12, 9, 13, 18, 18, 22, 26, 20, 20, 24, 28], "Metas") : montarXlsx(["Missão", "Tarefa/Produto", "Cód. Produto", "Cód. Cliente", "Gerência", "Supervisão", "Rota", "Situação", "Instalações", "Retiradas", "Instalação líquida"],
    linhasDoExcel(), [32, 38, 16, 13, 11, 12, 9, 14, 12, 11, 18]);
  const url = URL.createObjectURL(new Blob(partes, { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  el("a", { href: url, download: `Missao Guiadas ${metas ? "metas " : ""}${D.mes}${D.teste ? " TESTE" : ""}.xlsx` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function ligar() {
  for (const [campo, id] of Object.entries(CAMPOS)) $(id).onchange = (e) => {
    f[campo] = e.target.value;
    if (campo === "gc") f.sv = f.rota = "";
    if (campo === "sv") f.rota = "";
    atualizar();
  };
  let espera;
  $("busca").oninput = (e) => { clearTimeout(espera); espera = setTimeout(() => { f.busca = e.target.value.replace(/\D/g, ""); atualizar(); }, 120); };
  $("limpar").onclick = () => { for (const k in f) f[k] = ""; $("busca").value = ""; atualizar(); $("busca").focus(); };
  $("abrir-filtros").onclick = () => $("abrir-filtros").setAttribute("aria-expanded", String($("filtros").classList.toggle("aberto")));
  const virar = (passo) => { pagina += passo; desenharLista(); $("titulo-lista").scrollIntoView({ block: "start" }); };
  $("anterior").onclick = () => virar(-1);
  $("proxima").onclick = () => virar(1);
  $("exportar").onclick = exportar;
  $("fechar").onclick = () => $("detalhe").close();
  $("detalhe").onclick = (e) => { if (e.target === $("detalhe") && e.clientX < $("detalhe").getBoundingClientRect().left) $("detalhe").close(); };
  for (const n of ABAS) {
    $(`aba-${n}`).onclick = () => mostrarAba(n);
    $(`aba-${n}`).onkeydown = (e) => { if (e.key === "ArrowLeft" || e.key === "ArrowRight") { const o = ABAS[(ABAS.indexOf(n) + (e.key === "ArrowRight" ? 1 : ABAS.length - 1)) % ABAS.length]; mostrarAba(o); $(`aba-${o}`).focus(); } };
  }
}

async function iniciar() {
  try {
    const ler = async (n) => { const r = await fetch(`api/v1/${n}.json`, { cache: "no-cache" }); if (!r.ok) throw new Error(`${n}: HTTP ${r.status}`); return r.json(); };
    [D, R] = await Promise.all([ler("linhas"), ler("resumo")]);
  } catch (erro) {
    console.error(erro);
    $("periodo").textContent = "Sem dados";
    $("aviso").textContent = location.protocol === "file:" ? "Abra esta tela pelo servidor local (veja o README), e não com duplo clique no arquivo." : "Não foi possível carregar os dados. Recarregue a página em alguns instantes.";
    $("aviso").hidden = false;
    return;
  }
  preparar();
  $("periodo").textContent = mesPorExtenso(D.mes).replace(/^./, (c) => c.toUpperCase());
  if (D.teste) { $("aviso").textContent = `Dados de teste: a lista é de ${mesPorExtenso(D.mes_planilha)}, mas o realizado é de ${mesPorExtenso(D.mes)}.`; $("aviso").hidden = false; }
  const quando = new Date(D.atualizado_em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
  $("atualizado").textContent = `Atualizado em ${quando}. Fonte: SAP Datasphere.`;
  $("notas").replaceChildren(...[...R.notas, ...R.alertas.map((texto) => ({ titulo: "Atenção", texto }))].flatMap((n) => [el("dt", { textContent: n.titulo }), el("dd", { textContent: n.texto })]));
  ligar(); atualizar(); mostrarAba("missoes");
}
iniciar();
