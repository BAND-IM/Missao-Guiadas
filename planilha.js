/* planilha.js: monta um .xlsx de uma aba, sem bibliotecas. Zip sem compressão, que o Excel abre normalmente. */
(function (raiz) {
  "use strict";
  const TABELA = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  const crc = (b) => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = TABELA[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const xml = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const coluna = (i) => String.fromCharCode(65 + i);        // até 26 colunas

  function zip(arquivos) {
    const enc = new TextEncoder(), partes = [], indice = [];
    let pos = 0;
    const bloco = (tam, campos) => { const d = new DataView(new ArrayBuffer(tam)); for (const [o, n, v] of campos) n === 2 ? d.setUint16(o, v, true) : d.setUint32(o, v, true); return new Uint8Array(d.buffer); };
    for (const [nome, texto] of arquivos) {
      const n = enc.encode(nome), b = enc.encode(texto), c = crc(b);
      partes.push(bloco(30, [[0, 4, 0x04034b50], [4, 2, 20], [12, 2, 33], [14, 4, c], [18, 4, b.length], [22, 4, b.length], [26, 2, n.length]]), n, b);
      indice.push(bloco(46, [[0, 4, 0x02014b50], [4, 2, 20], [6, 2, 20], [14, 2, 33], [16, 4, c], [20, 4, b.length], [24, 4, b.length], [28, 2, n.length], [42, 4, pos]]), n);
      pos += 30 + n.length + b.length;
    }
    const tam = indice.reduce((s, p) => s + p.length, 0);
    return [...partes, ...indice, bloco(22, [[0, 4, 0x06054b50], [8, 2, arquivos.length], [10, 2, arquivos.length], [12, 4, tam], [16, 4, pos]])];
  }

  /** cabecalho: textos; linhas: listas de texto ou número (null = vazia); larguras: em caracteres. Devolve pedaços para um Blob. */
  function montarXlsx(cabecalho, linhas, larguras, aba = "Missões") {
    const cel = (v, c, l, s) => v === null || v === "" ? "" : typeof v === "number" ? `<c r="${coluna(c)}${l}"><v>${v}</v></c>`
      : `<c r="${coluna(c)}${l}"${s} t="inlineStr"><is><t>${xml(v)}</t></is></c>`;
    const linha = (vs, l, s = "") => `<row r="${l}">${vs.map((v, c) => cel(v, c, l, s)).join("")}</row>`;
    const ini = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', ns = "http://schemas.openxmlformats.org/";
    const main = `xmlns="${ns}spreadsheetml/2006/main"`, rel = `${ns}officeDocument/2006/relationships`;
    return zip([
      ["[Content_Types].xml", `${ini}<Types xmlns="${ns}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
      ["_rels/.rels", `${ini}<Relationships xmlns="${ns}package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ["xl/workbook.xml", `${ini}<workbook ${main} xmlns:r="${rel}"><sheets><sheet name="${xml(aba)}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
      ["xl/_rels/workbook.xml.rels", `${ini}<Relationships xmlns="${ns}package/2006/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rel}/styles" Target="styles.xml"/></Relationships>`],
      ["xl/styles.xml", `${ini}<styleSheet ${main}><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFD9141E"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf xfId="0"/><xf fontId="1" fillId="2" applyFont="1" applyFill="1" xfId="0"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
      ["xl/worksheets/sheet1.xml", `${ini}<worksheet ${main}><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${larguras.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${linha(cabecalho, 1, ' s="1"')}${linhas.map((l, i) => linha(l, i + 2)).join("")}</sheetData><autoFilter ref="A1:${coluna(cabecalho.length - 1)}${linhas.length + 1}"/></worksheet>`],
    ]);
  }
  raiz.montarXlsx = montarXlsx;
})(typeof module === "object" ? module.exports : window);
