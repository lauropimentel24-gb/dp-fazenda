/* DP — folha, frequência, equipe, navegação e compatibilidade com a Folha da Fazenda. */
(function () {
  'use strict';
  var F = window.Folha, LP = window.LeitorPDF, DP = window.DP, DPDados = window.DPDados;
  var num = F.num, brl = F.brl, qtd = F.qtd;
  var CHAVE = 'folhaFazenda.v1';
  var usar = function (nome) {
    return (window.claude && typeof window.claude.use === 'function') ? window.claude.use(nome).catch(function () { return null; }) : Promise.resolve(null);
  };

  /* ---------- Dados ---------- */
  function mesPadrao() { return mesAtual(); }
  function vazio() { return { app: 'folha-fazenda', versao: 1, config: Object.assign({}, F.CONFIG_PADRAO), funcionarios: [], meses: {} }; }
  var db = vazio();
  var ui = { comp: mesPadrao(), duasVias: true };
  try { Object.assign(ui, JSON.parse(localStorage.getItem(CHAVE + '.ui')) || {}); } catch (e) {}
  function salvarUI() { try { localStorage.setItem(CHAVE + '.ui', JSON.stringify(ui)); } catch (e) {} }

  /* Texto estável de um objeto (chaves em ordem), para saber se algo mudou de verdade */
  function estavel(v) {
    if (Array.isArray(v)) return '[' + v.map(estavel).join(',') + ']';
    if (v && typeof v === 'object') return '{' + Object.keys(v).sort().filter(function (k) { return v[k] !== undefined; })
      .map(function (k) { return JSON.stringify(k) + ':' + estavel(v[k]); }).join(',') + '}';
    return JSON.stringify(v === undefined ? null : v);
  }
  var banco = { api: null, modo: 'carregando', visto: {}, fila: Promise.resolve(), t: null, ok: { geral: false, meses: false } };
  function documentos() {
    var d = { 'folha/geral': { config: db.config, funcionarios: db.funcionarios } };
    Object.keys(db.meses).forEach(function (c) { d['meses/' + c] = db.meses[c]; });
    return d;
  }
  function erroBanco(e) {
    var c = e && e.code;
    if (c === 'quota_exceeded') aviso('O espaço de dados do artefato está cheio. Baixe uma cópia e apague meses antigos.');
    else if (c === 'invalid_argument') aviso('Você não tem permissão para salvar aqui. Peça acesso de Editor ao dono.');
    else aviso('Não consegui salvar agora. Confira a internet e tente de novo.');
  }
  function enviar() {
    if (!banco.api) return;
    var docs = documentos();
    Object.keys(docs).forEach(function (p) {
      var txt = estavel(docs[p]);
      if (banco.visto[p] === txt) return;
      banco.visto[p] = txt;
      var corpo = JSON.parse(txt);
      banco.fila = banco.fila.then(function () { return banco.api.doc(p).set(corpo); })
        .catch(function (e) { delete banco.visto[p]; erroBanco(e); });
    });
    Object.keys(banco.visto).forEach(function (p) {
      if (docs[p] || p.indexOf('meses/') !== 0) return;
      delete banco.visto[p];
      banco.fila = banco.fila.then(function () { return banco.api.doc(p).delete(); }).catch(erroBanco);
    });
  }
  var rede = { revisao: 0, pendentes: 0, falha: false, fila: Promise.resolve(), leitura: false };

  function salvarNaRede() {
    var estado = JSON.parse(JSON.stringify(db));
    rede.pendentes++;
    rede.fila = rede.fila.then(async function () {
      if (rede.falha) return;
      try {
        rede.revisao = (await DPDados.salvarFolha(rede.revisao, estado)).revisao;
      } catch (erro) {
        rede.falha = true;
        mostrarFalhaRede();
        aviso(erro.message);
      }
    }).finally(function () { rede.pendentes--; });
    return true;
  }

  function mostrarFalhaRede() {
    var t = $('#tela');
    if (rede.falha && !$('#dp-conflito', t)) {
      t.insertAdjacentHTML('afterbegin', '<div id="dp-conflito" class="alerta" role="alert"><b>Alterações pendentes nesta sessão.</b> ' +
        'Baixe uma cópia para guardar o que foi digitado. Abra o DP novamente para atualizar a folha compartilhada. ' +
        '<button data-acao="baixar-backup" class="btn peq">Baixar cópia</button></div>');
    }
  }

  async function lerFolhaRede(inicio) {
    if (rede.leitura || rede.pendentes || rede.falha) return;
    rede.leitura = true;
    var anterior = rede.revisao;
    try {
      var snapshot = await DPDados.folha();
      if (!inicio && (dlg.open || rede.pendentes || anterior !== rede.revisao || anterior === snapshot.revisao)) return;
      rede.revisao = snapshot.revisao;
      banco.modo = 'rede';
      if (snapshot.dados) {
        db = snapshot.dados;
        db.config = Object.assign({}, F.CONFIG_PADRAO, db.config);
      } else db = vazio();
      garantirCodigos();
      render();
    } catch (erro) {
      if (inicio) {
        banco.modo = 'rede-indisponivel';
        render();
      }
    } finally { rede.leitura = false; }
  }

  function salvar() {
    if (banco.modo === 'rede') return salvarNaRede();
    if (banco.modo === 'nuvem') { clearTimeout(banco.t); banco.t = setTimeout(enviar, 300); return true; }
    try {
      localStorage.setItem(CHAVE, JSON.stringify(db));
      $('#falha-local').hidden = true;
      return true;
    } catch (e) {
      $('#falha-local').hidden = false;
      aviso('Não consegui salvar neste aparelho. Baixe uma cópia de segurança.');
      return false;
    }
  }
  function modoLocal() {
    if (banco.modo === 'local') return;
    banco.modo = 'local';
    try {
      var d = JSON.parse(localStorage.getItem(CHAVE));
      if (d && d.app === 'folha-fazenda') { db = d; delete db.ui; db.config = Object.assign({}, F.CONFIG_PADRAO, d.config); }
    } catch (e) {}
    garantirCodigos();
    render();
  }
  function quandoPronto() {
    if (banco.modo === 'carregando' && banco.ok.geral && banco.ok.meses) { banco.modo = 'nuvem'; clearTimeout(banco.limite); garantirCodigos(); }
    if (banco.modo === 'nuvem') render();
  }
  function erroLeitura(e) {
    if (banco.modo === 'carregando') { aviso('Não consegui abrir os dados salvos. As mudanças vão ficar só neste aparelho.'); modoLocal(); }
    else if (e && e.code !== 'revoked') aviso('A conexão com os dados caiu. Recarregue a página.');
  }
  function iniciarBanco() {
    if (DPDados.compartilhado) {
      lerFolhaRede(true);
      setInterval(function () {
        if (!document.hidden && !dlg.open && !document.activeElement.matches('input, select, textarea')) lerFolhaRede(banco.modo === 'rede-indisponivel');
      }, 8000);
      return;
    }
    if (!(window.claude && typeof window.claude.use === 'function')) { modoLocal(); return; }
    banco.limite = setTimeout(function () { if (banco.modo === 'carregando') aviso('Os dados estão demorando para carregar… confira a internet.'); }, 10000);
    usar('db').then(function (api) {
      if (!api) { clearTimeout(banco.limite); modoLocal(); return; }
      banco.api = api;
      api.doc('folha/geral').onSnapshot(function (snap) {
        if (snap.exists) {
          var txt = estavel(snap.data());
          if (txt !== banco.visto['folha/geral']) {
            banco.visto['folha/geral'] = txt;
            var d = JSON.parse(txt);
            db.config = Object.assign({}, F.CONFIG_PADRAO, d.config);
            db.funcionarios = d.funcionarios || [];
          }
        }
        banco.ok.geral = true; quandoPronto();
      }, erroLeitura);
      api.collection('meses').onSnapshot(function (q) {
        q.docChanges().forEach(function (ch) {
          var p = 'meses/' + ch.doc.id;
          if (ch.type === 'removed') { delete db.meses[ch.doc.id]; delete banco.visto[p]; return; }
          var txt = estavel(ch.doc.data());
          if (txt !== banco.visto[p]) { banco.visto[p] = txt; db.meses[ch.doc.id] = JSON.parse(txt); }
        });
        banco.ok.meses = true; quandoPronto();
      }, erroLeitura);
    });
  }

  var cfg = function () { return db.config; };
  var comp = function () { return ui.comp; };
  function pagamentoPadrao(c) { var p = F.compSomar(c, 1); return p + '-05'; }
  function mesDe(c, criar) {
    if (!db.meses[c] && criar) db.meses[c] = { pagamento: pagamentoPadrao(c), lanc: {}, ordem: [] };
    return db.meses[c];
  }
  function func(id) { return db.funcionarios.find(function (f) { return f.id === id; }); }
  /* Código (matrícula) de 6 dígitos, como no contracheque: 000001, 000002… */
  function proximoCodigo() {
    var max = db.funcionarios.reduce(function (mx, f) { var n = parseInt(f.codigo, 10); return isFinite(n) && n > mx ? n : mx; }, 0);
    return String(max + 1).padStart(6, '0');
  }
  function garantirCodigos() {
    var mudou = false;
    db.funcionarios.forEach(function (f) { if (!f.codigo) { f.codigo = proximoCodigo(); mudou = true; } });
    if (mudou) salvar();
  }
  function uid() { return 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function nomeCompleto(f, l) {
    if (f) return f.nome + (f.apelido ? ' (' + f.apelido + ')' : '');
    return (l && l.nome) || 'Funcionário removido';
  }
  function lancsDoMes(c) {
    var m = mesDe(c);
    if (!m) return [];
    var ids = (m.ordem || []).filter(function (id) { return m.lanc[id]; });
    Object.keys(m.lanc).forEach(function (id) { if (ids.indexOf(id) < 0) ids.push(id); });
    return ids.map(function (id) { var l = m.lanc[id]; return { f: func(id), l: l, c: F.calcular(l, cfg()) }; });
  }
  function incluir(c, f) {
    var m = mesDe(c, true);
    var l = F.novoLanc(f, cfg());
    l.nome = nomeCompleto(f);
    m.lanc[f.id] = l;
    if ((m.ordem || (m.ordem = [])).indexOf(f.id) < 0) m.ordem.push(f.id);
    return l;
  }

  /* ---------- Utilidades ---------- */
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var tAviso;
  function aviso(msg) { var a = $('#aviso'); a.textContent = msg; a.classList.add('on'); clearTimeout(tAviso); tAviso = setTimeout(function () { a.classList.remove('on'); }, 3200); }
  function plural(n, um, varios) { return qtd(n) + ' ' + (num(n) === 1 ? um : varios); }
  function ic(nome) {
    var p = {
      pdf: '<path d="M6 2h9l5 5v15H6zM14 2v6h6M9 13h6M9 17h6"/>',
      mao: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/>',
      imp: '<path d="M7 9V3h10v6M7 17H4v-7h16v7h-3M7 14h10v7H7z"/>',
      copiar: '<path d="M9 9h11v11H9zM5 15H4V4h11v1"/>',
      baixar: '<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>',
      enviar: '<path d="M4 12l16-8-6 16-3-7z"/>',
      mais: '<path d="M12 5v14M5 12h14"/>',
      abrir: '<path d="M4 20V6h7l2 2h7v12zM12 11v6M9 14l3-3 3 3"/>',
      camera: '<path d="M3 8h4l2-3h6l2 3h4v12H3z"/><circle cx="12" cy="13.5" r="3.5"/>',
      grade: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M3 14.5h18M9 4v16M15 4v16"/>',
      lista: '<path d="M8 6h13M8 12h13M8 18h13"/><path d="M3.5 6l1 1 2-2M3.5 12l1 1 2-2M3.5 18l1 1 2-2"/>',
      pix: '<path d="M12 2.5l9.5 9.5-9.5 9.5L2.5 12z"/><path d="M8 12h8"/>',
      cadeado: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'
    }[nome];
    return '<svg viewBox="0 0 24 24" aria-hidden="true">' + p + '</svg>';
  }

  /* ---------- Diálogo ---------- */
  var dlg = $('#dlg'), dlg2 = $('#dlg2');
  /* Pergunta "sim ou não" desenhada pelo app (o Claude bloqueia o confirm do navegador) */
  function perguntar(msg, sim) {
    return new Promise(function (ok) {
      dlg2.innerHTML = '<div class="dlg-corpo"><p class="pergunta">' + esc(msg) + '</p><div class="btns">' +
        '<button class="btn" data-r="0">Não, voltar</button><button class="btn prim" data-r="1">' + esc(sim || 'Sim') + '</button></div></div>';
      var fim = function (r) { dlg2.onclick = null; dlg2.oncancel = null; if (dlg2.open) dlg2.close(); ok(r); };
      dlg2.onclick = function (e) { var b = e.target.closest('[data-r]'); if (b) fim(b.dataset.r === '1'); };
      dlg2.oncancel = function (e) { e.preventDefault(); fim(false); };
      if (dlg2.showModal) dlg2.showModal(); else dlg2.setAttribute('open', '');
    });
  }
  function abrirDlg(titulo, corpo, rodape) {
    dlg.innerHTML = '<div class="dlg-cab"><h2 id="dlg-titulo">' + esc(titulo) + '</h2>' +
      '<button class="dlg-fechar" data-acao="fechar" aria-label="Fechar">✕</button></div>' +
      '<div class="dlg-corpo">' + corpo + '</div>' + (rodape ? '<div class="dlg-rodape">' + rodape + '</div>' : '');
    if (!dlg.open) { if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', ''); }
    dlg.scrollTop = 0;
  }
  function fecharDlg(forcar) {
    if (!forcar && edicao && edicao.sujo) {
      perguntar('Sair sem salvar as mudanças deste funcionário?', 'Sair sem salvar').then(function (ok) { if (ok) fecharDlg(true); });
      return;
    }
    edicao = null;
    if (dlg.close) dlg.close(); else dlg.removeAttribute('open');
    dlg.innerHTML = '';
  }
  dlg.addEventListener('cancel', function (e) { e.preventDefault(); fecharDlg(); });

  /* ---------- Navegação ---------- */
  function aba() { var h = location.hash.slice(1); return Object.hasOwn(DP.paginas, h) ? h : 'inicio'; }
  function navFolha(a) {
    return '<nav class="dp-tabs dp-folha-nav" aria-label="Rotinas da folha">' +
      [['folha', 'Resumo da folha'], ['lancar', 'Lançamentos'], ['recibos', 'Contracheques'], ['pagar', 'Pagamentos']].map(function (x) {
        return '<a href="#' + x[0] + '"' + (a === x[0] ? ' aria-current="page"' : '') + '>' + x[1] + '</a>';
      }).join('') + '</nav>';
  }
  function render() {
    $('#topo-empresa').textContent = cfg().empresa || 'Sua fazenda';
    $('#mes-nome').textContent = F.compLabel(comp());
    var a = aba();
    $('#dp-pagina').textContent = DP.paginas[a];
    var folha = ['folha', 'pagar', 'lancar', 'recibos'].indexOf(a) >= 0;
    var na = folha ? 'folha' : a;
    $$('.abas a, .dp-nav-mobile a').forEach(function (x) { if (x.dataset.aba === na) x.setAttribute('aria-current', 'page'); else x.removeAttribute('aria-current'); });
    if (banco.modo !== 'carregando') $('.abas a[data-aba=presenca]').classList.toggle('ponto', diasEsquecidos(comp()).length > 0);
    var t = $('#tela');
    if (banco.modo === 'rede-indisponivel') {
      t.innerHTML = '<p class="alerta">Servidor do DP indisponível. Confira se o computador que executa o DP está ligado e conectado à rede.</p>';
      return;
    }
    if (banco.modo === 'carregando') { t.innerHTML = '<div class="vazio"><h2>Carregando os dados…</h2></div>'; return; }
    var telas = { inicio: DP.inicio, presenca: telaPresenca, pagar: telaPagar, lancar: telaLancar, folha: telaFolha, recibos: telaRecibos, equipe: telaEquipe, ajustes: telaAjustes, ajuda: telaAjuda, relatorios: DP.relat, 'vale-combustivel': DPVale.tela };
    menu.classList.toggle('atual', !$('.dp-nav-mobile a[aria-current="page"]'));
    t.innerHTML = (folha ? navFolha(a) : '') + (telas[a] ? telas[a]() : DP.tela(a));
    mostrarFalhaRede();
    var cr = $('.conf-rolar');
    if (cr && cr.dataset.ir) { var th = cr.querySelector('thead th.atual'); if (th) cr.scrollLeft = Math.max(0, th.offsetLeft + th.offsetWidth * 2 - cr.clientWidth); }
  }
  var menu = $('#menu-dp'), sombra = $('.dp-shade'), lateral = $('#dp-sidebar');
  var telaMovel = matchMedia('(max-width: 850px)');
  function menuAberto(aberto) {
    lateral.classList.toggle('dp-open', aberto);
    lateral.inert = telaMovel.matches && !aberto;
    sombra.hidden = !aberto;
    menu.setAttribute('aria-expanded', String(aberto));
    menu.setAttribute('aria-label', aberto ? 'Fechar menu' : 'Abrir menu');
  }
  menuAberto(false);
  telaMovel.addEventListener('change', function () { menuAberto(false); });
  menu.onclick = function () {
    menuAberto(sombra.hidden);
    if (!sombra.hidden) $('.abas a[aria-current="page"]')?.focus();
  };
  sombra.onclick = function () { menuAberto(false); menu.focus(); };
  lateral.addEventListener('click', function (e) { if (e.target.closest('a') && telaMovel.matches) { menuAberto(false); $('#tela').focus({ preventScroll: true }); } });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !sombra.hidden) { menuAberto(false); menu.focus(); } });
  window.addEventListener('hashchange', function () { menuAberto(false); render(); window.scrollTo(0, 0); });
  $('#mes-ant').onclick = function () { ui.comp = F.compSomar(comp(), -1); ui.dia = 0; salvarUI(); render(); };
  $('#mes-prox').onclick = function () { ui.comp = F.compSomar(comp(), 1); ui.dia = 0; salvarUI(); render(); };

  /* ---------- Lista de presença ---------- */
  var SEMANA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
  var ORDEM_MARCAS = ['P', 'B', 'F', 'D', 'E'];
  function mesAtual() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); }
  function diaAtual() {
    var c = comp(), n = F.diasNoMes(c), d = Math.round(num(ui.dia));
    if (!d) d = c === mesAtual() ? new Date().getDate() : 1;
    return Math.min(Math.max(d, 1), n);
  }
  function ativoAgora(f) {
    var hoje = hojeISO();
    return f.ativo !== false && (!f.admissao || f.admissao <= hoje) && (!f.desligamento || f.desligamento >= hoje);
  }
  function ativos(competencia) {
    var c = competencia || comp();
    return db.funcionarios.filter(function (f) {
      return (!f.admissao || f.admissao <= c + '-31') && (f.desligamento ? f.desligamento >= c + '-01' : f.ativo !== false);
    });
  }
  function marcasDe(m, fid) { return (m && m.pres && m.pres[fid]) || {}; }
  function horasDe(m, fid) { return (m && m.presHE && m.presHE[fid]) || {}; }
  /* Passa o que foi marcado na lista para o lançamento do mês (dias, faltas, doente, férias, horas extras) */
  function aplicarPresenca(c, fid) {
    var m = mesDe(c, true), f = func(fid), l = m.lanc[fid];
    var r = F.contarPresenca(marcasDe(m, fid), horasDe(m, fid));
    var tem = r.marcados || r.horasHE;
    if (!l) { if (!tem || !f) return; l = incluir(c, f); }
    if (!tem) {
      if (l.dePresenca) { ['dias', 'band', 'faltas', 'atestado', 'ferias', 'horasHE'].forEach(function (k) { l[k] = 0; }); if (!l.heManual) l.diariasHE = 0; l.dePresenca = false; }
      return;
    }
    l.dias = r.dias; l.band = r.band; l.faltas = r.faltas; l.atestado = r.atestado; l.ferias = r.ferias; l.horasHE = r.horasHE;
    if (!l.heManual) l.diariasHE = F.sugestaoHE(r.horasHE, cfg());
    l.dePresenca = true;
  }
  function diasParaPresenca(r, cod) {
    var f = func(r.pessoa);
    if (!f) return [];
    var ini = Date.parse(r.inicio + 'T12:00:00Z'), fim = Date.parse(r.fim + 'T12:00:00Z');
    if (!Number.isFinite(ini) || !Number.isFinite(fim) || fim - ini > 732 * 86400000) return [];
    var dias = [];
    for (var instante = ini; instante <= fim; instante += 86400000) {
      var iso = new Date(instante).toISOString().slice(0, 10), c = iso.slice(0, 7), d = Number(iso.slice(8));
      var m = mesDe(c), l = m && m.lanc[f.id];
      var frequenciaManual = l && !l.dePresenca && ['dias', 'band', 'faltas', 'atestado', 'ferias', 'horasHE'].some(function (k) { return num(l[k]) !== 0; });
      if (fechado(c) || folga(m, d) || (cfg().folgaDomingo !== false && F.diaSemana(c, d) === 0) ||
          (f.admissao && iso < f.admissao) || (f.desligamento && iso > f.desligamento) ||
          frequenciaManual || marcasDe(m, f.id)[d] || horasDe(m, f.id)[d]) continue;
      dias.push({ c: c, d: d, cod: cod });
    }
    return dias;
  }
  async function registrarPeriodoNaPresenca(r, cod) {
    if (rede.falha) { aviso('Atualize a folha compartilhada para lançar a presença.'); return; }
    var dias = diasParaPresenca(r, cod);
    if (!dias.length) { aviso('Nenhum dia elegível. Confira as datas, as marcações e a situação da folha.'); return; }
    var rotulo = cod === 'D' ? 'Doente' : 'Férias';
    if (!await perguntar('Lançar ' + plural(dias.length, 'dia como', 'dias como') + ' ' + rotulo + '? O DP usa dias sem marcação, em competências abertas, dentro do vínculo. A folha será recalculada nesses meses.', 'Lançar na presença')) return;
    if (estavel(dias) !== estavel(diasParaPresenca(r, cod))) {
      aviso('Os dias elegíveis mudaram. Confira o período e tente novamente.');
      return;
    }
    var competencias = new Set();
    dias.forEach(function (x) {
      var m = mesDe(x.c, true);
      var p = m.pres || (m.pres = {});
      (p[r.pessoa] || (p[r.pessoa] = {}))[x.d] = x.cod;
      competencias.add(x.c);
    });
    competencias.forEach(function (c) { aplicarPresenca(c, r.pessoa); });
    if (salvar()) { fecharDlg(true); render(); aviso(plural(dias.length, 'dia lançado.', 'dias lançados.')); }
  }
  function marcar(fid, dia, cod) {
    var c = comp(), m = mesDe(c, true), pres = m.pres || (m.pres = {}), p = pres[fid] || (pres[fid] = {});
    if (cod === '' || p[dia] === cod) delete p[dia]; else p[dia] = cod;
    if (!Object.keys(p).length) delete pres[fid];
    aplicarPresenca(c, fid);
  }
  function mudarHora(fid, dia, delta) {
    var c = comp(), m = mesDe(c, true), ph = m.presHE || (m.presHE = {}), h = ph[fid] || (ph[fid] = {});
    var v = Math.max(0, num(h[dia]) + delta);
    if (v) h[dia] = v; else delete h[dia];
    if (!Object.keys(h).length) delete ph[fid];
    aplicarPresenca(c, fid);
  }
  function nomeDia(c, d) { var a = c.split('-'); return SEMANA[F.diaSemana(c, d)] + ', ' + String(d).padStart(2, '0') + '/' + a[1]; }
  function hojeISO() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function fechado(c) { var m = mesDe(c || comp()); return !!(m && m.fechado); }
  function folga(m, d) { return !!(m && m.folgas && m.folgas[d]); }
  /* Dias que já passaram e ficaram sem marcar a presença de alguém */
  function diasEsquecidos(c) {
    var m = mesDe(c), n = F.diasNoMes(c), lista = ativos(c), hoje = mesAtual(), out = [];
    if (!lista.length || c > hoje || fechado(c)) return out;
    if (c !== hoje && !(m && m.pres && Object.keys(m.pres).length)) return out; // mês antigo fechado pelo PDF, sem lista de presença
    var lim = c === hoje ? new Date().getDate() - 1 : n;
    for (var d = 1; d <= lim; d++) {
      if (folga(m, d)) continue;
      var devem = lista.filter(function (f) { return podeMarcar(f, c, d); });
      var sem = devem.filter(function (f) { return !marcasDe(m, f.id)[d]; }).length;
      if (!sem) continue;
      if (F.diaSemana(c, d) === 0 && cfg().folgaDomingo !== false && sem === devem.length) continue; // domingo de folga
      out.push({ d: d, sem: sem, todos: sem === devem.length });
    }
    return out;
  }
  function avisoEsquecidos(c, botoes) {
    var esq = diasEsquecidos(c);
    if (!esq.length) return '';
    var mostra = esq.slice(0, 10);
    return '<div class="alerta esquecidos"><b>Faltou marcar a presença em ' + plural(esq.length, 'dia', 'dias') + ':</b><div class="chips">' +
      mostra.map(function (x) {
        var txt = esc(nomeDia(c, x.d).replace(/-feira/, '')) + ' <small>' + (x.todos ? 'ninguém marcado' : x.sem + ' sem marca') + '</small>';
        return botoes ? '<button data-acao="ir-dia" data-d="' + x.d + '">' + txt + '</button>' : '<span>' + txt + '</span>';
      }).join('') + (esq.length > mostra.length ? '<span>e mais ' + (esq.length - mostra.length) + '</span>' : '') + '</div>' +
      '<small>Se ninguém trabalhou no dia (folga ou feriado), abra o dia e toque em "Ninguém trabalhou neste dia".</small></div>';
  }
  function bannerFechado(c) {
    var m = mesDe(c);
    return '<div class="banner-fechado"><span>🔒 <b>' + esc(F.compLabel(c)) + ' está fechado</b> (pago' + (m.fechado.em ? ' em ' + F.dataBR(m.fechado.em) : '') + '). Dá para ver e baixar os PDFs, mas não mudar.</span>' +
      '<span class="btns-linha"><button class="btn peq prim" data-acao="ir-prox-mes">Ir para ' + esc(F.compLabel(F.compSomar(c, 1))) + '</button><button class="btn peq" data-acao="reabrir-mes">Reabrir</button></span></div>';
  }

  function telaPresenca() {
    var c = comp(), m = mesDe(c), d = diaAtual(), n = F.diasNoMes(c), lista = ativos(), hoje = mesAtual();
    var modo = ui.modoPres || (telaMovel.matches ? 'dia' : 'mes');
    var h = '<h1>Lista de presença</h1>' + (modo === 'mes' ?
      '<p class="sub">Verde = veio, vermelho = faltou. Tudo vai sozinho para a folha de ' + esc(F.compLabel(c)) + '.</p>' :
      '<p class="sub">Marque quem veio em cada dia. Os dias, faltas, dias doente e horas extras vão sozinhos para a folha de ' + esc(F.compLabel(c)) + '.</p>');
    if (c !== hoje) h += '<div class="cartao aviso-mes"><span>Você está marcando <b>' + esc(F.compLabel(c)) + '</b>.</span><button class="btn peq" data-acao="ir-mes-atual">Ir para ' + esc(F.compLabel(hoje)) + '</button></div>';
    if (!lista.length) return h + '<div class="vazio"><p>Ainda não há funcionários cadastrados.</p><a class="btn prim" href="#equipe">Cadastrar funcionários</a></div>';
    h += '<div class="modo-pres" role="group" aria-label="Jeito de marcar">' +
      '<button data-acao="modo-pres" data-m="mes" aria-pressed="' + (modo === 'mes') + '">' + ic('grade') + 'Conferência do mês</button>' +
      '<button data-acao="modo-pres" data-m="dia" aria-pressed="' + (modo === 'dia') + '">' + ic('lista') + 'Dia a dia</button></div>';
    if (modo === 'mes') return h + telaConferencia(c, m, lista);
    lista = lista.filter(function (f) { return podeMarcar(f, c, d) || marcasDe(m, f.id)[d]; });
    var marcadosHoje = lista.filter(function (f) { return marcasDe(m, f.id)[d]; }).length;
    var dom = F.diaSemana(c, d) === 0, trav = fechado(c), dis = trav ? ' disabled' : '', ehFolga = folga(m, d);
    if (trav) h += bannerFechado(c);
    else h += avisoEsquecidos(c, true);
    if (foto.ok && !trav) h += '<div class="btns"><button class="btn" data-acao="ler-foto">' + ic('camera') + 'Ler foto da lista de papel</button></div>';
    h += '<div class="dia-nav" role="group" aria-label="Dia">' +
      '<button class="mes-seta" data-acao="dia" data-d="-1" aria-label="Dia anterior"' + (d <= 1 ? ' disabled' : '') + '>‹</button>' +
      '<button class="dia-nome" data-acao="ver-grade" aria-label="Ver o mês inteiro"><small>Dia ' + d + ' de ' + n + (dom ? ' · domingo' : '') + '</small><strong>' + esc(nomeDia(c, d)) + '</strong></button>' +
      '<button class="mes-seta" data-acao="dia" data-d="1" aria-label="Próximo dia"' + (d >= n ? ' disabled' : '') + '>›</button></div>';
    if (ehFolga) h += '<div class="cartao folga-cartao"><b>Dia sem trabalho</b> (folga ou feriado). Ninguém precisa ser marcado.' + (trav ? '' : ' <button class="btn peq" data-acao="folga">Desfazer</button>') + '</div>';
    h += '<div class="pres-barra"><span><b>' + marcadosHoje + '</b> de ' + lista.length + ' marcados neste dia</span>' +
      (marcadosHoje < lista.length && !trav ? '<button class="btn peq prim" data-acao="todos-vieram">✓ Todos os outros vieram</button>' : '') + '</div>';
    h += '<ul class="lista pres">' + lista.map(function (f) {
      var mk = marcasDe(m, f.id)[d] || '', hr = num(horasDe(m, f.id)[d]);
      return '<li class="pres-item' + (mk ? ' tem-' + mk : '') + '"><div class="pres-topo"><b>' + esc(nomeCompleto(f)) + '</b>' +
        '<span class="pres-he" role="group" aria-label="Horas extras de ' + esc(f.nome) + ' neste dia"><small>Hora extra</small>' +
        '<button data-acao="he-dia" data-id="' + esc(f.id) + '" data-d="-1" aria-label="Menos uma hora"' + (hr && !trav ? '' : ' disabled') + '>−</button>' +
        '<b class="' + (hr ? 'on' : '') + '">' + qtd(hr) + ' h</b>' +
        '<button data-acao="he-dia" data-id="' + esc(f.id) + '" data-d="1" aria-label="Mais uma hora"' + dis + '>+</button></span></div>' +
        '<div class="pres-marcas" role="group" aria-label="Presença de ' + esc(f.nome) + '">' + ORDEM_MARCAS.map(function (k) {
          return '<button class="m-' + k + '" data-acao="marcar" data-id="' + esc(f.id) + '" data-m="' + k + '" aria-pressed="' + (mk === k) + '"' + dis + '>' + esc(F.MARCAS[k].nome) + '</button>';
        }).join('') + '</div></li>';
    }).join('') + '</ul>';
    h += '<p class="sub">Tocou errado? Toque de novo no mesmo botão para desmarcar. <b>Coco</b> = diária banderando coco.</p>';
    if (!ehFolga && !trav && !marcadosHoje) h += '<div class="btns"><button class="btn" data-acao="folga">Ninguém trabalhou neste dia (folga ou feriado)</button></div>';

    return h + rodapePresenca(c, m, lista);
  }
  function rodapePresenca(c, m, lista) {
    var h = '';
    // Resumo do mês
    h += '<h2>Resumo de ' + esc(F.compLabel(c)) + '</h2><div class="tabela-rolar"><table class="resumo-pres"><thead><tr><th>Nome</th><th>Veio</th><th>Coco</th><th>Faltas</th><th>Doente</th><th>Férias</th><th>H. extra</th></tr></thead><tbody>' +
      lista.map(function (f) {
        var r = F.contarPresenca(marcasDe(m, f.id), horasDe(m, f.id));
        return '<tr><td>' + esc(f.apelido || f.nome) + '</td><td>' + r.dias + '</td><td>' + r.band + '</td><td>' + r.faltas + '</td><td>' + r.atestado + '</td><td>' + r.ferias + '</td><td>' + qtd(r.horasHE) + ' h</td></tr>';
      }).join('') + '</tbody></table></div>';
    h += '<div class="btns"><button class="btn" data-acao="ver-grade">Ver o mês inteiro (dia a dia)</button>' +
      '<button class="btn" data-acao="pdf-presenca">' + ic('baixar') + 'Baixar lista de presença (PDF)</button>' +
      '<button class="btn" data-acao="pdf-presenca-branco">' + ic('imp') + 'Lista em branco para imprimir</button>' +
      '<a class="btn prim" href="#lancar">Fechar o mês (Lançar) ›</a></div>';
    return h;
  }
  /* ---------- Conferência do mês: todos os nomes × todos os dias, verde = veio, vermelho = faltou ---------- */
  var SEM3 = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  var SIMBOLO = { P: '✓', F: '✗', B: 'C', D: 'D', E: 'FÉ' };
  var PINCEIS = [['auto', 'Veio ✓ / Faltou ✗'], ['B', 'Coco'], ['D', 'Doente'], ['E', 'Férias'], ['X', 'Apagar']];
  function pincel() { return PINCEIS.some(function (p) { return p[0] === ui.pincel; }) ? ui.pincel : 'auto'; }
  function podeMarcar(f, c, d) {
    var iso = c + '-' + String(d).padStart(2, '0');
    return (!f.admissao || f.admissao <= iso) && (!f.desligamento || f.desligamento >= iso);
  }
  function telaConferencia(c, m, lista) {
    var n = F.diasNoMes(c), hoje = mesAtual(), trav = fechado(c), pc = pincel();
    var ultimo = c < hoje ? n : c === hoje ? new Date().getDate() - 1 : 0; // dias que já passaram
    var dHoje = c === hoje ? new Date().getDate() : 0;
    var h = trav ? bannerFechado(c) : '';
    if (foto.ok && !trav) h += '<div class="btns"><button class="btn" data-acao="ler-foto">' + ic('camera') + 'Ler foto da lista de papel</button></div>';
    if (!trav) h += '<p class="conf-dica">Toque no quadrinho: <b>1 toque</b> <span class="mini c-P">✓</span> veio · <b>2 toques</b> <span class="mini c-F">✗</span> faltou · <b>3 toques</b> apaga.' +
      (pc !== 'auto' ? ' <b class="pc-aviso">Agora o toque marca: ' + esc(PINCEIS.filter(function (p) { return p[0] === pc; })[0][1]) + '</b>' : '') + '</p>';
    var cab = '<tr><th class="fixa">Nome</th>';
    for (var d = 1; d <= n; d++) {
      var dw = F.diaSemana(c, d), cinza = dw === 0 || folga(m, d);
      cab += '<th class="' + (cinza ? 'dom' : '') + (d === dHoje ? ' atual' : '') + '"><button data-acao="conf-dia" data-d="' + d + '"' + (trav ? ' disabled' : '') +
        ' aria-label="Dia ' + d + ', ' + SEMANA[dw] + ': marcar todos em branco como veio">' + d + '<small>' + SEM3[dw] + '</small></button></th>';
    }
    cab += '<th class="tot" title="Dias trabalhados">✓</th><th class="tot" title="Faltas">✗</th></tr>';
    var corpo = lista.map(function (f) {
      var mk = marcasDe(m, f.id), hr = horasDe(m, f.id), r = F.contarPresenca(mk, hr);
      var tr = '<tr><th class="fixa" title="' + esc(nomeCompleto(f)) + '">' + esc(f.apelido || f.nome) + '</th>';
      for (var d = 1; d <= n; d++) {
        var k = mk[d] || '', x = num(hr[d]), dw = F.diaSemana(c, d), pode = podeMarcar(f, c, d);
        var livre = folga(m, d) || (dw === 0 && cfg().folgaDomingo !== false);
        var cls = 'cd' + (k ? ' c-' + k : (pode && d <= ultimo && !livre && !trav ? ' pend' : ''));
        tr += '<td class="' + (livre ? 'dom' : '') + (d === dHoje ? ' atual' : '') + '"><button class="' + cls + '" data-acao="conf" data-id="' + esc(f.id) + '" data-d="' + d + '"' +
          (trav || !pode ? ' disabled' : '') + ' aria-label="' + esc(f.nome) + ', dia ' + d + ': ' + (k ? esc(F.MARCAS[k].longo) : 'sem marca') + '">' +
          (k ? SIMBOLO[k] : '') + (x ? '<small>+' + qtd(x) + 'h</small>' : '') + '</button></td>';
      }
      return tr + '<td class="tot ok">' + (r.dias + r.band) + '</td><td class="tot no">' + r.faltas + '</td></tr>';
    }).join('');
    h += '<div class="conf-rolar" data-ir="1"><table class="conf"><thead>' + cab + '</thead><tbody>' + corpo + '</tbody></table></div>';
    if (!trav && dHoje && !folga(m, dHoje)) {
      var brancos = lista.filter(function (f) { return podeMarcar(f, c, dHoje) && !marcasDe(m, f.id)[dHoje]; }).length;
      if (brancos) h += '<div class="btns" style="margin-top:12px"><button class="btn prim" data-acao="conf-dia" data-d="' + dHoje + '">✓ Hoje (dia ' + dHoje + '): todos em branco vieram</button></div>';
    }
    if (!trav) h += '<div class="pincel" role="group" aria-label="O que o toque marca"><small>Para marcar Coco, Doente ou Férias, escolha aqui e depois toque nos quadrinhos:</small>' + PINCEIS.map(function (p) {
      return '<button data-acao="pincel" data-p="' + p[0] + '" aria-pressed="' + (pc === p[0]) + '"' + (p[0] !== 'auto' && p[0] !== 'X' ? ' class="pc-' + p[0] + '"' : '') + '>' + esc(p[1]) + '</button>';
    }).join('') + '</div>';
    h += '<p class="conf-leg"><span class="mini c-P">✓</span> Veio <span class="mini c-F">✗</span> Faltou <span class="mini c-B">C</span> Coco <span class="mini c-D">D</span> Doente <span class="mini c-E">FÉ</span> Férias <span class="mini pend"></span> Falta marcar</p>' +
      '<p class="sub">Arraste a tabela para o lado para ver os outros dias. Toque no <b>número do dia</b> para marcar como "Veio" todo mundo que está em branco nesse dia. ' +
      '<b>Hora extra</b> e <b>folga/feriado</b> se marcam em <b>Dia a dia</b>.</p>';
    return h + rodapePresenca(c, m, lista);
  }
  function renderMantendo() {
    var r = $('.conf-rolar'), sl = r ? r.scrollLeft : null, sy = window.scrollY;
    render();
    var r2 = $('.conf-rolar'); if (r2 && sl !== null) { r2.scrollLeft = sl; delete r2.dataset.ir; }
    window.scrollTo(0, sy);
  }

  /* ---------- Ler a foto da lista de presença em papel (o Claude lê a imagem) ---------- */
  var foto = { ok: false, api: null, lim: null, ctl: null, leitura: null };
  function iniciarFoto() {
    usar('sample').then(function (api) {
      if (!api || typeof api.limits !== 'function') return;
      return api.limits().then(function (l) {
        if (l && l.images) { foto.api = api; foto.lim = l.images; foto.ok = true; render(); }
      });
    }).catch(function () {});
  }
  function textoPedido(c, lista) {
    var n = F.diasNoMes(c), dias = [];
    for (var d = 1; d <= n; d++) dias.push(d + '=' + SEMANA[F.diaSemana(c, d)].slice(0, 3).toLowerCase());
    return 'Você vai ler a FOTO de uma LISTA DE PRESENÇA de uma fazenda, em papel, preenchida à mão.\n' +
      'Mês: ' + F.compLabel(c) + ' (' + n + ' dias). Dias da semana: ' + dias.join(', ') + '.\n' +
      'Cada funcionário tem uma linha com duas partes: "Presença" (uma marca por dia, nas colunas 1 a ' + n + ') e "H. extra" (quantas horas extras fez no dia).\n' +
      'Marcas: P = veio trabalhar; B = banderando coco; F = falta; D = doente ou atestado; FÉ (ou FE) = férias. ' +
      'Um tique, X ou traço na linha de presença também quer dizer P (veio). Célula vazia = sem marca.\n' +
      'Funcionários cadastrados (use o número id):\n' +
      lista.map(function (f, i) { return (i + 1) + ': ' + f.nome + (f.apelido ? ' (apelido ' + f.apelido + ')' : ''); }).join('\n') + '\n\n' +
      'Responda SOMENTE com JSON, neste formato:\n' +
      '{"funcionarios":[{"id":1,"marcas":{"1":"P","2":"F"},"horas":{"3":2}}],"duvidas":["frase curta em português"]}\n' +
      'Regras: em "marcas" use só P, B, F, D ou E (E = férias). Coloque só os dias que têm marca. "horas" só para dias com hora extra escrita (número de horas). ' +
      'Confira a coluna do dia com cuidado (o número do dia está no topo de cada coluna). ' +
      'Se não achar um funcionário na foto, não coloque. Se tiver na foto alguém que não está na lista, avise em "duvidas". ' +
      'NÃO invente: se uma célula estiver ilegível, deixe de fora e diga em "duvidas" o nome e o dia.';
  }
  function escolherFoto() { var i = $('#arq-foto'); i.value = ''; i.click(); }
  $('#arq-foto').addEventListener('change', function () {
    var arqs = Array.prototype.slice.call(this.files || []);
    if (arqs.length) lerFoto(arqs);
  });
  var ERRO_FOTO = {
    not_granted: 'Você não permitiu que este app use o Claude. Para ler fotos, abra de novo e toque em Permitir.',
    sampling_disabled: 'O Claude não está liberado para ler fotos nesta conta.',
    rate_limited: 'Muitas leituras seguidas ou o limite de uso do Claude chegou. Espere um pouco e tente de novo.',
    image_rejected: 'Essa foto não foi aceita. Use uma foto em JPG ou PNG (a foto normal da câmera serve).',
    images_unavailable: 'Este app do Claude não deixa enviar fotos. Abra pelo navegador (claude.ai).',
    session_expired: 'Sua sessão do Claude expirou. Entre de novo e tente outra vez.'
  };
  function lerFoto(arqs) {
    var c = comp(), lista = ativos(), max = (foto.lim && foto.lim.maxCount) || 1;
    if (arqs.length > max) { aviso('Mande no máximo ' + max + ' fotos de uma vez.'); arqs = arqs.slice(0, max); }
    foto.ctl = new AbortController();
    abrirDlg('Lendo a foto…', '<div class="lendo"><div class="giro" aria-hidden="true"></div><p><b>O Claude está lendo a lista de presença.</b></p>' +
      '<p class="sub">Pode levar 1 ou 2 minutos. Se aparecer um pedido de permissão, toque em Permitir.</p></div>',
      '<button class="btn" data-acao="parar-foto">Parar</button>');
    foto.api.json(textoPedido(c, lista), { images: arqs, modelTier: 'complex', signal: foto.ctl.signal, cache: false }).then(function (r) {
      foto.leitura = normalizarLeitura(r, c, lista);
      revisarFoto();
    }, function (e) {
      var code = e && e.code;
      if (code === 'cancelled') { fecharDlg(true); return; }
      if (code === 'not_granted' || code === 'sampling_disabled' || code === 'not_declared' || code === 'capability_disabled' || code === 'images_unavailable') { foto.ok = false; render(); }
      abrirDlg('Não consegui ler a foto', '<p>' + esc(ERRO_FOTO[code] || 'A leitura não deu certo. Tente uma foto mais nítida: folha inteira, deitada, de perto e com boa luz.') + '</p>',
        '<button class="btn" data-acao="fechar">Fechar</button>' + (foto.ok ? '<button class="btn prim" data-acao="ler-foto">Tentar outra foto</button>' : ''));
    });
  }
  function normalizarLeitura(r, c, lista) {
    var n = F.diasNoMes(c), out = { c: c, func: [], duvidas: [] };
    var conv = { P: 'P', B: 'B', F: 'F', D: 'D', E: 'E', 'FÉ': 'E', FE: 'E', V: 'P', X: 'P', '✓': 'P' };
    (r && Array.isArray(r.funcionarios) ? r.funcionarios : []).forEach(function (x) {
      var f = lista[Math.round(num(x && x.id)) - 1];
      if (!f) return;
      var mk = {}, hr = {};
      Object.keys((x && x.marcas) || {}).forEach(function (d) {
        var dia = Math.round(num(d)), k = conv[String(x.marcas[d]).trim().toUpperCase()];
        if (dia >= 1 && dia <= n && k) mk[dia] = k;
      });
      Object.keys((x && x.horas) || {}).forEach(function (d) {
        var dia = Math.round(num(d)), h = num(x.horas[d]);
        if (dia >= 1 && dia <= n && h > 0 && h <= 24) hr[dia] = h;
      });
      out.func.push({ fid: f.id, marcas: mk, horas: hr });
    });
    if (r && Array.isArray(r.duvidas)) out.duvidas = r.duvidas.map(String).filter(Boolean).slice(0, 30);
    return out;
  }
  function revisarFoto() {
    var L = foto.leitura, c = L.c, n = F.diasNoMes(c), m = mesDe(c);
    if (!L.func.length) {
      abrirDlg('Não achei a lista na foto', '<p>Não consegui reconhecer nenhum funcionário nesta foto.</p>' +
        (L.duvidas.length ? '<div class="alerta"><ul>' + L.duvidas.map(function (d) { return '<li>' + esc(d) + '</li>'; }).join('') + '</ul></div>' : '') +
        '<p class="sub">Dica: foto da folha inteira, deitada, de perto e com boa luz.</p>', '<button class="btn" data-acao="fechar">Fechar</button><button class="btn prim" data-acao="ler-foto">Tentar outra foto</button>');
      return;
    }
    var mudam = 0;
    var cab = '<tr><th class="fixa">Nome</th>';
    for (var d = 1; d <= n; d++) cab += '<th class="' + (F.diaSemana(c, d) === 0 ? 'dom' : '') + '">' + d + '</th>';
    var corpo = L.func.map(function (x) {
      var f = func(x.fid), atual = marcasDe(m, x.fid), tr = '<tr><th class="fixa">' + esc(f ? (f.apelido || f.nome) : '?') + '</th>';
      for (var d = 1; d <= n; d++) {
        var k = x.marcas[d] || '', hh = x.horas[d], dif = k && atual[d] && atual[d] !== k;
        if (k && atual[d] !== k) mudam++;
        tr += '<td class="' + (k ? 'g-' + k : '') + (dif ? ' dif' : '') + '"><span>' + (k ? esc(F.MARCAS[k].curta) : '·') + (hh ? '<small>+' + qtd(hh) + 'h</small>' : '') + '</span></td>';
      }
      return tr + '</tr>';
    }).join('');
    var faltando = ativos().filter(function (f) { return !L.func.some(function (x) { return x.fid === f.id; }); });
    var resumo = '<table class="resumo-pres"><thead><tr><th>Nome</th><th>Veio</th><th>Coco</th><th>Faltas</th><th>Doente</th><th>Férias</th><th>H. extra</th></tr></thead><tbody>' +
      L.func.map(function (x) {
        var f = func(x.fid), r = F.contarPresenca(x.marcas, x.horas);
        return '<tr><td>' + esc(f ? (f.apelido || f.nome) : '?') + '</td><td>' + r.dias + '</td><td>' + r.band + '</td><td>' + r.faltas + '</td><td>' + r.atestado + '</td><td>' + r.ferias + '</td><td>' + qtd(r.horasHE) + ' h</td></tr>';
      }).join('') + '</tbody></table>';
    abrirDlg('Conferir a leitura da foto',
      '<p>O Claude leu <b>' + plural(L.func.length, 'funcionário', 'funcionários') + '</b> na foto de ' + esc(F.compLabel(c)) + '. Confira com o papel antes de usar.</p>' +
      (L.duvidas.length ? '<div class="alerta"><b>Pontos que o Claude não teve certeza:</b><ul>' + L.duvidas.map(function (d) { return '<li>' + esc(d) + '</li>'; }).join('') + '</ul></div>' : '') +
      (faltando.length ? '<div class="alerta">Não achei na foto: ' + esc(faltando.map(function (f) { return f.apelido || f.nome; }).join(', ')) + '. A presença deles fica como está.</div>' : '') +
      '<div class="tabela-rolar">' + resumo + '</div>' +
      '<h3>Dia a dia</h3><div class="tabela-rolar"><table class="grade grade-ver"><thead>' + cab + '</tr></thead><tbody>' + corpo + '</tbody></table></div>' +
      '<p class="sub">Ao usar, as marcas da foto entram na lista de presença. Dias sem marca na foto continuam como estão no app.' +
      (mudam ? ' <b>' + plural(mudam, 'dia vai mudar', 'dias vão mudar') + '</b> em relação ao que já estava marcado (quadrinhos com borda vermelha são diferentes do app).' : '') + '</p>',
      '<button class="btn" data-acao="ler-foto">Ler outra foto</button><button class="btn prim" data-acao="usar-foto">Usar esta leitura</button>');
  }
  function usarFoto() {
    var L = foto.leitura; if (!L) return;
    var m = mesDe(L.c, true); m.pres = m.pres || {}; m.presHE = m.presHE || {};
    L.func.forEach(function (x) {
      var p = m.pres[x.fid] || (m.pres[x.fid] = {}), h = m.presHE[x.fid] || (m.presHE[x.fid] = {});
      Object.keys(x.marcas).forEach(function (d) { p[d] = x.marcas[d]; });
      Object.keys(x.horas).forEach(function (d) { h[d] = x.horas[d]; });
      if (!Object.keys(p).length) delete m.pres[x.fid];
      if (!Object.keys(h).length) delete m.presHE[x.fid];
      aplicarPresenca(L.c, x.fid);
    });
    foto.leitura = null; salvar(); fecharDlg(true); render(); aviso('Presença da foto lançada.');
  }

  function verGrade() {
    var c = comp(), m = mesDe(c), n = F.diasNoMes(c), lista = ativos(), d0 = diaAtual();
    var cab = '<tr><th class="fixa">Nome</th>';
    for (var d = 1; d <= n; d++) cab += '<th class="' + (F.diaSemana(c, d) === 0 || folga(m, d) ? 'dom' : '') + (d === d0 ? ' atual' : '') + '"><button data-acao="ir-dia" data-d="' + d + '">' + d + '<small>' + SEMANA[F.diaSemana(c, d)].charAt(0) + '</small></button></th>';
    cab += '</tr>';
    var corpo = lista.map(function (f) {
      var mk = marcasDe(m, f.id), hr = horasDe(m, f.id), tr = '<tr><th class="fixa">' + esc(f.apelido || f.nome) + '</th>';
      for (var d = 1; d <= n; d++) {
        var k = mk[d] || '', x = num(hr[d]);
        tr += '<td class="' + (k ? 'g-' + k : '') + (F.diaSemana(c, d) === 0 || folga(m, d) ? ' dom' : '') + '"><button data-acao="ir-dia" data-d="' + d + '" aria-label="Dia ' + d + '">' + (k ? esc(F.MARCAS[k].curta) : '·') + (x ? '<small>+' + qtd(x) + 'h</small>' : '') + '</button></td>';
      }
      return tr + '</tr>';
    }).join('');
    abrirDlg('Presença de ' + F.compLabel(c),
      '<p class="sub">P = veio · B = banderando coco · F = falta · D = doente · FÉ = férias · +h = horas extras. Toque num dia para marcar.</p>' +
      '<div class="tabela-rolar"><table class="grade">' + '<thead>' + cab + '</thead><tbody>' + corpo + '</tbody></table></div>',
      '<button class="btn" data-acao="fechar">Fechar</button>');
  }
  function dadosPresenca(branco) {
    var C = cfg(), c = comp(), m = mesDe(c), n = F.diasNoMes(c), semana = [];
    for (var d = 1; d <= n; d++) semana.push(F.diaSemana(c, d));
    return {
      empresa: C.empresa, mes: F.compLabel(c), dias: n, semana: semana, branco: !!branco,
      linhas: ativos().map(function (f) {
        var mk = branco ? {} : marcasDe(m, f.id), hr = branco ? {} : horasDe(m, f.id);
        return { cod: f.codigo || '', nome: nomeCompleto(f), marcas: mk, horas: hr, tot: branco ? null : F.contarPresenca(mk, hr) };
      })
    };
  }

  /* ---------- Tela: Lançar ---------- */
  function resumoFreq(l) {
    var p = [];
    if (l.t && l.t.tipo === 'mensal') p.push('Mensalista');
    p.push(plural(l.dias, 'dia', 'dias'));
    if (num(l.band)) p.push(qtd(l.band) + ' banderando');
    if (num(l.faltas)) p.push(plural(l.faltas, 'falta', 'faltas'));
    if (num(l.atestado)) p.push(qtd(l.atestado) + ' doente');
    if (num(l.ferias)) p.push(qtd(l.ferias) + ' férias');
    if (num(l.diariasHE)) p.push(qtd(l.diariasHE) + ' diár. extra');
    return p.join(' · ');
  }
  function telaLancar() {
    var c = comp(), linhas = lancsDoMes(c), m = mesDe(c);
    var h = '<h1>Lançar o mês</h1><p class="sub">Dias, faltas, doença, extras e descontos de cada funcionário em ' + esc(F.compLabel(c)) + '.</p>';
    if (fechado(c)) h += bannerFechado(c); else h += avisoEsquecidos(c, false);
    if (!linhas.length) {
      h += '<div class="vazio"><h2 style="margin-top:0">' + esc(F.compLabel(c)) + ' ainda está vazio</h2>' +
        '<p>Escolha como começar:</p><div class="btns">' +
        '<button class="btn prim" data-acao="importar">' + ic('pdf') + 'Ler o PDF da folha</button>' +
        '<button class="btn" data-acao="comecar">' + ic('mao') + 'Preencher à mão</button></div>' +
        (db.funcionarios.length ? '' : '<p>Ainda não há funcionários cadastrados. Ao ler o PDF, eles são cadastrados sozinhos.</p>') + '</div>';
      return h;
    }
    var total = linhas.reduce(function (s, x) { return s + x.c.liquido; }, 0);
    var conferir = linhas.filter(function (x) { return x.l.avisos && x.l.avisos.length; });
    h += '<div class="destaque"><span>Total a pagar · ' + plural(linhas.length, 'funcionário', 'funcionários') + '</span><strong class="valor">' + brl(total) + '</strong></div>';
    h += '<div class="campos"><div class="campo"><label for="pagto">Data do pagamento</label><input type="date" id="pagto" value="' + esc(m.pagamento || '') + '"' + (fechado(c) ? ' disabled' : '') + '></div></div>';
    if (conferir.length) h += '<div class="alerta"><b>Conferir ' + plural(conferir.length, 'funcionário', 'funcionários') + '</b> (marcados com "Conferir"). Abra, leia o aviso e corrija se precisar.</div>';
    h += '<ul class="lista" style="margin-top:12px">' + linhas.map(function (x) {
      var marca = x.l.avisos && x.l.avisos.length ? '<span class="etq">Conferir</span>' : '';
      return '<li><button class="item" data-acao="editar" data-id="' + esc(x.l.fid) + '">' +
        '<span class="item-nome">' + esc(nomeCompleto(x.f, x.l)) + marca + '</span>' +
        '<span class="item-info">' + esc(resumoFreq(x.l)) + '</span>' +
        '<span class="item-valor"><b class="valor">' + brl(x.c.liquido) + '</b><small>a pagar</small></span></button></li>';
    }).join('') + '</ul>';
    var fora = ativos().filter(function (f) { return !m.lanc[f.id]; });
    if (fora.length) {
      h += '<h2>Fora deste mês</h2><ul class="lista">' + fora.map(function (f) {
        return '<li class="cartao" style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin:0"><b>' + esc(nomeCompleto(f)) + '</b>' +
          '<button class="btn peq" data-acao="incluir" data-id="' + esc(f.id) + '">Incluir</button></li>';
      }).join('') + '</ul>';
    }
    h += '<div class="btns" style="margin-top:20px"><button class="btn" data-acao="importar">' + ic('pdf') + 'Ler outro PDF</button>' +
      '<a class="btn prim" href="#folha">Conferir a folha ›</a></div>';
    return h;
  }

  /* ---------- Editor de lançamento ---------- */
  function campoPasso(id, rot, v, passo, dica, trava) {
    var dis = trava ? ' disabled' : '';
    return '<div class="campo' + (trava ? ' travado' : '') + '"><label for="' + id + '">' + rot + '</label><div class="passo">' +
      '<button type="button" data-passo="-' + passo + '" data-alvo="' + id + '" aria-label="Diminuir"' + dis + '>−</button>' +
      '<input type="text" inputmode="decimal" id="' + id + '" value="' + esc(qtd(v)) + '" autocomplete="off"' + (trava ? ' readonly' : '') + '>' +
      '<button type="button" data-passo="' + passo + '" data-alvo="' + id + '" aria-label="Aumentar"' + dis + '>+</button></div>' +
      (dica ? '<span class="dica" id="' + id + '-dica">' + dica + '</span>' : '') + '</div>';
  }
  /* Quantidade + valor de cada uma, lado a lado (ex.: 25 diárias × R$ 75,00) */
  function campoDiaria(idQ, rot, q, idV, rotV, v, trava, extra) {
    return '<div class="diaria-bloco"><div class="diaria-tit">' + rot + '</div><div class="campos">' +
      campoPasso(idQ, 'Quantidade', q, 1, extra || '', trava) + campoMoeda(idV, rotV, v) + '</div></div>';
  }
  function campoMoeda(id, rot, v, dica) {
    return '<div class="campo"><label for="' + id + '">' + rot + '</label><div class="moeda"><span>R$</span>' +
      '<input type="text" inputmode="decimal" id="' + id + '" value="' + esc(num(v) ? F.valor(v) : '') + '" placeholder="0,00" autocomplete="off"></div>' +
      (dica ? '<span class="dica">' + dica + '</span>' : '') + '</div>';
  }
  function linhaExtra(tipo, e) {
    return '<div class="extra" data-extra="' + tipo + '"><input class="entrada" type="text" placeholder="Descrição" value="' + esc(e.desc || '') + '" data-k="desc">' +
      '<div class="moeda"><span>R$</span><input class="entrada" type="text" inputmode="decimal" placeholder="0,00" value="' + esc(num(e.valor) ? F.valor(e.valor) : '') + '" data-k="valor"></div>' +
      '<button type="button" data-acao="tirar-extra" aria-label="Remover">✕</button></div>';
  }
  var NUMS = ['dias', 'band', 'carradas', 'faltas', 'atestado', 'ferias', 'horasHE', 'diariasHE', 'ajuda', 'cesta', 'combustivel', 'adiantamento', 'emprestimo', 'vales'];
  var edicao = null;

  function abrirLanc(fid, voltarFicha) {
    var m = mesDe(comp()), f = func(fid), lanc = m && m.lanc[fid];
    if (!lanc && (!f || fechado())) { aviso('Este funcionário não tem lançamento nesta competência.'); return; }
    var l = lanc ? JSON.parse(JSON.stringify(lanc)) : F.novoLanc(f, cfg());
    edicao = { fid: fid, l: l, sujo: false, voltarFicha: voltarFicha };
    var mensal = l.t.tipo === 'mensal', C = cfg();
    var avisos = (l.avisos || []).length ? '<div class="alerta"><b>Conferir:</b><ul>' + l.avisos.map(function (a) { return '<li>' + esc(a) + '</li>'; }).join('') +
      '</ul><button type="button" class="btn peq" style="margin-top:8px" data-acao="ok-avisos">Já conferi, tirar aviso</button></div>' : '';
    var trava = !!l.dePresenca; // números que vêm da lista de presença
    var presInfo = trava ? '<div class="info-pres"><span>Dias, faltas, doente, férias e horas extras vêm da <b>lista de presença</b>.</span>' +
      ' <button type="button" class="btn peq" data-acao="ir-presenca">Abrir a lista de presença</button></div>' : '';
    var corpo = avisos +
      '<fieldset><legend>Diárias e valores</legend>' + presInfo +
      (mensal
        ? campoDiaria('l-dias', 'Dias trabalhados <small>(só informativo)</small>', l.dias, 't-salario', 'Salário mensal', l.t.salario, trava)
        : campoDiaria('l-dias', 'Diária normal', l.dias, 't-diaria', 'Valor de cada diária', l.t.diaria, trava,
          trava ? '' : '<button type="button" class="btn peq" data-acao="completar">Completar o mês (' + qtd(C.diasUteis) + ' dias)</button>')) +
      campoDiaria('l-band', 'Diária banderando coco', l.band, 't-band', 'Valor de cada diária', l.t.band, trava) +
      campoDiaria('l-carradas', 'Carrada de coco', l.carradas, 't-carrada', 'Valor de cada carrada', l.t.carrada, false) +
      '<div class="diaria-bloco"><div class="diaria-tit">Horas extras</div><div class="campos">' +
      campoPasso('l-horasHE', 'Horas extras feitas', l.horasHE, 0.5, ' ', trava) +
      campoPasso('l-diariasHE', 'Diárias de hora extra pagas', l.diariasHE, 0.5) +
      campoMoeda('t-he', 'Valor de 1 diária de hora extra', l.t.he) + '</div></div>' +
      '<label class="chk"><input type="checkbox" id="l-guardar"> <span><b>Guardar estes valores para este funcionário</b><br>Os próximos meses dele já começam com estes valores.</span></label>' +
      '</fieldset>' +
      '<fieldset><legend>Faltas, doença e férias</legend><div class="campos">' +
      campoPasso('l-faltas', 'Faltas (dias)', l.faltas, 1, '', trava) +
      campoPasso('l-atestado', 'Dias doente / atestado', l.atestado, 1, C.pagarAtestado ? 'Estes dias são pagos como diária.' : 'Não são pagos (veja Ajustes).', trava) +
      campoPasso('l-ferias', 'Dias de férias', l.ferias, 1, '', trava) +
      '</div></fieldset>' +
      '<fieldset><legend>A receber</legend><div class="campos">' +
      campoMoeda('l-ajuda', 'Ajuda', l.ajuda) + campoMoeda('l-cesta', 'Cesta básica', l.cesta) + campoMoeda('l-combustivel', 'Vale combustível', l.combustivel) +
      '</div><h3>Outros valores a receber</h3><div id="extrasP">' + (l.extrasP || []).map(function (e) { return linhaExtra('P', e); }).join('') + '</div>' +
      '<button type="button" class="btn peq" data-acao="add-extra" data-tipo="P">' + ic('mais') + 'Adicionar valor a receber</button></fieldset>' +
      '<fieldset><legend>Adiantamento</legend><div class="campos">' +
      campoMoeda('l-adiantamento', F.pagamentosRegistrados(l).length ? 'Adiantamento fora do histórico' : 'Adiantamento (já recebido)', l.adiantamento,
        'Esse valor sai do líquido da competência.') +
      (F.pagamentosRegistrados(l).length ? '<p class="sub">Pagamentos registrados na ficha: <b>' + brl(F.totalPagamentos(l)) + '</b>.</p>' : '') +
      '</div></fieldset>' +
      '<fieldset><legend>Descontos</legend><div class="campos">' +
      campoMoeda('l-emprestimo', 'Empréstimo', l.emprestimo) + campoMoeda('l-vales', 'Vales / compras', l.vales) +
      '</div><h3>Outros descontos</h3><div id="extrasD">' + (l.extrasD || []).map(function (e) { return linhaExtra('D', e); }).join('') + '</div>' +
      '<button type="button" class="btn peq" data-acao="add-extra" data-tipo="D">' + ic('mais') + 'Adicionar desconto</button></fieldset>' +
      '<div class="campo" style="margin-top:16px"><label for="l-obs">Observação (sai no contracheque)</label><textarea id="l-obs">' + esc(l.obs || '') + '</textarea></div>' +
      '<details class="mais"><summary>Forma de pagamento (diária ou salário fixo)</summary><div class="campos" style="padding-bottom:14px">' +
      '<div class="campo"><span class="rot">Forma de pagamento</span><div class="opcoes">' +
      '<label><input type="radio" name="l-tipo" value="diaria"' + (mensal ? '' : ' checked') + '>Por diária</label>' +
      '<label><input type="radio" name="l-tipo" value="mensal"' + (mensal ? ' checked' : '') + '>Salário fixo</label></div>' +
      '<span class="dica">Depois de trocar, salve e abra de novo.</span></div>' +
      (mensal ? campoMoeda('t-diaria', 'Valor da diária (se for por diária)', l.t.diaria) : campoMoeda('t-salario', 'Salário mensal (se for fixo)', l.t.salario)) +
      '</div></details>' +
      '<h3>Conta deste funcionário</h3><table class="resumo-conta" id="conta"></table>' +
      (lanc ? '<button type="button" class="btn perigo peq" style="margin-top:16px" data-acao="tirar-do-mes">Tirar este funcionário deste mês</button>' : '');
    var rodape = '<div class="total"><small>Líquido a pagar</small><b class="valor" id="l-liq"></b></div>' +
      (fechado() ? '<span class="sub">🔒 Mês fechado</span>' : '<button class="btn prim" data-acao="salvar-lanc">Salvar</button>');
    if (fechado()) corpo = '<div class="alerta">🔒 Este mês está fechado: só dá para ver. Para mudar, reabra o mês na aba Folha de pagamento.</div><fieldset disabled>' + corpo + '</fieldset>';
    abrirDlg(nomeCompleto(f, l), corpo, rodape);
    atualizarConta();
  }
  function lerLanc() {
    var l = edicao.l;
    NUMS.forEach(function (k) { var i = $('#l-' + k, dlg); if (i) l[k] = Math.max(0, num(i.value)); });
    l.obs = $('#l-obs', dlg).value.trim();
    var tipo = $('input[name="l-tipo"]:checked', dlg);
    l.t.tipo = tipo ? tipo.value : 'diaria';
    ['salario', 'diaria', 'band', 'carrada', 'he'].forEach(function (k) { l.t[k] = num($('#t-' + k, dlg).value); });
    ['P', 'D'].forEach(function (tp) {
      l['extras' + tp] = $$('[data-extra="' + tp + '"]', dlg).map(function (r) {
        return { desc: $('[data-k=desc]', r).value.trim(), valor: num($('[data-k=valor]', r).value) };
      }).filter(function (e) { return e.desc || e.valor; });
    });
    return l;
  }
  function atualizarConta() {
    var l = lerLanc(), c = F.calcular(l, cfg());
    $('#l-liq', dlg).textContent = brl(c.liquido);
    var h = c.proventos.map(function (p) { return '<tr><td>' + esc(p.desc) + (p.ref ? ' <small>(' + esc(p.ref) + ')</small>' : '') + '</td><td>' + brl(p.valor) + '</td></tr>'; }).join('') +
      '<tr class="tot"><td>Total a receber</td><td>' + brl(c.totalP) + '</td></tr>' +
      (c.adiantamento ? '<tr class="neg"><td>− Adiantamento (já recebido)</td><td>− ' + brl(c.adiantamento) + '</td></tr>' : '') +
      c.descontos.map(function (d) { return '<tr class="neg"><td>− ' + esc(d.desc) + '</td><td>− ' + brl(d.valor) + '</td></tr>'; }).join('') +
      '<tr class="tot"><td>Líquido a pagar</td><td>' + brl(c.liquido) + '</td></tr>';
    $('#conta', dlg).innerHTML = h;
    var d = $('#l-horasHE-dica', dlg);
    if (d) {
      var hp = num(cfg().horasPorDiaria) || 8, sug = Math.floor(num(l.horasHE) / hp * 2) / 2;
      var dh = num(l.horasHE) ? esc(qtd(l.horasHE) + ' h ÷ ' + qtd(hp) + ' h = ' + qtd(num(l.horasHE) / hp) + ' diárias. ') +
        (sug !== num(l.diariasHE) ? '<button type="button" class="btn peq" data-acao="usar-he" data-v="' + sug + '">Pagar ' + qtd(sug) + ' diárias</button>' : '') : '';
      if (d.dataset.h !== dh) { d.dataset.h = dh; d.innerHTML = dh; } // não redesenha à toa (senão o toque no botão se perde)
    }
  }
  function salvarLanc() {
    var l = lerLanc(), m = mesDe(comp(), true), f = func(edicao.fid), C = cfg();
    if (f) l.nome = nomeCompleto(f);
    // Se mudou à mão as diárias de hora extra, a lista de presença não mexe mais nelas
    l.heManual = num(l.diariasHE) !== F.sugestaoHE(l.horasHE, C);
    var g = $('#l-guardar', dlg);
    if (f && g && g.checked) {
      ['diaria', 'band', 'carrada', 'he'].forEach(function (k) { f[k] = num(l.t[k]) === num(C[k]) ? '' : num(l.t[k]); });
      f.tipo = l.t.tipo; if (l.t.tipo === 'mensal') f.salario = num(l.t.salario);
    }
    var id = edicao.fid, voltarFicha = edicao.voltarFicha;
    m.lanc[id] = l;
    if (!salvar()) return;
    edicao = null;
    if (voltarFicha) abrirFicha(id); else fecharDlg(true);
    render(); aviso('Salvo.');
  }

  /* ---------- Leitura do PDF ---------- */
  function escolherPdf() {
    if (location.protocol === 'file:') {
      abrirDlg('Leitura de PDF', '<p>Abra o DP por um endereço HTTPS ou pelo servidor do DP para ler o PDF. Você também pode preencher os lançamentos à mão.</p>');
      return;
    }
    $('#arq-pdf').value = ''; $('#arq-pdf').click();
  }
  $('#arq-pdf').addEventListener('change', function () {
    var arq = this.files[0];
    if (!arq) return;
    abrirDlg('Lendo o PDF…', '<p>Lendo <b>' + esc(arq.name) + '</b>. Aguarde alguns segundos.</p>');
    LP.lerArquivo(arq).then(function (res) { revisarImport(res, arq.name); }).catch(function (e) {
      abrirDlg('Não consegui ler o PDF', '<p>' + esc(e && e.message || e) + '</p><p>Se o PDF for uma foto ou digitalização, preencha à mão ou use um PDF com texto selecionável.</p>');
    });
  });
  var importacao = null;
  function compDoPdf(data) {
    var m = String(data || '').match(/(\d{2})\/(\d{2})\/(\d{4})/);
    if (!m) return null;
    var c = m[3] + '-' + m[2];
    return Number(m[1]) <= 20 ? F.compSomar(c, -1) : c;
  }
  function revisarImport(res, nomeArq) {
    if (!res.linhas.length) {
      abrirDlg('Nenhum funcionário encontrado', '<p>Não achei a tabela da folha neste PDF (' + esc(nomeArq) + ').</p><p>O leitor entende o modelo da fazenda (colunas Nome, Adiantamento, Horas extras, Cesta, Combustível, Dias trabalhado, Valor). Para PDFs de outro modelo ou fotos da folha, preencha os lançamentos à mão.</p>');
      return;
    }
    var C = cfg(), sug = compDoPdf(res.data) || comp();
    importacao = { res: res };
    var linhas = res.linhas.map(function (ln) {
      var f = acharFunc(ln) || { id: '?', tipo: ln.tipo, salario: ln.salario };
      var l = LP.paraLancamento(ln, f, C), c = F.calcular(l, C);
      return { ln: ln, l: l, c: c, novo: !acharFunc(ln) };
    });
    importacao.linhas = linhas;
    var total = linhas.reduce(function (s, x) { return s + x.c.liquido; }, 0);
    var opc = [sug, comp()].filter(function (v, i, a) { return a.indexOf(v) === i; });
    var corpo = '<p>Encontrei <b>' + plural(linhas.length, 'funcionário', 'funcionários') + '</b>' + (res.data ? ' na folha com data <b>' + esc(res.data) + '</b>' : '') + '.</p>' +
      '<div class="campo"><label for="imp-comp">Lançar no mês</label><select id="imp-comp">' + opc.map(function (o) {
        return '<option value="' + o + '"' + (o === sug ? ' selected' : '') + '>' + esc(F.compLabel(o)) + '</option>';
      }).join('') + '</select></div>' +
      '<div class="destaque" style="margin-top:14px"><span>Total calculado</span><strong class="valor">' + brl(total) + '</strong></div>' +
      (res.totalPdf != null ? '<p>Total escrito no PDF: <b class="valor">' + brl(res.totalPdf) + '</b>' + (Math.abs(res.totalPdf - total) < 0.01 ? ' <span class="etq ok">confere</span>' : ' <span class="etq">diferente: veja os avisos</span>') + '</p>' : '') +
      '<div class="scroll"><table class="importa-tab"><thead><tr><th>Funcionário</th><th class="r">No PDF</th><th class="r">Calculado</th></tr></thead><tbody>' +
      linhas.map(function (x) {
        var ok = x.ln.liquidoPdf == null || Math.abs(x.ln.liquidoPdf - x.c.liquido) < 0.01;
        return '<tr><td><b>' + esc(x.ln.nome + (x.ln.apelido ? ' (' + x.ln.apelido + ')' : '')) + '</b>' + (x.novo ? ' <span class="etq ok">novo</span>' : '') +
          (x.l.avisos.length ? ' <span class="etq">conferir</span>' : '') + '<br><small>' + esc(resumoFreq(x.l)) + '</small></td>' +
          '<td class="r valor">' + (x.ln.liquidoPdf != null ? brl(x.ln.liquidoPdf) : '—') + '</td><td class="r valor"' + (ok ? '' : ' style="color:var(--perigo);font-weight:800"') + '>' + brl(x.c.liquido) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
    var avs = linhas.filter(function (x) { return x.l.avisos.length; });
    if (avs.length) corpo += '<div class="alerta"><b>Pontos para conferir depois</b><ul>' + avs.map(function (x) {
      return '<li><b>' + esc(x.ln.nome) + ':</b> ' + x.l.avisos.map(esc).join(' ') + '</li>';
    }).join('') + '</ul></div>';
    var tx = res.taxas, mud = [];
    if (tx.diaria && tx.diaria !== C.diaria) mud.push('diária normal ' + brl(tx.diaria));
    if (tx.band && tx.band !== C.band) mud.push('diária banderando ' + brl(tx.band));
    if (tx.carrada && tx.carrada !== C.carrada) mud.push('carrada de coco ' + brl(tx.carrada));
    if (mud.length) corpo += '<label class="chk"><input type="checkbox" id="imp-taxas" checked> Atualizar os valores padrão da fazenda: ' + esc(mud.join(', ')) + '</label>';
    corpo += '<p class="sub">Funcionários novos entram no cadastro. O PDF atualiza a folha e preserva os pagamentos já anotados na ficha.</p>';
    abrirDlg('Conferir a leitura do PDF', corpo, '<button class="btn" data-acao="fechar">Cancelar</button><button class="btn prim" data-acao="aplicar-import">Lançar no mês</button>');
  }
  function acharFunc(ln) {
    var n = LP.norm(ln.nome), a = LP.norm(ln.apelido);
    return db.funcionarios.find(function (f) { return LP.norm(f.nome) === n; }) ||
      (a ? db.funcionarios.find(function (f) { return f.apelido && LP.norm(f.apelido) === a; }) : null);
  }
  function aplicarImport() {
    var C = cfg(), res = importacao.res, alvo = $('#imp-comp', dlg).value;
    if (fechado(alvo)) { aviso(F.compLabel(alvo) + ' está fechado. Reabra o mês na aba Folha para ler o PDF nele.'); return; }
    var chkTx = $('#imp-taxas', dlg);
    if (chkTx && chkTx.checked) ['diaria', 'band', 'carrada'].forEach(function (k) { if (res.taxas[k]) C[k] = res.taxas[k]; });
    if (res.empresa && !C.empresa) C.empresa = res.empresa;
    var m = mesDe(alvo, true);
    var dm = String(res.data || '').match(/(\d{2})\/(\d{2})\/(\d{4})/);
    if (dm) m.pagamento = dm[3] + '-' + dm[2] + '-' + dm[1];
    res.linhas.forEach(function (ln) {
      var f = acharFunc(ln);
      if (!f) {
        f = { id: uid(), nome: ln.nome, apelido: ln.apelido, funcao: '', cpf: '', tipo: ln.tipo, salario: ln.salario || '', ativo: true,
          diaria: '', band: '', carrada: '', he: '', cesta: '', combustivel: '', adiantamento: '' };
        if (ln.taxaHE && ln.taxaHE !== C.he) f.he = ln.taxaHE;
        if (ln.taxaDiaria && ln.taxaDiaria !== C.diaria) f.diaria = ln.taxaDiaria;
        if (ln.cesta !== C.cesta) f.cesta = ln.cesta;
        if (ln.combustivel !== C.combustivel) f.combustivel = ln.combustivel;
        if (ln.adiantamento !== C.adiantamento) f.adiantamento = ln.adiantamento;
        f.codigo = proximoCodigo();
        db.funcionarios.push(f);
      }
      var l = LP.paraLancamento(ln, f, C);
      var anterior = m.lanc[f.id];
      if (F.pagamentosRegistrados(anterior).length) {
        l.pagamentos = anterior.pagamentos;
        l.adiantamento = anterior.adiantamento;
        if (F.calcular(l, C).adiantamento !== F.r2(num(ln.adiantamento))) {
          l.avisos.push('O pagamento registrado na ficha difere do adiantamento no PDF. Confira o valor a pagar.');
        }
      }
      l.nome = nomeCompleto(f);
      m.lanc[f.id] = l;
      if ((m.ordem || (m.ordem = [])).indexOf(f.id) < 0) m.ordem.push(f.id);
    });
    ui.comp = alvo; salvarUI();
    salvar(); importacao = null; fecharDlg(true);
    location.hash = '#lancar'; render();
    aviso('PDF lançado em ' + F.compLabel(alvo) + '.');
  }

  /* ---------- Tela: Folha ---------- */
  // Na folha o detalhe fica curto: sem o "(R$ 75,00 ...)" que vai no contracheque
  function detalhe(itens) { return itens.map(function (i) { return i.desc.replace(/\s*\([^)]*\)/g, '') + ' ' + F.valor(i.valor); }).join('; '); }
  function telaFolha() {
    var c = comp(), linhas = lancsDoMes(c), m = mesDe(c);
    var h = '<h1>Folha de pagamento</h1><p class="sub">' + esc(cfg().empresa) + ' · ' + esc(F.compLabel(c)) + (m && m.pagamento ? ' · pagamento em ' + F.dataBR(m.pagamento) : '') + '</p>';
    if (fechado(c)) h += bannerFechado(c);
    if (!linhas.length) return h + '<div class="vazio"><p>Nada lançado neste mês ainda.</p><a class="btn prim" href="#lancar">Ir para Lançar</a></div>';
    var T = linhas.reduce(function (s, x) {
      s.liq += x.c.liquido; s.p += x.c.totalP; s.d += x.c.totalD; s.ad += x.c.adiantamento; s.dias += num(x.l.dias) + num(x.l.band); s.faltas += num(x.l.faltas); s.doente += num(x.l.atestado); return s;
    }, { liq: 0, p: 0, d: 0, ad: 0, dias: 0, faltas: 0, doente: 0 });
    h += '<div class="destaque"><span>Total geral a pagar</span><strong class="valor">' + brl(T.liq) + '</strong></div>' +
      '<div class="numeros"><div><small>Funcionários</small><b>' + linhas.length + '</b></div><div><small>Total a receber</small><b class="valor">' + brl(T.p) + '</b></div>' +
      '<div><small>Adiantamentos</small><b class="valor">' + brl(T.ad) + '</b></div><div><small>Descontos</small><b class="valor">' + brl(T.d) + '</b></div><div><small>Faltas / dias doente</small><b>' + qtd(T.faltas) + ' / ' + qtd(T.doente) + '</b></div></div>' +
      '<div class="btns"><a class="btn prim" href="#pagar">' + ic('pix') + 'Pagar por Pix (lista)</a>' +
      '<button class="btn" data-acao="imprimir-folha">' + ic('baixar') + 'Baixar PDF da folha</button>' +
      '<button class="btn" data-acao="copiar-resumo">' + ic('copiar') + 'Copiar resumo</button>' +
      '<button class="btn" data-acao="baixar-csv">' + ic('baixar') + 'Baixar planilha</button></div>';
    h += '<ul class="lista">' + linhas.map(function (x) {
      var ad = x.c.proventos.filter(function (p) { return p.grupo === 'adic'; });
      return '<li class="linha-folha"><header><b>' + esc(nomeCompleto(x.f, x.l)) + '</b><span class="valor">' + brl(x.c.liquido) + '</span></header><dl>' +
        '<div><dt>Dias trabalhados</dt><dd>' + qtd(num(x.l.dias) + num(x.l.band)) + '</dd></div>' +
        '<div><dt>Faltas</dt><dd>' + qtd(x.l.faltas) + '</dd></div>' +
        '<div><dt>Dias doente</dt><dd>' + qtd(x.l.atestado) + '</dd></div>' +
        '<div><dt>' + (x.l.t.tipo === 'mensal' ? 'Salário' : 'Valor base (diárias)') + '</dt><dd class="valor">' + brl(x.c.base) + '</dd></div>' +
        '<div><dt>Adicionais</dt><dd class="valor">' + brl(x.c.adicionais) + '</dd></div>' +
        '<div><dt>Cesta + combustível</dt><dd class="valor">' + brl(x.c.beneficios) + '</dd></div>' +
        '<div><dt>Adiantamento</dt><dd class="valor">' + brl(x.c.adiantamento) + '</dd></div>' +
        '<div><dt>Descontos</dt><dd class="valor">' + brl(x.c.totalD) + '</dd></div>' +
        '</dl>' + (ad.length || x.c.descontos.length ? '<p class="sub" style="margin:6px 0 0;font-size:15px">' +
          (ad.length ? 'Adicionais: ' + esc(detalhe(ad)) + '. ' : '') + (x.c.descontos.length ? 'Descontos: ' + esc(detalhe(x.c.descontos)) + '.' : '') + '</p>' : '') + '</li>';
    }).join('') + '</ul>';
    if (!fechado(c)) h += '<h2>Terminou de pagar?</h2><div class="cartao"><p>Depois que todos receberam e assinaram, feche o mês. Assim ninguém muda a presença ou os valores de ' + esc(F.compLabel(c)) +
      ' sem querer. Se precisar, dá para reabrir.</p><button class="btn prim" data-acao="fechar-mes">' + ic('cadeado') + 'Fechar o mês de ' + esc(F.compLabel(c)) + '</button></div>';
    return h;
  }
  function fecharMes() {
    var c = comp(), linhas = lancsDoMes(c), m = mesDe(c);
    if (!linhas.length) { aviso('Nada lançado neste mês.'); return; }
    var esq = diasEsquecidos(c), pagos = m.pagos || {};
    var naoPagos = linhas.filter(function (x) { return x.c.liquido > 0 && !pagos[x.l.fid]; }).length;
    var msg = 'Fechar ' + F.compLabel(c) + '? Depois de fechado, ninguém muda presença, valores ou descontos deste mês (dá para reabrir se precisar).';
    if (esq.length) msg += ' Atenção: ainda faltou marcar a presença em ' + plural(esq.length, 'dia', 'dias') + '.';
    if (naoPagos && Object.keys(pagos).length) msg += ' Atenção: ' + plural(naoPagos, 'funcionário ainda não está marcado', 'funcionários ainda não estão marcados') + ' como pago na lista do Pix.';
    perguntar(msg, 'Fechar o mês').then(function (ok) {
      if (!ok) return;
      m.fechado = { em: hojeISO() }; salvar(); render(); window.scrollTo(0, 0); aviso(F.compLabel(c) + ' fechado.');
    });
  }

  /* ---------- Tela: Pagar por Pix ---------- */
  var TIPOS_PIX = ['CPF', 'Telefone', 'E-mail', 'Chave aleatória', 'CNPJ'];
  function valorPix(v) { return F.r2(num(v)).toFixed(2).replace('.', ','); } // 1677,00: o jeito que o app do banco aceita
  function telaPagar() {
    var c = comp(), m = mesDe(c), trav = fechado(c), pagos = (m && m.pagos) || {};
    var linhas = lancsDoMes(c).filter(function (x) { return x.c.liquido > 0; });
    var h = '<p><a href="#folha" class="voltar">‹ Voltar para a Folha</a></p><h1>Pagar por Pix</h1><p class="sub">' + esc(F.compLabel(c)) + '. Copie a chave e o valor, faça o Pix no app do banco e toque em <b>Paguei</b>.</p>';
    if (trav) h += bannerFechado(c);
    if (!linhas.length) return h + '<div class="vazio"><p>Nada a pagar neste mês.</p><a class="btn prim" href="#lancar">Ir para Lançar</a></div>';
    var tot = 0, pago = 0, nPago = 0;
    linhas.forEach(function (x) { tot += x.c.liquido; if (pagos[x.l.fid]) { pago += x.c.liquido; nPago++; } });
    h += '<div class="destaque"><span>Falta pagar · ' + (linhas.length - nPago) + ' de ' + linhas.length + '</span><strong class="valor">' + brl(tot - pago) + '</strong></div>' +
      '<div class="numeros"><div><small>Já pago</small><b class="valor">' + brl(pago) + '</b></div><div><small>Total do mês</small><b class="valor">' + brl(tot) + '</b></div></div>';
    var semPix = linhas.filter(function (x) { return !(x.f && x.f.pix); }).length;
    if (semPix) h += '<div class="alerta">' + plural(semPix, 'funcionário ainda está', 'funcionários ainda estão') + ' sem chave Pix. Toque em <b>Cadastrar Pix</b> no nome dele.</div>';
    h += '<ul class="lista">' + linhas.map(function (x) {
      var f = x.f || {}, pg = pagos[x.l.fid];
      return '<li class="pagar-item' + (pg ? ' pago' : '') + '"><div class="pagar-topo"><b>' + esc(nomeCompleto(x.f, x.l)) + '</b><span class="valor">' + brl(x.c.liquido) + '</span></div>' +
        (f.pix ? '<div class="pix-chave"><small>' + esc(f.pixTipo || 'Chave Pix') + (f.pixNome ? ' · em nome de ' + esc(f.pixNome) : '') + '</small><code>' + esc(f.pix) + '</code></div>' +
          '<div class="pagar-btns"><button class="btn peq" data-acao="copiar-pix" data-id="' + esc(x.l.fid) + '">' + ic('copiar') + 'Copiar chave</button>' +
          '<button class="btn peq" data-acao="copiar-valor" data-id="' + esc(x.l.fid) + '">' + ic('copiar') + 'Copiar valor</button></div>'
          : '<div class="pagar-btns"><button class="btn peq" data-acao="editar-func" data-id="' + esc(x.l.fid) + '">' + ic('pix') + 'Cadastrar Pix</button>' +
          '<button class="btn peq" data-acao="copiar-valor" data-id="' + esc(x.l.fid) + '">' + ic('copiar') + 'Copiar valor</button></div>') +
        '<button class="btn pagar-ok" data-acao="pago" data-id="' + esc(x.l.fid) + '" aria-pressed="' + !!pg + '"' + (trav ? ' disabled' : '') + '>' +
        (pg ? '✓ Pago em ' + esc(F.dataBR(pg)) + (trav ? '' : ' <small>(tocar para desfazer)</small>') : 'Paguei') + '</button></li>';
    }).join('') + '</ul>';
    h += '<div class="btns" style="margin-top:16px"><button class="btn" data-acao="pdf-pagamentos">' + ic('baixar') + 'Baixar lista de pagamento (PDF)</button>' +
      (trav ? '' : '<button class="btn" data-acao="fechar-mes">' + ic('cadeado') + 'Fechar o mês</button>') + '</div>';
    return h;
  }
  function copiarTexto(texto, rotulo) {
    var falhou = function () {
      abrirDlg('Copiar ' + rotulo, '<p>Toque e segure no texto abaixo e escolha <b>Copiar</b>:</p><input class="entrada copiar-campo" readonly value="' + esc(texto) + '">',
        '<button class="btn prim" data-acao="fechar">Pronto</button>');
      var i = $('.copiar-campo', dlg); if (i) { i.focus(); i.select(); }
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(texto).then(function () { aviso(rotulo.charAt(0).toUpperCase() + rotulo.slice(1) + ' copiado: ' + texto); }, falhou);
    else falhou();
  }
  function dadosPagamentos() {
    var c = comp(), m = mesDe(c), pagos = (m && m.pagos) || {};
    var linhas = lancsDoMes(c).filter(function (x) { return x.c.liquido > 0; });
    return {
      empresa: cfg().empresa, mes: F.compLabel(c), pagamento: F.dataBR(m && m.pagamento),
      linhas: linhas.map(function (x) { var f = x.f || {}; return [nomeCompleto(x.f, x.l), f.pixTipo || '', f.pix || '', f.pixNome || '', F.valor(x.c.liquido), pagos[x.l.fid] ? 'Pago ' + F.dataBR(pagos[x.l.fid]) : '']; }),
      total: brl(linhas.reduce(function (s2, x) { return s2 + x.c.liquido; }, 0))
    };
  }

  /* Salvar arquivo: no Claude usa a capacidade "downloads"; fora dele, o download normal do navegador */
  function falhaDownload(msg) {
    abrirDlg('Não consegui baixar o arquivo', '<p>' + esc(msg) + '</p><p>Se estiver no app do Claude no celular, abra o artefato pelo navegador (Chrome ou Safari, em claude.ai) ou pelo computador e tente de novo.</p>');
  }
  function baixar(nome, conteudo, tipo) {
    return usar('downloads').then(function (dl) {
      if (dl) {
        return dl.save({ filename: nome, data: conteudo }).then(function () { aviso('Arquivo salvo: ' + nome); }, function (e) {
          var c = (e && e.code) || 'desconhecido';
          if (c === 'declined') { aviso('Download cancelado.'); return; }
          if (c === 'rate_limited') { aviso('Já tem um download esperando confirmação. Aguarde e tente de novo.'); return; }
          if (c === 'host_unavailable') return falhaDownload('Este app do Claude não deixa salvar arquivos.');
          falhaDownload('O Claude recusou o download (código: ' + c + ').');
        });
      }
      if (window.claude) return falhaDownload('O download não está liberado nesta tela do Claude.');
      var blob = conteudo instanceof Blob ? conteudo : new Blob([conteudo], { type: tipo || 'application/octet-stream' });
      var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nome;
      document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    });
  }
  /* Monta os dados e gera o PDF */
  function gerarPdf(promessaBlob, nome) {
    abrirDlg('Gerando o PDF…', '<p>Montando o arquivo <b>' + esc(nome) + '</b>. Leva poucos segundos.</p>');
    promessaBlob.then(function (blob) {
      fecharDlg(true);
      return baixar(nome, blob, 'application/pdf');
    }).catch(function (e) {
      abrirDlg('Não consegui gerar o PDF', '<p>' + esc(e && e.message || e) + '</p><p>Tente baixar o PDF novamente.</p>');
    });
  }
  /* Dados de um contracheque no modelo "Recibo de Pagamento" */
  function dadosRecibo(x) {
    var C = cfg(), f = x.f || {}, l = x.l, t = l.t || {};
    var p = [plural(l.dias, 'dia trabalhado', 'dias trabalhados')];
    if (num(l.band)) p.push(qtd(l.band) + ' banderando coco');
    p.push(plural(l.faltas, 'falta', 'faltas'));
    p.push(qtd(l.atestado) + ' doente/atestado');
    if (num(l.ferias)) p.push(qtd(l.ferias) + ' de férias');
    p.push(qtd(l.horasHE) + ' h extras');
    return {
      codigo: f.codigo || '', nome: (x.f ? x.f.nome : l.nome) || '', cargo: f.funcao || '', lotacao: f.lotacao || C.lotacao || '',
      admissao: F.dataBR(f.admissao), cpf: f.cpf || '', banco: f.banco || '', agencia: f.agencia || '', conta: f.conta || '', tipoConta: f.tipoConta || '',
      salarioContratual: t.tipo === 'mensal' ? F.valor(t.salario) : F.valor(t.diaria) + ' / dia',
      freq: p.join(' · '), obs: l.obs, c: x.c
    };
  }
  function dadosRecibos(lista) {
    var C = cfg(), cp = comp();
    return {
      empresa: C.empresa, documento: C.documento, competencia: F.compLabel(cp), duasVias: ui.duasVias,
      itens: lista.map(dadosRecibo)
    };
  }
  function dadosFolha() {
    var C = cfg(), c = comp(), m = mesDe(c), linhas = lancsDoMes(c);
    var T = { b: 0, a: 0, be: 0, ad: 0, d: 0, l: 0, dias: 0, f: 0, at: 0 };
    var rows = linhas.map(function (x) {
      var ad = x.c.proventos.filter(function (p) { return p.grupo === 'adic'; });
      T.b += x.c.base; T.a += x.c.adicionais; T.be += x.c.beneficios; T.ad += x.c.adiantamento; T.d += x.c.totalD; T.l += x.c.liquido;
      T.dias += num(x.l.dias) + num(x.l.band); T.f += num(x.l.faltas); T.at += num(x.l.atestado);
      return [nomeCompleto(x.f, x.l), qtd(num(x.l.dias) + num(x.l.band)), qtd(x.l.faltas), qtd(x.l.atestado), num(x.l.horasHE) ? qtd(x.l.horasHE) + ' h' : '',
        F.valor(x.c.base), F.valor(x.c.adicionais) + (ad.length ? '\n' + detalhe(ad) : ''), F.valor(x.c.beneficios), F.valor(x.c.adiantamento),
        F.valor(x.c.totalD) + (x.c.descontos.length ? '\n' + detalhe(x.c.descontos) : ''), brl(x.c.liquido), ''];
    });
    return {
      empresa: C.empresa, mes: F.compCurta(c), pagamento: F.dataBR(m && m.pagamento) || '', linhas: rows,
      total: ['TOTAL (' + linhas.length + ')', qtd(T.dias), qtd(T.f), qtd(T.at), '', F.valor(T.b), F.valor(T.a), F.valor(T.be), F.valor(T.ad), F.valor(T.d), brl(T.l), ''],
      taxas: ['Diária normal ' + brl(C.diaria), 'Diária banderando ' + brl(C.band), 'Carrada de coco ' + brl(C.carrada), 'Diária de hora extra ' + brl(C.he)]
    };
  }

  function textoResumo() {
    var c = comp(), linhas = lancsDoMes(c), m = mesDe(c), tot = 0;
    var t = 'FOLHA DE PAGAMENTO – ' + cfg().empresa + ' – ' + F.compCurta(c) + (m && m.pagamento ? ' (pagamento ' + F.dataBR(m.pagamento) + ')' : '') + '\n\n';
    linhas.forEach(function (x) {
      tot += x.c.liquido;
      t += nomeCompleto(x.f, x.l) + ': ' + resumoFreq(x.l) + ' | recebe ' + brl(x.c.totalP) + ' | adiantamento ' + brl(x.c.adiantamento) + ' | descontos ' + brl(x.c.totalD) + ' | LÍQUIDO ' + brl(x.c.liquido) + '\n';
    });
    return t + '\nTOTAL A PAGAR: ' + brl(tot);
  }
  function copiar(texto) {
    var falhou = function () {
      abrirDlg('Copiar resumo', '<p>Selecione o texto e copie:</p><textarea class="entrada" style="min-height:300px;font-size:15px" readonly>' + esc(texto) + '</textarea>');
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(texto).then(function () { aviso('Resumo copiado. Cole no WhatsApp ou no chat.'); }, falhou);
    else falhou();
  }
  function csv() {
    var c = comp(), linhas = lancsDoMes(c);
    var v = function (n) { return F.valor(n).replace(/\./g, ''); };
    var cab = ['Funcionário', 'Dias trabalhados', 'Banderando', 'Faltas', 'Dias doente', 'Férias', 'Horas extras', 'Diárias HE', 'Valor base', 'Adicionais', 'Cesta', 'Combustível', 'Adiantamento', 'Empréstimo', 'Vales', 'Outros descontos', 'Total a receber', 'Total descontos', 'Líquido'];
    var rows = linhas.map(function (x) {
      var outros = (x.l.extrasD || []).reduce(function (s, e) { return s + num(e.valor); }, 0);
      return [nomeCompleto(x.f, x.l), qtd(x.l.dias), qtd(x.l.band), qtd(x.l.faltas), qtd(x.l.atestado), qtd(x.l.ferias), qtd(x.l.horasHE), qtd(x.l.diariasHE),
        v(x.c.base), v(x.c.adicionais), v(x.l.cesta), v(x.l.combustivel), v(x.c.adiantamento), v(x.l.emprestimo), v(x.l.vales), v(outros), v(x.c.totalP), v(x.c.totalD), v(x.c.liquido)];
    });
    return '﻿' + [cab].concat(rows).map(function (r) { return r.map(function (s) { return '"' + String(s).replace(/"/g, '""') + '"'; }).join(';'); }).join('\r\n');
  }

  /* ---------- Tela: Recibos (contracheques) ---------- */
  function telaRecibos() {
    var c = comp(), linhas = lancsDoMes(c);
    var h = '<h1>Contracheques</h1><p class="sub">Um recibo por funcionário, com tudo que recebeu e foi descontado, e espaço para assinar.</p>';
    if (!linhas.length) return h + '<div class="vazio"><p>Nada lançado em ' + esc(F.compLabel(c)) + '.</p><a class="btn prim" href="#lancar">Ir para Lançar</a></div>';
    h += '<label class="chk cartao"><input type="checkbox" id="duas-vias"' + (ui.duasVias ? ' checked' : '') + '> <span><b>Imprimir 2 vias</b><br>Uma fica com o funcionário; a outra, assinada, fica com a fazenda.</span></label>' +
      '<div class="btns"><button class="btn prim" data-acao="imprimir-todos">' + ic('baixar') + 'Baixar PDF de todos (' + linhas.length + ')</button></div>' +
      '<ul class="lista">' + linhas.map(function (x) {
        return '<li><button class="item" data-acao="ver-recibo" data-id="' + esc(x.l.fid) + '"><span class="item-nome">' + esc(nomeCompleto(x.f, x.l)) + '</span>' +
          '<span class="item-info">Ver e imprimir o contracheque</span><span class="item-valor"><b class="valor">' + brl(x.c.liquido) + '</b><small>líquido</small></span></button></li>';
      }).join('') + '</ul>';
    return h;
  }
  function reciboHTML(x, via) {
    var C = cfg(), d = dadosRecibo(x), c = x.c;
    var cel = function (rot, val, cls, span) { return '<td' + (cls ? ' class="' + cls + '"' : '') + (span ? ' colspan="' + span + '"' : '') + '><small>' + rot + '</small>' + esc(val || '') + '</td>'; };
    var itens = c.proventos.map(function (p) { return [p.cod, p.desc, p.ref, F.valor(p.valor), '']; })
      .concat(c.descontos.map(function (q) { return [q.cod, q.desc, q.ref, '', F.valor(q.valor)]; }));
    var vazias = Math.max(0, 8 - itens.length);
    var linhas = itens.map(function (it) {
      return '<tr><td>' + esc(it[0]) + '</td><td>' + esc(it[1]) + '</td><td class="r ref">' + esc(it[2]) + '</td><td class="r">' + it[3] + '</td><td class="r">' + it[4] + '</td></tr>';
    }).join('') + new Array(vazias + 1).join('<tr class="vz"><td></td><td></td><td></td><td></td><td></td></tr>');
    return '<div class="rp">' +
      '<table class="rp-t rp-topo"><tr><td class="rp-tit"><b>Recibo de Pagamento</b><span>( Folha de Pagamento )</span>' + (via ? '<em>' + esc(via) + '</em>' : '') + '</td>' +
      '<td class="rp-ass"><small>Data e Assinatura</small><span>____/____/______</span><span class="lin"></span></td></tr></table>' +
      '<table class="rp-t"><tr>' + cel('Empregador', String(C.empresa || '').toUpperCase(), 'w44') + cel('Inscrição', d.documento || C.documento) + cel('Admissão', d.admissao) + cel('Competência', F.compLabel(comp())) + '</tr></table>' +
      '<table class="rp-t"><tr>' + cel('Empregado', (d.codigo ? d.codigo + ' ' : '') + d.nome.toUpperCase(), 'w44 cinza') + cel('Cargo', d.cargo.toUpperCase()) + cel('Lotação', d.lotacao.toUpperCase()) + '</tr></table>' +
      '<table class="rp-t"><tr>' + cel('CPF:', d.cpf) + cel('Banco', d.banco) + cel('Agência', d.agencia) + cel('Conta', d.conta) + cel('Tipo de Conta', d.tipoConta) + '</tr></table>' +
      '<div class="rp-disc">Discriminação das Verbas</div>' +
      '<table class="rp-itens"><thead><tr><th>Cód.</th><th>Descrição</th><th class="r">Referência</th><th class="r">Provento</th><th class="r">Desconto</th></tr></thead><tbody>' + linhas + '</tbody></table>' +
      '<table class="rp-t rp-tot"><tr><td rowspan="2" class="rp-freq">Frequência: ' + esc(d.freq) + '<br>Valor líquido por extenso: ' + esc(F.extenso(c.liquido)) + (d.obs ? '<br>Obs.: ' + esc(d.obs) : '') + '</td>' +
      '<td class="r ad"><small>Adiantamento</small>' + F.valor(c.adiantamento) + '</td><td class="r"><small>Total de Proventos</small>' + F.valor(c.totalP) + '</td><td class="r"><small>Total de Descontos</small>' + F.valor(c.totalD) + '</td></tr>' +
      '<tr><td colspan="2" class="sem"></td><td class="r cinza liq"><small>Líquido a Receber</small><b>' + F.valor(c.liquido) + '</b></td></tr></table>' +
      '<table class="rp-t rp-rod"><tr>' + cel('Salário Contratual', d.salarioContratual) + cel('Base de Cálculo do INSS', '') + cel('Base de Cálculo do FGTS', '') + cel('FGTS', '') + cel('FGTS Contribuição Social', '') + cel('Base de Cálculo do IRRF(S)', '') + '</tr></table>' +
      '</div>';
  }

  function verRecibo(fid) {
    var linhas = lancsDoMes(comp()), i = linhas.findIndex(function (x) { return x.l.fid === fid; }), x = linhas[i];
    if (!x) return;
    var prox = linhas[i + 1];
    abrirDlg('Contracheque', '<div class="papel"><div class="papel-zoom">' + reciboHTML(x, '') + '</div></div>',
      '<button class="btn prim" data-acao="imprimir-recibo" data-id="' + esc(fid) + '">' + ic('baixar') + 'Baixar PDF</button>' +
      (prox ? '<button class="btn" data-acao="ver-recibo" data-id="' + esc(prox.l.fid) + '">Próximo ›</button>' : ''));
    ajustarZoom();
  }
  /* O recibo tem largura de papel (720 px): no celular, diminui para caber na tela */
  function ajustarZoom() {
    var z = $('.papel-zoom', dlg);
    if (z) z.style.zoom = Math.min(1, (z.parentNode.clientWidth - 24) / 720);
  }
  window.addEventListener('resize', ajustarZoom);

  /* ---------- Tela: Equipe e ajustes ---------- */
  function telaEquipe() {
    var C = cfg();
    var lista = db.funcionarios.slice().sort(function (a, b) { return Number(ativoAgora(b)) - Number(ativoAgora(a)) || a.nome.localeCompare(b.nome, 'pt-BR'); });
    return DP.pagina('Equipe', 'Gerencie o cadastro, o vínculo e os dados de pagamento da equipe.',
      '<button class="btn prim" data-acao="novo-func">' + DP.icone('mais') + 'Novo funcionário</button>') +
      '<section class="dp-painel dp-registros"><div class="dp-filtros"><label class="dp-busca">' + DP.icone('pesquisa') +
      '<input type="search" id="dp-buscar-equipe" placeholder="Buscar por nome, cargo ou setor…" aria-label="Buscar funcionários" value="' +
      esc(ui.buscaEquipe || '') + '"></label><select id="dp-status-equipe" aria-label="Situação da equipe"><option value="">Todas as situações</option>' +
      '<option value="ativo"' + (ui.statusEquipe === 'ativo' ? ' selected' : '') + '>Ativos</option><option value="inativo"' +
      (ui.statusEquipe === 'inativo' ? ' selected' : '') + '>Inativos</option></select></div><div id="dp-equipe-resultados">' +
      listaEquipe(lista, C) + '</div></section>';
  }
  function listaEquipe(lista, C) {
    var normalizar = function (v) { return String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); };
    var texto = normalizar(ui.buscaEquipe).trim();
    var itens = lista.filter(function (f) {
      return (!ui.statusEquipe || (ui.statusEquipe === 'ativo') === ativoAgora(f)) &&
        normalizar([f.nome, f.apelido, f.funcao, f.lotacao, f.codigo].join(' ')).includes(texto);
    });
    if (!itens.length) return '<div class="dp-empty"><span class="dp-empty-icon">' + DP.icone('equipe') +
      '</span><h3>' + (lista.length ? 'Nenhum funcionário encontrado' : 'Nenhum funcionário cadastrado') + '</h3><p>' +
      (lista.length ? 'Altere a busca ou o filtro de situação.' : 'Cadastre a equipe ou importe a folha em PDF em Lançamentos.') +
      '</p>' + (lista.length ? '' : '<button class="btn prim" data-acao="novo-func">' + DP.icone('mais') + 'Cadastrar funcionário</button>') + '</div>';
    return '<div class="dp-table-wrap"><table class="dp-table"><thead><tr><th scope="col">Funcionário</th><th scope="col">Cargo / setor</th>' +
      '<th scope="col">Vínculo</th><th scope="col">Situação</th><th scope="col"><span class="sr-only">Ações</span></th></tr></thead><tbody>' +
      itens.map(function (f) {
        var iniciais = f.nome.trim().split(/\s+/).slice(0, 2).map(function (palavra) { return palavra[0]; }).join('').toUpperCase();
        return '<tr><td><button type="button" class="dp-pessoa dp-ficha-link" data-acao="ver-func" data-id="' + esc(f.id) +
          '"><span class="dp-avatar" aria-hidden="true">' + esc(iniciais) + '</span><span><strong>' +
          esc(nomeCompleto(f)) + '</strong><small>Matrícula ' + esc(f.codigo || '—') + '</small></span>' + DP.icone('direita') + '</button></td><td>' +
          esc(f.funcao || '—') + '<small>' + esc(f.lotacao || '') + '</small></td><td>' +
          esc(f.vinculo || (f.tipo === 'mensal' ? 'Salário fixo' : 'Por diária')) + '</td><td><span class="dp-pill' +
          (ativoAgora(f) ? ' dp-pill-ok' : '') + '">' + (ativoAgora(f) ? 'Ativo' : 'Inativo') +
          '</span></td><td><button class="dp-link-button" data-acao="editar-func" data-id="' + esc(f.id) +
          '">Editar ' + DP.icone('direita') + '</button></td></tr>';
      }).join('') + '</tbody></table></div>';
  }
  function atualizarBuscaEquipe() {
    $('#dp-equipe-resultados').innerHTML = listaEquipe(db.funcionarios.slice().sort(function (a, b) {
      return Number(ativoAgora(b)) - Number(ativoAgora(a)) || a.nome.localeCompare(b.nome, 'pt-BR');
    }), cfg());
  }
  function telaAjustes() {
    var C = cfg();
    var h = DP.pagina('Configurações', 'Configure os valores da folha e gerencie as cópias de segurança.');
    h += '<h2>Dados da fazenda e valores</h2><form id="form-ajustes" class="cartao"><div class="campos">' +
      '<div class="campo"><label for="c-empresa">Nome da fazenda / empresa</label><input type="text" id="c-empresa" value="' + esc(C.empresa) + '"></div>' +
      '<div class="campo"><label for="c-documento">Inscrição: CNPJ ou CPF (opcional)</label><input type="text" id="c-documento" value="' + esc(C.documento) + '"></div>' +
      '<div class="campo"><label for="c-endereco">Endereço / cidade (opcional)</label><input type="text" id="c-endereco" value="' + esc(C.endereco) + '"></div>' +
      '<div class="campo"><label for="c-lotacao">Lotação padrão no contracheque (opcional)</label><input type="text" id="c-lotacao" value="' + esc(C.lotacao || '') + '" placeholder="ex.: FAZENDA"></div>' +
      campoMoeda('c-diaria', 'Diária normal', C.diaria) + campoMoeda('c-band', 'Diária banderando coco', C.band) +
      campoMoeda('c-carrada', 'Carrada de coco', C.carrada) + campoMoeda('c-he', '1 diária de hora extra', C.he) +
      campoMoeda('c-cesta', 'Cesta básica', C.cesta) + campoMoeda('c-combustivel', 'Vale combustível', C.combustivel) +
      campoMoeda('c-adiantamento', 'Adiantamento do mês', C.adiantamento) +
      '<div class="campo"><label for="c-horasPorDiaria">Horas extras que valem 1 diária</label><input type="text" inputmode="decimal" id="c-horasPorDiaria" value="' + esc(qtd(C.horasPorDiaria)) + '"></div>' +
      '<div class="campo"><label for="c-diasUteis">Dias de trabalho no mês</label><input type="text" inputmode="numeric" id="c-diasUteis" value="' + esc(qtd(C.diasUteis)) + '"></div>' +
      '</div><label class="chk"><input type="checkbox" id="c-arredondar"' + (C.arredondar ? ' checked' : '') + '> <span><b>Cortar os centavos das horas extras</b><br>Como na folha em papel: 1,5 diária × R$ 75 = R$ 112 (e não R$ 112,50).</span></label>' +
      '<label class="chk"><input type="checkbox" id="c-folgaDomingo"' + (C.folgaDomingo !== false ? ' checked' : '') + '> <span><b>Domingo é folga</b><br>Domingo sem ninguém marcado não aparece no aviso de dia esquecido.</span></label>' +
      '<label class="chk"><input type="checkbox" id="c-pagarAtestado"' + (C.pagarAtestado ? ' checked' : '') + '> <span><b>Pagar os dias de atestado (doença)</b><br>Se marcado, cada dia doente com atestado é pago como uma diária normal.</span></label>' +
      '<p class="sub">Ao salvar, o app pergunta se os valores novos também valem para o mês que está na tela. Meses antigos guardam os valores da época.</p>' +
      '<button class="btn prim" type="submit">Salvar ajustes</button></form>';
    var temaAtual = document.documentElement.dataset.tema || 'claro', letraAtual = document.documentElement.dataset.letra || 'normal';
    h += '<h2>Aparência</h2><p class="sub">Escolha o que fica mais fácil de ler neste aparelho. Não muda nenhum dado.</p>' +
      '<div class="dp-tabs" role="group" aria-label="Tema"><button type="button" data-acao="tema" data-t="claro" aria-pressed="' + (temaAtual === 'claro') + '">Tema claro (melhor no sol)</button>' +
      '<button type="button" data-acao="tema" data-t="escuro" aria-pressed="' + (temaAtual === 'escuro') + '">Tema escuro</button></div>' +
      '<div class="dp-tabs" role="group" aria-label="Tamanho da letra" style="margin-top:8px"><button type="button" data-acao="letra" data-t="normal" aria-pressed="' + (letraAtual === 'normal') + '">Letra normal</button>' +
      '<button type="button" data-acao="letra" data-t="grande" aria-pressed="' + (letraAtual === 'grande') + '">Letra grande</button></div>';
    if (DPInstalacao.disponivel) h += '<h2>Dados no aparelho</h2><p class="sub">Instale o DP e guarde uma cópia da folha e dos anexos antes de trocar de aparelho.</p>' +
      '<div class="btns"><button type="button" class="btn" data-acao="instalar-dp">Instalar aplicativo</button>' +
      '<button type="button" class="btn" data-acao="proteger-dados">Proteger dados no aparelho</button></div>';
    h += '<h2>Cópia de segurança</h2><p class="sub">' + (banco.modo === 'rede' ? 'Os dados ficam no <b>computador que executa o DP</b> e são compartilhados pelos aparelhos na sua rede privada.' :
      banco.modo === 'nuvem' ? 'A folha fica na conta do Claude. Os registros de RH e anexos ficam neste navegador.' :
      'Os dados ficam guardados <b>neste navegador</b>. Para transferir o trabalho para outro aparelho, baixe e abra uma cópia nele.') + ' A cópia do DP inclui os registros, atestados e demais anexos.</p>' +
      '<div class="btns">' +
      '<button class="btn" data-acao="baixar-backup">' + ic('baixar') + 'Baixar cópia</button>' +
      '<button class="btn" data-acao="restaurar">' + ic('abrir') + 'Abrir uma cópia</button>' +
      '<button class="btn perigo" data-acao="apagar-tudo">Apagar todos os dados</button></div>';
    return h;
  }
  function fichaSecao(titulo, dados) {
    return '<section class="dp-ficha-secao"><h3>' + esc(titulo) + '</h3><dl class="dp-ficha-dados">' +
      dados.map(function (p) { return '<div><dt>' + esc(p[0]) + '</dt><dd>' + esc(p[1] || '—') + '</dd></div>'; }).join('') +
      '</dl></section>';
  }
  function fichaBotao(acao, id, texto, prim, pag) {
    return '<button type="button" class="btn peq' + (prim ? ' prim' : '') + '" data-acao="' + acao + '" data-id="' + esc(id) +
      '"' + (pag ? ' data-pag="' + esc(pag) + '"' : '') + '>' + esc(texto) + '</button>';
  }
  function fichaHistorico(id, atual, editavel) {
    var meses = Object.keys(db.meses).sort().reverse();
    if (Object.hasOwn(db.meses, atual)) meses = [atual].concat(meses.filter(function (c) { return c !== atual; }));
    var registros = meses.map(function (c) {
      return F.pagamentosRegistrados(mesDe(c).lanc[id]).slice().sort(function (a, b) {
        return String(b.data || '').localeCompare(String(a.data || ''));
      }).map(function (p) {
        return '<li><div><strong>' + brl(p.valor) + '</strong><small>' + esc(F.dataBR(p.data)) + ' · ' + esc(F.compLabel(c)) +
          (p.metodo ? ' · ' + esc(p.metodo) : '') + '</small>' + (p.nota ? '<small>' + esc(p.nota) + '</small>' : '') +
          '</div>' + (c === atual && editavel ? '<div class="dp-ficha-acoes">' + fichaBotao('pagamento-func', id, 'Editar pagamento', false, p.id) +
            fichaBotao('remover-pagamento', id, 'Remover', false, p.id) + '</div>' : '') + '</li>';
      }).join('');
    }).join('');
    return registros ? '<ul class="dp-ficha-pagamentos">' + registros + '</ul>' : '<p class="sub">Ainda não há pagamentos no histórico.</p>';
  }
  function abrirFicha(id) {
    var f = func(id);
    if (!f) return;
    var c = comp(), m = mesDe(c), l = m?.lanc[id], jaPago = m?.pagos?.[id];
    var conta = l ? F.calcular(l, cfg()) : null;
    var valores = [['Forma de pagamento', f.tipo === 'mensal' ? 'Salário fixo' : 'Por diária']];
    if (f.tipo === 'mensal') valores.push(['Salário mensal', brl(f.salario)]);
    [['diaria', 'Diária normal'], ['band', 'Diária banderando coco'], ['carrada', 'Carrada de coco'], ['he', 'Diária de hora extra'],
      ['cesta', 'Cesta básica'], ['combustivel', 'Vale combustível'], ['adiantamento', 'Adiantamento padrão']].forEach(function (p) {
      valores.push([p[1], brl(F.taxa(f, cfg(), p[0]))]);
    });
    var corpo = '<section class="dp-ficha-secao"><div class="dp-ficha-topo"><div><h3>Pagamento da competência</h3><p class="sub">' +
      esc(F.compLabel(c)) + '</p></div><div class="dp-ficha-acoes">' +
      (fechado(c) && conta ? fichaBotao('editar-folha-func', id, 'Ver folha') :
        !fechado(c) && !jaPago ? fichaBotao('editar-folha-func', id, 'Editar folha') : '') +
      (!fechado(c) && !jaPago ? fichaBotao('pagamento-func', id, 'Registrar pagamento', true) : '') + '</div></div>' +
      (conta ? '<div class="numeros"><div><small>Proventos</small><b>' + brl(conta.totalP) +
        '</b></div><div><small>Adiantamentos</small><b>' + brl(conta.adiantamento) +
        '</b></div><div><small>Descontos</small><b>' + brl(conta.totalD) +
        '</b></div><div><small>Líquido da folha</small><b>' + brl(conta.liquido) + '</b></div></div>' : '<p class="sub">Folha sem lançamento para este funcionário.</p>') +
      (jaPago ? '<p class="sub">Folha marcada como paga em ' + esc(F.dataBR(jaPago)) + '.</p>' : '') +
      '<h4>Histórico de pagamentos</h4>' + fichaHistorico(id, c, !fechado(c) && !jaPago) + '</section>' +
      fichaSecao('Cadastro', [['Matrícula', f.codigo], ['Apelido', f.apelido], ['CPF', f.cpf], ['Cargo', f.funcao],
        ['Setor / lotação', f.lotacao], ['Vínculo', f.vinculo], ['Jornada', f.jornada], ['Situação', ativoAgora(f) ? 'Ativo' : 'Inativo'],
        ['Admissão', F.dataBR(f.admissao)], ['Desligamento', F.dataBR(f.desligamento)], ['Telefone', f.telefone], ['E-mail', f.email]]) +
      fichaSecao('Valores do cadastro', valores) +
      fichaSecao('Dados bancários e Pix', [['Tipo de chave Pix', f.pixTipo], ['Chave Pix', f.pix], ['Titular do Pix', f.pixNome],
        ['Banco', f.banco], ['Agência', f.agencia], ['Conta', f.conta], ['Tipo de conta', f.tipoConta]]);
    edicao = null;
    abrirDlg(nomeCompleto(f), corpo, '<button class="btn" data-acao="fechar">Fechar ficha</button>' +
      fichaBotao('editar-func', id, 'Editar cadastro', true));
  }
  function verificarPagamento(c, id) {
    if (rede.falha) { aviso('Atualize a folha compartilhada antes de registrar pagamentos.'); return false; }
    if (fechado(c)) { aviso('Reabra a competência na Folha de pagamento para alterar o histórico.'); return false; }
    if (mesDe(c)?.pagos?.[id]) { aviso('Na aba Pagamentos, desmarque a folha como paga antes de alterar os adiantamentos.'); return false; }
    return !!func(id);
  }
  function abrirPagamento(id, pid) {
    var c = comp(), f = func(id);
    if (!verificarPagamento(c, id)) return;
    var l = mesDe(c)?.lanc[id], pagamentos = F.pagamentosRegistrados(l);
    var pagamento = pagamentos.find(function (p) { return p.id === pid; });
    if (pid && !pagamento) { aviso('Pagamento não encontrado.'); return; }
    var anterior = l && !pagamentos.length ? Math.max(0, num(l.adiantamento)) : 0;
    var corpo = '<p class="sub">' + esc(nomeCompleto(f)) + ' · ' + esc(F.compLabel(c)) +
      '</p><form id="form-pagamento-func" data-comp="' + esc(c) + '" data-id="' + esc(id) + '" data-pag="' + esc(pid || '') +
      '" data-anterior="' + anterior + '"><div class="campos">' +
      '<div class="campo"><label for="fp-data">Data em que recebeu</label><input type="date" required name="data" id="fp-data" value="' +
      esc(pagamento?.data || hojeISO()) + '"></div><div class="campo"><label for="fp-valor">Valor recebido (R$)</label>' +
      '<input type="text" inputmode="decimal" required maxlength="16" name="valor" id="fp-valor" placeholder="0,00" value="' +
      esc(pagamento ? F.valor(pagamento.valor) : '') + '"></div><div class="campo"><label for="fp-metodo">Forma de pagamento</label>' +
      '<select name="metodo" id="fp-metodo"><option value="">Selecione</option>' + ['Pix', 'Dinheiro', 'Transferência', 'Outra'].map(function (x) {
        return '<option' + (pagamento?.metodo === x ? ' selected' : '') + '>' + x + '</option>';
      }).join('') + '</select></div><div class="campo"><label for="fp-nota">Observação</label>' +
      '<input type="text" maxlength="140" name="nota" id="fp-nota" value="' + esc(pagamento?.nota || '') + '"></div></div>' +
      (anterior ? '<div class="campo"><label for="fp-anterior">A folha já tem ' + brl(anterior) + ' sem registro no histórico</label>' +
        '<select required name="tratamento" id="fp-anterior"><option value="">Escolha como considerar esse valor</option>' +
        '<option value="trocar">Usar só o pagamento que estou registrando</option>' +
        '<option value="manter">Somar ao valor que já foi pago</option></select></div>' : '') +
      '<p class="sub">O valor sai do líquido a pagar nesta competência.</p><p class="alerta" id="fp-erro" role="alert" hidden></p></form>';
    abrirDlg(pagamento ? 'Editar pagamento' : 'Registrar pagamento', corpo,
      fichaBotao('ver-func', id, 'Voltar à ficha') +
      '<button class="btn prim" type="submit" form="form-pagamento-func">Salvar pagamento</button>');
  }
  function guardarPagamento(c, id, l) {
    var original = mesDe(c);
    var m = original || { pagamento: pagamentoPadrao(c), lanc: {}, ordem: [] };
    db.meses[c] = Object.assign({}, m, { lanc: Object.assign({}, m.lanc, { [id]: l }) });
    if (salvar()) {
      render();
      abrirFicha(id);
      return true;
    }
    if (original) db.meses[c] = original;
    else delete db.meses[c];
    return false;
  }
  function salvarPagamento(form) {
    var c = form.dataset.comp, id = form.dataset.id, pid = form.dataset.pag;
    if (!verificarPagamento(c, id)) return;
    var dados = new FormData(form), bruto = dados.get('valor').trim();
    var valor = F.r2(num(bruto)), data = dados.get('data');
    var erro = $('#fp-erro', form);
    if (!/^\d+(?:[.,]\d{1,2})?$|^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(bruto) ||
        !(valor > 0 && valor <= 9999999.99) || !/^\d{4}-\d{2}-\d{2}$/.test(data)) {
      erro.textContent = 'Informe uma data válida e um valor maior que zero, como 300,00.';
      erro.hidden = false; return;
    }
    var f = func(id), anterior = mesDe(c)?.lanc[id], l = anterior || F.novoLanc(f, cfg());
    var lista = F.pagamentosRegistrados(l).slice(), i = lista.findIndex(function (p) { return p.id === pid; });
    if (pid && i < 0) { aviso('Pagamento não encontrado.'); return; }
    var saldo = lista.length || !anterior ? 0 : Math.max(0, num(l.adiantamento));
    if (!pid && (saldo !== num(form.dataset.anterior) || (saldo && !dados.get('tratamento')))) {
      aviso('O lançamento do mês mudou. Abra a ficha e confira novamente.'); return;
    }
    var p = { id: pid || uid(), data: data, valor: valor, metodo: dados.get('metodo'), nota: dados.get('nota').trim() };
    if (i < 0) lista.push(p); else lista[i] = p;
    var base = !anterior || (saldo && dados.get('tratamento') === 'trocar') ? 0 : l.adiantamento;
    if (guardarPagamento(c, id, Object.assign({}, l, { nome: nomeCompleto(f), adiantamento: base, pagamentos: lista }))) aviso('Pagamento salvo e abatido da folha.');
  }
  async function removerPagamento(id, pid) {
    var c = comp();
    if (!verificarPagamento(c, id)) return;
    var l = mesDe(c)?.lanc[id];
    var p = F.pagamentosRegistrados(l).find(function (p) { return p.id === pid; });
    if (!p || !await perguntar('Remover o registro de ' + brl(p.valor) + ' de ' + F.dataBR(p.data) + '? O líquido da folha será recalculado.', 'Remover pagamento')) return;
    if (!verificarPagamento(c, id) || mesDe(c)?.lanc[id] !== l) { aviso('A folha foi atualizada. Abra a ficha novamente.'); return; }
    if (guardarPagamento(c, id, Object.assign({}, l, { pagamentos: l.pagamentos.filter(function (x) { return x.id !== pid; }) }))) aviso('Pagamento removido.');
  }

  function abrirFunc(id) {
    var C = cfg(), f = id ? func(id) : { id: '', codigo: proximoCodigo(), nome: '', apelido: '', funcao: '', cpf: '', tipo: 'diaria', salario: '', ativo: true };
    var txt = function (k, rot, extra) { return '<div class="campo"><label for="f-' + k + '">' + rot + '</label><input type="text" id="f-' + k + '" value="' + esc(f[k] || '') + '"' + (extra || '') + '></div>'; };
    var opc = function (k, rot) {
      return '<div class="campo"><label for="f-' + k + '">' + rot + '</label><div class="moeda"><span>R$</span><input type="text" inputmode="decimal" id="f-' + k + '" value="' +
        esc(f[k] === '' || f[k] == null ? '' : F.valor(f[k])) + '" placeholder="padrão: ' + esc(F.valor(C[k])) + '"></div></div>';
    };
    var corpo = '<div class="campos">' +
      '<div class="campo"><label for="f-nome">Nome</label><input type="text" id="f-nome" value="' + esc(f.nome) + '" autocomplete="off"></div>' +
      '<div class="campo"><label for="f-apelido">Apelido (opcional)</label><input type="text" id="f-apelido" value="' + esc(f.apelido) + '"></div>' +
      '<div class="campo"><label for="f-funcao">Cargo / função (opcional)</label><input type="text" id="f-funcao" value="' + esc(f.funcao) + '"></div>' +
      '<div class="campo"><label for="f-cpf">CPF (opcional)</label><input type="text" inputmode="numeric" id="f-cpf" value="' + esc(f.cpf) + '"></div>' +
      txt('telefone', 'Telefone', ' inputmode="tel"') + txt('email', 'E-mail', ' inputmode="email"') +
      txt('lotacao', 'Setor / lotação', ' placeholder="' + esc(C.lotacao || 'Ex.: Campo') + '"') +
      '<div class="campo"><label for="f-vinculo">Vínculo</label><select id="f-vinculo"><option value="">Selecione…</option>' +
      ['CLT', 'Safrista', 'Temporário', 'Aprendiz', 'Estágio', 'Autônomo', 'Outro'].map(function (v) {
        return '<option' + (f.vinculo === v ? ' selected' : '') + '>' + v + '</option>';
      }).join('') + '</select></div>' +
      '<div class="campo"><label for="f-admissao">Data de admissão</label><input type="date" id="f-admissao" value="' + esc(f.admissao || '') + '"></div>' +
      '<div class="campo"><label for="f-desligamento">Data de desligamento</label><input type="date" id="f-desligamento" value="' + esc(f.desligamento || '') + '"></div>' +
      txt('jornada', 'Jornada / horário', ' placeholder="Ex.: 44 horas semanais"') + '</div>' +
      '<fieldset><legend>Pix (para pagar)</legend><div class="campos">' +
      '<div class="campo"><label for="f-pixTipo">Tipo da chave</label><select id="f-pixTipo"><option value="">—</option>' + TIPOS_PIX.map(function (t) {
        return '<option' + (f.pixTipo === t ? ' selected' : '') + '>' + t + '</option>'; }).join('') + '</select></div>' +
      txt('pix', 'Chave Pix', ' autocomplete="off" placeholder="CPF, telefone, e-mail…"') +
      txt('pixNome', 'Nome de quem recebe (se não for ele)', ' placeholder="ex.: a esposa"') + '</div></fieldset>' +
      '<details class="mais"><summary>Dados do contracheque (matrícula e banco)</summary><div class="campos" style="padding-bottom:14px">' +
      txt('codigo', 'Código (matrícula)', ' inputmode="numeric"') +
      txt('banco', 'Banco') + txt('agencia', 'Agência') + txt('conta', 'Conta') + txt('tipoConta', 'Tipo de conta', ' placeholder="ex.: Corrente, Poupança, Pix"') +
      '</div></details>' +
      '<fieldset><legend>Forma de pagamento</legend><div class="opcoes">' +
      '<label><input type="radio" name="f-tipo" value="diaria"' + (f.tipo !== 'mensal' ? ' checked' : '') + '>Por diária</label>' +
      '<label><input type="radio" name="f-tipo" value="mensal"' + (f.tipo === 'mensal' ? ' checked' : '') + '>Salário fixo</label></div>' +
      '<div class="campos" style="margin-top:12px">' + '<div class="campo"><label for="f-salario">Salário mensal (se fixo)</label><div class="moeda"><span>R$</span><input type="text" inputmode="decimal" id="f-salario" value="' + esc(num(f.salario) ? F.valor(f.salario) : '') + '"></div></div></div></fieldset>' +
      '<details class="mais"><summary>Valores diferentes do padrão (deixe vazio para usar o padrão)</summary><div class="campos" style="padding-bottom:14px">' +
      opc('diaria', 'Diária normal') + opc('band', 'Diária banderando coco') + opc('carrada', 'Carrada de coco') + opc('he', '1 diária de hora extra') + opc('cesta', 'Cesta básica') + opc('combustivel', 'Vale combustível') + opc('adiantamento', 'Adiantamento') +
      '</div></details>' +
      '<label class="chk"><input type="checkbox" id="f-ativo"' + (f.ativo !== false ? ' checked' : '') + '> <span><b>Trabalhando na fazenda</b><br>Desmarque quando sair; o histórico continua guardado.</span></label>' +
      (id ? '<button type="button" class="btn perigo peq" data-acao="excluir-func" data-id="' + esc(id) + '">Excluir do cadastro</button>' : '');
    abrirDlg(id ? 'Editar funcionário' : 'Novo funcionário', corpo, '<button class="btn" data-acao="fechar">Cancelar</button><button class="btn prim" data-acao="salvar-func" data-id="' + esc(id || '') + '">Salvar</button>');
  }
  function salvarFunc(id) {
    var nome = $('#f-nome', dlg).value.trim();
    if (!nome) { aviso('Escreva o nome.'); $('#f-nome', dlg).focus(); return; }
    var f = id ? func(id) : { id: uid() };
    if (!f) return;
    var admissao = $('#f-admissao', dlg).value, desligamento = $('#f-desligamento', dlg).value;
    if (admissao && desligamento && desligamento < admissao) { aviso('Confira a data de desligamento.'); $('#f-desligamento', dlg).focus(); return; }
    var vazioOuNum = function (k) { var v = $('#f-' + k, dlg).value.trim(); return v === '' ? '' : num(v); };
    ['codigo', 'admissao', 'desligamento', 'lotacao', 'vinculo', 'jornada', 'telefone', 'email', 'banco', 'agencia', 'conta', 'tipoConta', 'pixTipo', 'pix', 'pixNome'].forEach(function (k) { f[k] = $('#f-' + k, dlg).value.trim(); });
    if (!f.codigo) f.codigo = proximoCodigo();
    else if (/^\d+$/.test(f.codigo)) f.codigo = f.codigo.padStart(6, '0');
    Object.assign(f, {
      nome: nome, apelido: $('#f-apelido', dlg).value.trim(), funcao: $('#f-funcao', dlg).value.trim(), cpf: $('#f-cpf', dlg).value.trim(),
      tipo: $('input[name="f-tipo"]:checked', dlg).value, salario: num($('#f-salario', dlg).value), ativo: $('#f-ativo', dlg).checked,
      diaria: vazioOuNum('diaria'), band: vazioOuNum('band'), carrada: vazioOuNum('carrada'), he: vazioOuNum('he'), cesta: vazioOuNum('cesta'), combustivel: vazioOuNum('combustivel'), adiantamento: vazioOuNum('adiantamento')
    });
    if (!id) db.funcionarios.push(f);
    salvar(); fecharDlg(true); render(); aviso('Funcionário salvo.');
  }

  async function baixarBackup() {
    try {
      var copia = JSON.parse(JSON.stringify({ app: 'dp', versao: 2, salvoEm: new Date().toISOString(), config: db.config, funcionarios: db.funcionarios, meses: db.meses }));
      copia.rh = await DPDados.serializar(await DPDados.listar());
      await baixar('dp-copia-' + hojeISO() + '.json', JSON.stringify(copia), 'application/json');
      aviso('Cópia de segurança preparada.');
    } catch (e) { aviso(e.message || 'Não foi possível preparar a cópia.'); }
  }
  function objeto(x) { return x && typeof x === 'object' && !Array.isArray(x); }
  function validarFolha(d) {
    var novo = d && d.app === 'dp' && d.versao === 2;
    if (!(novo || (d && d.app === 'folha-fazenda' && d.versao === 1)) || !Array.isArray(d.funcionarios) ||
        !objeto(d.meses) || !d.funcionarios.every(function (f) { return f && typeof f.id === 'string' &&
          !!f.id && !['__proto__', 'constructor', 'prototype'].includes(f.id) && typeof f.nome === 'string' && !!f.nome.trim(); }) ||
        new Set(d.funcionarios.map(function (f) { return f.id; })).size !== d.funcionarios.length ||
        !Object.entries(d.meses).every(function (par) { return /^\d{4}-(0[1-9]|1[0-2])$/.test(par[0]) && objeto(par[1]) &&
          objeto(par[1].lanc) && Object.values(par[1].lanc).every(objeto); })) {
      throw new Error('Escolha uma cópia válida do DP ou da Folha da Fazenda.');
    }
    return novo;
  }
  async function substituirDados(proximo, rh) {
    if (DPDados.compartilhado) {
      await rede.fila;
      var resultado = await DPDados.substituirTudo(rede.revisao, proximo, rh);
      rede.revisao = resultado.revisao;
      db = proximo;
      garantirCodigos();
      await DP.recarregar(true);
      return;
    }
    var anterior = db;
    var antigos = rh ? await DPDados.listar() : null;
    if (rh) await DPDados.substituir(rh);
    db = proximo;
    if (!salvar()) {
      db = anterior;
      if (antigos) await DPDados.substituir(antigos);
      throw new Error('Não consegui gravar os dados da cópia neste navegador.');
    }
    garantirCodigos();
    await DP.recarregar(true);
  }
  $('#arq-backup').addEventListener('change', async function () {
    var arq = this.files[0];
    if (!arq) return;
    try {
      if (rede.falha) throw new Error('Atualize o DP antes de restaurar uma cópia no servidor.');
      var d = JSON.parse(await arq.text());
      var novo = validarFolha(d);
      var rh = novo ? await DPDados.desserializar(d.rh, DP.categorias) : null;
      var mensagem = 'Esta cópia tem ' + d.funcionarios.length + ' funcionários e ' + Object.keys(d.meses).length + ' meses de folha. ' +
        (novo ? 'Ela substituirá os dados do DP, inclusive os anexos.' : 'Ela substituirá a folha e o cadastro. Os registros de RH serão preservados.');
      if (!await perguntar(mensagem, 'Abrir a cópia')) return;
      await substituirDados({ app: 'folha-fazenda', versao: 1, config: Object.assign({}, F.CONFIG_PADRAO, d.config),
        funcionarios: d.funcionarios, meses: d.meses }, rh);
      aviso('Cópia aberta.');
    } catch (e) { aviso(e.message || 'Arquivo inválido.'); }
  });

  /* ---------- Tela: Ajuda ---------- */
  function telaAjuda() {
    return DP.pagina('Ajuda', 'Consulte os fluxos do DP e saiba como transferir seu trabalho.') +
      '<section class="dp-painel"><h2>Rotina de RH e DP</h2><ol class="tutorial">' +
      '<li><strong class="t">Cadastre a equipe</strong>Em <a href="#equipe">Equipe</a>, inclua os funcionários, o vínculo, o setor e os dados de pagamento. Registre o desligamento para preservar o histórico.</li>' +
      '<li><strong class="t">Controle a frequência</strong>Em <a href="#presenca">Presença</a>, marque dias trabalhados, faltas, doença, férias e horas extras. Use a conferência mensal para revisar os dias.</li>' +
      '<li><strong class="t">Organize os atestados e as férias</strong>Em <a href="#atestados">Atestados</a>, vincule o documento e as datas a um funcionário. Em <a href="#ferias">Férias e afastamentos</a>, planeje os períodos. Use Lançar na presença para períodos elegíveis ou marque os dias diretamente em Presença.</li>' +
      '<li><strong class="t">Feche a folha</strong>Em <a href="#lancar">Lançamentos</a>, confira as diárias e preencha adicionais e descontos. A importação aceita o PDF no modelo da fazenda. Em <a href="#folha">Folha de pagamento</a>, confira os valores, gere os PDFs, acompanhe o pagamento e feche o mês.</li>' +
      '<li><strong class="t">Acompanhe o desenvolvimento</strong>Use <a href="#desenvolvimento">Desenvolvimento</a> para treinamentos e avaliações e <a href="#recrutamento">Recrutamento</a> para vagas e candidatos.</li></ol></section>' +
      '<section class="dp-painel"><h2>Dados e cópias de segurança</h2><p>Em <a href="#ajustes">Configurações</a>, baixe uma cópia do DP com a folha e os anexos. ' +
      (DPDados.compartilhado ? 'Os aparelhos na rede privada acessam a mesma base. A restauração de uma cópia atualiza a base de todos.</p>' :
        'Para continuar em outro navegador, abra a cópia mais recente nele. A restauração substitui os dados da cópia anterior naquele navegador.</p>') +
      '<p>Para instalar no celular, abra por HTTPS e use a opção Adicionar à tela de início do Chrome ou Safari.</p></section>' +
      (DPInstalacao.disponivel ? '<section class="dp-painel"><h2>DP no celular</h2><p>Instale pelo Chrome do Android. Seus registros ficam neste aparelho e você pode continuar sem internet após a primeira abertura.</p><button type="button" class="btn" data-acao="instalar-dp">Instalar aplicativo</button></section>' : '') +
      '<section class="dp-painel"><h2>Fechamento com a contabilidade</h2><p>A folha segue o modelo interno da fazenda. Valide INSS, FGTS, 13º, férias legais e obrigações do eSocial com a contabilidade.</p></section>';
  }

  /* ---------- Ações ---------- */
  var MUDA = ['marcar', 'conf', 'conf-dia', 'he-dia', 'todos-vieram', 'folga', 'ler-foto', 'usar-foto', 'importar', 'comecar', 'incluir', 'salvar-lanc', 'tirar-do-mes',
    'completar', 'usar-he', 'add-extra', 'tirar-extra', 'ok-avisos', 'pago', 'fechar-mes'];
  function acao(el) {
    var a = el.dataset.acao, id = el.dataset.id, c = comp();
    if (a === 'instalar-dp') {
      DPInstalacao.instalar(abrirDlg, aviso);
      return;
    }
    if (a === 'proteger-dados') {
      DPInstalacao.proteger().then(function (ok) { aviso(ok ? 'Armazenamento persistente ativo neste aparelho.' : 'Use uma cópia de segurança para proteger seus dados.'); });
      return;
    }
    if (rede.falha && ['baixar-backup', 'fechar'].indexOf(a) < 0) { aviso('Baixe sua cópia e reabra o DP para continuar.'); return; }
    if (MUDA.indexOf(a) >= 0 && fechado()) { aviso('Este mês está fechado. Para mudar, reabra na aba Folha de pagamento.'); return; }
    switch (a) {
      case 'fechar': fecharDlg(); break;
      case 'marcar': marcar(id, diaAtual(), el.dataset.m); salvar(); render(); break;
      case 'he-dia': mudarHora(id, diaAtual(), Number(el.dataset.d)); salvar(); render(); break;
      case 'dia': ui.dia = diaAtual() + Number(el.dataset.d); salvarUI(); render(); break;
      case 'ir-dia': ui.dia = Number(el.dataset.d); salvarUI(); fecharDlg(true); render(); window.scrollTo(0, 0); break;
      case 'ir-mes-atual': ui.comp = mesAtual(); ui.dia = 0; salvarUI(); render(); break;
      case 'todos-vieram':
        var dd = diaAtual(), mm = mesDe(c), nMarc = 0;
        ativos().forEach(function (f) { if (podeMarcar(f, c, dd) && !marcasDe(mm, f.id)[dd]) { marcar(f.id, dd, 'P'); nMarc++; } });
        salvar(); render(); aviso(nMarc + ' marcados como "Veio".'); break;
      case 'ver-grade': verGrade(); break;
      case 'modo-pres': ui.modoPres = el.dataset.m; salvarUI(); render(); break;
      case 'pincel': ui.pincel = el.dataset.p; salvarUI(); renderMantendo(); break;
      case 'conf':
        var dcf = Number(el.dataset.d), atual = marcasDe(mesDe(c), id)[dcf] || '', pc = pincel(), novo;
        if (pc === 'auto') novo = atual === '' ? 'P' : atual === 'P' ? 'F' : '';
        else if (pc === 'X') novo = '';
        else novo = atual === pc ? '' : pc;
        if (novo !== atual) { marcar(id, dcf, novo); salvar(); }
        renderMantendo(); break;
      case 'conf-dia':
        var dcd = Number(el.dataset.d), mcd = mesDe(c);
        var embranco = ativos().filter(function (f) { return podeMarcar(f, c, dcd) && !marcasDe(mcd, f.id)[dcd]; });
        if (!embranco.length) { aviso('Todos já estão marcados no dia ' + dcd + '.'); break; }
        perguntar('Dia ' + dcd + ' (' + nomeDia(c, dcd) + '): marcar ' + plural(embranco.length, 'funcionário que está em branco', 'funcionários que estão em branco') + ' como "Veio"?', 'Marcar como Veio').then(function (ok) {
          if (!ok) return;
          embranco.forEach(function (f) { marcar(f.id, dcd, 'P'); });
          salvar(); renderMantendo(); aviso(embranco.length + ' marcados como "Veio" no dia ' + dcd + '.');
        }); break;
      case 'folga':
        var mf = mesDe(c, true), df = diaAtual(); mf.folgas = mf.folgas || {};
        if (mf.folgas[df]) delete mf.folgas[df]; else mf.folgas[df] = true;
        salvar(); render(); break;
      case 'fechar-mes': fecharMes(); break;
      case 'ler-foto': if (foto.ok) escolherFoto(); break;
      case 'parar-foto': if (foto.ctl) foto.ctl.abort(); break;
      case 'usar-foto': if (foto.leitura && fechado(foto.leitura.c)) { aviso('Esse mês está fechado.'); break; } usarFoto(); break;
      case 'pago':
        var mp = mesDe(c, true); mp.pagos = mp.pagos || {};
        if (mp.pagos[id]) delete mp.pagos[id]; else mp.pagos[id] = hojeISO();
        salvar(); render(); break;
      case 'copiar-pix': var fp = func(id); if (fp && fp.pix) copiarTexto(fp.pix, 'chave Pix'); break;
      case 'copiar-valor':
        var xv = lancsDoMes(c).filter(function (x) { return x.l.fid === id; })[0];
        if (xv) copiarTexto(valorPix(xv.c.liquido), 'valor'); break;
      case 'pdf-pagamentos': gerarPdf(window.GerarPDF.pagamentos(dadosPagamentos()), 'Pagamentos-Pix-' + c + '.pdf'); break;
      case 'reabrir-mes':
        perguntar('Reabrir ' + F.compLabel(c) + '? Depois de reabrir, dá para mudar os valores de novo.', 'Reabrir').then(function (ok) {
          if (!ok) return; delete mesDe(c).fechado; salvar(); render(); aviso('Mês reaberto.');
        }); break;
      case 'ir-prox-mes': ui.comp = F.compSomar(c, 1); ui.dia = 0; salvarUI(); render(); window.scrollTo(0, 0); break;
      case 'ir-presenca': edicao = null; fecharDlg(true); location.hash = '#presenca'; break;
      case 'pdf-presenca': gerarPdf(window.GerarPDF.presenca(dadosPresenca(false)), 'Presenca-' + c + '.pdf'); break;
      case 'pdf-presenca-branco': gerarPdf(window.GerarPDF.presenca(dadosPresenca(true)), 'Lista-de-presenca-em-branco-' + c + '.pdf'); break;
      case 'importar': escolherPdf(); break;
      case 'comecar':
        var listaAtivos = ativos();
        if (!listaAtivos.length) { location.hash = '#equipe'; aviso('Cadastre os funcionários primeiro (ou leia o PDF).'); break; }
        listaAtivos.forEach(function (f) { incluir(c, f); }); salvar(); render(); aviso('Mês criado. Toque em cada nome para preencher.'); break;
      case 'incluir': incluir(c, func(id)); salvar(); render(); abrirLanc(id); break;
      case 'editar': abrirLanc(id); break;
      case 'salvar-lanc': salvarLanc(); break;
      case 'completar':
        var l = lerLanc(), dias = num(cfg().diasUteis) - num(l.faltas) - num(l.atestado) - num(l.ferias) - num(l.band);
        $('#l-dias', dlg).value = qtd(Math.max(0, dias)); edicao.sujo = true; atualizarConta(); break;
      case 'usar-he': $('#l-diariasHE', dlg).value = qtd(el.dataset.v); edicao.sujo = true; atualizarConta(); break;
      case 'ok-avisos': edicao.l.avisos = []; edicao.sujo = true; el.closest('.alerta').remove(); break;
      case 'add-extra':
        $('#extras' + el.dataset.tipo, dlg).insertAdjacentHTML('beforeend', linhaExtra(el.dataset.tipo, {}));
        $('#extras' + el.dataset.tipo + ' .extra:last-child input', dlg).focus(); break;
      case 'tirar-extra': el.closest('.extra').remove(); edicao.sujo = true; atualizarConta(); break;
      case 'tirar-do-mes':
        var fidTirar = edicao.fid;
        if (F.pagamentosRegistrados(mesDe(c)?.lanc[fidTirar]).length) {
          aviso('Remova os pagamentos na ficha antes de tirar o funcionário deste mês.'); break;
        }
        perguntar('Tirar este funcionário de ' + F.compLabel(c) + '? Os valores dele neste mês serão apagados.', 'Tirar do mês').then(function (ok) {
          if (!ok) return;
          var m = mesDe(c); delete m.lanc[fidTirar]; if (m.ordem) m.ordem = m.ordem.filter(function (x) { return x !== fidTirar; });
          salvar(); fecharDlg(true); render();
        }); break;
      case 'aplicar-import': aplicarImport(); break;
      case 'imprimir-folha': gerarPdf(window.GerarPDF.folha(dadosFolha()), 'Folha-' + c + '.pdf'); break;
      case 'copiar-resumo': copiar(textoResumo()); break;
      case 'baixar-csv': baixar('folha-' + c + '.csv', csv(), 'text/csv;charset=utf-8'); break;
      case 'imprimir-todos': gerarPdf(window.GerarPDF.recibos(dadosRecibos(lancsDoMes(c))), 'Contracheques-' + c + '.pdf'); break;
      case 'ver-recibo': verRecibo(id); break;
      case 'imprimir-recibo':
        var um = lancsDoMes(c).filter(function (x) { return x.l.fid === id; });
        gerarPdf(window.GerarPDF.recibos(dadosRecibos(um)), 'Contracheque-' + c + '-' + LP.norm(nomeCompleto(um[0].f, um[0].l)).replace(/[^A-Z0-9]+/g, '-') + '.pdf'); break;
      case 'novo-func': abrirFunc(null); break;
      case 'ver-func': abrirFicha(id); break;
      case 'editar-folha-func': abrirLanc(id, true); break;
      case 'pagamento-func': abrirPagamento(id, el.dataset.pag); break;
      case 'remover-pagamento': removerPagamento(id, el.dataset.pag); break;
      case 'editar-func': abrirFunc(id); break;
      case 'salvar-func': salvarFunc(id); break;
      case 'excluir-func':
        if (DP.temVinculo(id)) { aviso('Desative este funcionário para preservar os registros de RH vinculados.'); return; }
        perguntar('Excluir do cadastro? Os meses já lançados continuam com o nome dele.', 'Excluir').then(function (ok) {
          if (!ok) return;
          db.funcionarios = db.funcionarios.filter(function (f) { return f.id !== id; }); salvar(); fecharDlg(true); render();
        }); break;
      case 'tema': case 'letra':
        document.documentElement.dataset[a] = el.dataset.t;
        try { localStorage.setItem('dp.' + a, el.dataset.t); } catch (e) {}
        if (a === 'tema') { var mc = document.querySelector('meta[name="theme-color"]'); if (mc) mc.content = el.dataset.t === 'escuro' ? '#0b1223' : '#ffffff'; }
        render(); break;
      case 'baixar-backup': baixarBackup(); break;
      case 'restaurar': $('#arq-backup').value = ''; $('#arq-backup').click(); break;
      case 'apagar-tudo':
        perguntar('Apagar os funcionários, meses de folha, registros de RH e anexos? Baixe uma cópia antes.', 'Apagar').then(function (ok) {
          return ok && perguntar('Tem certeza? Não dá para desfazer.', 'Sim, apagar tudo');
        }).then(async function (ok) { if (ok) { await substituirDados(vazio(), []); aviso('Dados apagados.'); } }).catch(function (e) { aviso(e.message); }); break;
    }
  }
  document.addEventListener('click', function (e) {
    var p = e.target.closest('[data-passo]');
    if (p) {
      var i = $('#' + p.dataset.alvo, dlg);
      i.value = qtd(Math.max(0, num(i.value) + Number(p.dataset.passo)));
      if (edicao) { edicao.sujo = true; atualizarConta(); }
      return;
    }
    var b = e.target.closest('[data-acao]');
    if (b) { e.preventDefault(); acao(b); }
  });
  dlg.addEventListener('input', function () { if (edicao) { edicao.sujo = true; atualizarConta(); } });
  dlg.addEventListener('change', function () { if (edicao) atualizarConta(); });
  document.addEventListener('input', function (e) {
    if (e.target.id === 'dp-buscar-equipe') { ui.buscaEquipe = e.target.value; atualizarBuscaEquipe(); }
  });
  document.addEventListener('change', function (e) {
    if (e.target.id === 'dp-status-equipe') { ui.statusEquipe = e.target.value; atualizarBuscaEquipe(); }
    if (e.target.id === 'pagto' && rede.falha) { render(); return; }
    if (e.target.id === 'pagto') { mesDe(comp(), true).pagamento = e.target.value; salvar(); aviso('Data salva.'); }
    if (e.target.id === 'duas-vias') { ui.duasVias = e.target.checked; salvarUI(); }
  });
  document.addEventListener('submit', function (e) {
    if (e.target.id === 'form-pagamento-func') { e.preventDefault(); salvarPagamento(e.target); return; }
    if (e.target.id !== 'form-ajustes') return;
    e.preventDefault();
    if (rede.falha) { aviso('Baixe sua cópia e reabra o DP para continuar.'); return; }
    var C = cfg(), antes = Object.assign({}, C);
    ['empresa', 'documento', 'endereco', 'lotacao'].forEach(function (k) { C[k] = $('#c-' + k).value.trim(); });
    ['diaria', 'band', 'carrada', 'he', 'cesta', 'combustivel', 'adiantamento', 'horasPorDiaria', 'diasUteis'].forEach(function (k) { C[k] = num($('#c-' + k).value); });
    C.arredondar = $('#c-arredondar').checked; C.pagarAtestado = $('#c-pagarAtestado').checked; C.folgaDomingo = $('#c-folgaDomingo').checked;
    salvar(); render(); aviso('Ajustes salvos.');
    // Valores mudaram? Pergunta se também vale para o mês que está na tela
    var TAXAS = ['diaria', 'band', 'carrada', 'he'], FIXOS = ['cesta', 'combustivel', 'adiantamento'];
    var mudou = TAXAS.concat(FIXOS).filter(function (k) { return num(antes[k]) !== num(C[k]); });
    var cp = comp(), m = mesDe(cp);
    if (!mudou.length || !m || !Object.keys(m.lanc).length || fechado(cp)) return;
    perguntar('Usar os valores novos também na folha de ' + F.compLabel(cp) + '? (Quem tem valor próprio no cadastro continua com o dele.)', 'Sim, usar em ' + F.compLabel(cp)).then(function (ok) {
      if (!ok) return;
      Object.keys(m.lanc).forEach(function (fid) {
        var l = m.lanc[fid], f = func(fid) || {};
        mudou.forEach(function (k) {
          var proprio = f[k] !== '' && f[k] != null;
          if (proprio) return;
          if (TAXAS.indexOf(k) >= 0) { if (num(l.t[k]) === num(antes[k])) l.t[k] = num(C[k]); }
          else if (!(k === 'adiantamento' && F.pagamentosRegistrados(l).length) && num(l[k]) === num(antes[k])) l[k] = num(C[k]);
        });
      });
      salvar(); render(); aviso('Valores novos usados em ' + F.compLabel(cp) + '.');
    });
  });

  function guardarVale(v) {
    if (rede.falha) { aviso('Atualize o DP antes de emitir o vale.'); return false; }
    var c = v.data.slice(0, 7), original = mesDe(c);
    var m = original || { pagamento: pagamentoPadrao(c), lanc: {}, ordem: [] };
    var vales = Array.isArray(m.valesCombustivel) ? m.valesCombustivel : [];
    db.meses[c] = Object.assign({}, m, { valesCombustivel: vales.concat(v) });
    if (salvar()) return true;
    if (original) db.meses[c] = original;
    else delete db.meses[c];
    return false;
  }

  DPVale.iniciar({ db: function () { return db; }, esc: esc, func: func, hoje: hojeISO,
    render: render, uid: uid, guardar: guardarVale, gerarPdf: gerarPdf });
  DP.iniciar({ db: function () { return db; }, comp: comp, esc: esc, func: func, ativoAgora: ativoAgora, hoje: hojeISO,
    render: render, aba: aba, baixar: baixar, registrarPeriodo: registrarPeriodoNaPresenca, abrirDlg: abrirDlg, fecharDlg: fecharDlg, perguntar: perguntar, aviso: aviso });
  render();
  iniciarBanco();
  iniciarFoto();
  DPInstalacao.iniciar();
})();
