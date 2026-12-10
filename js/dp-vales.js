/* Emissão e histórico do vale combustível. A data define o mês de arquivo. */
(function () {
  'use strict';

  var F = window.Folha;
  var api;
  var produtos = ['Gasolina comum', 'Gasolina aditivada', 'Etanol / álcool', 'Diesel S10', 'Diesel S500', 'Lubrificante', 'Outro'];

  function registros() {
    return Object.values(api.db().meses).flatMap(function (mes) {
      return Array.isArray(mes.valesCombustivel) ? mes.valesCombustivel : [];
    });
  }
  function proximoNumero(vales) {
    var maior = vales.reduce(function (max, vale) { return Math.max(max, Number(vale.numero) || 0); }, 0);
    return String(maior + 1).padStart(5, '0');
  }
  function campo(nome, label, atributos) {
    return '<div class="campo"><label for="vc-' + nome + '">' + label + '</label><input id="vc-' + nome +
      '" name="' + nome + '" ' + atributos + '></div>';
  }
  function opcoes(lista) {
    return lista.map(function (texto) { return '<option>' + api.esc(texto) + '</option>'; }).join('');
  }
  function tela() {
    var vales = registros(), anterior = vales.at(-1);
    var equipe = api.db().funcionarios.slice().sort(function (a, b) { return a.nome.localeCompare(b.nome, 'pt-BR'); });
    var h = DP.pagina('Vale combustível', 'Emita um vale para o posto e reimprima os que já foram registrados.');
    h += '<div class="dp-vale-grade"><section class="dp-painel"><h2>Novo vale</h2><form id="form-vale-combustivel">' +
      '<div class="campos">' + campo('numero', 'Número do vale', 'inputmode="numeric" maxlength="8" pattern="[0-9]{1,8}" required value="' +
        api.esc(proximoNumero(vales)) + '"') + campo('data', 'Data de emissão', 'type="date" required value="' + api.esc(api.hoje()) + '"') +
      campo('posto', 'Posto', 'required maxlength="90" autocomplete="off" value="' + api.esc(anterior?.posto || '') + '"') +
      campo('postoDocumento', 'CNPJ do posto', 'maxlength="25" inputmode="numeric" value="' + api.esc(anterior?.postoDocumento || '') + '"') +
      (equipe.length ? '<div class="campo"><label for="vc-pessoa">Selecionar funcionário</label><select id="vc-pessoa"><option value="">Digite o nome abaixo</option>' +
        equipe.map(function (f) { return '<option value="' + api.esc(f.id) + '">' + api.esc(f.nome) + '</option>'; }).join('') + '</select></div>' : '') +
      campo('nome', 'Nome / beneficiário', 'required maxlength="90" autocomplete="off"') +
      campo('motorista', 'Motorista', 'maxlength="90" autocomplete="off"') +
      campo('placa', 'Placa', 'maxlength="10" autocomplete="off" autocapitalize="characters"') +
      campo('veiculo', 'Veículo', 'maxlength="60" autocomplete="off"') +
      '<div class="campo"><label for="vc-produto">Produto</label><select id="vc-produto" name="produto">' + opcoes(produtos) + '</select></div>' +
      '<div class="campo"><label for="vc-unidade">Unidade</label><select id="vc-unidade" name="unidade"><option>L</option><option>un.</option></select></div>' +
      campo('quantidade', 'Quantidade', 'type="number" required min="0.001" max="99999" step="0.001" inputmode="decimal"') +
      campo('preco', 'Preço unitário (R$)', 'type="number" required min="0.0001" max="99999" step="0.0001" inputmode="decimal"') +
      campo('vendedor', 'Vendedor / atendente', 'maxlength="60" autocomplete="off"') +
      '</div><div class="campo"><label for="vc-nota">Observação</label><textarea name="nota" id="vc-nota" maxlength="160" rows="2"></textarea></div>' +
      '<p class="alerta" id="vc-erro" role="alert" hidden></p><div class="dp-vale-total"><div><span>Total do vale</span><strong id="vc-total" aria-live="polite">' +
      F.brl(0) + '</strong></div><button type="submit" class="btn prim">' + DP.icone('baixar') + 'Emitir e baixar PDF</button></div></form></section>' +
      '<section class="dp-painel"><h2>Vales emitidos</h2>';
    if (!vales.length) return h + '<p class="sub">Os vales emitidos pelo DP ficam disponíveis aqui.</p></section></div>';
    return h + '<ul class="dp-ficha-pagamentos">' +
      vales.slice().sort(function (a, b) { return String(b.data).localeCompare(String(a.data)) || Number(b.numero) - Number(a.numero); }).map(function (v) {
        return '<li><div><strong>Nº ' + api.esc(v.numero) + ' · ' + api.esc(v.nome) + '</strong><small>' + api.esc(F.dataBR(v.data)) + ' · ' +
          api.esc(v.produto) + '</small><small>' + api.esc(v.posto) + ' · ' + F.brl(v.total) + '</small></div>' +
          '<button type="button" class="btn peq" data-vale-pdf="' + api.esc(v.id) + '" aria-label="Baixar PDF do vale ' + api.esc(v.numero) + '">Baixar PDF</button></li>';
      }).join('') + '</ul></section></div>';
  }
  function total(form) {
    return F.r2((form.quantidade.valueAsNumber || 0) * (form.preco.valueAsNumber || 0));
  }
  function imprimir(v) {
    api.gerarPdf(window.GerarPDF.valeCombustivel(v), 'Vale-combustivel-' + v.numero + '.pdf');
  }
  function emitir(form) {
    var dados = Object.fromEntries(new FormData(form));
    var valor = total(form), n = Number(dados.numero);
    var erro = form.querySelector('#vc-erro');
    if (!(valor > 0 && valor <= 9999999.99) || !(Number.isSafeInteger(n) && n > 0) ||
        !dados.nome.trim() || !dados.posto.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(dados.data)) {
      erro.textContent = 'Confira número, data, posto, beneficiário e valor do vale.';
      erro.hidden = false;
      return;
    }
    if (registros().some(function (v) { return Number(v.numero) === n; })) {
      erro.textContent = 'Já existe um vale com esse número. Use ' + proximoNumero(registros()) + ' ou outro número livre.';
      erro.hidden = false;
      return;
    }
    var v = Object.fromEntries(Object.entries(dados).map(function (p) { return [p[0], p[1].trim()]; }));
    Object.assign(v, { id: api.uid(), empresa: api.db().config.empresa, quantidade: form.quantidade.valueAsNumber,
      preco: form.preco.valueAsNumber, total: valor, placa: v.placa.toUpperCase() });
    if (!api.guardar(v)) return;
    api.render();
    imprimir(v);
  }
  function iniciar(contexto) {
    api = contexto;
    document.addEventListener('change', function (e) {
      if (e.target.id !== 'vc-pessoa') return;
      var f = api.func(e.target.value);
      if (f) document.querySelector('#vc-nome').value = f.nome;
    });
    document.addEventListener('input', function (e) {
      var form = e.target.closest('#form-vale-combustivel');
      if (form) form.querySelector('#vc-total').textContent = F.brl(total(form));
    });
    document.addEventListener('submit', function (e) {
      if (e.target.id !== 'form-vale-combustivel') return;
      e.preventDefault();
      emitir(e.target);
    });
    document.addEventListener('click', function (e) {
      var b = e.target.closest('[data-vale-pdf]');
      if (!b) return;
      var v = registros().find(function (x) { return x.id === b.dataset.valePdf; });
      if (v) imprimir(v);
    });
  }
  window.DPVale = { tela: tela, iniciar: iniciar };
})();
