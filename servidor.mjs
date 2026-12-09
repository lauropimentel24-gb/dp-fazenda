/* Modo compartilhado do DP para uma rede privada. Node.js 22.13 ou posterior. */
import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { isIPv4 } from 'node:net';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const raiz = dirname(fileURLToPath(import.meta.url));
const host = process.env.DP_HOST || '127.0.0.1';
const porta = Number(process.env.DP_PORTA || 3000);
const pastaDados = resolve(process.env.DP_DADOS || resolve(raiz, '..', 'dp-dados'));
const redePrivada = /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)/;
if (!isIPv4(host) || !redePrivada.test(host) || !Number.isInteger(porta) || porta < 1 || porta > 65535) {
  throw new Error('Use um endereço IPv4 privado e uma porta válida.');
}
if (pastaDados === raiz || pastaDados.startsWith(raiz + sep)) {
  throw new Error('Escolha, em DP_DADOS, uma pasta fora dos arquivos do site.');
}

mkdirSync(pastaDados, { recursive: true, mode: 0o700 });
const banco = new DatabaseSync(resolve(pastaDados, 'dp.sqlite'));
banco.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA busy_timeout = 5000;
  CREATE TABLE IF NOT EXISTS folha (id INTEGER PRIMARY KEY, revisao INTEGER NOT NULL, dados TEXT);
  INSERT OR IGNORE INTO folha (id, revisao, dados) VALUES (1, 0, NULL);
  CREATE TABLE IF NOT EXISTS rh (
    id TEXT PRIMARY KEY,
    dados TEXT NOT NULL,
    arquivo BLOB,
    nome TEXT,
    tipo TEXT
  );
