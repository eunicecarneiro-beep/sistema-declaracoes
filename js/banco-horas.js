"use strict";

const BancoHoras = {
  tabela: "banco_horas_movimentos",
  duracao(inicio, fim) {
    const horario = /^([01]\d|2[0-3]):([0-5]\d)$/;
    const ini = inicio.match(horario);
    const final = fim.match(horario);
    if (!ini || !final) return 0;
    return Math.max(0, (Number(final[1]) - Number(ini[1])) * 60 + Number(final[2]) - Number(ini[2]));
  },
  totalLancado(lancamentos) {
    return lancamentos.reduce((total, lancamento) => total + Number(lancamento.minutos), 0);
  },
  listarLancamentos(servidor) {
    const filtros = { declaracao_id: "is.null" };
    if (servidor !== undefined) filtros.funcionario_id = `eq.${App.safeId(servidor)}`;
    return App.listarRest(this.tabela, "id,funcionario_id,data,hora_inicio,hora_fim,minutos,descricao",
      "data.desc,criado_em.desc,id.asc", filtros);
  },
  async gravarLancamento({ id, funcionario_id, data, hora_inicio, hora_fim, descricao }) {
    await App.requireRoles(["administrador", "secretaria"]);
    const resposta = await App.request(`/rest/v1/${this.tabela}`, {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ id, funcionario_id, data, hora_inicio, hora_fim, descricao })
    });
    await this.validarResposta(resposta);
  },
  async excluirLancamento(id) {
    await App.requireRoles(["administrador"]);
    const idSeguro = App.safeUUID(id).toLowerCase();
    const resposta = await App.request(`/rest/v1/${this.tabela}?id=eq.${idSeguro}&declaracao_id=is.null&select=id`, {
      method: "DELETE",
      headers: { Prefer: "return=representation" }
    });
    await this.validarResposta(resposta);
    const excluidos = await resposta.json();
    return Array.isArray(excluidos) && excluidos.length === 1 && excluidos[0].id === idSeguro;
  },
  async validarResposta(resposta) {
    if (resposta.ok) return;
    if (resposta.status === 422) {
      const erro = await resposta.json().catch(() => null);
      if (erro?.code === "PT422") throw new Error(erro.message);
    }
    throw App.erroHTTP(resposta);
  }
};

