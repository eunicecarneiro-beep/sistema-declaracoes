/* Consultas ao cadastro funcional no campo de conversa existente. */
(() => {
  'use strict';

  function montarConsultaFicha(painel) {
    const campo = painel.querySelector('#ia-extra-pedido');
    const enviar = painel.querySelector('[data-acao="gerar"]');
    const conversa = painel.querySelector('#ia-escola-conversa');
    const status = painel.querySelector('#ia-extra-status');
    const modelo = painel.querySelector('#ia-extra-modelo');
    const exemplo = painel.querySelector('h3 + p');
    if (exemplo) {
      exemplo.textContent = 'Pergunte “Qual é a data de admissão da professora Ana Silva?” ou peça “Mostre a ficha completa da professora Ana Silva”. Você também pode pedir declarações e memorandos.';
    }

    let anterior = null;
    let emAndamento = null;
    function mostrar(pergunta, resposta) {
      const item = document.createElement('article');
      const titulo = document.createElement('strong');
      const texto = document.createElement('p');
      const fonte = document.createElement('footer');
      const link = document.createElement('a');
      titulo.textContent = pergunta;
      texto.textContent = resposta.texto;
      link.href = resposta.link;
      link.textContent = resposta.fonte;
      fonte.append(link);
      item.append(titulo, texto, fonte);
      conversa.hidden = false;
      conversa.append(item);
      while (conversa.childElementCount > 12) conversa.firstElementChild.remove();
      conversa.scrollTop = conversa.scrollHeight;
    }

    async function perguntar(consulta, texto) {
      const controle = emAndamento = new AbortController();
      enviar.disabled = true;
      status.textContent = 'Consultando o cadastro de servidores…';
      try {
        await App.requireRoles(['administrador', 'secretaria']);
        const servidores = DocumentosServidoresPage.servidores();
        const lista = servidores.length ? servidores : await App.listarServidoresParaDocumentos();
        const resposta = await AssistenteEscola.consultarFicha(consulta, lista, async (id, colunas) => {
          const filtros = new URLSearchParams({
            id: 'eq.' + App.safeId(id),
            select: colunas.join(','),
            limit: '1'
          });
          const linhas = await App.rest('/funcionarios?' + filtros, { signal: controle.signal });
          return linhas?.[0] ?? null;
        });
        if (controle.signal.aborted || !painel.isConnected) return;
        anterior = { campos: resposta.campos, servidor: resposta.servidor, pendente: resposta.pendente };
        mostrar(texto, resposta);
        if (campo.value.trim() === texto) {
          campo.value = '';
          campo.dispatchEvent(new Event('input', { bubbles: true }));
        }
        status.textContent = '';
      } catch (erro) {
        if (!controle.signal.aborted) status.textContent = 'Não foi possível consultar o cadastro. ' + erro.message;
      } finally {
        emAndamento = null;
        enviar.disabled = false;
      }
    }

    function receber(evento) {
      if (evento.type === 'click') {
        const botao = evento.target.closest('button');
        if (botao?.id === 'ia-escola-nova-conversa') {
          emAndamento?.abort();
          anterior = null;
          return;
        }
        if (botao !== enviar) return;
      } else {
        const teclaEnviar = evento.key === 'Enter' && !evento.shiftKey && !evento.isComposing &&
          (modelo.value === 'auto' || evento.ctrlKey || evento.metaKey);
        if (evento.target !== campo || !teclaEnviar) return;
      }
      if (enviar.disabled) return;
      const texto = campo.value.trim();
      const consulta = AssistenteEscola.classificar(texto, {
        modelo: modelo.value,
        documento: Boolean(document.getElementById('doc-texto')?.value.trim()),
        anterior
      });
      if (consulta.tipo !== 'servidor') {
        anterior = null;
        return;
      }
      evento.preventDefault();
      evento.stopImmediatePropagation();
      void perguntar(consulta, texto);
    }

    painel.addEventListener('click', receber, true);
    painel.addEventListener('keydown', receber, true);
  }

  const iniciar = DocumentosServidoresPage.init;
  DocumentosServidoresPage.init = async function (...args) {
    await iniciar.apply(this, args);
    const painel = document.getElementById('ia-extra');
    if (!painel || painel.dataset.consultaFicha) return;
    painel.dataset.consultaFicha = 'ativa';
    montarConsultaFicha(painel);
  };
})();
