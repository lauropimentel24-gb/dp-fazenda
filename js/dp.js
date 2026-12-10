/* Visão geral, registros de RH e indicadores. */
(() => {
  'use strict';

  const icones = {
    equipe: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2M16 5a3 3 0 0 1 0 6m2 3a4 4 0 0 1 3 4v2"/>',
    presenca: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4m8-4v4m-7 8 2 2 4-4"/>',
    folha: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M7 12h.01M17 12h.01"/>',
    atestados: '<path d="M13 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V10zm0 0v7h7m-8 3v5m-2.5-2.5h5"/>',
    ferias: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M19 5l-1.5 1.5m-11 11L5 19"/>',
    documentos: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    beneficios: '<path d="M3 8h18v4H3zm2 4v8h14v-8m-7-4v12m0-12C7 8 6 7 6 5s4-3 6 3c2-6 6-5 6-3s-1 3-6 3Z"/>',
    recrutamento: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V4h8v3M3 12l9 3 9-3m-9 1v4"/>',
    desenvolvimento: '<path d="m2 10 10-5 10 5-10 5zM6 12v5c2 3 10 3 12 0v-5m4-2v6"/>',
    relatorios: '<path d="M4 3v17h17M8 16v-4m5 4V8m5 8V5"/>',
    alerta: '<circle cx="12" cy="12" r="9"/><path d="M12 7v6m0 4h.01"/>',
    mais: '<path d="M12 5v14M5 12h14"/>',
    seta: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
    direita: '<path d="m9 6 6 6-6 6"/>',
    pesquisa: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
    anexo: '<path d="m9 14 6-6a2 2 0 1 1 3 3l-8 8a4 4 0 0 1-6-6l9-9"/>',
    baixar: '<path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/>',
    check: '<path d="m5 12 5 5L19 8"/>'
  };

  const categorias = {
    atestados: {
      pagina: 'atestados', nome: 'Atestado', novo: 'Anexar atestado', vazio: 'Nenhum atestado registrado',
      dica: 'Vincule o documento ao funcionário e acompanhe a conferência.',
      status: ['Recebido', 'Em análise', 'Validado'], pessoa: true, anexo: true,
      campos: [['tipo', 'Tipo de documento', ['Atestado médico', 'Atestado odontológico', 'Declaração de comparecimento', 'Outro']],
        ['inicio', 'Início do período', 'date', true], ['fim', 'Fim do período', 'date', true]]
    },
    ferias: {
      pagina: 'ferias', nome: 'Período', novo: 'Novo período', vazio: 'Nenhum período cadastrado',
      dica: 'Cadastre férias, licenças e afastamentos com datas e prazos.',
      status: ['Planejado', 'Aprovado', 'Concluído', 'Cancelado'], pessoa: true,
      campos: [['tipo', 'Tipo', ['Férias', 'Licença', 'Afastamento', 'Folga']],
        ['inicio', 'Início do período', 'date', true], ['fim', 'Fim do período', 'date', true],
        ['prazo', 'Prazo para concessão', 'date'], ['aquisitivo', 'Período aquisitivo', 'text']]
    },
    documentos: {
      pagina: 'documentos', nome: 'Documento', novo: 'Novo documento', vazio: 'Nenhum documento registrado',
      dica: 'Acompanhe contratos, admissão, desligamento e segurança do trabalho.',
      status: ['Pendente', 'Recebido', 'Conferido'], pessoa: true, anexo: true, titulo: 'Nome do documento',
      campos: [['tipo', 'Categoria', ['Admissão', 'Contrato', 'ASO', 'EPI', 'Segurança do trabalho', 'Desligamento', 'Outro']],
        ['inicio', 'Data de emissão', 'date'], ['prazo', 'Vencimento / renovação', 'date']]
    },
    beneficios: {
      pagina: 'beneficios', nome: 'Benefício', novo: 'Novo benefício', vazio: 'Nenhum benefício cadastrado',
      dica: 'Cadastre os benefícios oferecidos e seus valores por funcionário.',
      status: ['Ativo', 'Programado', 'Encerrado'], pessoa: true, titulo: 'Nome do benefício',
      campos: [['tipo', 'Tipo', ['Alimentação', 'Combustível', 'Transporte', 'Saúde', 'Outro']],
        ['valor', 'Valor mensal em R$', 'number'], ['inicio', 'Início', 'date'], ['fim', 'Encerramento', 'date']]
    },
    vagas: {
      pagina: 'recrutamento', nome: 'Vaga', novo: 'Nova vaga', vazio: 'Nenhuma vaga cadastrada',
      dica: 'Abra vagas por cargo e acompanhe as etapas da seleção.',
      status: ['Aberta', 'Em seleção', 'Preenchida', 'Encerrada'], titulo: 'Cargo / título da vaga',
      campos: [['area', 'Setor / lotação', 'text'], ['prazo', 'Prazo de seleção', 'date'], ['responsavel', 'Responsável', 'text']]
    },
    candidatos: {
      pagina: 'recrutamento', nome: 'Candidato', novo: 'Novo candidato', vazio: 'Nenhum candidato cadastrado',
      dica: 'Cadastre candidatos e atualize o andamento de cada seleção.',
      status: ['Inscrito', 'Triagem', 'Entrevista', 'Aprovado', 'Contratado', 'Recusado'], titulo: 'Nome do candidato', anexo: true,
      campos: [['vaga', 'Vaga', 'vaga', true], ['contato', 'Telefone / e-mail', 'text'], ['prazo', 'Próxima etapa', 'date']]
    },
    treinamentos: {
      pagina: 'desenvolvimento', nome: 'Treinamento', novo: 'Novo treinamento', vazio: 'Nenhum treinamento cadastrado',
      dica: 'Planeje capacitações, treinamentos de segurança e reciclagens.',
      status: ['Planejado', 'Em andamento', 'Concluído'], pessoa: true, titulo: 'Nome do treinamento', anexo: true,
      campos: [['inicio', 'Data do treinamento', 'date'], ['prazo', 'Validade / reciclagem', 'date'],
        ['carga', 'Carga horária', 'number'], ['responsavel', 'Instrutor', 'text']]
    },
    avaliacoes: {
      pagina: 'desenvolvimento', nome: 'Avaliação', novo: 'Nova avaliação', vazio: 'Nenhuma avaliação cadastrada',
      dica: 'Registre avaliações, feedback e próximos passos da equipe.',
      status: ['Planejada', 'Em andamento', 'Concluída'], pessoa: true, titulo: 'Título da avaliação',
      campos: [['inicio', 'Data da avaliação', 'date'], ['prazo', 'Próximo acompanhamento', 'date'],
        ['nota', 'Nota de 0 a 10', 'number'], ['responsavel', 'Avaliador', 'text']]
    }
  };
  const paginas = {
    inicio: 'Visão geral', equipe: 'Equipe', presenca: 'Presença', folha: 'Folha de pagamento',
    lancar: 'Lançamentos', recibos: 'Contracheques', pagar: 'Pagamentos',
    atestados: 'Atestados', ferias: 'Férias e afastamentos', documentos: 'Documentos', beneficios: 'Benefícios',
    recrutamento: 'Recrutamento', desenvolvimento: 'Desenvolvimento', relatorios: 'Relatórios',
    'vale-combustivel': 'Vale combustível', ajustes: 'Configurações', ajuda: 'Ajuda'
  };
  const textos = {
    atestados: 'Registre, anexe e acompanhe os atestados da equipe.',
    ferias: 'Organize as férias, licenças e afastamentos da equipe em um só lugar.',
    documentos: 'Centralize os documentos de trabalho e acompanhe os vencimentos.',
    beneficios: 'Acompanhe os benefícios por funcionário.',
    recrutamento: 'Gerencie vagas e candidatos, da abertura à contratação.',
    desenvolvimento: 'Acompanhe treinamentos, avaliações e feedback da equipe.'
  };
  const grupos = { recrutamento: ['vagas', 'candidatos'], desenvolvimento: ['treinamentos', 'avaliacoes'] };
  const abasGrupo = { vagas: 'Vagas', candidatos: 'Candidatos', treinamentos: 'Treinamentos', avaliacoes: 'Avaliações' };
  const estadosFechados = new Set(['Cancelado', 'Encerrada', 'Encerrado', 'Preenchida', 'Recusado', 'Contratado']);
  const estadosCompletos = new Set(['Aprovado', 'Concluído', 'Concluída', 'Validado', 'Conferido', 'Ativo', 'Contratado']);
  const F = window.Folha;
  const dados = window.DPDados;
  let api;
  let registros = [];
  let carregando = true;
  let falha;
  let canal;
  const subabas = {};
  try {
    const salvas = JSON.parse(sessionStorage.getItem('dp-subabas')) || {};
    for (const [pagina, opcoes] of Object.entries(grupos)) {
      if (opcoes.includes(salvas[pagina])) subabas[pagina] = salvas[pagina];
    }
  } catch {}

  function selecionarSubaba(pagina, secao) {
    subabas[pagina] = secao;
    try { sessionStorage.setItem('dp-subabas', JSON.stringify(subabas)); } catch {}
  }
  const filtros = {};

  function icone(nome) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true">' + icones[nome] + '</svg>';
  }

  function pagina(titulo, subtitulo, acoes = '') {
    return '<div class="dp-page-heading"><div><h1>' + titulo + '</h1><p>' + subtitulo + '</p></div>' + acoes + '</div>';
  }

  function botao(rotulo, acao, atributos = '', ic = 'mais', primario = true) {
    return '<button type="button" class="btn' + (primario ? ' prim' : '') + '" data-dp="' + acao + '"' + atributos + '>' + icone(ic) + rotulo + '</button>';
  }

  function vazio(ic, titulo, texto, acao = '') {
    return '<div class="dp-empty"><span class="dp-empty-icon">' + icone(ic) + '</span><h3>' + titulo +
      '</h3><p>' + texto + '</p>' + acao + '</div>';
  }

  function cartao(rotulo, valor, info, rota, ic, tom) {
    return '<a class="dp-metrica" href="#' + rota + '"><div class="dp-metrica-topo"><span class="dp-metrica-icon ' + tom + '">' + icone(ic) +
      '</span><span class="dp-metrica-link">' + icone('direita') + '</span></div><span class="dp-metrica-label">' + rotulo +
      '</span><strong>' + valor + '</strong><small>' + info + '</small></a>';
  }

  function agruparMes(comp) {
    const mes = api.db().meses[comp];
    const resultado = { trabalhados: 0, faltas: 0, atestados: 0, ferias: 0, horas: 0, lancados: 0, liquido: 0 };
    if (!mes) return resultado;
    const ids = new Set([...Object.keys(mes.pres || {}), ...Object.keys(mes.presHE || {}), ...Object.keys(mes.lanc || {})]);
    for (const id of ids) {
      const l = (mes.lanc || {})[id];
      const marcas = (mes.pres || {})[id] || {};
      const horas = (mes.presHE || {})[id] || {};
      const presenca = F.contarPresenca(marcas, horas);
      const r = (presenca.marcados || presenca.horasHE) ? presenca : (l || {});
      resultado.trabalhados += F.num(r.dias) + F.num(r.band);
      resultado.faltas += F.num(r.faltas);
      resultado.atestados += F.num(r.atestado);
      resultado.ferias += F.num(r.ferias);
      resultado.horas += F.num(r.horasHE);
      if (l) {
        resultado.lancados++;
        resultado.liquido += F.calcular(l, api.db().config).liquido;
      }
    }
    return resultado;
  }

  function taxa(r) {
    return r.trabalhados + r.faltas ? 100 * r.trabalhados / (r.trabalhados + r.faltas) : null;
  }

  function atestadosNoMes(comp) {
    return registros.filter(r => r.secao === 'atestados' && r.inicio <= comp + '-31' && r.fim >= comp + '-01');
  }

  function competenciaCurta(c) {
    return F.compLabel(c).slice(0, 3);
  }

  function grafico(comp) {
    const serie = Array.from({ length: 6 }, (_, i) => {
      const c = F.compSomar(comp, i - 5);
      return { mes: c, taxa: taxa(agruparMes(c)) };
    });
    const labels = serie.map(p => '<span>' + competenciaCurta(p.mes) + '</span>').join('');
    const barras = serie.map(p => {
      const n = p.taxa;
      return '<div class="dp-chart-cell"><span class="dp-chart-bar' + (n === null ? ' dp-chart-sem' : '') +
        (p.mes === comp ? ' dp-chart-atual' : '') + '" style="--altura:' + (n || 0) + '%" title="' + F.compLabel(p.mes) + ' · ' +
        (n === null ? 'Sem registros' : F.qtd(n) + '% de presença') + '"></span></div>';
    }).join('');
    const descricao = serie.map(p => F.compLabel(p.mes) + ' ' + (p.taxa === null ? 'sem registros' : F.qtd(p.taxa) + '%')).join(', ');
    return '<div class="dp-chart" role="img" aria-label="' + descricao + '"><div class="dp-chart-axis"><span>100%</span><span>75%</span><span>50%</span><span>25%</span><span>0%</span></div>' +
      '<div class="dp-chart-area">' + barras + (serie.every(p => p.taxa === null) ? '<div class="dp-chart-empty"><span>Aguardando registros de presença</span></div>' : '') +
      '</div><div class="dp-chart-labels">' + labels + '</div></div>';
  }

  function pendencias() {
    const hoje = api.hoje();
    const em30Dias = somarDias(hoje, 30);
    const itens = [];
    const rascunhos = registros.filter(r => r.secao === 'atestados' && (r.status !== 'Validado' || !r.anexo)).length;
    const prazos = registros.filter(r => r.prazo && r.prazo <= em30Dias && !estadosFechados.has(r.status) &&
      (r.secao !== 'ferias' || r.status === 'Planejado')).sort((a, b) => a.prazo.localeCompare(b.prazo));
    if (!api.db().funcionarios.length) itens.push(['equipe', 'Cadastrar a equipe', 'Comece pelos funcionários da fazenda.', 'verde']);
    if (rascunhos) itens.push(['atestados', 'Conferir atestados', rascunhos + (rascunhos === 1 ? ' registro para revisar' : ' registros para revisar'), 'laranja']);
    if (!agruparMes(api.comp()).trabalhados && !Object.keys(api.db().meses[api.comp()]?.pres || {}).length) {
      itens.push(['presenca', 'Lançar presença', 'Inicie a conferência da competência.', 'azul']);
    }
    for (const r of prazos.slice(0, 3)) {
      itens.push([categorias[r.secao].pagina, r.titulo, (r.prazo < hoje ? 'Vencido em ' : 'Prazo em ') + F.dataBR(r.prazo), 'laranja']);
    }
    if (!itens.length && !registros.some(r => r.secao === 'documentos')) {
      itens.push(['documentos', 'Organizar documentos', 'Centralize os arquivos da equipe.', 'roxo']);
    }
    return itens.length ? '<div class="dp-pendencias">' + itens.slice(0, 4).map(([rota, titulo, desc, tom]) =>
      '<a href="#' + rota + '"><span class="dp-metrica-icon ' + tom + '">' + icone(rota) + '</span><span><strong>' + api.esc(titulo) +
      '</strong><small>' + api.esc(desc) + '</small></span>' + icone('direita') + '</a>'
    ).join('') + '</div>' : vazio('check', 'Tudo em dia', 'Nenhuma pendência para os próximos 30 dias.');
  }

  function inicio() {
    const c = api.comp();
    const mes = agruparMes(c);
    const pres = taxa(mes);
    const n = api.db().funcionarios.filter(api.ativoAgora).length;
    return pagina('Visão geral', 'Acompanhe a equipe e as rotinas de RH e DP da fazenda.',
      '<button class="btn prim" data-acao="novo-func">' + icone('mais') + 'Novo funcionário</button>') +
      '<section class="dp-hero"><div><span class="dp-hero-tag">' + api.esc(api.db().config.empresa || 'Departamento Pessoal') + '</span>' +
      '<h2>Gestão da fazenda</h2><p>Registre a frequência do dia e acompanhe a folha da equipe.</p>' +
      '<div class="dp-hero-acoes"><a href="#presenca" class="btn prim">' + icone('presenca') + 'Registrar presença</a>' +
      '<a href="#equipe" class="btn">Ver equipe</a></div></div></section>' +
      '<div class="dp-metricas">' +
      cartao('Equipe ativa', n, n === 1 ? 'Funcionário ativo' : 'Funcionários ativos', 'equipe', 'equipe', 'verde') +
      cartao('Presença registrada', pres === null ? '—' : F.qtd(pres) + '%', pres === null ? 'Sem registros na competência' : F.qtd(mes.trabalhados) + ' dias trabalhados', 'presenca', 'presenca', 'azul') +
      cartao('Folha líquida', F.brl(mes.liquido), mes.lancados ? F.qtd(mes.lancados) + ' na folha da competência' : 'Nenhum lançamento', 'folha', 'folha', 'roxo') +
      cartao('Atestados no mês', carregando || falha ? '—' : atestadosNoMes(c).length, 'Na competência selecionada', 'atestados', 'atestados', 'laranja') +
      '</div><div class="dp-paineis">' +
      '<section class="dp-painel"><div class="dp-painel-cab"><div><h2>Frequência da equipe</h2><p>Presença nos últimos 6 meses</p></div><a class="dp-text-link" href="#relatorios">Ver relatório ' +
      icone('seta') + '</a></div>' + grafico(c) + '</section>' +
      '<section class="dp-painel"><div class="dp-painel-cab"><div><h2>Pendências</h2><p>Organize as próximas ações</p></div><span class="dp-metrica-icon verde">' +
      icone('check') + '</span></div>' + pendencias() + '</section></div>';
  }

  function somarDias(iso, dias) {
    const d = new Date(iso + 'T12:00:00Z');
    d.setUTCDate(d.getUTCDate() + dias);
    return d.toISOString().slice(0, 10);
  }

  function diasEntre(inicio, fim) {
    return Math.round((Date.parse(fim) - Date.parse(inicio)) / 86400000) + 1;
  }

  function relat() {
    const c = api.comp();
    const r = agruparMes(c);
    const pres = taxa(r);
    const dadosIndicadores = [
      ['Dias trabalhados', F.qtd(r.trabalhados)], ['Faltas', F.qtd(r.faltas)],
      ['Dias de atestado', F.qtd(r.atestados)], ['Dias de férias', F.qtd(r.ferias)],
      ['Horas extras', F.qtd(r.horas)], ['Pessoas na folha', F.qtd(r.lancados)]
    ];
    const pessoas = api.db().funcionarios;
    const admissoes = pessoas.filter(f => f.admissao && f.admissao.slice(0, 7) === c);
    const desligamentos = pessoas.filter(f => f.desligamento && f.desligamento.slice(0, 7) === c);
    return pagina('Relatórios', 'Indicadores de frequência, folha e movimentações em ' + F.compLabel(c).toLowerCase() + '.',
      botao('Baixar CSV', 'csv', '', 'baixar', false)) +
      '<div class="dp-paineis dp-rel-top"><section class="dp-painel"><div class="dp-painel-cab"><div><h2>Histórico de frequência</h2>' +
      '<p>Dias trabalhados ÷ (dias trabalhados + faltas)</p></div><span class="dp-pill dp-pill-ok">' +
      (pres === null ? 'Sem registros' : F.qtd(pres) + '% no mês') + '</span></div>' + grafico(c) +
      '</section><section class="dp-painel"><div class="dp-painel-cab"><div><h2>Resumo do mês</h2><p>' + F.compLabel(c) + '</p></div></div>' +
      '<dl class="dp-dl">' + dadosIndicadores.map(([k, v]) => '<div><dt>' + k + '</dt><dd>' + v + '</dd></div>').join('') +
      '</dl></section></div><div class="dp-paineis dp-rel-top">' +
      movimentos('Admissões', admissoes, 'admissao') + movimentos('Desligamentos', desligamentos, 'desligamento') + '</div>';
  }

  function movimentos(titulo, lista, campo) {
    return '<section class="dp-painel"><div class="dp-painel-cab"><h2>' + titulo + '</h2><span class="dp-pill">' + lista.length + '</span></div>' +
      (lista.length ? '<dl class="dp-dl">' + lista.map(f => '<div><dt>' + api.esc(f.nome) + '</dt><dd>' + F.dataBR(f[campo]) + '</dd></div>').join('') +
      '</dl>' : '<p class="dp-muted">Nenhum registro na competência.</p>') + '</section>';
  }

  function csv() {
    const c = api.comp();
    const m = api.db().meses[c] || {};
    const linhas = [['Funcionário', 'Setor', 'Trabalhados', 'Faltas', 'Dias de atestado', 'Férias', 'Horas extras']];
    const ids = new Set([...api.db().funcionarios.map(f => f.id), ...Object.keys(m.pres || {}), ...Object.keys(m.presHE || {}), ...Object.keys(m.lanc || {})]);
    for (const id of ids) {
      const f = api.func(id);
      const l = (m.lanc || {})[id];
      const p = F.contarPresenca((m.pres || {})[id] || {}, (m.presHE || {})[id] || {});
      const r = p.marcados || p.horasHE ? p : (l || {});
      linhas.push([f?.nome || l?.nome || 'Funcionário removido', f?.lotacao || '', F.qtd(F.num(r.dias) + F.num(r.band)),
        F.qtd(r.faltas), F.qtd(r.atestado), F.qtd(r.ferias), F.qtd(r.horasHE)]);
    }
    const texto = '\uFEFF' + linhas.map(linha => linha.map(valor => {
      const s = String(valor);
      return '"' + (/^[\s]*[=+\-@]/.test(s) ? "'" : '') + s.replace(/"/g, '""') + '"';
    }).join(';')).join('\r\n');
    return api.baixar('frequencia-dp-' + c + '.csv', texto, 'text/csv;charset=utf-8');
  }

  function normalizar(t) {
    return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  }

  function filtro(secao) {
    return filtros[secao] || (filtros[secao] = { busca: '', status: '', periodo: false });
  }

  function pessoa(r) {
    return api.func(r.pessoa)?.nome || r.pessoaNome || '';
  }

  function diasRotulo(r) {
    if (!r.inicio || !r.fim) return '';
    const n = diasEntre(r.inicio, r.fim);
    return n + (n === 1 ? ' dia corrido' : ' dias corridos');
  }

  function info(r) {
    const vaga = r.vaga && registros.find(v => v.id === r.vaga);
    const partes = [pessoa(r), r.tipo === r.titulo ? '' : r.tipo, vaga?.titulo || r.vagaNome || r.area];
    if (r.secao === 'beneficios' && r.valor) partes.push(F.brl(r.valor) + ' / mês');
    return partes.filter(Boolean).map(api.esc).join(' · ');
  }

  function dataLinha(r) {
    if (r.inicio && r.fim && r.inicio !== r.fim) return F.dataBR(r.inicio) + ' – ' + F.dataBR(r.fim);
    return F.dataBR(r.inicio || r.fim || r.prazo || '') || '—';
  }

  function statusTag(status) {
    const cor = estadosCompletos.has(status) ? ' dp-pill-ok' : estadosFechados.has(status) ? '' : ' dp-pill-espera';
    return '<span class="dp-pill' + cor + '">' + api.esc(status) + '</span>';
  }

  function listas(secao) {
    const cat = categorias[secao];
    const f = filtro(secao);
    const candidatos = registros.filter(r => r.secao === secao);
    const busca = normalizar(f.busca.trim());
    const lista = candidatos.filter(r => (!f.status || r.status === f.status) &&
      (!busca || normalizar([r.titulo, pessoa(r), info(r), r.anexo?.nome].join(' ')).includes(busca)) &&
      (!f.periodo || (r.inicio <= api.comp() + '-31' && (r.fim || r.inicio) >= api.comp() + '-01')))
      .sort((a, b) => String(b.inicio || b.criado || '').localeCompare(String(a.inicio || a.criado || '')) ||
        a.titulo.localeCompare(b.titulo, 'pt-BR'));
    if (!lista.length) {
      return vazio(cat.pagina, candidatos.length ? 'Nenhum resultado' : cat.vazio,
        candidatos.length ? 'Altere a busca ou os filtros para encontrar o registro.' : cat.dica,
        candidatos.length ? '' : botao(cat.novo, 'novo', ' data-secao="' + secao + '"'));
    }
    const periodo = secao === 'atestados' || secao === 'ferias';
    return '<div class="dp-table-wrap"><table class="dp-table"><thead><tr><th scope="col">' + cat.nome +
      '</th><th scope="col">' + (periodo ? 'Período' : 'Data') + '</th><th scope="col">Situação</th>' +
      (cat.anexo ? '<th scope="col">Anexo</th>' : '') + '<th scope="col"><span class="sr-only">Ações</span></th></tr></thead><tbody>' +
      lista.map(r => '<tr><td><strong>' + api.esc(r.titulo) + '</strong><small>' + info(r) + '</small></td><td>' + api.esc(dataLinha(r)) +
        (periodo ? '<small>' + diasRotulo(r) + '</small>' : '') + '</td><td>' + statusTag(r.status) + '</td>' +
        (cat.anexo ? '<td>' + (r.anexo ? '<button class="dp-link-button" data-dp="arquivo" data-id="' + api.esc(r.id) +
          '" title="' + api.esc(r.anexo.nome) + '">' + icone('anexo') + ' Baixar anexo</button>' : '<span class="dp-muted">Pendente</span>') + '</td>' : '') +
        '<td><button class="dp-link-button" data-dp="editar" data-id="' + api.esc(r.id) + '">Editar ' + icone('direita') +
        '</button></td></tr>').join('') + '</tbody></table></div>';
  }

  function tela(rota) {
    const grupo = grupos[rota];
    const secao = subabas[rota] || grupo?.[0] || rota;
    const c = categorias[secao];
    const f = filtro(secao);
    const acoes = carregando || falha ? '' : botao(c.novo, 'novo', ' data-secao="' + secao + '"');
    const cabecalho = pagina(paginas[rota], textos[rota], acoes);
    if (falha) return cabecalho + '<div class="alerta">O armazenamento de RH está indisponível. Recarregue o DP e confira as permissões do navegador.</div>';
    if (carregando) return cabecalho + '<p>Carregando registros…</p>';
    return cabecalho + (grupo ? '<div class="dp-tabs" aria-label="' + paginas[rota] + '">' +
      grupo.map(g => '<button data-dp="aba" data-secao="' + g + '" aria-pressed="' + (g === secao) + '">' + abasGrupo[g] + '</button>').join('') +
      '</div>' : '') +
      '<section class="dp-painel dp-registros"><div class="dp-filtros"><label class="dp-busca">' + icone('pesquisa') +
      '<input type="search" aria-label="Buscar registros" placeholder="Buscar registros…" data-dp-filtro="busca" data-secao="' + secao +
      '" value="' + api.esc(f.busca) + '"></label><select aria-label="Filtrar por situação" data-dp-filtro="status" data-secao="' + secao +
      '"><option value="">Todas as situações</option>' + opcoes(c.status, f.status) + '</select>' +
      (secao === 'ferias' || secao === 'atestados' ? '<label class="dp-periodo"><input type="checkbox" data-dp-filtro="periodo" data-secao="' +
        secao + '"' + (f.periodo ? ' checked' : '') + '> Só na competência</label>' : '') +
      '</div><div id="dp-resultados">' + listas(secao) + '</div></section>';
  }

  function opcoes(valores, selecionado) {
    return valores.map(par => {
      const [id, rotulo] = Array.isArray(par) ? par : [par, par];
      return '<option value="' + api.esc(id) + '"' + (id === selecionado ? ' selected' : '') + '>' + api.esc(rotulo) + '</option>';
    }).join('');
  }

  function campo([chave, rotulo, tipo, obrigatorio], r) {
    const valor = r[chave] ?? '';
    const id = 'dp-f-' + chave;
    const req = obrigatorio ? ' required' : '';
    let corpo;
    if (Array.isArray(tipo) || tipo === 'pessoa' || tipo === 'vaga') {
      let itens = tipo;
      if (tipo === 'pessoa') itens = api.db().funcionarios.slice().sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
        .map(f => [f.id, f.nome + (api.ativoAgora(f) ? '' : ' (inativo)')]);
      if (tipo === 'vaga') itens = registros.filter(v => v.secao === 'vagas').map(v => [v.id, v.titulo]);
      if (valor && !itens.some(v => (Array.isArray(v) ? v[0] : v) === valor)) itens.push([valor, r.pessoaNome || r.vagaNome || 'Registro anterior']);
      corpo = '<select name="' + chave + '" id="' + id + '"' + req + '>' +
        (tipo === 'pessoa' || tipo === 'vaga' ? '<option value="">Selecione…</option>' : '') + opcoes(itens, valor) + '</select>';
    } else {
      const limites = tipo === 'number' ? ' min="0" step="0.01"' + (chave === 'nota' ? ' max="10"' : '') : '';
      corpo = '<input name="' + chave + '" id="' + id + '" type="' + tipo + '" value="' + api.esc(valor) + '"' + req + limites +
        (tipo === 'text' ? ' maxlength="160"' : '') + '>';
    }
    return '<div class="campo"><label for="' + id + '">' + rotulo + '</label>' + corpo + '</div>';
  }

  function marcaPeriodo(r) {
    if (r?.secao === 'atestados' && r.status === 'Validado' && ['Atestado médico', 'Atestado odontológico'].includes(r.tipo)) return 'D';
    if (r?.secao === 'ferias' && ['Aprovado', 'Concluído'].includes(r.status) && r.tipo === 'Férias') return 'E';
    return '';
  }

  function form(secao, r) {
    const cat = categorias[secao];
    if (cat.pessoa && !api.db().funcionarios.length && !r) {
      api.abrirDlg('Cadastre um funcionário primeiro', '<p>Selecione um funcionário da equipe para vincular este registro.</p>',
        '<button class="btn prim" type="button" data-dp="ir-equipe">Ir para equipe</button>');
      return;
    }
    if (secao === 'candidatos' && !r && !registros.some(v => v.secao === 'vagas')) {
      api.abrirDlg('Cadastre uma vaga primeiro', '<p>Vincule cada candidato à vaga correspondente.</p>',
        botao('Nova vaga', 'novo', ' data-secao="vagas"'));
      return;
    }
    const valores = r || {};
    const campos = [
      ...(cat.pessoa ? [['pessoa', 'Funcionário', 'pessoa', true]] : []),
      ...(cat.titulo ? [['titulo', cat.titulo, 'text', true]] : []),
      ['status', 'Situação', cat.status, true], ...cat.campos
    ];
    const anexoAtual = r?.anexo ? '<div class="dp-attachment"><button type="button" class="dp-link-button" data-dp="arquivo" data-id="' +
      api.esc(r.id) + '">' + icone('anexo') + api.esc(r.anexo.nome) +
      '</button><label class="chk"><input type="checkbox" name="remover-anexo"> Remover este anexo</label></div>' : '';
    const arquivo = cat.anexo ? '<div class="campo dp-anexo-campo"><label for="dp-f-arquivo">' + (r?.anexo ? 'Substituir arquivo' : 'Anexar arquivo') +
      '</label>' + anexoAtual + '<input type="file" name="arquivo" id="dp-f-arquivo" accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp">' +
      '<small>PDF, JPG, PNG ou WEBP, até 15 MB.</small></div>' : '';
    const corpo = '<form id="dp-form" data-secao="' + secao + '" data-id="' + api.esc(r?.id || '') + '" data-versao="' + api.esc(r?.atualizado || '') +
      '"><div class="campos">' + campos.map(c => campo(c, valores)).join('') +
      '</div><div class="campo"><label for="dp-f-notas">Observações</label><textarea name="notas" id="dp-f-notas" rows="3" maxlength="2000">' +
      api.esc(valores.notas || '') + '</textarea></div>' + arquivo + '<p class="alerta" id="dp-form-erro" role="alert" hidden></p></form>';
    const rodape = (r ? '<button class="btn perigo" type="button" data-dp="excluir" data-id="' + api.esc(r.id) + '">Excluir</button>' : '') +
      (marcaPeriodo(r) ? botao('Lançar na presença', 'presenca', ' data-id="' + api.esc(r.id) + '"', 'presenca', false) : '') +
      '<button class="btn" data-acao="fechar" type="button">Cancelar</button><button class="btn prim" form="dp-form" type="submit">Salvar</button>';
    api.abrirDlg(r ? 'Editar ' + cat.nome.toLowerCase() : cat.novo, corpo, rodape);
  }

  async function recarregar(notificar = false) {
    let mudou = carregando || Boolean(falha) || notificar;
    try {
      const lista = await dados.listar();
      mudou ||= !dados.compartilhado || JSON.stringify(registros) !== JSON.stringify(lista);
      registros = lista;
      falha = null;
    } catch (erro) {
      mudou ||= !falha;
      falha = erro;
    } finally {
      carregando = false;
      if (mudou) api.render();
    }
    if (notificar) canal?.postMessage('atualizar');
  }

  async function salvar(formulario) {
    const secao = formulario.dataset.secao;
    const cat = categorias[secao];
    const atual = registros.find(r => r.id === formulario.dataset.id);
    const entrada = new FormData(formulario);
    const erro = formulario.querySelector('#dp-form-erro');
    const submit = document.querySelector('[form="dp-form"]');
    erro.hidden = true;
    submit.disabled = true;
    try {
      const r = {
        ...atual,
        id: atual?.id || (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2)),
        secao, criado: atual?.criado || new Date().toISOString(), atualizado: new Date().toISOString()
      };
      for (const chave of ['titulo', 'pessoa', 'status', 'notas', ...cat.campos.map(c => c[0])]) {
        r[chave] = String(entrada.get(chave) || '').trim();
      }
      r.titulo = r.titulo || (!cat.titulo ? r.tipo : '');
      if (!r.titulo) throw new Error('Preencha o título do registro.');
      r.pessoaNome = api.func(r.pessoa)?.nome || atual?.pessoaNome || '';
      r.vagaNome = registros.find(v => v.id === r.vaga)?.titulo || atual?.vagaNome || '';
      if (r.inicio && r.fim && r.fim < r.inicio) throw new Error('A data final precisa ser igual ou posterior à data inicial.');
      const arquivo = entrada.get('arquivo');
      if (arquivo?.size) r.anexo = await dados.anexo(arquivo);
      else if (entrada.has('remover-anexo')) delete r.anexo;
      await dados.salvar(r, formulario.dataset.versao || null);
      api.fecharDlg(true);
      if (api.aba() !== cat.pagina) location.hash = cat.pagina;
      selecionarSubaba(cat.pagina, secao);
      await recarregar(true);
      api.aviso('Registro salvo.');
    } catch (e) {
      if (e.status === 409) await recarregar();
      erro.textContent = e.name === 'QuotaExceededError' ? 'O navegador está sem espaço para salvar este arquivo.' : (e.message || 'Não foi possível salvar o registro.');
      erro.hidden = false;
      submit.disabled = false;
      erro.scrollIntoView({ block: 'nearest' });
    }
  }

  async function excluir(r) {
    if (r.secao === 'vagas' && registros.some(v => v.vaga === r.id)) {
      api.aviso('Encerre a vaga para manter o histórico dos candidatos vinculados.');
      return;
    }
    if (!await api.perguntar('Excluir este registro e seu anexo? Esta ação é definitiva.', 'Excluir registro')) return;
    await dados.excluir(r.id, r.atualizado || null);
    api.fecharDlg(true);
    await recarregar(true);
    api.aviso('Registro excluído.');
  }

  async function clicar(e) {
    const el = e.target.closest('[data-dp]');
    if (!el) return;
    const r = registros.find(item => item.id === el.dataset.id);
    const secao = el.dataset.secao;
    try {
      switch (el.dataset.dp) {
        case 'novo': form(secao); break;
        case 'editar': if (r) form(r.secao, r); break;
        case 'excluir': if (r) await excluir(r); break;
        case 'arquivo':
          if (r?.anexo) {
            const blob = await dados.arquivo(r);
            await api.baixar(r.anexo.nome, blob, blob.type);
          }
          break;
        case 'presenca':
          if (marcaPeriodo(r)) await api.registrarPeriodo(r, marcaPeriodo(r));
          break;
        case 'csv': await csv(); break;
        case 'aba':
          selecionarSubaba(categorias[secao].pagina, secao);
          api.render();
          document.querySelector('[data-dp="aba"][data-secao="' + secao + '"]')?.focus();
          break;
        case 'ir-equipe': api.fecharDlg(true); location.hash = 'equipe'; break;
      }
    } catch (erro) {
      if (erro.status === 409) await recarregar();
      api.aviso(erro.message || 'Não foi possível concluir a ação.');
    }
  }

  function aplicarFiltro(e) {
    const alvo = e.target;
    const nome = alvo.dataset.dpFiltro;
    if (!nome) return;
    const secao = alvo.dataset.secao;
    filtro(secao)[nome] = nome === 'periodo' ? alvo.checked : alvo.value;
    document.querySelector('#dp-resultados').innerHTML = listas(secao);
  }

  function iniciar(contexto) {
    api = contexto;
    if (typeof BroadcastChannel === 'function') {
      canal = new BroadcastChannel('soldin-dp-rh');
      canal.onmessage = () => recarregar();
    }
    document.addEventListener('click', clicar);
    document.addEventListener('input', e => { if (e.target.dataset.dpFiltro === 'busca') aplicarFiltro(e); });
    document.addEventListener('change', e => { if (e.target.dataset.dpFiltro !== 'busca') aplicarFiltro(e); });
    document.addEventListener('submit', e => {
      if (e.target.id !== 'dp-form') return;
      e.preventDefault();
      salvar(e.target);
    });
    recarregar();
    if (dados.compartilhado) {
      document.addEventListener('visibilitychange', () => { if (!document.hidden) recarregar(); });
      setInterval(() => { if (!document.hidden && !document.querySelector('dialog[open]') && !document.activeElement.matches('input, select, textarea')) recarregar(); }, 12000);
    }
  }

  window.DP = { iniciar, inicio, tela, pagina, icone, relat, paginas, categorias, recarregar,
    temVinculo: id => registros.some(r => r.pessoa === id) };
})();
