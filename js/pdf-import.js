/* Folha da Fazenda — leitura do PDF da folha (modelo da fazenda: NOME | ADIANTAMENTO | HORAS EXTRAS |
   CESTA BÁSICA | VALE COMBUSTÍVEL | DIAS TRABALHADO | VALOR | ASSINATURA).
   A leitura é uma ajuda: tudo que ela encontra aparece para conferência antes de entrar na folha. */
(function (root) {
  'use strict';
  var F = (typeof module !== 'undefined' && module.exports) ? require('./calc.js') : root.Folha;
  var num = F.num;

  function norm(s) {
    return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
      .toUpperCase().replace(/\s+/g, ' ').trim();
  }
  function titulo(s) {
    var pequenas = { DE: 1, DA: 1, DO: 1, DOS: 1, DAS: 1, E: 1 };
    return String(s).toLowerCase().replace(/\s+/g, ' ').trim().split(' ').map(function (w, i) {
      if (i > 0 && pequenas[w.toUpperCase()]) return w;
      return w.charAt(0).toUpperCase() + w.slice(1);
    }).join(' ');
  }
  /* "NOME EXEMPLO (APELIDO)" -> { nome: "Nome Exemplo", apelido: "Apelido" } */
  function separarNome(s) {
    var m = String(s).match(/^(.*?)\s*\(([^)]*)\)?\s*$/);
    if (m) return { nome: titulo(m[1]), apelido: titulo(m[2]) };
    return { nome: titulo(s), apelido: '' };
  }

  // Posição (centro) das colunas na folha modelo, usada se o cabeçalho não for achado.
  var COLUNAS_PADRAO = { nome: 64, adiant: 187, horas: 244, cesta: 297, comb: 363, dias: 437, valor: 537, assin: 591 };
  var CABECALHO = [
    ['nome', /^NOME$/], ['adiant', /^ADIANTAMENTO/], ['horas', /^HORAS$/], ['cesta', /^CESTA/],
    ['comb', /^COMBUST/], ['dias', /^DIAS TRAB/], ['valor', /^VALOR$/], ['assin', /^ASSINATURA/]
  ];

  /* paginas: [ [ {s, x, y, w}, ... ], ... ]  (y cresce para cima, como no PDF) */
  function lerPaginas(paginas) {
    var res = { data: '', empresa: '', linhas: [], totalPdf: null, taxas: {}, avisos: [] };
    var cols = null;

    paginas.forEach(function (itens) {
      itens = itens.filter(function (i) { return i.s && i.s.trim(); })
        .map(function (i) { return { s: i.s, n: norm(i.s), x: i.x, y: i.y, w: i.w || 0, c: i.x + (i.w || 0) / 2 }; });

      // Cabeçalho
      var topo = Infinity, achou = {};
      itens.forEach(function (i) {
        CABECALHO.forEach(function (h) { if (h[1].test(i.n) && !achou[h[0]]) achou[h[0]] = i; });
        var md = i.n.match(/DATA:?\s*(\d{2}\/\d{2}\/\d{4})/);
        if (md && !res.data) res.data = md[1];
        if (/AGRO|FAZENDA|SITIO/.test(i.n) && !res.empresa && i.n.length < 60) res.empresa = i.s.trim();
      });
      if (achou.nome && achou.valor) {
        cols = {};
        Object.keys(COLUNAS_PADRAO).forEach(function (k) { cols[k] = achou[k] ? achou[k].c : COLUNAS_PADRAO[k]; });
        topo = achou.nome.y - 4;
      }
      var C = cols || COLUNAS_PADRAO;
      var coluna = function (i) {
        var best = null, d = Infinity;
        Object.keys(C).forEach(function (k) { var dd = Math.abs(i.c - C[k]); if (dd < d) { d = dd; best = k; } });
        return best;
      };
      itens.forEach(function (i) { i.col = coluna(i); });

      // Linha do TOTAL geral: tudo abaixo dela fica fora (tabela de observação)
      var corte = -Infinity;
      itens.forEach(function (i) {
        if (/^TOTAL:?$/.test(i.n) && i.col !== 'dias') {
          corte = i.y + 3;
          itens.forEach(function (j) {
            if (j.col === 'valor' && j.y < i.y + 3 && j.y > i.y - 35 && /\d/.test(j.n)) res.totalPdf = num(j.s);
          });
        }
      });

      // Taxas da tabela de observação
      var linhasTexto = {};
      itens.forEach(function (i) { var k = Math.round(i.y / 3); (linhasTexto[k] = linhasTexto[k] || []).push(i); });
      Object.keys(linhasTexto).forEach(function (k) {
        var t = linhasTexto[k].sort(function (a, b) { return a.x - b.x; }).map(function (i) { return i.n; }).join(' ');
        var m;
        if ((m = t.match(/DIARIA NORMAL\s*R?\$?\s*(\d[\d.,]*)/))) res.taxas.diaria = num(m[1]);
        if ((m = t.match(/DIARIA BANDERAN\w*\s*R?\$?\s*(\d[\d.,]*)/))) res.taxas.band = num(m[1]);
        if ((m = t.match(/CARRADA\s*(?:DE\s*)?COC\w*\s*R?\$?\s*(\d[\d.,]*)/))) res.taxas.carrada = num(m[1]);
      });

      // Nomes (coluna NOME) entre o cabeçalho e o TOTAL
      var nomes = itens.filter(function (i) {
        return i.col === 'nome' && i.y < topo && i.y > corte && /[A-Z]{2,}/.test(i.n) &&
          !/^(DATA|NOME|OBSERVA|DIARIA|CARRADA|TOTAL)/.test(i.n);
      }).sort(function (a, b) { return b.y - a.y; });
      var grupos = [];
      nomes.forEach(function (i) {
        var g = grupos[grupos.length - 1];
        if (g && g.y - i.y < 12) { g.s += ' ' + i.s.trim(); g.y = (g.y + i.y) / 2; } else grupos.push({ s: i.s.trim(), y: i.y, cel: {} });
      });
      if (!grupos.length) return;

      itens.forEach(function (i) {
        if (i.col === 'nome' || i.y >= topo || i.y <= corte) return;
        var best = null, d = Infinity;
        grupos.forEach(function (g) { var dd = Math.abs(g.y - i.y); if (dd < d) { d = dd; best = g; } });
        if (!best || d > 60) return;
        (best.cel[i.col] = best.cel[i.col] || []).push(i);
      });

      grupos.forEach(function (g) {
        var txt = function (k) {
          return (g.cel[k] || []).sort(function (a, b) { return (b.y - a.y) || (a.x - b.x); })
            .map(function (i) { return i.s.trim(); }).join(' ');
        };
        if (!g.cel.valor && !g.cel.adiant && !g.cel.dias) return;
        res.linhas.push(interpretar(g.s, {
          adiant: txt('adiant'), horas: txt('horas'), cesta: txt('cesta'), comb: txt('comb'),
          dias: txt('dias'), valor: txt('valor')
        }));
      });
    });
    return res;
  }

  /* Uma linha da folha -> dados do lançamento */
  function interpretar(nomeBruto, cel) {
    var nm = separarNome(nomeBruto);
    var r = {
      nomeOriginal: nomeBruto, nome: nm.nome, apelido: nm.apelido, celulas: cel, avisos: [],
      tipo: 'diaria', salario: 0, taxaDiaria: null, taxaBand: null, taxaHE: null,
      dias: 0, band: 0, carradas: 0, faltas: 0, ferias: 0, horasHE: 0, diariasHE: 0,
      ajuda: 0, emprestimo: 0, vales: 0, extrasP: [], extrasD: [],
      adiantamento: num(cel.adiant), cesta: num(cel.cesta), combustivel: num(cel.comb),
      liquidoPdf: cel.valor ? num(cel.valor) : null, brutoPdf: null, valorHEpdf: null
    };

    // Coluna HORAS EXTRAS: "22", "18+ 1 FALTA", "4.5+10 FALTAS", "9 FERIAS"
    var h = norm(cel.horas), m;
    if ((m = h.match(/(\d+(?:[.,]\d+)?)\s*FALTAS?/))) { r.faltas = num(m[1]); h = h.replace(m[0], ' '); }
    if ((m = h.match(/(\d+(?:[.,]\d+)?)\s*FERIAS?/))) {
      r.horasHE = num(m[1]); h = h.replace(m[0], ' ');
      r.obs = 'Horas extras: ' + String(cel.horas).trim() + ' (conforme a folha).';
    }
    if ((m = h.match(/(\d+(?:[.,]\d+)?)/)) && !r.horasHE) r.horasHE = num(m[1]);

    // Coluna DIAS TRABALHADO (a "conta" escrita à mão)
    var t = norm(cel.dias);
    var tots = t.match(/TOTAL:?\s*R?\$?\s*(\d[\d.,]*)/g);
    if (tots) r.brutoPdf = num(tots[tots.length - 1].replace(/TOTAL:?/, ''));
    else if (t && /^\s*\d+\s*X/.test(t)) {
      var mm = t.match(/=\s*R?\$?\s*(\d[\d.,]*)\s*$/); if (mm) r.brutoPdf = num(mm[1]);
    }
    var resto = ' ' + t + ' ';
    function tirar(re, fn) { resto = resto.replace(re, function () { fn(arguments); return ' # '; }); }

    tirar(/SALARIO\s*R?\$?\s*(\d[\d.,]*)/, function (a) { r.tipo = 'mensal'; r.salario = num(a[1]); });
    tirar(/(\d+(?:[.,]\d+)?)\s*X\s*R?\$?\s*(\d[\d.,]*)\s*(?:=\s*R?\$?\s*(\d[\d.,]*))?/, function (a) {
      r.dias = num(a[1]); r.taxaDiaria = num(a[2]);
    });
    tirar(/(\d+(?:[.,]\d+)?)\s*DIARIAS?\s*(?:DE\s*)?BANDERAN\w*(?:\s*(?:DE\s*)?COCO)?(?:\s*A\b)?\s*(?:R\$\s*)?(\d[\d.,]*)?(?:\s*TOTAL:?\s*R?\$?\s*\d[\d.,]*)?/,
      function (a) { r.band = num(a[1]); if (a[2]) r.taxaBand = num(a[2]); });
    tirar(/(\d+(?:[.,]\d+)?)\s*DIARIAS?\s*(?:DE\s*)?HRS?\.?\s*(?:DE\s*)?EXTRAS?\s*(?:A\s*R?\$?\s*(\d[\d.,]*))?\s*(?:=\s*R?\$?\s*)?(\d[\d.,]*)?/,
      function (a) {
        r.diariasHE = num(a[1]);
        if (a[2]) r.taxaHE = num(a[2]);
        if (a[3]) { r.valorHEpdf = num(a[3]); if (!a[2] && r.diariasHE) r.taxaHE = Math.round(r.valorHEpdf / r.diariasHE); }
      });
    tirar(/(\d+(?:[.,]\d+)?)\s*CARRADAS?\s*(?:DE\s*COCO)?/, function (a) { r.carradas = num(a[1]); });

    // Valores com nome: "+ 100,00 AJUDA", "- 70,00 EMPRESTIMO", "+60,00 CARREGADOR DE BATERIA"
    var re = /([+-]?)\s*R?\$?\s*(\d[\d.,]*)\s*([A-Z]+(?:\s+(?!TOTAL)[A-Z]+)*)/g, a;
    while ((a = re.exec(resto))) {
      var palavra = a[3].trim(), v = num(a[2]);
      if (/^(TOTAL|X|R|A|HRS?|DIARIAS?)$/.test(palavra) || !v) continue;
      if (/^AJUDA/.test(palavra)) r.ajuda += v;
      else if (/^EMPRESTIMO/.test(palavra)) r.emprestimo += v;
      else if (a[1] === '-') r.extrasD.push({ desc: titulo(palavra), valor: v });
      else r.extrasP.push({ desc: titulo(palavra), valor: v }); // segue o PDF: somado, com o nome que está lá
    }
    return r;
  }

  /* Monta o lançamento e confere com os totais escritos no PDF */
  function paraLancamento(linha, func, cfg) {
    var l = F.novoLanc(func, cfg);
    if (linha.tipo === 'mensal') { l.t.tipo = 'mensal'; l.t.salario = linha.salario; }
    if (linha.taxaDiaria) l.t.diaria = linha.taxaDiaria;
    if (linha.taxaBand) l.t.band = linha.taxaBand;
    if (linha.taxaHE) l.t.he = linha.taxaHE;
    ['dias', 'band', 'carradas', 'faltas', 'ferias', 'horasHE', 'diariasHE', 'ajuda', 'emprestimo',
      'vales', 'adiantamento', 'cesta', 'combustivel'].forEach(function (k) { l[k] = linha[k]; });
    l.extrasP = linha.extrasP.map(function (e) { return { desc: e.desc, valor: e.valor }; });
    l.extrasD = linha.extrasD.map(function (e) { return { desc: e.desc, valor: e.valor }; });
    l.avisos = linha.avisos.slice();
    l.origem = { pdf: true, liquido: linha.liquidoPdf, bruto: linha.brutoPdf };

    if (linha.obs) l.obs = linha.obs;

    /* Regra combinada com a fazenda: o que vale é o que está escrito no PDF.
       1) O TOTAL da conta tem que bater; o que sobrar sem nome entra como "Adicional". */
    var c = F.calcular(l, cfg);
    var conta = F.r2(c.totalP - c.beneficios - c.totalD); // antes de cesta, combustível e adiantamento
    if (linha.brutoPdf != null) {
      var dif = F.r2(linha.brutoPdf - conta);
      if (dif > 0) l.extrasP.push({ desc: 'Adicional', valor: dif });
      else if (dif < 0) l.extrasD.push({ desc: 'Ajuste conforme a folha', valor: -dif });
      c = F.calcular(l, cfg);
    }
    /* 2) O VALOR final tem que ser o do PDF. Se a diferença é exatamente cesta + combustível,
       é porque a folha não somou os dois para este funcionário: tira os dois. */
    if (linha.liquidoPdf != null) {
      var d2 = F.r2(c.liquido - linha.liquidoPdf);
      if (Math.abs(d2) >= 0.01) {
        if (Math.abs(d2 - (F.num(l.cesta) + F.num(l.combustivel))) < 0.01) { l.cesta = 0; l.combustivel = 0; }
        else if (d2 > 0) l.extrasD.push({ desc: 'Ajuste conforme a folha', valor: d2 });
        else l.extrasP.push({ desc: 'Ajuste conforme a folha', valor: -d2 });
      }
    }
    return l;
  }

  /* No navegador: lê o arquivo PDF com o pdf.js (pasta vendor) */
  function lerArquivo(arquivo) {
    var base = (typeof document !== 'undefined' && document.baseURI) || (typeof location !== 'undefined' ? location.href : '');
    return import(new URL('vendor/pdf.min.mjs', base).href).then(function (pdfjs) {
      pdfjs.GlobalWorkerOptions.workerSrc = new URL('vendor/pdf.worker.min.mjs', base).href;
      return arquivo.arrayBuffer().then(function (buf) {
        return pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;
      }).then(function (doc) {
        var tarefas = [];
        for (var p = 1; p <= doc.numPages; p++) {
          tarefas.push(doc.getPage(p).then(function (pg) { return pg.getTextContent(); }).then(function (tc) {
            return tc.items.map(function (i) { return { s: i.str, x: i.transform[4], y: i.transform[5], w: i.width }; });
          }));
        }
        return Promise.all(tarefas);
      });
    }).then(lerPaginas);
  }

  var api = { norm: norm, titulo: titulo, separarNome: separarNome, lerPaginas: lerPaginas,
    interpretar: interpretar, paraLancamento: paraLancamento, lerArquivo: lerArquivo };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LeitorPDF = api;
})(typeof self !== 'undefined' ? self : this);
