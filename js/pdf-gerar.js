/* Folha da Fazenda — monta os PDFs (folha e contracheques) desenhando direto com o jsPDF.
   Não "fotografa" a página: por isso funciona também dentro do artefato do Claude. */
(function (root) {
  'use strict';
  var F = root.Folha;

  var libP = null;
  function carregarScript(src) {
    return new Promise(function (ok, erro) {
      var s = document.createElement('script'); s.src = src;
      s.onload = ok; s.onerror = function () { erro(new Error('Não consegui carregar ' + src)); };
      document.head.appendChild(s);
    });
  }
  function carregar() {
    if (!libP) libP = (root.jspdf ? Promise.resolve() : carregarScript('vendor/jspdf.umd.min.js'))
      .then(function () { return carregarScript('vendor/jspdf.plugin.autotable.min.js'); })
      .then(function () {
        if (!root.jspdf || !root.jspdf.jsPDF) throw new Error('Gerador de PDF indisponível.');
        return root.jspdf.jsPDF;
      }, function (e) { libP = null; throw e; });
    return libP;
  }
  function tabela(doc, opc) {
    if (typeof doc.autoTable === 'function') return doc.autoTable(opc);
    if (root.jspdf_autotable && root.jspdf_autotable.default) return root.jspdf_autotable.default(doc, opc);
    throw new Error('Tabela do PDF indisponível.');
  }
  // Fontes padrão do PDF não têm alguns símbolos: troca por equivalentes simples
  function t(s) { return String(s == null ? '' : s).replace(/[–—−]/g, '-').replace(/[  ]/g, ' ').replace(/[‹›]/g, ''); }

  var CINZA = [90, 90, 90], PRETO = [0, 0, 0];

  /* ---------- Contracheque (modelo "Recibo de Pagamento / Folha de Pagamento") ---------- */
  function rotulo(doc, txt, x, y, alinhar) {
    doc.setFont('helvetica', 'normal').setFontSize(6.5).setTextColor(40, 40, 40);
    doc.text(t(txt), x, y, alinhar ? { align: alinhar } : undefined);
    doc.setTextColor(0, 0, 0);
  }
  function linhaH(doc, x1, x2, y, esp) { doc.setLineWidth(esp || 0.25).setDrawColor(0, 0, 0).line(x1, y, x2, y); }
  function linhaV(doc, x, y1, y2, esp) { doc.setLineWidth(esp || 0.25).setDrawColor(0, 0, 0).line(x, y1, x, y2); }
  function cabe(doc, txt, larg) { var l = doc.splitTextToSize(t(txt), larg); return l.length ? l[0] : ''; }

  var LINHA_ITEM = 4.6, CORPO_MIN = 46;
  function corpoAltura(d) { return Math.max(CORPO_MIN, (d.c.proventos.length + d.c.descontos.length) * LINHA_ITEM + 3); }
  function alturaEstimada(d) { return 13 + 9 * 3 + 6 + 5.5 + corpoAltura(d) + 20 + 9; }

  /* Uma faixa de campos com rótulo em cima e valor embaixo. cels: [[rótulo, valor, fração inicial, cinza?]] */
  function faixa(doc, X, y, W, h, cels) {
    cels.forEach(function (c, i) {
      var x = X + W * c[2], x2 = i + 1 < cels.length ? X + W * cels[i + 1][2] : X + W;
      if (c[3]) doc.setFillColor(200, 200, 200).rect(x, y, x2 - x, h, 'F');
      if (i) linhaV(doc, x, y, y + h);
      rotulo(doc, c[0], x + 1.5, y + 2.6);
      doc.setFont('helvetica', 'normal').setFontSize(9).text(cabe(doc, c[1] || '', x2 - x - 3), x + 1.5, y + h - 1.8);
    });
    linhaH(doc, X, X + W, y + h);
  }

  function recibo(doc, d, X, Y, W, via) {
    var y = Y, x1 = X + W * 0.062, x2 = X + W * 0.58, x3 = X + W * 0.696, x4 = X + W * 0.849, x5 = X + W;
    // 1) Título + Data e Assinatura
    var xa = X + W * 0.438;
    doc.setFont('helvetica', 'bold').setFontSize(13).text('Recibo de Pagamento', (X + xa) / 2, y + 5.8, { align: 'center' });
    doc.setFont('helvetica', 'normal').setFontSize(8.5).text('( Folha de Pagamento )', (X + xa) / 2, y + 9.6, { align: 'center' });
    if (via) { doc.setFontSize(6).setTextColor(90, 90, 90).text(t(via), X + 1.5, y + 12.2); doc.setTextColor(0, 0, 0); }
    doc.setFillColor(255, 249, 219).rect(xa, y, x5 - xa, 13, 'F');
    linhaV(doc, xa, y, y + 13);
    rotulo(doc, 'Data e Assinatura', xa + 1.5, y + 2.6);
    doc.setFont('helvetica', 'normal').setFontSize(10).text('____/____/______', xa + 3, y + 10.2);
    doc.setLineWidth(0.3).line(xa + 36, y + 10.5, x5 - 3, y + 10.5);
    doc.setFontSize(5.8).setTextColor(70, 70, 70).text('Assinatura do empregado', (xa + 36 + x5 - 3) / 2, y + 12.6, { align: 'center' }); doc.setTextColor(0, 0, 0);
    linhaH(doc, X, X + W, y + 13); y += 13;
    // 2) Empregador / Inscrição / Admissão / Competência
    faixa(doc, X, y, W, 9, [['Empregador', String(d.empresa || '').toUpperCase(), 0], ['Inscrição', d.documento, 0.438], ['Admissão', d.admissao, 0.658], ['Competência', d.competencia, 0.762]]); y += 9;
    // 3) Empregado (cinza) / Cargo / Lotação
    faixa(doc, X, y, W, 9, [['Empregado', (d.codigo ? d.codigo + ' ' : '') + String(d.nome || '').toUpperCase(), 0, true], ['Cargo', String(d.cargo || '').toUpperCase(), 0.438], ['Lotação', String(d.lotacao || '').toUpperCase(), 0.715]]); y += 9;
    // 4) CPF / Banco / Agência / Conta / Tipo de Conta
    faixa(doc, X, y, W, 9, [['CPF:', d.cpf, 0], ['Banco', d.banco, 0.23], ['Agência', d.agencia, 0.42], ['Conta', d.conta, 0.636], ['Tipo de Conta', d.tipoConta, 0.81]]); y += 9;
    // 5) Discriminação das Verbas
    doc.setFont('helvetica', 'bold').setFontSize(9.5).text('Discriminação das Verbas', X + W / 2, y + 4.3, { align: 'center' });
    linhaH(doc, X, X + W, y + 6); y += 6;
    // 6) Cabeçalho da tabela
    var yCab = y;
    doc.setFont('helvetica', 'bold').setFontSize(7.5);
    doc.text('Cód.', X + 1.5, y + 3.8); doc.text('Descrição', x1 + 1.5, y + 3.8);
    doc.text('Referência', x3 - 1.5, y + 3.8, { align: 'right' }); doc.text('Provento', x4 - 1.5, y + 3.8, { align: 'right' }); doc.text('Desconto', x5 - 1.5, y + 3.8, { align: 'right' });
    linhaH(doc, X, X + W, y + 5.5); y += 5.5;
    // 7) Verbas
    var hc = corpoAltura(d), yi = y + 4.2;
    doc.setFont('helvetica', 'normal').setFontSize(9);
    var itens = d.c.proventos.map(function (p) { return [p.cod, p.desc, p.ref, F.valor(p.valor), '']; })
      .concat(d.c.descontos.map(function (q) { return [q.cod, q.desc, q.ref, '', F.valor(q.valor)]; }));
    itens.forEach(function (it) {
      doc.setFontSize(9).text(t(it[0] || ''), X + 1.5, yi);
      doc.text(cabe(doc, it[1], x2 - x1 - 3), x1 + 1.5, yi);
      doc.setFontSize(it[2].length > 13 ? 6.8 : 8.5).text(cabe(doc, it[2], x3 - x2 - 2), x3 - 1.5, yi, { align: 'right' });
      doc.setFontSize(9);
      if (it[3]) doc.text(it[3], x4 - 1.5, yi, { align: 'right' });
      if (it[4]) doc.text(it[4], x5 - 1.5, yi, { align: 'right' });
      yi += LINHA_ITEM;
    });
    y += hc;
    [x1, x2, x3, x4].forEach(function (x) { linhaV(doc, x, yCab, y); });
    linhaH(doc, X, X + W, y);
    // 8) Totais: frequência à esquerda; Adiantamento, Total de Proventos, Total de Descontos e Líquido à direita
    var yT = y;
    doc.setFillColor(200, 200, 200).rect(x4, yT + 10, x5 - x4, 10, 'F');
    [[x2, x3, 'Adiantamento', F.valor(d.c.adiantamento)], [x3, x4, 'Total de Proventos', F.valor(d.c.totalP)], [x4, x5, 'Total de Descontos', F.valor(d.c.totalD)]].forEach(function (c) {
      linhaV(doc, c[0], yT, yT + 10);
      rotulo(doc, c[2], c[1] - 1.5, yT + 3, 'right');
      doc.setFont('helvetica', 'normal').setFontSize(10).text(c[3], c[1] - 1.5, yT + 8.3, { align: 'right' });
    });
    linhaH(doc, x2, x5, yT + 10);
    linhaV(doc, x4, yT + 10, yT + 20);
    rotulo(doc, 'Líquido a Receber', x5 - 1.5, yT + 13, 'right');
    doc.setFont('helvetica', 'bold').setFontSize(11).text(F.valor(d.c.liquido), x5 - 1.5, yT + 18.4, { align: 'right' });
    linhaV(doc, x2, yT, yT + 20);
    var esq = [];
    doc.setFont('helvetica', 'normal').setFontSize(7.6);
    esq = esq.concat(doc.splitTextToSize(t('Frequência: ' + d.freq), x2 - X - 3));
    esq = esq.concat(doc.splitTextToSize(t('Valor líquido por extenso: ' + F.extenso(d.c.liquido)), x2 - X - 3));
    if (d.obs) esq = esq.concat(doc.splitTextToSize(t('Obs.: ' + d.obs), x2 - X - 3));
    doc.text(esq.slice(0, 5), X + 1.5, yT + 3.4, { lineHeightFactor: 1.15 });
    y += 20; linhaH(doc, X, X + W, y);
    // 9) Rodapé: salário contratual e bases (em branco quando não se aplica)
    var rod = [['Salário Contratual', d.salarioContratual, 0], ['Base de Cálculo do INSS', '', 0.168], ['Base de Cálculo do FGTS', '', 0.325], ['FGTS', '', 0.485], ['FGTS Contribuição Social', '', 0.658], ['Base de Cálculo do IRRF(S)', '', 0.824]];
    rod.forEach(function (c, i) {
      var x = X + W * c[2], xb = i + 1 < rod.length ? X + W * rod[i + 1][2] : X + W;
      if (i) linhaV(doc, x, y, y + 9);
      rotulo(doc, c[0], (x + xb) / 2, y + 2.8, 'center');
      if (c[1]) doc.setFont('helvetica', 'normal').setFontSize(9.5).text(t(c[1]), (x + xb) / 2, y + 7.4, { align: 'center' });
    });
    y += 9;
    doc.setLineWidth(0.45).setDrawColor(0, 0, 0).rect(X, Y, W, y - Y);
    return y - Y;
  }

  /* dados: { empresa, documento, competencia, duasVias, itens:[{codigo,nome,cargo,lotacao,admissao,cpf,banco,agencia,conta,tipoConta,salarioContratual,freq,obs,c}] } */
  function recibos(dados) {
    return carregar().then(function (jsPDF) {
      var doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
      var X = 10, W = 190, TOPO = 8, FIM = 289, primeiro = true, y = TOPO;
      var blocos = [];
      dados.itens.forEach(function (it) {
        var d = Object.assign({}, dados, it);
        if (dados.duasVias) { blocos.push([d, 'Via da fazenda', true]); blocos.push([d, 'Via do funcionário', false]); }
        else blocos.push([d, '', false]);
      });
      blocos.forEach(function (b) {
        var novaFolha = dados.duasVias ? b[2] : false;   // 2 vias: cada funcionário começa numa folha nova
        if (!primeiro && (novaFolha || y + alturaEstimada(b[0]) > FIM)) { doc.addPage(); y = TOPO; }
        else if (!primeiro) {
          doc.setLineDashPattern([1.2, 1.2], 0).setLineWidth(0.2).setDrawColor(130, 130, 130).line(X, y - 4, X + W, y - 4).setLineDashPattern([], 0);
          doc.setFontSize(6).setTextColor(130, 130, 130).text('recorte aqui', X + W / 2, y - 4.8, { align: 'center' }); doc.setTextColor(0, 0, 0);
        }
        primeiro = false;
        y += recibo(doc, b[0], X, y, W, b[1]) + 8;
      });
      return doc.output('blob');
    });
  }

  /* ---------- Lista de presença (preenchida ou em branco, para marcar à mão) ---------- */
  /* dados: { empresa, mes, dias, semana:[0-6], branco, linhas:[{cod,nome,marcas:{d:'P'},horas:{d:h},tot}] } */
  var COR_MARCA = { B: [255, 243, 196], F: [255, 214, 214], D: [255, 228, 196], E: [214, 232, 255] };
  var LETRA_SEMANA = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
  function presenca(dados) {
    return carregar().then(function (jsPDF) {
      var doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'landscape' });
      var L = 297, M = 8, n = dados.dias;
      doc.setFont('helvetica', 'bold').setFontSize(13).text('LISTA DE PRESENÇA', L / 2, 11, { align: 'center' });
      doc.setFontSize(10).text(t(dados.empresa + '  -  ' + dados.mes), L / 2, 16.5, { align: 'center' });
      doc.setFont('helvetica', 'normal').setFontSize(7.6).text(t('Como marcar: P = veio trabalhar   B = banderando coco   F = falta   D = doente / atestado   FÉ = férias.' +
        '   Na linha "H. extra", escreva quantas horas extras fez no dia.'), M, 22);
      var cab1 = [{ content: 'NOME', styles: { halign: 'left' } }, ''];
      for (var d = 1; d <= n; d++) cab1.push(d + '\n' + LETRA_SEMANA[dados.semana[d - 1]]);
      cab1 = cab1.concat(['Veio', 'Coco', 'Faltas', 'Doente', 'Férias', 'H. extra']);
      var corpo = [];
      dados.linhas.forEach(function (ln) {
        var r1 = [{ content: t(ln.nome), rowSpan: 2, styles: { fontStyle: 'bold', halign: 'left' } }, 'Presença'], r2 = ['H. extra'];
        for (var d = 1; d <= n; d++) {
          var k = ln.marcas[d] || '';
          r1.push(k === 'E' ? 'FÉ' : k);
          r2.push(ln.horas[d] ? F.qtd(ln.horas[d]) : '');
        }
        var tt = ln.tot;
        [tt ? tt.dias : '', tt ? tt.band : '', tt ? tt.faltas : '', tt ? tt.atestado : '', tt ? tt.ferias : '', tt ? F.qtd(tt.horasHE) + ' h' : '']
          .forEach(function (v) { r1.push({ content: String(v), rowSpan: 2, styles: { fontStyle: 'bold' } }); });
        corpo.push(r1, r2);
      });
      var fixo = 38 + 11 + 6 * 9, larDia = (L - 2 * M - fixo) / n, cs = { 0: { cellWidth: 38 }, 1: { cellWidth: 11, fontSize: 6, textColor: [80, 80, 80] } };
      for (var i = 0; i < n; i++) cs[2 + i] = { cellWidth: larDia };
      for (var j = 0; j < 6; j++) cs[2 + n + j] = { cellWidth: 9 };
      tabela(doc, {
        startY: 24.5, margin: { left: M, right: M, top: 10, bottom: 14 }, head: [cab1], body: corpo, theme: 'grid',
        styles: { font: 'helvetica', fontSize: 7.5, cellPadding: 0.6, halign: 'center', valign: 'middle', textColor: PRETO, lineColor: PRETO, lineWidth: 0.15 },
        headStyles: { fillColor: [236, 236, 236], textColor: PRETO, fontStyle: 'bold', fontSize: 6.6 },
        columnStyles: cs, rowPageBreak: 'avoid', showHead: 'everyPage',
        didParseCell: function (h) {
          var ci = h.column.index, dia = ci - 1;
          if (h.section === 'body') {
            var presencaLinha = h.row.index % 2 === 0;
            h.cell.styles.minCellHeight = presencaLinha ? 6.2 : 4.4;
            if (!presencaLinha) h.cell.styles.fontSize = 6.5;
            if (dia >= 1 && dia <= n) {
              var cor = presencaLinha && COR_MARCA[h.cell.raw === 'FÉ' ? 'E' : h.cell.raw];
              if (cor) h.cell.styles.fillColor = cor;
              else if (dados.semana[dia - 1] === 0) h.cell.styles.fillColor = [225, 225, 225];
              if (presencaLinha) h.cell.styles.fontStyle = 'bold';
            }
          } else if (h.section === 'head' && dia >= 1 && dia <= n && dados.semana[dia - 1] === 0) h.cell.styles.fillColor = [205, 205, 205];
        }
      });
      var y = Math.min(doc.lastAutoTable.finalY + 9, 203);
      doc.setFont('helvetica', 'normal').setFontSize(8.5);
      doc.text('Responsável: ______________________________________', M, y);
      doc.text('Data: ____/____/______', L - M, y, { align: 'right' });
      return doc.output('blob');
    });
  }

  /* ---------- Folha total ---------- */
  /* dados: { empresa, mes, pagamento, taxas:[texto], linhas:[[...células]], total:[...células] } */
  function folha(dados) {
    return carregar().then(function (jsPDF) {
      var doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'landscape' });
      var L = 297, M = 10;
      doc.setFont('helvetica', 'bold').setFontSize(13).text('FOLHA DE PAGAMENTO - SALÁRIO', L / 2, 13, { align: 'center' });
      doc.setFontSize(11).text(t(dados.empresa), L / 2, 18.5, { align: 'center' });
      doc.setFontSize(8.5).text(t('Mês: ' + dados.mes), M, 24.5);
      doc.text(t('Data do pagamento: ' + dados.pagamento), L - M, 24.5, { align: 'right' });
      var larg = [12, 4, 4, 4.5, 5, 7, 19, 6, 8.5, 8, 8.5, 13.5], util = L - 2 * M, cs = {};
      larg.forEach(function (w, i) { cs[i] = { cellWidth: util * w / 100 }; });
      [1, 2, 3, 4].forEach(function (i) { cs[i].halign = 'center'; });
      [5, 6, 7, 8, 9, 10].forEach(function (i) { cs[i].halign = 'right'; });
      cs[0].fontStyle = 'bold'; cs[10].fontStyle = 'bold';
      tabela(doc, {
        startY: 26.5, margin: { left: M, right: M, top: 10, bottom: 10 },
        head: [['NOME', 'DIAS TRAB.', 'FALTAS', 'DOENTE', 'HORAS EXTRAS', 'VALOR BASE', 'ADICIONAIS', 'CESTA + COMB.', 'ADIANTAMENTO', 'DESCONTOS', 'LÍQUIDO', 'ASSINATURA']],
        body: dados.linhas.map(function (r) { return r.map(t); }), foot: [dados.total.map(t)], theme: 'grid',
        styles: { font: 'helvetica', fontSize: 7.5, cellPadding: 1.2, textColor: PRETO, lineColor: PRETO, lineWidth: 0.2, valign: 'middle', minCellHeight: 8.5 },
        headStyles: { fillColor: [236, 236, 236], textColor: PRETO, fontStyle: 'bold', fontSize: 6.3, halign: 'center' },
        footStyles: { fillColor: [243, 243, 243], textColor: PRETO, fontStyle: 'bold', minCellHeight: 6 },
        columnStyles: cs, showHead: 'everyPage', showFoot: 'lastPage', rowPageBreak: 'avoid',
        didParseCell: function (h) {
          // Detalhe (2ª linha em diante) das colunas Adicionais e Descontos sai menor
          if (h.section === 'body' && (h.column.index === 6 || h.column.index === 9) && h.cell.text.length > 1) h.cell.styles.fontSize = 6.3;
        }
      });
      var y = doc.lastAutoTable.finalY + 5;
      doc.setFont('helvetica', 'bold').setFontSize(8).text('Valores:', M, y);
      doc.setFont('helvetica', 'normal').text(t(dados.taxas.join('     ')), M + 14, y);
      return doc.output('blob');
    });
  }

  /* ---------- Lista de pagamento por Pix ---------- */
  /* dados: { empresa, mes, pagamento, linhas:[[nome, tipo, chave, titular, valor, situação]], total } */
  function pagamentos(dados) {
    return carregar().then(function (jsPDF) {
      var doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
      var L = 210, M = 10;
      doc.setFont('helvetica', 'bold').setFontSize(13).text('PAGAMENTOS POR PIX', L / 2, 13, { align: 'center' });
      doc.setFontSize(10).text(t(dados.empresa + '  -  ' + dados.mes), L / 2, 18.5, { align: 'center' });
      if (dados.pagamento) doc.setFont('helvetica', 'normal').setFontSize(8.5).text(t('Data do pagamento: ' + dados.pagamento), L - M, 24, { align: 'right' });
      tabela(doc, {
        startY: 26, margin: { left: M, right: M, top: 12, bottom: 12 },
        head: [['Nº', 'NOME', 'TIPO', 'CHAVE PIX', 'EM NOME DE', 'VALOR (R$)', 'PAGO']],
        body: dados.linhas.map(function (r, i) { return [String(i + 1)].concat(r.map(t)); }),
        foot: [['', 'TOTAL', '', '', '', t(dados.total), '']], theme: 'grid',
        styles: { font: 'helvetica', fontSize: 8.5, cellPadding: 1.6, textColor: PRETO, lineColor: PRETO, lineWidth: 0.2, valign: 'middle', minCellHeight: 9 },
        headStyles: { fillColor: [236, 236, 236], textColor: PRETO, fontStyle: 'bold', fontSize: 7.5 },
        footStyles: { fillColor: [243, 243, 243], textColor: PRETO, fontStyle: 'bold' },
        columnStyles: { 0: { cellWidth: 8, halign: 'center' }, 1: { cellWidth: 42, fontStyle: 'bold' }, 2: { cellWidth: 20 }, 3: { cellWidth: 46 }, 4: { cellWidth: 28 }, 5: { cellWidth: 24, halign: 'right', fontStyle: 'bold' }, 6: { cellWidth: 22, halign: 'center', fontSize: 7.5 } }
      });
      return doc.output('blob');
    });
  }

  function valeCombustivel(v) {
    return carregar().then(function (jsPDF) {
      var doc = new jsPDF({ unit: 'mm', format: 'a5', orientation: 'landscape' });
      var x = 10, w = 190;
      doc.setDrawColor(0).setLineWidth(0.35).rect(x, 9, w, 55);
      linhaH(doc, x, x + w, 31);
      doc.setFont('helvetica', 'bold').setFontSize(15).text('VALE COMBUSTÍVEL', x + 4, 17);
      doc.setFont('helvetica', 'normal').setFontSize(9).text(cabe(doc, v.empresa, 106), x + 4, 24);
      doc.setFont('helvetica', 'bold').setFontSize(12).text(t('Nº ' + v.numero), x + w - 4, 17, { align: 'right' });
      doc.setFont('helvetica', 'normal').setFontSize(9).text(t(F.dataBR(v.data)), x + w - 4, 24, { align: 'right' });
      faixa(doc, x, 31, w, 11, [['Posto', v.posto, 0], ['CNPJ do posto', v.postoDocumento, .68]]);
      faixa(doc, x, 42, w, 11, [['Nome / beneficiário', v.nome, 0], ['Motorista', v.motorista, .53]]);
      faixa(doc, x, 53, w, 11, [['Veículo', v.veiculo, 0], ['Placa', v.placa, .52], ['Vendedor / atendente', v.vendedor, .69]]);
      tabela(doc, {
        startY: 68, margin: { left: x, right: 10 },
        head: [['PRODUTO', 'QTD.', 'UN.', 'PREÇO UNITÁRIO', 'TOTAL']],
        body: [[t(v.produto), t(Number(v.quantidade).toLocaleString('pt-BR', { maximumFractionDigits: 3 })), t(v.unidade),
          t('R$ ' + Number(v.preco).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 })), t(F.brl(v.total))]],
        theme: 'grid', styles: { font: 'helvetica', lineColor: PRETO, lineWidth: .2, fontSize: 9, cellPadding: 2.7, textColor: PRETO },
        headStyles: { fillColor: [237, 237, 237], textColor: PRETO },
        columnStyles: { 1: { halign: 'right' }, 2: { halign: 'center' }, 3: { halign: 'right' }, 4: { halign: 'right' } }
      });
      if (v.nota) {
        doc.setFont('helvetica', 'normal').setFontSize(8);
        doc.text(doc.splitTextToSize(t('Observação: ' + v.nota), w - 8).slice(0, 3), x + 4, 100);
      }
      doc.setFont('helvetica', 'bold').setFontSize(12).text(t('TOTAL DO VALE: ' + F.brl(v.total)), x + w - 4, 115, { align: 'right' });
      linhaH(doc, 15, 99, 131); linhaH(doc, 111, 195, 131);
      rotulo(doc, 'Autorizado por', 57, 136, 'center');
      rotulo(doc, 'Assinatura de quem recebeu', 153, 136, 'center');
      return doc.output('blob');
    });
  }

  root.GerarPDF = { recibos: recibos, folha: folha, presenca: presenca, pagamentos: pagamentos, valeCombustivel: valeCombustivel, carregar: carregar };
})(typeof self !== 'undefined' ? self : this);
