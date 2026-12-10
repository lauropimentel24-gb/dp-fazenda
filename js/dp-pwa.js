/* Instalação, cache offline e persistência no navegador. */
(() => {
  'use strict';
  const disponivel = !window.DPDados.compartilhado && 'serviceWorker' in navigator &&
    window.isSecureContext && location.protocol !== 'file:' && window.top === window && !window.claude;
  const standalone = matchMedia('(display-mode: standalone)');
  let convite;
  let instalado = false;
  let preparando = false;

  async function proteger() {
    try {
      if (await navigator.storage?.persisted?.()) return true;
      return Boolean(await navigator.storage?.persist?.());
    } catch {
      return false;
    }
  }

  function atualizar() {
    const botao = document.querySelector('.dp-install-top');
    botao.hidden = !disponivel || instalado || standalone.matches;
    const estado = document.querySelector('#estado-dp');
    estado.hidden = !disponivel;
    estado.classList.toggle('offline', !navigator.onLine);
    estado.textContent = navigator.onLine ? 'Dados neste aparelho' : 'Modo offline';
  }

  if (disponivel) {
    window.addEventListener('beforeinstallprompt', evento => {
      evento.preventDefault();
      convite = evento;
      atualizar();
    });
    window.addEventListener('appinstalled', () => {
      instalado = true;
      convite = null;
      proteger();
      atualizar();
    });
    standalone.addEventListener('change', atualizar);
  }

  function iniciar() {
    atualizar();
    if (!disponivel) return;
    window.addEventListener('online', atualizar);
    window.addEventListener('offline', atualizar);
    navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).catch(() => {
      document.querySelector('#estado-dp').textContent = 'Cache offline indisponível';
    });
  }

  async function instalar(abrir, aviso) {
    if (!disponivel || preparando) return;
    if (standalone.matches || instalado) {
      aviso('O DP já está instalado neste aparelho.');
      return;
    }
    if (convite) {
      const atual = convite;
      convite = null;
      preparando = true;
      try {
        const escolha = await atual.prompt() || await atual.userChoice;
        if (escolha?.outcome === 'accepted') {
          instalado = true;
          proteger();
          atualizar();
        }
        return;
      } catch {
        // Exibe os passos do navegador se a janela de instalação falhar.
      } finally {
        preparando = false;
      }
    }
    abrir('Instalar o DP',
      '<ol class="dp-install-passos"><li>Abra este endereço no Chrome do Android.</li>' +
      '<li>Toque no menu <b>⋮</b> e escolha <b>Instalar app</b> ou <b>Adicionar à tela inicial</b>.</li>' +
      '<li>Abra o DP pelo ícone da tela inicial. Faça a primeira abertura com internet para preparar o uso offline.</li></ol>',
      '<button type="button" class="btn prim" data-acao="fechar">Entendi</button>');
  }

  window.DPInstalacao = { disponivel, iniciar, instalar, proteger };
})();
