const RelatoriosPage = {
  tipos: {
    horas: { rotulo: "Horas", classe: "badge-hours" },
    dias: { rotulo: "Dias", classe: "badge-days" },
    lancamento: { rotulo: "Lançamento", classe: "badge-success" },
    compensacao: { rotulo: "Compensação", classe: "badge-warning" }
  },
  async init() {
    try { await App.requireRoles(["administrador", "secretaria"]); }
    catch (e) { App.toast(e.message, "danger"); return; }
    const [funcionarios, declaracoes, movimentos] = await Promise.all([
      App.getAll("funcionarios"),
      App.getAll("declaracoes"),
      BancoHoras.listarMovimentos()
    ]);
    const registrosDeclaracoes = declaracoes.map(d => ({
      ...d,
      origem: "declaracao",
      dataReferencia: d.data || d.dataInicial || d.dataFinal || ""
    }));
    const registrosBanco = movimentos.map(movimento => ({
      id: String(movimento.id),
      funcionarioId: String(movimento.funcionario_id),
      origem: "banco",
      tipo: movimento.declaracao_id == null ? "lancamento" : "compensacao",
      dataReferencia: movimento.data,
      dataInicial: movimento.data,
      dataFinal: movimento.data,
      horaInicial: movimento.hora_inicio,
      horaFinal: movimento.hora_fim,
      observacoes: movimento.descricao || "",
      movimento
    }));
    this.state = {
      funcionarios,
      funcionariosPorId: new Map(funcionarios.map(f => [f.id, f])),
      declaracoesPorId: new Map(registrosDeclaracoes.map(d => [d.id, d])),
      movimentos,
      registros: [...registrosDeclaracoes, ...registrosBanco],
      funcionarioId: "todos",
      pesquisaFuncionario: "",
      tipo: "todos",
      inicio: "",
      fim: "",
      ordenacao: "data_desc"
    };
    App.layout(
      "Relatórios",
      "Declarações e Banco de Horas",
      `
      <style>
        .filter-card {
          background:#ffffff;
          border:1px solid #e5e7eb;
          border-radius:12px;
          padding:20px;
          box-shadow:
            0 1px 3px rgba(0,0,0,.05);
          margin-bottom:24px;
        }
        .filter-grid {
          display:grid;
          grid-template-columns:minmax(0,2fr) minmax(0,1.7fr) minmax(0,1fr) minmax(0,1fr) minmax(0,1.5fr);
          gap:16px;
          align-items:flex-end;
        }
        @media (max-width: 1200px) {
          .filter-grid {
            grid-template-columns:
              repeat(3, minmax(0,1fr));
          }
        }
        @media (max-width: 992px) {
          .filter-grid {
            grid-template-columns:
              repeat(2, minmax(0,1fr));
          }
        }
        @media (max-width: 576px) {
          .filter-grid {
            grid-template-columns:
              1fr;
          }
        }
        .filter-group {
          display:flex;
          flex-direction:column;
          gap:6px;
          min-width:0;
        }
        .filter-label {
          font-size:13px;
          font-weight:600;
          color:#374151;
          margin:0;
        }
        .filter-control {
          width:100%;
          height:42px;
          padding:8px 12px;
          font-size:14px;
          color:#1f2937;
          background-color:#f9fafb;
          border:1px solid #d1d5db;
          border-radius:8px;
          outline:none;
          transition:all .2s ease;
          box-sizing:border-box;
        }
        .filter-control:focus {
          background-color:#ffffff;
          border-color:#2563eb;
          box-shadow:
            0 0 0 3px
            rgba(37,99,235,.1);
        }
        .rel-func-pesquisa { position:relative; min-width:0; }
        .rel-func-pesquisa input { padding-right:38px; }
        .rel-func-limpar {
          position:absolute; right:5px; top:5px; width:32px; height:32px;
          border:0; border-radius:5px; background:transparent;
          color:#475467; cursor:pointer; font-size:20px;
        }
        .rel-func-limpar:hover { background:#eaf0fa; }
        .rel-func-opcoes {
          position:absolute; top:calc(100% + 5px); left:0; right:0;
          max-height:280px; overflow-y:auto; z-index:50;
          background:#fff; border:1px solid #d1d5db; border-radius:8px;
          box-shadow:0 8px 24px #10182820;
        }
        .rel-func-opcoes[hidden], .rel-func-limpar[hidden] { display:none; }
        .rel-func-opcao { padding:10px 12px; cursor:pointer; overflow-wrap:anywhere; }
        .rel-func-opcao:hover, .rel-func-opcao.ativa { background:#eff6ff; color:#1d4ed8; }
        .rel-func-opcao small { display:block; color:#667085; margin-top:3px; }
        .rel-func-vazio { padding:12px; color:#667085; font-size:13px; }
        .rel-func-status { margin:10px 0 0; color:#667085; font-size:13px; }
        .rel-resumos {
          display:grid;
          grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);
          gap:16px;
          margin-bottom:24px;
        }
        .rel-indicadores {
          display:grid;
          grid-template-columns:repeat(auto-fit,minmax(min(100%,115px),1fr));
          gap:12px;
          margin:0;
        }
        .rel-indicadores > div {
          display:flex;
          flex-direction:column;
          padding:10px 12px;
          background:var(--surface-2);
          border-radius:8px;
        }
        .rel-indicadores dt { font-size:13px; color:var(--muted); }
        .rel-indicadores dd { margin:auto 0 0; padding-top:4px; font-size:22px; font-weight:750; }
        .rel-detalhamento table { min-width:865px; }
        .rel-detalhe { min-width:160px; white-space:pre-wrap; overflow-wrap:anywhere; }
        .rel-horario, .rel-situacao { display:block; color:var(--muted); margin-top:4px; }
        .rel-declaracao { color:var(--info); text-decoration:underline; }
        .rel-filtros-impressao { display:none; }
        @media (max-width: 1080px) {
          .rel-resumos { grid-template-columns:minmax(0,1fr); }
        }
        .ordenacao-info {
          margin-top:12px;
          font-size:13px;
          color:#6b7280;
        }
        .ordem-badge {
          display:inline-block;
          margin-left:5px;
          font-weight:600;
          color:#2563eb;
        }
        @page { size:A4 landscape; margin:10mm; }
        @media print {
          .rel-filtros-impressao { display:block; margin:0 0 12px; font-size:11px; }
          .rel-resumos { grid-template-columns:minmax(0,1.2fr) minmax(0,1fr); break-inside:avoid; }
          .rel-indicadores { grid-auto-flow:column; grid-template-columns:none; grid-auto-columns:minmax(0,1fr); }
          .rel-indicadores dd { font-size:17px; }
          .rel-detalhamento .table-wrap { overflow:visible; }
          .rel-detalhamento table { min-width:0; }
          .rel-detalhamento thead { display:table-header-group; }
          .rel-detalhamento tr { break-inside:avoid; }
          .rel-detalhamento th, .rel-detalhamento td {
            padding:7px 8px;
            font-size:11px;
            white-space:normal;
            overflow-wrap:anywhere;
          }
        }
      </style>
      <div
        class="page-header"
        style="margin-bottom:24px;"
      >
        <div>
          <h2
            style="
              margin:0;
              font-size:24px;
              color:#111827;
            "
          >
            Relatórios
          </h2>
          <p class="no-print"
            style="
              margin:4px 0 0;
              color:#6b7280;
              font-size:14px;
            "
          >
            Filtre os lançamentos e gere um resumo
            para impressão ou CSV.
          </p>
        </div>
        <div
          class="actions no-print"
          style="
            display:flex;
            gap:10px;
          "
        >
          <button
            class="btn btn-secondary"
            id="btnImprimir"
          >
            🖨 Imprimir relatório
          </button>
          <button data-write
            class="btn btn-primary"
            id="btnExportar"
          >
            ⬇ Exportar CSV
          </button>
        </div>
      </div>
      <!-- =========================================
           FILTROS
      ========================================== -->
      <div
        class="filter-card no-print"
      >
        <div class="filter-grid">
          <!-- FUNCIONÁRIO -->
          <div class="filter-group">
            <label
              class="filter-label"
              for="filtroFuncionario"
            >
              Funcionário
            </label>
            <div class="rel-func-pesquisa" id="pesquisaFuncionarioRelatorio">
              <input class="filter-control" id="filtroFuncionario" type="text"
                role="combobox" aria-autocomplete="list" aria-expanded="false"
                aria-controls="opcoesFuncionarioRelatorio" aria-describedby="statusPesquisaFuncionario"
                placeholder="Digite o nome ou matrícula..." autocomplete="off" maxlength="220">
              <button type="button" class="rel-func-limpar" id="limparFuncionarioRelatorio"
                aria-label="Mostrar todos os funcionários" hidden>×</button>
              <div class="rel-func-opcoes" id="opcoesFuncionarioRelatorio" role="listbox"
                aria-label="Funcionários encontrados" hidden></div>
            </div>
          </div>
          <!-- TIPO -->
          <div class="filter-group">
            <label
              class="filter-label"
              for="filtroTipo"
            >
              Tipo de registro
            </label>
            <select
              class="filter-control"
              id="filtroTipo"
            >
              <option value="todos">Todos os tipos</option>
              <optgroup label="Declarações">
                <option value="declaracao">Todas as declarações</option>
                <option value="horas">Declarações de horas</option>
                <option value="dias">Declarações de dias</option>
              </optgroup>
              <optgroup label="Banco de Horas">
                <option value="banco">Todos os movimentos do banco</option>
                <option value="lancamento">Horas lançadas no banco</option>
                <option value="compensacao">Compensações</option>
              </optgroup>
            </select>
          </div>
          <!-- DATA INICIAL -->
          <div class="filter-group">
            <label
              class="filter-label"
              for="filtroInicio"
            >
              Data inicial
            </label>
            <input
              type="date"
              class="filter-control"
              id="filtroInicio"
            >
          </div>
          <!-- DATA FINAL -->
          <div class="filter-group">
            <label
              class="filter-label"
              for="filtroFim"
            >
              Data final
            </label>
            <input
              type="date"
              class="filter-control"
              id="filtroFim"
            >
          </div>
          <!-- ORDENAÇÃO -->
          <div class="filter-group">
            <label
              class="filter-label"
              for="filtroOrdenacao"
            >
              Ordenar por
            </label>
            <select
              class="filter-control"
              id="filtroOrdenacao"
            >
              <option
                value="data_desc"
              >
                Data / Período
                — mais recente
              </option>
              <option
                value="nome_asc"
              >
                Funcionário
                — A–Z
              </option>
            </select>
          </div>
        </div>
        <p class="rel-func-status" id="statusPesquisaFuncionario" role="status"
          aria-live="polite" aria-atomic="true">
          Todos os funcionários. Digite um nome ou matrícula para pesquisar.
        </p>
        <div
          class="ordenacao-info"
        >
          Ordenação atual:
          <span
            class="ordem-badge"
            id="ordemAtual"
          >
            Data / Período — mais recente
          </span>
        </div>
      </div>
      <!-- RESULTADO -->
      <div
        id="relatorioResultados"
      ></div>
      `
    );
    this.bindEvents();
    this.render();
  },
  /* ===================================================
     EVENTOS
  =================================================== */
  normalizarPesquisaFuncionario(texto) {
    return String(texto || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .toLowerCase().replace(/\s+/g, " ").trim();
  },
  funcionariosEncontrados(texto) {
    const pesquisa = this.normalizarPesquisaFuncionario(texto);
    return this.state.funcionarios.filter(f =>
      this.normalizarPesquisaFuncionario(`${f.nome || ""} ${f.matricula || ""}`).includes(pesquisa)
    ).sort((a, b) => String(a.nome || "").localeCompare(String(b.nome || ""), "pt-BR", { sensitivity:"base" }));
  },
  configurarPesquisaFuncionario() {
    const campo = document.getElementById("filtroFuncionario");
    const lista = document.getElementById("opcoesFuncionarioRelatorio");
    const limpar = document.getElementById("limparFuncionarioRelatorio");
    const status = document.getElementById("statusPesquisaFuncionario");
    const grupo = document.getElementById("pesquisaFuncionarioRelatorio");
    let opcoes = [];
    let indice = -1;
    const fechar = () => {
      lista.hidden = true;
      campo.setAttribute("aria-expanded", "false");
      campo.removeAttribute("aria-activedescendant");
      indice = -1;
    };
    const mostrar = () => {
      const pesquisa = this.normalizarPesquisaFuncionario(this.state.pesquisaFuncionario);
      opcoes = this.funcionariosEncontrados(pesquisa);
      if (!pesquisa) opcoes.unshift({ id:"todos", nome:"Todos os funcionários" });
      indice = -1;
      campo.removeAttribute("aria-activedescendant");
      lista.innerHTML = opcoes.length ? opcoes.map((f, i) => {
        const detalhes = [f.matricula ? `Matrícula: ${f.matricula}` : "", f.cargo || ""].filter(Boolean).join(" · ");
        return `<div class="rel-func-opcao" id="rel-func-opcao-${i}" role="option"
          aria-selected="${String(f.id) === this.state.funcionarioId}" data-indice="${i}">
          ${App.escapeHTML(f.nome || "")}${detalhes ? `<small>${App.escapeHTML(detalhes)}</small>` : ""}</div>`;
      }).join("") : '<div class="rel-func-vazio">Nenhum funcionário encontrado.</div>';
      lista.hidden = false;
      campo.setAttribute("aria-expanded", "true");
      if (pesquisa) status.textContent = opcoes.length
        ? `${opcoes.length} funcionário(s) encontrado(s). Selecione uma pessoa para filtrar somente por ela.`
        : "Nenhum funcionário encontrado. Tente outro nome ou matrícula.";
    };
    const selecionar = opcao => {
      this.state.funcionarioId = String(opcao.id);
      this.state.pesquisaFuncionario = "";
      campo.value = opcao.id === "todos" ? "" : `${opcao.nome || ""}${opcao.matricula ? ` — ${opcao.matricula}` : ""}`;
      limpar.hidden = !campo.value;
      status.textContent = opcao.id === "todos"
        ? "Todos os funcionários. Digite um nome ou matrícula para pesquisar."
        : `Relatório de ${campo.value}.`;
      fechar();
      this.render();
    };
    campo.addEventListener("focus", mostrar);
    campo.addEventListener("input", () => {
      this.state.funcionarioId = "todos";
      this.state.pesquisaFuncionario = campo.value;
      limpar.hidden = !campo.value;
      if (!this.normalizarPesquisaFuncionario(campo.value)) {
        status.textContent = "Todos os funcionários. Digite um nome ou matrícula para pesquisar.";
      }
      mostrar();
      this.render();
    });
    campo.addEventListener("keydown", e => {
      if (e.isComposing) return;
      if (e.key === "Escape" || e.key === "Tab") { fechar(); return; }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (lista.hidden) mostrar();
        if (!opcoes.length) return;
        indice = e.key === "ArrowDown" ? (indice + 1) % opcoes.length
          : (indice <= 0 ? opcoes.length : indice) - 1;
        Array.from(lista.querySelectorAll('[role="option"]')).forEach((el, i) => {
          el.classList.toggle("ativa", i === indice);
          el.setAttribute("aria-selected", String(i === indice));
          if (i === indice) {
            campo.setAttribute("aria-activedescendant", el.id);
            el.scrollIntoView?.({ block:"nearest" });
          }
        });
      } else if (e.key === "Enter" && !lista.hidden) {
        e.preventDefault();
        if (indice >= 0) selecionar(opcoes[indice]);
        else if (opcoes.length === 1) selecionar(opcoes[0]);
      }
    });
    lista.addEventListener("pointerdown", e => e.preventDefault());
    lista.addEventListener("click", e => {
      const alvo = e.target.closest("[data-indice]");
      if (alvo && lista.contains(alvo)) selecionar(opcoes[Number(alvo.dataset.indice)]);
    });
    limpar.addEventListener("click", () => {
      selecionar({ id:"todos" });
      campo.focus();
    });
    grupo.addEventListener("focusout", e => { if (!grupo.contains(e.relatedTarget)) fechar(); });
    // Remove a escuta anterior se a página for inicializada novamente.
    this.pesquisaFuncionarioEventos?.abort();
    this.pesquisaFuncionarioEventos = new AbortController();
    document.addEventListener("pointerdown", e => { if (!grupo.contains(e.target)) fechar(); },
      { signal:this.pesquisaFuncionarioEventos.signal });
  },
  bindEvents() {
    this.configurarPesquisaFuncionario();
    document
      .getElementById(
        "filtroTipo"
      )
      ?.addEventListener(
        "change",
        e => {
          this.state.tipo =
            e.target.value;
          this.render();
        }
      );
    document
      .getElementById(
        "filtroInicio"
      )
      ?.addEventListener(
        "change",
        e => {
          this.state.inicio =
            e.target.value;
          this.render();
        }
      );
    document
      .getElementById(
        "filtroFim"
      )
      ?.addEventListener(
        "change",
        e => {
          this.state.fim =
            e.target.value;
          this.render();
        }
      );
    /* ============================================
       NOVO FILTRO DE ORDENAÇÃO
    ============================================= */
    document
      .getElementById(
        "filtroOrdenacao"
      )
      ?.addEventListener(
        "change",
        e => {
          this.state.ordenacao =
            e.target.value;
          this.atualizarTextoOrdenacao();
          this.render();
        }
      );
    document
      .getElementById(
        "btnImprimir"
      )
      ?.addEventListener(
        "click",
        () =>
          window.print()
      );
    document
      .getElementById(
        "btnExportar"
      )
      ?.addEventListener(
        "click",
        () =>
          this.exportCSV()
      );
  },
  /* ===================================================
     TEXTO DA ORDENAÇÃO
  =================================================== */
  atualizarTextoOrdenacao() {
    const elemento =
      document.getElementById(
        "ordemAtual"
      );
    if (!elemento) {
      return;
    }
    if (
      this.state.ordenacao ===
      "nome_asc"
    ) {
      elemento.textContent =
        "Funcionário — A–Z";
    } else {
      elemento.textContent =
        "Data / Período — mais recente";
    }
  },
  /* ===================================================
     FILTRO DOS DADOS
  =================================================== */
  getFiltered() {
    const { registros, funcionarioId, tipo, inicio, fim } = this.state;
    const pesquisa = this.normalizarPesquisaFuncionario(this.state.pesquisaFuncionario);
    const idsPesquisa = pesquisa && funcionarioId === "todos"
      ? new Set(this.funcionariosEncontrados(pesquisa).map(f => String(f.id))) : null;
    return registros.filter(registro => {
      if (idsPesquisa && !idsPesquisa.has(registro.funcionarioId)) return false;
      if (funcionarioId !== "todos" && registro.funcionarioId !== funcionarioId) return false;
      if (tipo !== "todos" && tipo !== registro.origem && tipo !== registro.tipo) return false;
      const data = registro.dataReferencia;
      return !data || ((!inicio || data >= inicio) && (!fim || data <= fim));
    });
  },

  getOrderedFiltered() {
    const { funcionariosPorId, ordenacao } = this.state;
    return this.getFiltered().sort((a, b) => {
      const data = String(b.dataReferencia || "").localeCompare(String(a.dataReferencia || ""));
      const nomeA = (funcionariosPorId.get(a.funcionarioId)?.nome || "").trim();
      const nomeB = (funcionariosPorId.get(b.funcionarioId)?.nome || "").trim();
      const nome = nomeA.localeCompare(nomeB, "pt-BR", { sensitivity: "base" });
      return ordenacao === "nome_asc" ? nome || data : data || nome;
    });
  },

  origem(registro) {
    return registro.origem === "banco" ? "Banco de Horas" : "Declaração";
  },

  horasComSinal(minutos) {
    const sinal = minutos < 0 ? "−" : minutos > 0 ? "+" : "";
    return sinal + BancoHoras.formatar(Math.abs(minutos));
  },

  minutosBanco(registro) {
    return Number(registro.movimento.minutos) * (registro.tipo === "compensacao" ? -1 : 1);
  },

  declaracaoVinculada(registro) {
    const id = registro.movimento?.declaracao_id;
    if (id == null) return null;
    const declaracao = this.state.declaracoesPorId.get(String(id));
    const data = App.formatDate(declaracao?.dataReferencia);
    return {
      id,
      titulo: data === "—" ? "Declaração vinculada" : `Declaração de ${data}`,
      observacoes: declaracao?.observacoes || ""
    };
  },

  compensacoesAteData() {
    const { movimentos, fim } = this.state;
    const registros = fim ? movimentos.filter(movimento => movimento.data <= fim) : movimentos;
    return BancoHoras.resumir(registros).porDeclaracao;
  },

  situacaoCompensacao(registro, compensacoes) {
    if (registro.tipo !== "horas") return "";
    const minutos = compensacoes.get(registro.id) || 0;
    if (!minutos) return "";
    const total = BancoHoras.totalDeclaracao({ quantidade_horas: registro.quantidadeHoras });
    const compensadas = BancoHoras.formatar(minutos);
    const abertas = total - minutos;
    return abertas <= 0
      ? `Quitada · ${compensadas} compensadas`
      : `${compensadas} compensadas · ${BancoHoras.formatar(abertas)} em aberto`;
  },

  painelResumo(titulo, indicadores) {
    return `<section class="card panel">
      <div class="panel-header"><h3>${titulo}</h3></div>
      <dl class="rel-indicadores">
        ${indicadores.map(([rotulo, valor]) => `<div><dt>${rotulo}</dt><dd>${valor}</dd></div>`).join("")}
      </dl>
    </section>`;
  },

  filtrosImpressao() {
    const { funcionarioId, funcionariosPorId, pesquisaFuncionario, inicio, fim } = this.state;
    const funcionario = funcionariosPorId.get(funcionarioId);
    const nome = funcionario
      ? [funcionario.nome, funcionario.matricula].filter(Boolean).join(" — ")
      : pesquisaFuncionario.trim() || "Todos os funcionários";
    const tipo = document.getElementById("filtroTipo").selectedOptions[0]?.textContent.trim() || "Todos os tipos";
    const periodo = [
      inicio ? `De ${App.formatDate(inicio)}` : "",
      fim ? `até ${App.formatDate(fim)}` : ""
    ].filter(Boolean).join(" ") || "Todo o período";
    return [nome, tipo, periodo].join(" · ");
  },

  linhaTabela(registro, compensacoes) {
    const f = this.state.funcionariosPorId.get(registro.funcionarioId);
    const tipo = this.tipos[registro.tipo] || {};
    const esc = App.escapeHTML;
    const qtd = registro.movimento ? this.horasComSinal(this.minutosBanco(registro))
      : registro.tipo === "horas" ? `${Number(registro.quantidadeHoras) || 0} h`
        : `${Number(registro.quantidadeDias) || 0} dia(s)`;
    const periodo = registro.tipo === "dias" && registro.dataInicial && registro.dataFinal
      && registro.dataInicial !== registro.dataFinal
      ? `${App.formatDate(registro.dataInicial)} até ${App.formatDate(registro.dataFinal)}`
      : App.formatDate(registro.dataReferencia);
    const inicio = String(registro.horaInicial || "").slice(0, 5);
    const fim = String(registro.horaFinal || "").slice(0, 5);
    const horario = inicio && fim ? `${inicio} às ${fim}` : inicio || fim;
    const vinculada = this.declaracaoVinculada(registro);
    const detalhes = vinculada
      ? `<a class="rel-declaracao" href="nova-declaracao.html?id=${encodeURIComponent(vinculada.id)}">${esc(vinculada.titulo)}</a>` +
        (vinculada.observacoes ? `<span class="rel-situacao">${esc(vinculada.observacoes)}</span>` : "")
      : esc(registro.observacoes || "—");
    const situacao = this.situacaoCompensacao(registro, compensacoes);

    return `<tr>
      <td><strong>${esc(f?.nome || "Não encontrado")}</strong></td>
      <td>${esc(f?.cargo || "—")} / ${esc(f?.setor || "—")}</td>
      <td>${this.origem(registro)}</td>
      <td><span class="badge ${tipo.classe || ""}">${tipo.rotulo || "—"}</span></td>
      <td>${periodo}${horario ? `<span class="rel-horario">${esc(horario)}</span>` : ""}</td>
      <td><strong>${qtd}</strong></td>
      <td class="rel-detalhe">${detalhes}${situacao ? `<span class="rel-situacao">${esc(situacao)}</span>` : ""}</td>
    </tr>`;
  },

  render() {
    const registros = this.getOrderedFiltered();
    const declaracoes = registros.filter(registro => registro.origem === "declaracao");
    const movimentos = registros.filter(registro => registro.origem === "banco").map(registro => registro.movimento);
    const horas = declaracoes.reduce((total, d) => total + (d.tipo === "horas" ? Number(d.quantidadeHoras) || 0 : 0), 0);
    const dias = declaracoes.reduce((total, d) => total + (d.tipo === "dias" ? Number(d.quantidadeDias) || 0 : 0), 0);
    const funcionarios = new Set(declaracoes.map(d => d.funcionarioId)).size;
    const banco = BancoHoras.resumir(movimentos);
    const compensacoes = this.compensacoesAteData();
    const container = document.getElementById("relatorioResultados");
    if (!container) return;

    container.innerHTML = `
      <p class="rel-filtros-impressao">${App.escapeHTML(this.filtrosImpressao())}</p>
      <div class="rel-resumos">
        ${this.painelResumo("Declarações", [
          ["Total de declarações", declaracoes.length],
          ["Horas declaradas", `${horas.toLocaleString("pt-BR", { maximumFractionDigits: 8 })} h`],
          ["Dias declarados", `${dias} dia(s)`],
          ["Funcionários com declarações", funcionarios]
        ])}
        ${this.painelResumo("Banco de Horas", [
          ["Horas lançadas", BancoHoras.formatar(banco.lancadas)],
          ["Horas compensadas", BancoHoras.formatar(banco.abatidas)],
          ["Saldo dos movimentos exibidos", this.horasComSinal(banco.saldo)]
        ])}
      </div>
      <div class="card panel rel-detalhamento">
        <div class="panel-header">
          <h3>Detalhamento</h3>
          <span class="badge badge-hours">${registros.length} registro(s)</span>
        </div>
        ${registros.length ? `
          <div class="table-wrap">
            <table>
              <thead><tr>
                <th scope="col">Funcionário</th><th scope="col">Cargo / Setor</th>
                <th scope="col">Origem</th><th scope="col">Tipo</th><th scope="col">Data / Período</th>
                <th scope="col">Quantidade</th><th scope="col">Detalhes</th>
              </tr></thead>
              <tbody>${registros.map(registro => this.linhaTabela(registro, compensacoes)).join("")}</tbody>
            </table>
          </div>` : `<div class="empty">
            <strong>Nenhum registro</strong>
            <p>Não há dados para os filtros selecionados.</p>
          </div>`}
      </div>`;
  },

  exportCSV() {
    const registros = this.getOrderedFiltered();
    if (!registros.length) {
      App.toast("Nenhum dado para exportar.", "warning");
      return;
    }
    const headers = [
      "Funcionario", "Cargo", "Setor", "Tipo", "Data_Inicial", "Data_Final", "Quantidade", "Observacoes",
      "Origem", "Hora_Inicial", "Hora_Final", "Minutos_Banco", "ID_Registro", "Declaracao_Vinculada", "Situacao_Compensacao"
    ];
    const compensacoes = this.compensacoesAteData();
    const rows = registros.map(registro => {
      const f = this.state.funcionariosPorId.get(registro.funcionarioId);
      const vinculada = this.declaracaoVinculada(registro);
      const quantidade = registro.movimento ? BancoHoras.formatar(Number(registro.movimento.minutos))
        : registro.tipo === "horas" ? `${Number(registro.quantidadeHoras) || 0}h`
          : `${Number(registro.quantidadeDias) || 0}d`;
      const observacoes = vinculada
        ? [vinculada.titulo, vinculada.observacoes].filter(Boolean).join(" · ")
        : registro.observacoes || "";
      const campos = [
        f?.nome || "", f?.cargo || "", f?.setor || "", registro.tipo || "",
        registro.dataInicial || registro.dataReferencia, registro.dataFinal || "", quantidade, observacoes,
        this.origem(registro), String(registro.horaInicial || "").slice(0, 5), String(registro.horaFinal || "").slice(0, 5),
        registro.movimento ? this.minutosBanco(registro) : "", registro.id, vinculada?.id ?? "",
        this.situacaoCompensacao(registro, compensacoes)
      ];
      return campos.map(valor => typeof valor === "number" ? String(valor) : App.csvCell(valor)).join(",");
    });
    const csvContent = "\uFEFF" + [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `relatorio_declaracoes_banco_horas_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }
};
