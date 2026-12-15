"use strict";

const BancoHoras = {
  tabela: "banco_horas_movimentos",
  formatar(minutos) {
    const horas = Math.floor(minutos / 60);
    const resto = minutos % 60;
    if (horas === 0 && resto > 0) return `${resto}min`;
    return resto ? `${horas}h ${String(resto).padStart(2, "0")}min` : `${horas}h`;
  },
  duracao(inicio, fim) {
    const horario = /^([01]\d|2[0-3]):([0-5]\d)$/;
    const ini = inicio.match(horario);
    const final = fim.match(horario);
    if (!ini || !final) return 0;
    return Math.max(0, (Number(final[1]) - Number(ini[1])) * 60 + Number(final[2]) - Number(ini[2]));
  },
  totalDeclaracao(declaracao) {
    const minutos = Math.round(Number(declaracao.quantidade_horas) * 60);
    return Number.isSafeInteger(minutos) && minutos > 0 ? minutos : 0;
  },
  resumir(movimentos) {
    const porDeclaracao = new Map();
    let lancadas = 0;
    let abatidas = 0;
    for (const movimento of movimentos) {
      const minutos = Number(movimento.minutos);
      if (movimento.declaracao_id == null) {
        lancadas += minutos;
      } else {
        const id = String(movimento.declaracao_id);
        porDeclaracao.set(id, (porDeclaracao.get(id) || 0) + minutos);
        abatidas += minutos;
      }
    }
    return { lancadas, abatidas, saldo: lancadas - abatidas, porDeclaracao };
  },
  listarCompensacoes() {
    return App.listarRest(this.tabela, "declaracao_id,minutos", "id.asc", { declaracao_id: "not.is.null" });
  },
  listarMovimentos(servidor) {
    const filtros = servidor === undefined ? {} : { funcionario_id: `eq.${App.safeId(servidor)}` };
    return App.listarRest(this.tabela, "id,funcionario_id,declaracao_id,data,hora_inicio,hora_fim,minutos,descricao",
      "data.desc,criado_em.desc,id.asc", filtros);
  },
  async gravar(movimento) {
    await App.requireRoles(["administrador", "secretaria"]);
    const resposta = await App.request(`/rest/v1/${this.tabela}`, {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify(movimento)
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
    const duracao = minutos => BancoHoras.formatar(minutos);

    App.layout("Banco de Horas", "Lançamentos e compensações por servidor", `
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
          <div class="grid-2 banco-horas-formularios">
            <section class="card panel">
              <div class="panel-header"><h3>Lançar horas trabalhadas</h3></div>
              <form id="bancoFormCredito">
                <fieldset class="form-grid">
                  <div class="form-group full">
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
                    <button class="btn btn-primary" type="submit">Lançar horas</button>
                  </div>
                </fieldset>
              </form>
            </section>
            <section class="card panel">
              <div class="panel-header"><h3>Compensar declaração</h3></div>
              <form id="bancoFormCompensacao">
                <fieldset class="form-grid">
                  <div class="form-group full">
                    <label class="form-label" for="bancoDeclaracao">Declaração de horas</label>
                    <select class="select" id="bancoDeclaracao" name="declaracao_id"></select>
                    <p id="bancoSituacao" class="banco-horas-estado" aria-live="polite"></p>
                  </div>
                  <div id="bancoValores" class="form-group full" hidden>
                    <div class="form-grid">
                      <div class="form-group">
                        <label class="form-label" for="bancoHoras">Horas a abater</label>
                        <input class="input" id="bancoHoras" name="horas" type="number" min="0" max="24" step="1" value="0" required>
                      </div>
                      <div class="form-group">
                        <label class="form-label" for="bancoMinutos">Minutos a abater</label>
                        <input class="input" id="bancoMinutos" name="minutos" type="number" min="0" max="59" step="1" value="0" required>
                      </div>
                    </div>
                    <button class="btn btn-primary" type="submit">Compensar horas</button>
                  </div>
                </fieldset>
              </form>
            </section>
          </div>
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
    const compensacao = document.getElementById("bancoFormCompensacao");
    const declaracao = document.getElementById("bancoDeclaracao");
    const valores = document.getElementById("bancoValores");
    const situacao = document.getElementById("bancoSituacao");
    const tempoCredito = document.getElementById("bancoDuracao");
    const tentativas = new Map();
    let dados = null;
    let consulta = 0;
    let gravando = false;

    function ajustarCompensacao() {
      const doc = dados?.declaracoes.get(declaracao.value);
      valores.hidden = !doc?.limite;
      situacao.textContent = "";
      if (!doc) return;
      situacao.textContent = `${duracao(doc.compensado)} de ${duracao(doc.total)} compensadas. ` +
        (doc.aberto === 0 ? "Declaração quitada." : `${duracao(doc.aberto)} em aberto.`);
      if (doc.aberto > 0) {
        situacao.textContent += doc.limite
          ? ` Você pode abater até ${duracao(doc.limite)}.`
          : " Saldo insuficiente para compensar.";
      }
      compensacao.elements.horas.value = Math.floor(doc.limite / 60);
      compensacao.elements.minutos.value = doc.limite % 60;
    }

    function mostrarExtrato(movimentos) {
      if (!movimentos.length) {
        extrato.innerHTML = '<p class="empty">Nenhum lançamento para este servidor.</p>';
        return;
      }
      extrato.innerHTML = `
        <div class="table-wrap">
          <table>
            <thead><tr><th>Data</th><th>Movimento</th><th>Detalhe</th><th>Horas</th></tr></thead>
            <tbody>${movimentos.map(movimento => {
              const id = movimento.declaracao_id;
              const doc = dados.declaracoes.get(String(id));
              const horario = `${String(movimento.hora_inicio || "").slice(0, 5)} às ${String(movimento.hora_fim || "").slice(0, 5)}`;
              return `<tr>
                <td>${App.formatDate(movimento.data)}</td>
                <td><span class="badge ${id == null ? "badge-success" : "badge-hours"}">${id == null ? "Lançamento" : "Compensação"}</span></td>
                <td>${id == null
                  ? `${esc(horario)}<br>${esc(movimento.descricao || "")}`
                  : `<a href="nova-declaracao.html?id=${encodeURIComponent(id)}">Ver declaração${doc ? ` de ${App.formatDate(doc.data)}` : ""}</a>`}</td>
                <td>${id == null ? "+" : "−"}${duracao(Number(movimento.minutos))}</td>
              </tr>`;
            }).join("")}</tbody>
          </table>
        </div>`;
    }

    async function carregar(docSelecionado = "") {
      const atual = ++consulta;
      const id = servidor.value;
      dados = null;
      detalhes.hidden = true;
      atualizar.hidden = !id;
      estado.textContent = id ? "Carregando saldo e declarações…" : "";
      if (!id) return;
      try {
        const [movimentos, documentos] = await Promise.all([
          BancoHoras.listarMovimentos(id),
          App.listarRest("declaracoes", "id,data,data_inicio,data_inicial,quantidade_horas,descricao,observacoes",
            "data.desc.nullslast,id.asc", { funcionario_id: `eq.${App.safeId(id)}`, tipo: "eq.horas" })
        ]);
        if (atual !== consulta) return;
        const totais = BancoHoras.resumir(movimentos);
        const declaracoes = new Map();
        for (const doc of documentos) {
          const total = BancoHoras.totalDeclaracao(doc);
          if (!total) continue;
          const compensado = totais.porDeclaracao.get(String(doc.id)) || 0;
          const aberto = Math.max(0, total - compensado);
          declaracoes.set(String(doc.id), {
            data: doc.data || doc.data_inicio || doc.data_inicial,
            descricao: String(doc.observacoes || doc.descricao || "").replace(/\s+/g, " ").trim(),
            total, compensado, aberto, limite: Math.min(1440, Math.max(0, totais.saldo), aberto)
          });
        }
        dados = { id, declaracoes };
        resumo.innerHTML = [["Saldo disponível", totais.saldo], ["Horas lançadas", totais.lancadas], ["Horas compensadas", totais.abatidas]]
          .map(([rotulo, minutos]) => `<div class="card stat-card"><div><div class="stat-label">${rotulo}</div><div class="stat-value">${duracao(minutos)}</div></div></div>`)
          .join("");
        declaracao.innerHTML = `
          <option value="">${declaracoes.size ? "Selecione a declaração" : "Nenhuma declaração de horas registrada"}</option>
          ${[...declaracoes].map(([idDoc, doc]) => `
            <option value="${esc(idDoc)}">${App.formatDate(doc.data)} · ${doc.aberto ? `${duracao(doc.aberto)} em aberto` : "Quitada"}${doc.descricao ? ` · ${esc(doc.descricao.slice(0, 75))}` : ""}</option>
          `).join("")}`;
        if (declaracoes.has(docSelecionado)) declaracao.value = docSelecionado;
        declaracao.disabled = declaracoes.size === 0;
        ajustarCompensacao();
        mostrarExtrato(movimentos);
        estado.textContent = "";
        detalhes.hidden = false;
      } catch (erro) {
        if (atual === consulta) estado.textContent = `Não foi possível carregar o Banco de Horas. ${erro.message}`;
      }
    }

    async function salvar(formulario, campos, mensagem) {
      if (gravando || !dados) return;
      const movimento = { funcionario_id: dados.id, ...campos };
      const chave = JSON.stringify(movimento);
      const anterior = tentativas.get(formulario);
      const id = anterior?.chave === chave ? anterior.id : crypto.randomUUID();
      tentativas.set(formulario, { chave, id });
      gravando = true;
      servidor.disabled = atualizar.disabled = true;
      credito.querySelector("fieldset").disabled = compensacao.querySelector("fieldset").disabled = true;
      estado.textContent = "Salvando lançamento…";
      try {
        await BancoHoras.gravar({ id, ...movimento });
        tentativas.delete(formulario);
        if (formulario === credito) {
          credito.reset();
          tempoCredito.textContent = "";
        }
        App.toast(mensagem);
        await carregar(declaracao.value);
      } catch (erro) {
        estado.textContent = erro.message;
        App.toast(erro.message, "danger");
      } finally {
        gravando = false;
        servidor.disabled = atualizar.disabled = false;
        credito.querySelector("fieldset").disabled = compensacao.querySelector("fieldset").disabled = false;
      }
    }

    servidor.addEventListener("change", () => {
      credito.reset();
      tempoCredito.textContent = "";
      void carregar();
    });
    atualizar.addEventListener("click", () => void carregar(declaracao.value));
    declaracao.addEventListener("change", ajustarCompensacao);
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
      void salvar(credito, campos, "Horas lançadas no banco.");
    });
    compensacao.addEventListener("submit", evento => {
      evento.preventDefault();
      const doc = dados?.declaracoes.get(declaracao.value);
      const minutos = Number(compensacao.elements.horas.value) * 60 + Number(compensacao.elements.minutos.value);
      if (!doc || !Number.isInteger(minutos) || minutos < 1 || minutos > doc.limite) {
        App.toast("Informe um tempo dentro do saldo disponível e das horas em aberto.", "warning");
        return;
      }
      void salvar(compensacao, { declaracao_id: declaracao.value, minutos }, "Compensação registrada.");
    });
    await carregar(parametros.get("declaracao"));
  }
};
