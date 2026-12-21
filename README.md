# DP_Soldin

Gestão da equipe, RH e departamento pessoal para fazendas. Funciona no navegador e abre sem login. Desenvolvido por Lauro Pimentel.

## Começar e migrar a Folha da Fazenda

1. Na Folha da Fazenda antiga, abra **Equipe → Baixar cópia** e salve o arquivo JSON.
2. Abra o DP, vá em **Configurações → Abrir uma cópia** e selecione o JSON antigo.
3. Confira o cadastro em **Equipe** e os meses pelo seletor **Competência**. Abra **Folha de pagamento** para revisar lançamentos, contracheques e pagamentos.
4. Depois de registrar dados no DP, faça novas cópias em **Configurações → Baixar cópia**. As cópias do DP incluem a folha, os registros de RH e todos os anexos. A restauração de uma cópia do DP substitui os dados do ambiente em uso.

Ao atualizar a Folha da Fazenda no mesmo endereço e perfil do navegador, o DP reconhece a base local antiga. Faça a cópia antes de atualizar. Se o endereço ou o aparelho mudar, importe o JSON.

## Rotinas do DP

| Aba | O que você pode fazer |
| --- | --- |
| **Equipe** | Cadastrar matrícula, contato, cargo, lotação, vínculo, jornada, admissão, desligamento, salário, diárias e Pix. |
| **Presença** | Marcar dias, faltas, horas extras e folgas. Conferir e exportar a frequência. |
| **Folha de pagamento** | Lançar diárias, adicionais, vales e descontos. Importar o PDF da fazenda, exportar a folha e os contracheques, copiar os dados do Pix e fechar a competência. |
| **Atestados** | Vincular funcionário, período e situação. Anexar, consultar e baixar PDF, JPG, PNG ou WEBP de até 15 MB por registro. |
| **Férias e afastamentos** | Registrar períodos, prazos de concessão, licenças e afastamentos. |
| **Documentos e benefícios** | Acompanhar documentos de admissão, contratos, ASOs, EPIs, desligamentos, vencimentos e benefícios por pessoa. |
| **Recrutamento** | Cadastrar vagas, organizar candidatos, guardar currículos e acompanhar as etapas da seleção. |
| **Desenvolvimento** | Registrar treinamentos, certificados, reciclagens, avaliações e feedback. |
| **Relatórios** | Conferir a frequência, os indicadores mensais e as movimentações. Exportar a frequência por funcionário em CSV. |

Dentro de um atestado médico ou odontológico validado ou de férias aprovadas, use **Lançar na presença** para lançar os dias elegíveis de uma só vez. Confira o total antes de confirmar. Para férias e atestados, o cálculo da folha usa as marcações da frequência. Os benefícios cadastrados no RH podem ser lançados na folha conforme as regras da fazenda.

A geração de folhas e recibos usa o modelo interno da fazenda. Combine com a contabilidade o cálculo de INSS, FGTS, IRRF, 13º, férias legais, rescisões e os envios ao eSocial.

## Pagamentos pela ficha e vale combustível

Em **Equipe**, toque no nome do funcionário para consultar o cadastro, os valores, a folha da competência e o histórico. Use **Registrar pagamento** para lançar um adiantamento com data e valor. O DP soma os pagamentos registrados e abate o total do líquido. Se já existir um valor de adiantamento na folha, escolha no primeiro registro se ele representa dinheiro já recebido. Os pagamentos de competências abertas podem ser corrigidos na ficha.

Em **Vale combustível**, informe o posto, o beneficiário, o veículo, o produto, a quantidade e o preço. O DP calcula o total, salva a numeração e gera o PDF. Os vales ficam no histórico para reimpressão. A emissão do vale é independente da folha.

## Aparência

Em **Configurações → Aparência**, escolha **Tema claro** (padrão, melhor no sol) ou **Tema escuro**, e **Letra normal** ou **Letra grande**. A escolha fica salva no aparelho e não altera nenhum dado. No celular, a barra de baixo mostra Início, Presença, Folha, Equipe e Mais; Atestados e as demais abas ficam em **Mais**.

## Como usar no navegador

### Instalar no Android

1. Abra o endereço HTTPS do DP no Chrome do Android.
2. Toque no ícone de instalação no topo ou abra **⋮ → Instalar app**. Se o Chrome mostrar **Adicionar à tela inicial**, use essa opção.
3. Abra o DP pelo ícone da tela inicial pelo menos uma vez com internet. O app guarda os arquivos necessários para funcionar offline.

No modo local, a equipe, a frequência, a folha e os anexos ficam no navegador do aparelho. Os lançamentos continuam disponíveis ao fechar e reabrir o DP. Use sempre o mesmo endereço e perfil, fora do modo anônimo. Antes de limpar os dados do Chrome, desinstalar o DP ou trocar de celular, baixe o arquivo em **Mais → Configurações → Baixar cópia** e abra a cópia no destino.

### GitHub Pages

Envie o projeto ao GitHub. Para disponibilizar o navegador como modo local, em **Settings → Pages**, selecione **Deploy from a branch**, a branch `main` e a pasta `/ (root)`. O Pages disponibiliza o app estático por HTTPS. Os dados gravados ficam no aparelho de cada pessoa. Mantenha arquivos de backup, bancos de dados e atestados fora do repositório.

### Versão para distribuir na aula da Cakto

Anexe o ZIP como material da aula. Para abrir o app, extraia o ZIP e hospede o conteúdo da pasta por HTTPS, com `index.html` na raiz. O endereço HTTPS habilita a instalação pelo menu do navegador e o uso offline após o primeiro carregamento. Em hospedagem estática, a base fica no navegador de cada aparelho. Use as cópias do DP para transferir o trabalho entre aparelhos. Distribua o ZIP do aplicativo sem as cópias da fazenda.

### Base compartilhada em rede privada

Use este modo para você e Gabriel acessarem a mesma base ao mesmo tempo. Ele precisa de um computador com **Node.js 22.13 ou mais recente** e os demais aparelhos conectados à mesma rede privada.

1. Extraia o ZIP no computador que vai guardar os dados. Confira o endereço IPv4 privado desse computador. No Windows, o comando `ipconfig` mostra o endereço.
2. No terminal, entre na pasta que contém `servidor.mjs` e inicie o DP com o endereço encontrado. Nos exemplos, troque `192.168.1.25` pelo endereço do computador.

   **Windows PowerShell**

   ```powershell
   $env:DP_HOST = '192.168.1.25'
   node servidor.mjs
   ```

   **macOS ou Linux**

   ```sh
   DP_HOST=192.168.1.25 node servidor.mjs
   ```

3. Nos dois aparelhos, abra o endereço mostrado no terminal, por exemplo `http://192.168.1.25:3000/`. Importe a cópia da Folha da Fazenda em um dos aparelhos.
4. Deixe o computador e o terminal ligados enquanto estiverem usando o DP. Os dados são guardados em SQLite, na pasta `dp-dados` ao lado da pasta do aplicativo. Use **Configurações → Baixar cópia** para gerar backups portáteis.

O comando `node servidor.mjs`, sem configurar o IP, abre o modo compartilhado apenas no próprio computador. A porta padrão é 3000. Use `DP_PORTA` para alterá-la. Como o acesso à base dispensa login, mantenha este servidor na rede privada de vocês. Guarde os backups com atestados em local privado.

## Referências do produto

- Indicadores e organização dos módulos de RH. [Sólides](https://solides.com.br/lp/bofu-people-analytics/)
- Gestão da equipe, recrutamento, frequência e desenvolvimento. [Bizneo HR](https://www.bizneo.com/br/)