`);

const consultas = {
  folha: banco.prepare('SELECT revisao, dados FROM folha WHERE id = 1'),
  salvarFolha: banco.prepare('UPDATE folha SET revisao = revisao + 1, dados = ? WHERE id = 1 AND revisao = ?'),
  rh: banco.prepare('SELECT dados, nome, tipo FROM rh ORDER BY id'),
  registro: banco.prepare('SELECT dados, arquivo, nome, tipo FROM rh WHERE id = ?'),
  gravar: banco.prepare(`INSERT INTO rh (id, dados, arquivo, nome, tipo) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET dados = excluded.dados, arquivo = excluded.arquivo, nome = excluded.nome, tipo = excluded.tipo`),
  excluir: banco.prepare('DELETE FROM rh WHERE id = ?')
};

const extensoes = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp',
  '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8'
};

class ErroHttp extends Error {
  constructor(status, mensagem) {
    super(mensagem);
    this.status = status;
  }
}

function json(resp, dados, status = 200) {
  resp.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  resp.end(JSON.stringify(dados));
}

async function lerJson(req, maximo) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') {
    throw new ErroHttp(415, 'Envie os dados como JSON.');
  }
  if (+req.headers['content-length'] > maximo) throw new ErroHttp(413, 'A cópia excede o tamanho aceito pelo servidor.');
  const partes = [];
  let tamanho = 0;
  for await (const parte of req) {
    tamanho += parte.length;
    if (tamanho > maximo) throw new ErroHttp(413, 'A cópia excede o tamanho aceito pelo servidor.');
    partes.push(parte);
  }
  try { return JSON.parse(Buffer.concat(partes).toString('utf8')); }
  catch { throw new ErroHttp(400, 'Os dados enviados estão inválidos.'); }
}

function folha(revisao, dados) {
  if (!dados || dados.app !== 'folha-fazenda' || !Array.isArray(dados.funcionarios) || !dados.meses || typeof dados.meses !== 'object') {
    throw new ErroHttp(400, 'Os dados da folha estão inválidos.');
  }
  if (consultas.salvarFolha.run(JSON.stringify(dados), revisao).changes === 0) {
    throw new ErroHttp(409, 'A folha mudou em outro aparelho. Atualize o DP antes de editar novamente.');
  }
  return revisao + 1;
}

function prepararRegistro(r, anterior) {
  if (!r || !/^[a-z0-9-]{1,80}$/i.test(r.id) || !['atestados', 'ferias', 'documentos', 'beneficios', 'vagas',
    'candidatos', 'treinamentos', 'avaliacoes'].includes(r.secao) || typeof r.titulo !== 'string' ||
    typeof r.status !== 'string' || typeof r.atualizado !== 'string') {
    throw new ErroHttp(400, 'O registro enviado está inválido.');
  }
  let arquivo = null;
  let nome = null;
  let tipo = null;
  const anexo = r.anexo;
  if (anexo) {
    if (typeof anexo.base64 === 'string') {
      if (anexo.base64.length > 20 * 1024 * 1024) throw new ErroHttp(413, 'O anexo excede 15 MB.');
      arquivo = Buffer.from(anexo.base64, 'base64');
      const assinatura = arquivo.subarray(0, 12);
      if (assinatura.toString('ascii', 0, 5) === '%PDF-') tipo = 'application/pdf';
      if (assinatura.subarray(0, 3).equals(Buffer.from([255, 216, 255]))) tipo = 'image/jpeg';
      if (assinatura.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) tipo = 'image/png';
      if (assinatura.toString('ascii', 0, 4) === 'RIFF' && assinatura.toString('ascii', 8, 12) === 'WEBP') tipo = 'image/webp';
      if (!tipo) throw new ErroHttp(400, 'Formato de anexo inválido.');
      nome = String(anexo.nome || 'anexo').replace(/[\x00-\x1F/\\]/g, '_').slice(0, 180);
    } else if (anterior?.arquivo) {
      ({ arquivo, nome, tipo } = anterior);
    } else throw new ErroHttp(400, 'Envie o arquivo junto com o registro.');
  }
  const { anexo: descartado, ...dados } = r;
  return [r.id, JSON.stringify(dados), arquivo, nome, tipo];
}

function registroAtual(id, versao) {
  const anterior = consultas.registro.get(id);
  if ((anterior ? JSON.parse(anterior.dados).atualizado : null) !== versao) {
    throw new ErroHttp(409, 'Este registro mudou em outro aparelho. Abra-o novamente para atualizar.');
  }
  return anterior;
}

async function api(req, resp, caminho) {
  const metodo = req.method;
  if (!['GET', 'HEAD'].includes(metodo)) {
    if (req.headers.origin !== 'http://' + req.headers.host) throw new ErroHttp(403, 'Abra o DP pelo seu endereço de rede.');
  }

  if (caminho === '/api-dp/folha' && metodo === 'GET') {
    const { revisao, dados } = consultas.folha.get();
    return json(resp, { revisao, dados: JSON.parse(dados) });
  }
  if (caminho === '/api-dp/folha' && metodo === 'PUT') {
    const { revisao, dados } = await lerJson(req, 20 * 1024 * 1024);
    return json(resp, { revisao: folha(revisao, dados) });
  }
  if (caminho === '/api-dp/rh' && metodo === 'GET') {
    return json(resp, consultas.rh.all().map(({ dados, nome, tipo }) => ({
      ...JSON.parse(dados), ...(nome ? { anexo: { nome, tipo } } : {})
    })));
  }
  if (caminho === '/api-dp/tudo' && metodo === 'PUT') {
    const { revisao, dados, rh } = await lerJson(req, 256 * 1024 * 1024);
    if (rh !== null && !Array.isArray(rh)) throw new ErroHttp(400, 'Registros de RH inválidos.');
    banco.exec('BEGIN IMMEDIATE');
    try {
      const nova = folha(revisao, dados);
      if (rh) {
        banco.exec('DELETE FROM rh');
        for (const r of rh) consultas.gravar.run(...prepararRegistro(r));
      }
      banco.exec('COMMIT');
      return json(resp, { revisao: nova });
    } catch (erro) {
      banco.exec('ROLLBACK');
      throw erro;
    }
  }
  const item = /^\/api-dp\/rh\/([a-z0-9-]{1,80})(\/anexo)?$/i.exec(caminho);
  if (!item) throw new ErroHttp(404, 'Endereço desconhecido.');
  const [, id, arquivo] = item;
  if (arquivo && metodo === 'GET') {
    const r = consultas.registro.get(id);
    if (!r?.arquivo) throw new ErroHttp(404, 'Anexo indisponível.');
    resp.writeHead(200, { 'Content-Type': r.tipo, 'Cache-Control': 'no-store',
      'Content-Disposition': "attachment; filename*=UTF-8''" + encodeURIComponent(r.nome) });
    return resp.end(r.arquivo);
  }
  if (!arquivo && metodo === 'PUT') {
    const { dados, anterior } = await lerJson(req, 22 * 1024 * 1024);
    if (id !== dados?.id) throw new ErroHttp(400, 'Identificador do registro inválido.');
    const r = registroAtual(id, anterior);
    consultas.gravar.run(...prepararRegistro(dados, r));
    return json(resp, { ok: true });
  }
  if (!arquivo && metodo === 'DELETE') {
    const { anterior } = await lerJson(req, 1024);
    registroAtual(id, anterior);
    consultas.excluir.run(id);
    return json(resp, { ok: true });
  }
  throw new ErroHttp(405, 'Ação indisponível.');
}

const enderecos = new Set([host + ':' + porta]);
if (host === '127.0.0.1') enderecos.add('localhost:' + porta);
const html = readFileSync(resolve(raiz, 'index.html'), 'utf8').replace('<head>', '<head>\n<meta name="dp-armazenamento" content="compartilhado">');
createServer(async (req, resp) => {
  resp.setHeader('X-Content-Type-Options', 'nosniff');
  resp.setHeader('Referrer-Policy', 'no-referrer');
  resp.setHeader('X-Frame-Options', 'DENY');
  try {
    if (!enderecos.has(req.headers.host)) throw new ErroHttp(403, 'Endereço fora da rede configurada.');
    const caminho = new URL(req.url, 'http://dp.local').pathname;
    if (caminho.startsWith('/api-dp/')) return await api(req, resp, caminho);
    if (!['GET', 'HEAD'].includes(req.method)) throw new ErroHttp(405, 'Método indisponível.');
    if (caminho === '/' || caminho === '/index.html') {
      resp.writeHead(200, { 'Content-Type': extensoes['.html'], 'Cache-Control': 'no-store' });
      return resp.end(req.method === 'HEAD' ? undefined : html);
    }
    if (!/^\/(?:sw\.js|manifest\.webmanifest|(?:assets|icons|css|js|vendor)\/[a-zA-Z0-9_.-]+)$/.test(caminho)) {
      throw new ErroHttp(404, 'Arquivo indisponível.');
    }
    const arquivo = resolve(raiz, '.' + caminho);
    const tipo = extensoes[extname(arquivo)];
    if (!tipo || !existsSync(arquivo) || !statSync(arquivo).isFile()) throw new ErroHttp(404, 'Arquivo indisponível.');
    resp.writeHead(200, { 'Content-Type': tipo, 'Cache-Control': 'no-cache' });
    if (req.method === 'HEAD') return resp.end();
    createReadStream(arquivo).on('error', () => resp.destroy()).pipe(resp);
  } catch (erro) {
    if (resp.destroyed || resp.headersSent) return resp.destroy();
    if (!(erro instanceof ErroHttp)) console.error(erro);
    json(resp, { erro: erro.message && erro.status ? erro.message : 'Não foi possível concluir a operação.' }, erro.status || 500);
  }
}).listen(porta, host, () => console.log('DP compartilhado: http://' + host + ':' + porta + '/'));
