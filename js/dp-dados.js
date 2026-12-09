/* Arquivos e registros de RH ficam juntos na mesma transação do IndexedDB. */
(() => {
  'use strict';

  const tipos = {
    'application/pdf': 'pdf',
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp'
  };
  const limite = 15 * 1024 * 1024;
  const compartilhado = Boolean(document.querySelector('meta[name="dp-armazenamento"][content="compartilhado"]'));
  let conexao;

  async function servidor(caminho, metodo = 'GET', corpo) {
    const opcoes = { method: metodo, cache: 'no-store' };
    if (corpo !== undefined) {
      opcoes.headers = { 'Content-Type': 'application/json' };
      opcoes.body = JSON.stringify(corpo);
    }
    const resposta = await fetch('./api-dp/' + caminho, opcoes);
    if (!resposta.ok) {
      const texto = await resposta.json().catch(() => ({}));
      const e = new Error(texto.erro || 'Não foi possível acessar os dados compartilhados.');
      e.status = resposta.status;
      throw e;
    }
    return resposta;
  }

  async function arquivo(registro) {
    return registro.anexo.blob || (await servidor('rh/' + encodeURIComponent(registro.id) + '/anexo')).blob();
  }

  async function registroRemoto(registro) {
    const r = { ...registro };
    if (r.anexo?.blob) r.anexo = { nome: r.anexo.nome, base64: await lerAnexo(r.anexo.blob) };
    return r;
  }

  function abrir() {
    if (!conexao) {
      conexao = new Promise((resolve, reject) => {
        const requisicao = indexedDB.open('soldin-dp', 1);
        requisicao.onupgradeneeded = () => requisicao.result.createObjectStore('registros', { keyPath: 'id' });
        requisicao.onsuccess = () => {
          const banco = requisicao.result;
          banco.onversionchange = () => { banco.close(); conexao = null; };
          resolve(banco);
        };
        requisicao.onerror = () => reject(requisicao.error);
        requisicao.onblocked = () => reject(new Error('Feche outras abas do DP e tente novamente.'));
      }).catch(erro => { conexao = null; throw erro; });
    }
    return conexao;
  }

  async function transacao(modo, executar) {
    const banco = await abrir();
    return new Promise((resolve, reject) => {
      const tx = banco.transaction('registros', modo);
      let requisicao;
      let erroOperacao;
      tx.oncomplete = () => resolve(requisicao && requisicao.result);
      tx.onabort = () => reject(erroOperacao || tx.error || new Error('A gravação foi interrompida.'));
      try {
        requisicao = executar(tx.objectStore('registros'), erro => { erroOperacao = erro; tx.abort(); });
      } catch (erro) {
        tx.abort();
        reject(erro);
      }
    });
  }

  function substituir(registros) {
    return transacao('readwrite', store => {
      store.clear();
      registros.forEach(registro => store.add(registro));
    });
  }

  function corresponde(bytes, inicio, texto) {
    return [...texto].every((letra, i) => bytes[inicio + i] === letra.charCodeAt(0));
  }

  async function anexo(arquivo, nome = arquivo.name) {
    if (arquivo.size > limite) throw new Error('O arquivo precisa ter até 15 MB.');
    const bytes = new Uint8Array(await arquivo.slice(0, 12).arrayBuffer());
    let tipo;
    if (corresponde(bytes, 0, '%PDF-')) tipo = 'application/pdf';
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) tipo = 'image/jpeg';
    if ([137, 80, 78, 71, 13, 10, 26, 10].every((valor, i) => bytes[i] === valor)) tipo = 'image/png';
    if (corresponde(bytes, 0, 'RIFF') && corresponde(bytes, 8, 'WEBP')) tipo = 'image/webp';
    if (!tipo) throw new Error('Escolha um arquivo PDF, JPG, PNG ou WEBP válido.');
    const extensao = tipos[tipo];
    const base = String(nome || 'anexo').replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '')
      .replace(/[\x00-\x1F<>:"|?*]/g, '_').trim().slice(0, 150);
    return { nome: (base || 'anexo') + '.' + extensao, blob: arquivo.slice(0, arquivo.size, tipo) };
  }

  function lerAnexo(blob) {
    return new Promise((resolve, reject) => {
      const leitor = new FileReader();
      leitor.onload = () => resolve(String(leitor.result).split(',')[1]);
      leitor.onerror = () => reject(leitor.error);
      leitor.readAsDataURL(blob);
    });
  }

  async function serializar(registros) {
    const saida = [];
    for (const registro of registros) {
      const dados = { ...registro };
      if (dados.anexo) dados.anexo = { nome: dados.anexo.nome, base64: await lerAnexo(await arquivo(registro)) };
      saida.push(dados);
    }
    return saida;
  }

  async function desserializar(registros, categorias) {
    if (!Array.isArray(registros)) throw new Error('A cópia precisa incluir a lista de registros de RH.');
    const ids = new Set();
    const saida = [];
    for (const registro of registros) {
      if (!registro || typeof registro.id !== 'string' || !registro.id || ids.has(registro.id) ||
          !Object.hasOwn(categorias, registro.secao) || typeof registro.titulo !== 'string' || typeof registro.status !== 'string') {
        throw new Error('A cópia tem um registro de RH inválido.');
      }
      ids.add(registro.id);
      const dados = { ...registro };
      if (dados.anexo) {
        const { nome, base64 } = dados.anexo;
        if (typeof nome !== 'string' || typeof base64 !== 'string' || base64.length > Math.ceil(limite / 3) * 4) {
          throw new Error('A cópia tem um anexo inválido.');
        }
        const bytes = Uint8Array.from(atob(base64), letra => letra.charCodeAt(0));
        dados.anexo = await anexo(new Blob([bytes]), nome);
      }
      saida.push(dados);
    }
    return saida;
  }

  function alterarLocal(id, versao, alteracao) {
    return transacao('readwrite', (store, abortar) => {
      const busca = store.get(id);
      busca.onsuccess = () => {
        if ((busca.result?.atualizado || null) !== versao) {
          const erro = new Error('O registro mudou em outra aba. Abra-o novamente para atualizar.');
          erro.status = 409;
          abortar(erro);
          return;
        }
        alteracao(store);
      };
    });
  }

  window.DPDados = {
    compartilhado,
    listar: compartilhado ? async () => (await servidor('rh')).json() : () => transacao('readonly', store => store.getAll()),
    salvar: compartilhado ? async (registro, anterior) => servidor('rh/' + registro.id, 'PUT', {
      dados: await registroRemoto(registro), anterior
    }) : (registro, anterior) => alterarLocal(registro.id, anterior, store => store.put(registro)),
    excluir: compartilhado ? (id, anterior) => servidor('rh/' + id, 'DELETE', { anterior }) :
      (id, anterior) => alterarLocal(id, anterior, store => store.delete(id)),
    folha: async () => (await servidor('folha')).json(),
    salvarFolha: async (revisao, dados) => (await servidor('folha', 'PUT', { revisao, dados })).json(),
    substituirTudo: async (revisao, dados, rh) => (await servidor('tudo', 'PUT', {
      revisao, dados, rh: rh ? await serializar(rh) : null
    })).json(),
    substituir, anexo, arquivo, serializar, desserializar
  };
})();
