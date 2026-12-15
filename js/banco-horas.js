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
    const parametros = new URLSearchParams(window.location.search);
    const servidorInicial = parametros.get("servidor");
    const hoje = new Intl.DateTimeFormat("en-CA", { dateStyle: "short", timeZone: "America/Sao_Paulo" })
      .format(new Date());
    const esc = App.escapeHTML;
    const duracao = App.formatarDuracao;

    App.layout("Banco de Horas", "Lançamentos de horas trabalhadas por servidor", `
      <div class="banco-horas-fluxo">
        <div class="card panel banco-horas-servidor">
          <div class="form-group">
            <label class="form-label" for="bancoServidor">Servidor</label>
            <select class="select" id="bancoServidor" ${servidores.length === 0 ? "disabled" : ""}>
              <option value="">${servidores.length ? "Selecione um servidor" : "Nenhum servidor cadastrado"}</option>
              ${servidores.map(servidor => `
                <option value="${esc(servidor.id)}" ${String(servidor.id) === servidorInicial ? "selected" : ""}>
                  ${esc(servidor.nome_completo || "Servidor sem nome")}${servidor.matricula ? ` · ${esc(servidor.matricula)}` : ""}
                </option>`).join("")}
            </select>
          </div>
          <button class="btn btn-secondary" type="button" id="bancoAtualizar" hidden>Atualizar</button>
        </div>
        <p id="bancoEstado" class="banco-horas-estado" role="status"></p>
        <div id="bancoDetalhes" class="banco-horas-fluxo" hidden>
          <div id="bancoResumo" class="cards banco-horas-resumo" aria-live="polite"></div>
          <section class="card panel banco-horas-lancamento">
            <div class="panel-header"><h3>Lançar horas trabalhadas</h3></div>
            <form id="bancoFormCredito">
              <fieldset class="form-grid-3">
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
                <div class="actions form-group full">
                  <output id="bancoDuracao" for="bancoInicio bancoFim"></output>
                  <button class="btn btn-primary" type="submit">Lançar horas</button>
                </div>
              </fieldset>
            </form>
          </section>
          <section class="card panel banco-horas-extrato">
            <div class="panel-header"><h3>Extrato</h3></div>
            <div id="bancoExtrato"></div>
          </section>
        </div>
      </div>`);

    const servidor = document.getElementById("bancoServidor");
    const atualizar = document.getElementById("bancoAtualizar");
    const estado = document.getElementById("bancoEstado");
    const detalhes = document.getElementById("bancoDetalhes");
    const resumo = document.getElementById("bancoResumo");
    const extrato = document.getElementById("bancoExtrato");
    const credito = document.getElementById("bancoFormCredito");
    const camposCredito = credito.querySelector("fieldset");
    const tempoCredito = document.getElementById("bancoDuracao");
    let tentativa = null;
    let servidorCarregado = "";
    let consulta = 0;
    let gravando = false;

    function mostrarExtrato(lancamentos) {
      if (!lancamentos.length) {
        extrato.innerHTML = '<p class="empty">Nenhum lançamento para este servidor.</p>';
        return;
      }
      extrato.innerHTML = `
        <div class="table-wrap">
          <table>
            <thead><tr><th>Data</th><th>Horário</th><th>Descrição</th><th>Horas</th></tr></thead>
            <tbody>${lancamentos.map(lancamento => {
              const horario = `${String(lancamento.hora_inicio || "").slice(0, 5)} às ${String(lancamento.hora_fim || "").slice(0, 5)}`;
              return `<tr>
                <td>${App.formatDate(lancamento.data)}</td>
                <td>${esc(horario)}</td>
                <td>${esc(lancamento.descricao || "")}</td>
                <td>${duracao(Number(lancamento.minutos))}</td>
              </tr>`;
            }).join("")}</tbody>
          </table>
        </div>`;
    }

    async function carregar() {
      const atual = ++consulta;
      const id = servidor.value;
      servidorCarregado = "";
      detalhes.hidden = true;
      atualizar.hidden = !id;
      estado.textContent = id ? "Carregando os lançamentos…" : "";
      if (!id) return;
      try {
        const lancamentos = await BancoHoras.listarLancamentos(id);
        if (atual !== consulta) return;
        servidorCarregado = id;
        resumo.innerHTML = [["Total de horas lançadas", duracao(BancoHoras.totalLancado(lancamentos))], ["Lançamentos", lancamentos.length]]
          .map(([rotulo, valor]) => `<div class="card stat-card"><div><div class="stat-label">${rotulo}</div><div class="stat-value">${valor}</div></div></div>`)
          .join("");
        mostrarExtrato(lancamentos);
        estado.textContent = "";
        detalhes.hidden = false;
      } catch (erro) {
        if (atual === consulta) estado.textContent = `Não foi possível carregar o Banco de Horas. ${erro.message}`;
      }
    }

    async function salvar(campos) {
      if (gravando || !servidorCarregado) return;
      const lancamento = { funcionario_id: servidorCarregado, ...campos };
      const chave = JSON.stringify(lancamento);
      const id = tentativa?.chave === chave ? tentativa.id : crypto.randomUUID();
      tentativa = { chave, id };
      gravando = true;
      servidor.disabled = atualizar.disabled = true;
      camposCredito.disabled = true;
      estado.textContent = "Salvando lançamento…";
      try {
        await BancoHoras.gravarLancamento({ id, ...lancamento });
        tentativa = null;
        credito.reset();
        tempoCredito.textContent = "";
        App.toast("Horas lançadas no banco.");
        await carregar();
      } catch (erro) {
        estado.textContent = erro.message;
        App.toast(erro.message, "danger");
      } finally {
        gravando = false;
        servidor.disabled = atualizar.disabled = false;
        camposCredito.disabled = false;
      }
    }

    servidor.addEventListener("change", () => {
      credito.reset();
      tempoCredito.textContent = "";
      void carregar();
    });
    atualizar.addEventListener("click", () => void carregar());
    credito.addEventListener("input", () => {
      const { hora_inicio, hora_fim } = credito.elements;
      const minutos = BancoHoras.duracao(hora_inicio.value, hora_fim.value);
      tempoCredito.textContent = minutos ? `Duração de ${duracao(minutos)}` : "";
    });
    credito.addEventListener("submit", evento => {
      evento.preventDefault();
      const campos = Object.fromEntries(new FormData(credito));
      campos.descricao = campos.descricao.trim();
      if (!App.dataValida(campos.data) || !BancoHoras.duracao(campos.hora_inicio, campos.hora_fim) || !campos.descricao) {
        App.toast("Confira a data, informe um horário final posterior ao inicial e descreva o trabalho.", "warning");
        return;
      }
      void salvar(campos);
    });
    await carregar();
  }
};