const BancoHorasPage = {
  async init() {
    await App.requireRoles(["administrador", "secretaria"]);
    const servidores = await App.listarRest("funcionarios", "id,nome_completo,matricula", "nome_completo.asc,id.asc");
    const nomes = new Map(servidores.map(servidor => [String(servidor.id), servidor.nome_completo]));
    const servidorInicial = new URLSearchParams(window.location.search).get("servidor");
    const hoje = new Intl.DateTimeFormat("en-CA", { dateStyle: "short", timeZone: "America/Sao_Paulo" }).format(new Date());
    const esc = App.escapeHTML;
    const duracao = App.formatarDuracao;
    const opcoesServidor = servidores.map(servidor => `
      <option value="${esc(servidor.id)}">
        ${esc(servidor.nome_completo || "Funcionário sem nome")}${servidor.matricula ? ` · ${esc(servidor.matricula)}` : ""}
      </option>`).join("");

    App.layout("Banco de Horas", "Consulta e lançamento de horas trabalhadas", `
      <div class="banco-horas-fluxo">
        <div class="page-header">
          <h2>Registros do Banco de Horas</h2>
          <div class="actions no-print">
            <button type="button" class="btn btn-primary" id="bancoNovo" aria-expanded="false"
              aria-controls="bancoLancamento" ${servidores.length ? "" : "disabled"}>＋ Lançar horas</button>
          </div>
        </div>
        <section class="card panel banco-horas-lancamento no-print" id="bancoLancamento" hidden>
          <div class="panel-header"><h3>Lançar horas trabalhadas</h3></div>
          <form id="bancoFormCredito">
            <fieldset class="form-grid-3">
              <div class="form-group full">
                <label class="form-label" for="bancoFuncionarioCredito">Funcionário</label>
                <select class="select" id="bancoFuncionarioCredito" name="funcionario_id" required>
                  <option value="">Selecione um funcionário</option>${opcoesServidor}
                </select>
              </div>
              <div class="form-group">
                <label class="form-label" for="bancoData">Data do trabalho</label>
                <input class="input" type="date" id="bancoData" name="data" value="${esc(hoje)}" required>
              </div>
              <div class="form-group">
                <label class="form-label" for="bancoInicio">Horário inicial</label>
                <input class="input" type="time" id="bancoInicio" name="hora_inicio" required>
              </div>
              <div class="form-group">
                <label class="form-label" for="bancoFim">Horário final</label>
                <input class="input" type="time" id="bancoFim" name="hora_fim" required>
              </div>
              <div class="form-group full">
                <label class="form-label" for="bancoDescricao">Descrição do trabalho</label>
                <textarea class="textarea" id="bancoDescricao" name="descricao" maxlength="10000" required></textarea>
              </div>
              <div class="form-group full">
                <output id="bancoDuracao" for="bancoInicio bancoFim"></output>
                <div class="actions">
                  <button class="btn btn-secondary" type="button" id="bancoCancelar">Cancelar</button>
                  <button class="btn btn-primary" type="submit">Salvar lançamento</button>
                </div>
              </div>
            </fieldset>
          </form>
        </section>
        <section class="card panel banco-horas-registros">
          <div class="panel-header">
            <h3>Registros</h3>
            <span class="badge badge-hours" id="bancoResumo" role="status" hidden></span>
          </div>
          <div class="toolbar banco-horas-filtros no-print">
            <div class="form-group">
              <label class="form-label" for="bancoServidor">Funcionário</label>
              <select class="select" id="bancoServidor" ${servidores.length ? "" : "disabled"}>
                <option value="">Todos os funcionários</option>${opcoesServidor}
              </select>
            </div>
            <button class="btn btn-secondary" type="button" id="bancoAtualizar">Atualizar</button>
          </div>
          <p id="bancoEstado" class="banco-horas-estado" role="status">Carregando registros…</p>
          <div id="bancoExtrato"></div>
        </section>
      </div>`);

    const filtro = document.getElementById("bancoServidor");
    const atualizar = document.getElementById("bancoAtualizar");
    const estado = document.getElementById("bancoEstado");
    const resumo = document.getElementById("bancoResumo");
    const extrato = document.getElementById("bancoExtrato");
    const novo = document.getElementById("bancoNovo");
    const painelLancamento = document.getElementById("bancoLancamento");
    const credito = document.getElementById("bancoFormCredito");
    const camposCredito = credito.querySelector("fieldset");
    const tempoCredito = document.getElementById("bancoDuracao");
    let tentativa = null;
    let consulta = 0;
    let gravando = false;
    let excluindo = false;

    function fecharFormulario() {
      credito.reset();
      tempoCredito.textContent = "";
      painelLancamento.hidden = true;
      novo.setAttribute("aria-expanded", "false");
    }

    function mostrarRegistros(lancamentos, funcionarioId) {
      if (!lancamentos.length) {
        estado.textContent = funcionarioId ? "Nenhum lançamento para este funcionário." : "Nenhum lançamento registrado.";
        return;
      }
      estado.textContent = "";
      const podeExcluir = App.isAdmin();
      extrato.innerHTML = `
        <div class="table-wrap">
          <table>
            <thead><tr>
              <th scope="col">ID</th><th scope="col">Funcionário</th><th scope="col">Data</th>
              <th scope="col">Horário</th><th scope="col">Quantidade</th><th scope="col">Descrição</th>
              ${podeExcluir ? '<th scope="col" class="no-print" data-admin>Ações</th>' : ""}
            </tr></thead>
            <tbody>${lancamentos.map(lancamento => {
              const inicio = String(lancamento.hora_inicio || "").slice(0, 5);
              const fim = String(lancamento.hora_fim || "").slice(0, 5);
              const horario = inicio && fim ? `${inicio} às ${fim}` : "—";
              const nome = nomes.get(String(lancamento.funcionario_id)) || "Funcionário não encontrado";
              const data = App.formatDate(lancamento.data);
              return `<tr>
                <td>#${esc(lancamento.id)}</td>
                <td><strong>${esc(nome)}</strong></td>
                <td>${data}</td>
                <td>${esc(horario)}</td>
                <td>${duracao(Number(lancamento.minutos))}</td>
                <td class="banco-horas-descricao">${esc(lancamento.descricao || "—")}</td>
                ${podeExcluir ? `<td class="no-print" data-admin>
                  <button class="btn btn-danger btn-sm" type="button" data-excluir-lancamento="${esc(lancamento.id)}"
                    aria-label="${esc(`Excluir lançamento de ${nome} em ${data}, ${horario}`)}">Excluir</button>
                </td>` : ""}
              </tr>`;
            }).join("")}</tbody>
          </table>
        </div>`;
    }

    async function carregar() {
      const atual = ++consulta;
      const funcionarioId = filtro.value;
      estado.textContent = "Carregando registros…";
      resumo.hidden = true;
      extrato.replaceChildren();
      try {
        const lancamentos = await BancoHoras.listarLancamentos(funcionarioId || undefined);
        if (atual !== consulta) return;
        resumo.textContent = `${lancamentos.length} ${lancamentos.length === 1 ? "registro" : "registros"} · ${duracao(BancoHoras.totalLancado(lancamentos))}`;
        resumo.hidden = false;
        mostrarRegistros(lancamentos, funcionarioId);
      } catch (erro) {
        if (atual === consulta) estado.textContent = `Não foi possível carregar os registros. ${erro.message}`;
      }
    }

    async function salvar(lancamento) {
      if (gravando) return;
      const chave = JSON.stringify(lancamento);
      const id = tentativa?.chave === chave ? tentativa.id : crypto.randomUUID();
      tentativa = { chave, id };
      gravando = true;
      novo.disabled = filtro.disabled = atualizar.disabled = camposCredito.disabled = true;
      estado.textContent = "Salvando lançamento…";
      try {
        await BancoHoras.gravarLancamento({ id, ...lancamento });
        tentativa = null;
        if (filtro.value) filtro.value = lancamento.funcionario_id;
        fecharFormulario();
        App.toast("Horas lançadas no banco.");
        await carregar();
      } catch (erro) {
        estado.textContent = erro.message;
        App.toast(erro.message, "danger");
      } finally {
        gravando = false;
        novo.disabled = filtro.disabled = atualizar.disabled = camposCredito.disabled = false;
        if (painelLancamento.hidden) novo.focus();
      }
    }

    async function excluir(botao) {
      if (excluindo || !App.isAdmin() || !window.confirm(`${botao.getAttribute("aria-label")}?`)) return;
      excluindo = true;
      botao.disabled = true;
      try {
        const excluido = await BancoHoras.excluirLancamento(botao.dataset.excluirLancamento);
        if (excluido) App.toast("Lançamento excluído do Banco de Horas.");
        else App.toast("O lançamento já foi removido ou sua conta não tem permissão para excluí-lo.", "warning");
        await carregar();
      } catch (erro) {
        App.toast(erro.message, "danger");
      } finally {
        excluindo = false;
        botao.disabled = false;
        if (document.activeElement === document.body) (botao.isConnected ? botao : atualizar).focus();
      }
    }

    if (nomes.has(servidorInicial)) filtro.value = servidorInicial;
    filtro.addEventListener("change", () => void carregar());
    atualizar.addEventListener("click", () => void carregar());
    extrato.addEventListener("click", evento => {
      const botao = evento.target.closest("button[data-excluir-lancamento]");
      if (botao) void excluir(botao);
    });
    novo.addEventListener("click", () => {
      painelLancamento.hidden = false;
      novo.setAttribute("aria-expanded", "true");
      const funcionario = credito.elements.funcionario_id;
      if (!funcionario.value) funcionario.value = filtro.value;
      funcionario.focus();
    });
    document.getElementById("bancoCancelar").addEventListener("click", () => {
      fecharFormulario();
      novo.focus();
    });
    credito.addEventListener("input", () => {
      const { hora_inicio, hora_fim } = credito.elements;
      const minutos = BancoHoras.duracao(hora_inicio.value, hora_fim.value);
      tempoCredito.textContent = minutos ? `Duração de ${duracao(minutos)}` : "";
    });
    credito.addEventListener("submit", evento => {
      evento.preventDefault();
      if (gravando) return;
      const campos = Object.fromEntries(new FormData(credito));
      campos.descricao = campos.descricao.trim();
      if (!nomes.has(campos.funcionario_id) || !App.dataValida(campos.data)
        || !BancoHoras.duracao(campos.hora_inicio, campos.hora_fim) || !campos.descricao) {
        App.toast("Confira o funcionário, a data, os horários e a descrição do trabalho.", "warning");
        return;
      }
      void salvar(campos);
    });
    await carregar();
  }
};
