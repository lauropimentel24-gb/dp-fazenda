/* Folha da Fazenda — regras de cálculo (sem tela). Usado pelo app e pelos testes. */
(function (root) {
  'use strict';

  var MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho',
    'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

  var CONFIG_PADRAO = {
    empresa: 'AMG AGRONEGÓCIO',
    documento: '',
    endereco: '',
    lotacao: '',         // aparece no contracheque quando o funcionário não tem lotação própria
    responsaveis: '',
    diaria: 75,          // diária normal
    band: 80,            // diária banderando coco
    carrada: 60,         // carrada de coco
    he: 75,              // valor de 1 diária de hora extra
    horasPorDiaria: 8,   // quantas horas extras valem 1 diária
    cesta: 150,
    combustivel: 50,
    adiantamento: 700,
    diasUteis: 25,
    arredondar: true,    // corta os centavos (igual à folha em papel: 2,5 × 75 = 187)
    pagarAtestado: false, // dias de atestado viram diária paga?
    folgaDomingo: true   // domingo sem marca não conta como dia esquecido
  };

  /* Lê número escrito do jeito brasileiro ou americano: "1.875,00", "R$ 1,662.00", "2,5", "81.5" */
  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (v == null) return 0;
    var s = String(v).replace(/R\$/gi, '').replace(/\s/g, '').replace(/[^\d.,-]/g, '');
    if (!s || s === '-') return 0;
    var neg = s.charAt(0) === '-';
    s = s.replace(/-/g, '');
    var lc = s.lastIndexOf(','), ld = s.lastIndexOf('.');
    if (lc >= 0 && ld >= 0) {
      var dec = lc > ld ? ',' : '.';
      var mil = dec === ',' ? '.' : ',';
      s = s.split(mil).join('').replace(dec, '.');
    } else if (lc >= 0 || ld >= 0) {
      var sep = lc >= 0 ? ',' : '.';
      var p = s.split(sep);
      if (p.length > 2) s = p.join('');
      else if (p[1].length === 3 && p[0].length > 0 && p[0] !== '0') s = p.join(''); // 1.875 = mil
      else s = p[0] + '.' + p[1];
    }
    var n = parseFloat(s);
    if (!isFinite(n)) return 0;
    return neg ? -n : n;
  }

  function r2(x) { return Math.round((x + Number.EPSILON) * 100) / 100; }

  var fmtBRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  function brl(v) { return fmtBRL.format(r2(num(v))).replace(/ /g, ' '); }
  function valor(v) { return r2(num(v)).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function qtd(v) { return r2(num(v)).toLocaleString('pt-BR', { maximumFractionDigits: 2 }); }

  function compLabel(comp) {
    var a = String(comp).split('-');
    return MESES[Number(a[1]) - 1] + ' de ' + a[0];
  }
  function compCurta(comp) {
    var a = String(comp).split('-');
    return MESES[Number(a[1]) - 1] + '/' + a[0];
  }
  function compSomar(comp, n) {
    var a = String(comp).split('-');
    var d = new Date(Number(a[0]), Number(a[1]) - 1 + n, 1);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  }
  function dataBR(iso) {
    if (!iso) return '';
    var a = String(iso).split('-');
    return a.length === 3 ? a[2] + '/' + a[1] + '/' + a[0] : iso;
  }

  /* Taxa do funcionário: a dele se tiver, senão a padrão da fazenda */
  function taxa(func, cfg, campo) {
    var v = func && func[campo];
    return v === '' || v == null ? num(cfg[campo]) : num(v);
  }

  /* Lançamento novo de um funcionário para um mês. Guarda os valores (t) usados naquele mês,
     assim mudar a diária no futuro não altera meses antigos. */
  function novoLanc(func, cfg) {
    return {
      fid: func.id,
      t: {
        tipo: func.tipo === 'mensal' ? 'mensal' : 'diaria',
        salario: num(func.salario),
        diaria: taxa(func, cfg, 'diaria'),
        band: taxa(func, cfg, 'band'),
        carrada: taxa(func, cfg, 'carrada'),
        he: taxa(func, cfg, 'he')
      },
      dias: 0, band: 0, carradas: 0,
      faltas: 0, atestado: 0, ferias: 0,
      horasHE: 0, diariasHE: 0,
      ajuda: 0,
      cesta: taxa(func, cfg, 'cesta'),
      combustivel: taxa(func, cfg, 'combustivel'),
      adiantamento: taxa(func, cfg, 'adiantamento'),
      emprestimo: 0, vales: 0,
      extrasP: [], extrasD: [],
      obs: '', avisos: []
    };
  }

  function pagamentosRegistrados(l) {
    return Array.isArray(l && l.pagamentos) ? l.pagamentos : [];
  }
  function totalPagamentos(l) {
    return r2(pagamentosRegistrados(l).reduce(function (total, pag) {
      return total + num(pag && pag.valor);
    }, 0));
  }

  /* O cálculo da folha de um funcionário. */
  function calcular(l, cfg) {
    cfg = cfg || CONFIG_PADRAO;
    var t = l.t || {};
    var corta = function (v) { return cfg.arredondar ? Math.floor(v + 1e-6) : r2(v); };
    var P = [], D = [];
    // cod = código da verba no contracheque (como no modelo de recibo de pagamento)
    function addP(grupo, cod, desc, ref, v) { v = r2(v); if (v) P.push({ grupo: grupo, cod: cod, desc: desc, ref: ref || '', valor: v }); }
    function addD(cod, desc, ref, v) { v = r2(v); if (v) D.push({ cod: cod, desc: desc, ref: ref || '', valor: v }); }
    var dias = function (n) { return qtd(n) + ' dia(s)'; };
    var mensal = t.tipo === 'mensal';

    if (mensal) addP('base', '001', 'Salário mensal', num(l.dias) ? dias(l.dias) : '', num(t.salario));
    else addP('base', '001', 'Diária normal (' + brl(t.diaria) + ')', dias(l.dias), num(l.dias) * num(t.diaria));

    if (cfg.pagarAtestado && !mensal && num(l.atestado))
      addP('base', '002', 'Dias de atestado pagos (' + brl(t.diaria) + ')', dias(l.atestado), num(l.atestado) * num(t.diaria));

    addP('adic', '003', 'Diária banderando coco (' + brl(t.band) + ')', dias(l.band), num(l.band) * num(t.band));
    addP('adic', '004', 'Carrada de coco (' + brl(t.carrada) + ')', qtd(l.carradas) + ' carrada(s)', num(l.carradas) * num(t.carrada));
    addP('adic', '005', 'Horas extras' + (num(l.horasHE) ? ' - ' + qtd(l.horasHE) + ' h' : '') + ' (' + brl(t.he) + ' a diária)', qtd(l.diariasHE) + ' diária(s)', corta(num(l.diariasHE) * num(t.he)));
    addP('adic', '006', 'Ajuda', '', num(l.ajuda));
    (l.extrasP || []).forEach(function (e, i) { addP('adic', String(10 + i).padStart(3, '0'), e.desc || 'Outro provento', '', num(e.valor)); });
    addP('benef', '020', 'Cesta básica', '', num(l.cesta));
    addP('benef', '021', 'Vale combustível', '', num(l.combustivel));

    addD('101', 'Empréstimo', '', num(l.emprestimo));
    addD('102', 'Vales / compras', '', num(l.vales));
    (l.extrasD || []).forEach(function (e, i) { addD(String(110 + i), e.desc || 'Outro desconto', '', num(e.valor)); });

    var soma = function (arr, g) {
      return r2(arr.reduce(function (s, x) { return s + (g && x.grupo !== g ? 0 : x.valor); }, 0));
    };
    // Adiantamento fica separado dos descontos: é dinheiro que o funcionário já recebeu antes.
    var totalP = soma(P), totalD = soma(D), adiant = r2(num(l.adiantamento) + totalPagamentos(l));
    return {
      proventos: P, descontos: D, adiantamento: adiant,
      base: soma(P, 'base'), adicionais: soma(P, 'adic'), beneficios: soma(P, 'benef'),
      totalP: totalP, totalD: totalD, liquido: r2(totalP - adiant - totalD)
    };
  }

  /* Valor por extenso, para o recibo. */
  function extenso(v) {
    v = r2(Math.abs(num(v)));
    var reais = Math.floor(v), cent = Math.round((v - reais) * 100);
    var U = ['zero', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze',
      'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
    var Dz = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
    var C = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos',
      'oitocentos', 'novecentos'];
    function ate999(n) {
      if (n === 100) return 'cem';
      var c = Math.floor(n / 100), r = n % 100, p = [];
      if (c) p.push(C[c]);
      if (r) p.push(r < 20 ? U[r] : Dz[Math.floor(r / 10)] + (r % 10 ? ' e ' + U[r % 10] : ''));
      return p.join(' e ');
    }
    function inteiro(n) {
      if (!n) return 'zero';
      var mi = Math.floor(n / 1e6), mil = Math.floor((n % 1e6) / 1000), r = n % 1000, p = [];
      if (mi) p.push(mi === 1 ? 'um milhão' : ate999(mi) + ' milhões');
      if (mil) p.push(mil === 1 ? 'mil' : ate999(mil) + ' mil');
      if (r) {
        if (p.length && (r < 100 || r % 100 === 0)) p.push('e ' + ate999(r));
        else p.push(ate999(r));
      }
      return p.join(' ');
    }
    var out = '';
    if (reais) out = inteiro(reais) + (reais % 1e6 === 0 ? ' de reais' : (reais === 1 ? ' real' : ' reais'));
    if (cent) out += (out ? ' e ' : '') + ate999(cent) + (cent === 1 ? ' centavo' : ' centavos');
    return out || 'zero real';
  }

  /* ---------- Lista de presença ----------
     Marcas de cada dia: P = veio (diária normal), B = banderando coco, F = falta, D = doente/atestado, E = férias */
  var MARCAS = {
    P: { curta: 'P', nome: 'Veio', longo: 'Veio trabalhar' },
    B: { curta: 'B', nome: 'Coco', longo: 'Banderando coco' },
    F: { curta: 'F', nome: 'Falta', longo: 'Faltou' },
    D: { curta: 'D', nome: 'Doente', longo: 'Doente / atestado' },
    E: { curta: 'FÉ', nome: 'Férias', longo: 'Férias' }
  };
  function diasNoMes(comp) { var a = String(comp).split('-'); return new Date(Number(a[0]), Number(a[1]), 0).getDate(); }
  function diaSemana(comp, dia) { var a = String(comp).split('-'); return new Date(Number(a[0]), Number(a[1]) - 1, dia).getDay(); } // 0 = domingo
  /* Diárias de hora extra pelas horas: cada 8 h (ajustável) = 1 diária, contando de meia em meia diária */
  function sugestaoHE(horas, cfg) { var hp = num((cfg || CONFIG_PADRAO).horasPorDiaria) || 8; return Math.floor(num(horas) / hp * 2 + 1e-9) / 2; }
  /* Soma o mês de um funcionário. marcas: { '1': 'P', '2': 'F', ... }  horas: { '1': 2, ... } */
  function contarPresenca(marcas, horas) {
    var r = { dias: 0, band: 0, faltas: 0, atestado: 0, ferias: 0, horasHE: 0, marcados: 0 };
    var campo = { P: 'dias', B: 'band', F: 'faltas', D: 'atestado', E: 'ferias' };
    Object.keys(marcas || {}).forEach(function (d) { var k = campo[marcas[d]]; if (k) { r[k]++; r.marcados++; } });
    Object.keys(horas || {}).forEach(function (d) { r.horasHE += num(horas[d]); });
    r.horasHE = r2(r.horasHE);
    return r;
  }

  var api = {
    MARCAS: MARCAS, diasNoMes: diasNoMes, diaSemana: diaSemana, sugestaoHE: sugestaoHE, contarPresenca: contarPresenca,
    MESES: MESES, CONFIG_PADRAO: CONFIG_PADRAO,
    num: num, r2: r2, brl: brl, valor: valor, qtd: qtd,
    compLabel: compLabel, compCurta: compCurta, compSomar: compSomar, dataBR: dataBR,
    pagamentosRegistrados: pagamentosRegistrados, totalPagamentos: totalPagamentos,
    taxa: taxa, novoLanc: novoLanc, calcular: calcular, extenso: extenso
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Folha = api;
})(typeof self !== 'undefined' ? self : this);
