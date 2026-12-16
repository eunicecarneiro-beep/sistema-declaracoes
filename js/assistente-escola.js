/* Consultas de leitura e encaminhamento de pedidos ao editor de documentos. */
const AssistenteEscola = (() => {
  'use strict';

  const normalizar = texto => String(texto ?? '').normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const palavras = texto => normalizar(texto).match(/[a-z0-9]+/g) || [];
  const PARTICULAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e']);
  const IDENTIFICADORES = /\b(?:matr[ií]cula|registro)\s*(?:n[º°o.]?\s*)?[:#-]?\s*(\d{3,25}(?:[./-]\d{1,8})*)\b/i;
  const PESSOA = /\b(?:alun[oa]|estudante)(?:\s*:\s*|\s+)([\p{L}][\p{L}'’ -]{1,119}?)(?=\s+(?:n[oa]|d[oa])\s+(?:\d|turma\b)|\s+(?:que|estuda|cursa|frequenta|compareceu|ano letivo|matr[ií]cula|da escola)\b|[,.;?!\n]|$)/iu;
  const FICHA = /\b(?:ficha(?:\s+(?:completa|cadastral|funcional|de cadastro))*|(?:todos os )?dados(?:(?:\s+e)?\s+(?:cadastrais|funcionais|pessoais|completos|possiveis))*|cadastro completo)\b/;
  const CAMPOS = [
    ['nome', 'Nome completo', /\bnome(?: completo| cadastrado| oficial)?\b/],
    ['cpf', 'CPF', /\b(?:cpf|cadastro de pessoa fisica)\b/, 'cpf'],
    ['matricula', 'Matrícula funcional', /\bmatricula(?: funcional)?\b/],
    ['dataNascimento', 'Data de nascimento', /\b(?:(?:data|dia|ano) (?:de|do) nascimento|nascimento|nasceu)\b/, 'data_nascimento'],
    ['naturalidade', 'Naturalidade', /\b(?:naturalidade|(?:cidade|municipio) (?:de|do) nascimento|(?:onde|em que cidade) nasceu|nasceu onde|natural de onde)\b/, 'naturalidade'],
    ['telefone', 'Telefone', /\b(?:telefones?|celular(?:es)?|whatsapp|zap|numero de contato|contato telefonico)\b/, 'telefone'],
    ['email', 'E-mail', /\b(?:e[- ]?mails?|correio eletronico)\b/, 'email'],
    ['endereco', 'Endereço', /\b(?:endereco|residencia|onde mora|mora onde)\b/, 'endereco'],
    ['formacao', 'Formação', /\b(?:formacao(?: academica)?|formad[oa](?: em)?|graduacao|licenciatura|escolaridade)\b/],
    ['especializacao', 'Especialização', /\b(?:especializacao|pos(?:[- ]graduacao)?|mestrado|doutorado)\b/],
    ['categoriaCargo', 'Categoria do cargo', /\b(?:categoria(?: (?:do|de) cargo| funcional)?|grupo funcional)\b/, 'categoria_cargo'],
    ['cargo', 'Cargo ou função', /\b(?:cargo|funcao|leciona|trabalha como)\b/],
    ['setor', 'Setor', /\b(?:setor|lotacao)\b/],
    ['dataAdmissao', 'Data de admissão', /\b(?:(?:data|dia|ano) (?:de|da) (?:admissao|contratacao)|admissao|foi (?:admitid[oa]|contratad[oa])|admitid[oa])\b/, 'data_admissao'],
    ['vinculo', 'Vínculo', /\b(?:vinculo(?: empregaticio| funcional)?|efetiv[oa]|contratad[oa])\b/],
    ['turno', 'Turno', /\b(?:turno|de manha|de tarde)\b/],
    ['cargaHoraria', 'Carga horária', /\b(?:carga horaria|jornada|quantas horas trabalha|horario de trabalho)\b/],
    ['dataEntradaEscola', 'Data de entrada na escola', /\b(?:entrou na escola|data de entrada(?: na escola)?|desde quando trabalha(?: na escola)?)\b/],
    ['motivoInatividade', 'Motivo da inatividade', /\bmotivo (?:da|de) (?:inatividade|inativacao)\b/, 'motivo_inatividade'],
    ['dataInatividade', 'Data de inativação', /\b(?:data (?:de|da) (?:inatividade|inativacao)|(?:ficou|foi) inativ(?:ad)?[oa])\b/, 'data_inatividade'],
    ['status', 'Situação no cadastro', /\b(?:status|situacao(?: funcional| no cadastro)|ativ[oa]|inativ[oa])\b/],
    ['observacoes', 'Observações', /\b(?:observac(?:ao|oes)|anotac(?:ao|oes))\b/, 'observacoes'],
    ['dataCadastro', 'Data de cadastro no sistema', /\b(?:data (?:de|do) cadastro(?: no sistema)?|foi cadastrad[oa])\b/, 'created_at']
  ];
  const IGNORAR = new Set(('a o as os um uma qual quais quem quando que me pode poderia consegue saber sabe consulte consultar mostre mostra ver veja diz diga conte fala fale informa informe mande manda envie envia passa passe gostaria queria quero preciso sobre por favor pfv chat oi ola bom dia boa tarde noite escola professor professora prof servidor servidora funcionario funcionaria dele dela deles delas ele ela tem possui esta foi ficou isso mesmo academica como registro numero em no na nos nas para atual').split(' '));
  const TIPOS_DOCUMENTO = '(?:declaracao|declarasao|declaracoa|memorando|memoradno|memo|oficio|requerimento|comunicado|aviso|convocacao|relatorio|ata|termo|autorizacao|recibo|comprovante)';
  const PEDIR_DOCUMENTO = new RegExp(
    '^(?:(?:por favor|chat|oi|ola)[!,.: ]+)*(?:(?:(?:voce |vc )?(?:pode|poderia|consegue)(?: me)?|(?:eu )?(?:quero|preciso|gostaria)(?: de| que (?:voce|vc))?|(?:me )?(?:faca|faz|fazer|crie|criar|elabore|gere|gerar|prepare|escreva|redija|monte|manda|mande))\\s+)*(?:(?:um|uma|o|a)\\s+)?' +
    TIPOS_DOCUMENTO + '(?=\\s|[:.,!]|$)'
  );

  function nomeConsulta(pedido, padrao) {
    const alvo = padrao?.exec(pedido)?.[1];
    if (alvo) return alvo.trim();
    return '';
  }

  function localizar(pessoas, nome, matricula = '') {
    const termos = palavras(nome).filter(p => !PARTICULAS.has(p));
    const candidatos = matricula ? pessoas.filter(pessoa => String(pessoa.matricula || '').trim() === matricula) : pessoas;
    if (!termos.length) return matricula ? candidatos : [];
    const exatos = candidatos.filter(pessoa => palavras(pessoa.nome).filter(p => !PARTICULAS.has(p)).join(' ') === termos.join(' '));
    if (exatos.length) return exatos;
    return candidatos.filter(pessoa => {
      const partes = palavras(pessoa.nome);
      return termos.every(t => partes.includes(t));
    });
  }

  function interpretarFicha(pedido) {
    let resto = pedido.replace(IDENTIFICADORES, ' ').replace(/\bpos[- ]graduacao\b/g, 'especializacao');
    const campos = [];
    // Expressões específicas, como categoria do cargo, têm precedência sobre palavras isoladas.
    const expressoes = CAMPOS.flatMap(campo => {
      const correspondencia = campo[2].exec(resto);
      return correspondencia ? [{ campo, tamanho: correspondencia[0].length }] : [];
    }).sort((a, b) => b.tamanho - a.tamanho);
    for (const { campo: [id, , padrao] } of expressoes) {
      if (!padrao.test(resto)) continue;
      campos.push(id);
      resto = resto.replace(new RegExp(padrao, 'g'), ' ');
    }
    const fichaCompleta = campos.length === 0 && FICHA.test(resto);
    resto = resto.replace(FICHA, ' ');
    const nome = palavras(resto).filter(p => !PARTICULAS.has(p) && !IGNORAR.has(p)).join(' ');
    return { campos: fichaCompleta ? CAMPOS.map(([id]) => id) : campos, nome };
  }

  function classificar(pedido, { modelo = 'auto', documento = false, anterior = null } = {}) {
    const n = normalizar(pedido).trim();
    const pedidoDeTexto = PEDIR_DOCUMENTO.test(n) || /^(?:declaro|declaramos|atestamos|certificamos)\b/.test(n);
    if (pedidoDeTexto) return { tipo: 'documento', acao: 'gerar' };
    if (documento) {
      const revisao = n.replace(/^(?:chat|por favor)[, ]+/, '');
      if (/\bmais formal\b|^formaliz/.test(revisao) && !/\b(?:mude|corrija|altere|inclua|adicione)\b/.test(revisao)) return { tipo: 'documento', acao: 'formalizar' };
      if (/^(?:resum[ae]|encurte)\b|\bmais (?:curto|sucinto)\b/.test(revisao)) return { tipo: 'documento', acao: 'resumir' };
      if (/^(?:melhor[ae]|revise|aperfeicoe)(?:\s+(?:(?:o|a|esse|este|essa|esta)\s+)?(?:texto|redacao|rascunho|documento))?[.!?]?$/.test(revisao)) return { tipo: 'documento', acao: 'melhorar' };
      if (/^(?:mude|altere|corrija|corrige|troque|inclua|adicione|acrescente|complemente|complete|retire)\b/.test(revisao)) return { tipo: 'documento', acao: 'complementar' };
    }
    if (/\bagenda\b|\bproxim[oa]s? (?:eventos?|compromissos?|reunioes?)\b|\b(?:tem|ha|havera|teremos) (?:algum compromisso|reuniao|evento) (?:hoje|amanha)\b/.test(n)) {
      const data = n.match(/\b\d{1,2}\/\d{1,2}\/\d{4}\b/)?.[0] || '';
      const periodo = /\bamanha\b/.test(n) ? 'amanha' : /\bhoje\b/.test(n) ? 'hoje' : /\b(?:esta|desta|nessa|nesta) semana\b/.test(n) ? 'semana' : 'proximos';
      return { tipo: 'agenda', periodo, data };
    }
    const matricula = pedido.match(IDENTIFICADORES)?.[1] || (/^\d{3,25}$/.test(n) ? n : '');
    const consultaDeAluno = /\b(?:alun[oa]|estudante)\b/.test(n);
    if (/\b(?:turma|serie)\b/.test(n) || (consultaDeAluno && /\b(?:ano|matricula)\b/.test(n))) {
      const nome = nomeConsulta(pedido, PESSOA) ||
        nomeConsulta(pedido, /\b(?:turma|s[eé]rie)\s+d[eoa]\s+([\p{L}][\p{L}'’ -]{1,119}?)\s*[?.!]?$/iu);
      if (nome || matricula || consultaDeAluno) {
        return { tipo: 'aluno', nome, matricula, mostrarMatricula: /\bmatricula\b/.test(n) && !matricula };
      }
    }
    const { campos, nome: alvo } = consultaDeAluno ? { campos: [], nome: '' } : interpretarFicha(n);
    const continuar = !consultaDeAluno && anterior && (/^e\b/.test(n) || anterior.pendente && !/^(?:qual|quem|que|onde|como|quando|quanto)\b/.test(n));
    if (campos.length || continuar) {
      const nome = matricula && n === matricula ? '' : alvo;
      if (campos.length || matricula || nome) {
        return {
          tipo: 'servidor',
          campos: campos.length ? campos : anterior.campos,
          nome,
          matricula,
          servidor: nome || matricula ? null : anterior?.servidor
        };
      }
    }
    if (modelo !== 'auto' || /\b(?:solicita[cç][aã]o|solicito|solicitamos|solicitar|encaminhar)\b/.test(n) ||
        /\b(?:recebeu|recebemos|compareceu|esteve aqui|esta matriculad[oa])\b/.test(n)) {
      return { tipo: 'documento', acao: 'gerar' };
    }
    return { tipo: 'ajuda' };
  }

  function identificarServidor(consulta, servidores) {
    const { nome, matricula, campos, servidor } = consulta;
    const encontrados = servidor
      ? servidores.filter(p => p.id === servidor)
      : localizar(servidores, nome, matricula);
    const resposta = { campos, fonte: 'Cadastro de servidores', link: 'funcionarios.html', pendente: true };
    if (!nome && !matricula && !servidor) {
      resposta.texto = 'De qual servidor? Você pode informar o nome completo ou a matrícula funcional.';
      return { resposta };
    }
    if (encontrados.length > 1) {
      const lista = encontrados.slice(0, 5).map(p => p.nome + (p.cargo ? ' · ' + p.cargo : '')).join('\n');
      resposta.texto = 'Encontrei mais de um servidor. Informe o nome completo ou a matrícula para confirmar.\n\n' + lista;
      return { resposta };
    }
    const pessoa = encontrados[0];
    if (!pessoa) {
      resposta.texto = 'Não encontrei um servidor correspondente. Confira a grafia ou informe a matrícula funcional.';
      return { resposta };
    }
    return { resposta, pessoa };
  }

  function montarFicha(resposta, pessoa, campos, detalhes = {}) {
    const linhas = campos.map(([id, rotulo, , coluna]) => {
      const valor = String((coluna ? detalhes[coluna] : pessoa[id]) ?? '').trim();
      return rotulo + ' — ' + (valor ? formatarDadoServidor(id, valor) : 'Sem informação no cadastro');
    });
    return {
      ...resposta, pendente: false, servidor: pessoa.id,
      link: 'funcionario.html?id=' + encodeURIComponent(pessoa.id),
      texto: [pessoa.nome, ...linhas].join('\n')
    };
  }

  function camposDaFicha(consulta) {
    return CAMPOS.filter(([id]) => consulta.campos.includes(id) && id !== 'nome');
  }

  function responderServidor(consulta, servidores) {
    const { resposta, pessoa } = identificarServidor(consulta, servidores);
    return pessoa ? montarFicha(resposta, pessoa, camposDaFicha(consulta)) : resposta;
  }

  async function consultarFicha(consulta, servidores, carregarCampos) {
    const { resposta, pessoa } = identificarServidor(consulta, servidores);
    if (!pessoa) return resposta;
    const campos = camposDaFicha(consulta);
    const colunas = campos.flatMap(([, , , coluna]) => coluna ? [coluna] : []);
    const detalhes = colunas.length ? await carregarCampos(pessoa.id, colunas) : {};
    if (!detalhes) return { ...resposta, texto: 'O cadastro desse servidor está indisponível. Atualize a página para conferir o registro.' };
    return montarFicha(resposta, pessoa, campos, detalhes);
  }

  function turmaDoAluno(aluno) {
    const turma = String(aluno.turma_atual || '').trim();
    const serie = aluno.serie_atual ? aluno.serie_atual + 'º ano' : '';
    return /^[a-z]$/i.test(turma) && serie ? serie + ' ' + turma.toUpperCase() : turma || serie;
  }

  function responderAluno(consulta, registros) {
    const fonte = 'Histórico de alunos';
    if (!consulta.nome && !consulta.matricula) return { fonte, texto: 'Informe o nome completo do estudante ou a matrícula escolar.' };
    const alunos = localizar(registros, consulta.nome, consulta.matricula);
    if (registros.length >= 20 || alunos.length > 1) return { fonte, texto: 'Há mais de um registro possível. Informe o nome completo ou a matrícula escolar para confirmar.' };
    const aluno = alunos[0];
    if (!aluno) return { fonte, texto: 'Não encontrei o estudante no Histórico de Alunos deste sistema.' };
    const linhas = [aluno.nome, 'Turma cadastrada — ' + (turmaDoAluno(aluno) || 'Sem informação no cadastro')];
    if (aluno.ano_atual) linhas.push('Ano letivo — ' + aluno.ano_atual);
    if (consulta.mostrarMatricula) linhas.push('Matrícula escolar — ' + (aluno.matricula || 'Sem informação no cadastro'));
    return { fonte, texto: linhas.join('\n') };
  }

  function dadosParaDocumento(pedido, modelo) {
    if (!['matricula', 'matricula-frequencia', 'frequencia', 'turno'].includes(modelo)) return null;
    const nome = nomeConsulta(pedido, PESSOA) ||
      nomeConsulta(pedido, /\b(?:matr[ií]cula(?:\s+e\s+frequ[eê]ncia)?|frequ[eê]ncia|turno)(?: escolar)?\s+(?:d[aeo]|para)\s+(?:(?:o|a)\s+)?([\p{L}][\p{L}'’ -]{1,119}?)(?=\s+(?:que|est[aá]|cursa|em\s+\d|ano letivo|matr[ií]cula)\b|[,.;?!\n]|$)/iu);
    const matricula = pedido.match(IDENTIFICADORES)?.[1] || '';
    if (!nome && !matricula) return null;
    const turmaInformada = /\b(?:turma\s*[: ]\s*|d[oa]\s+|n[oa]\s+)\d{1,2}\s*[º°ªo]?\s*(?:(?:ano|s[eé]rie)\b|[a-f]\b)/iu.test(pedido);
    const ano = normalizar(pedido).match(/\bano letivo\s*(?::|de)?\s*(\d{4})\b/)?.[1] || '';
    return turmaInformada ? null : { nome, matricula, ano };
  }

  const dataBR = iso => /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split('-').reverse().join('/') : iso;
  function formatarDadoServidor(id, valor) {
    if (id === 'cpf') {
      const digitos = valor.replace(/\D/g, '');
      return digitos.length === 11 ? digitos.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4') : valor;
    }
    if (id === 'dataCadastro' && Number.isFinite(Date.parse(valor))) {
      return new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo' }).format(new Date(valor));
    }
    return id.startsWith('data') ? dataBR(valor) : valor;
  }
  const somarDias = (iso, dias) => new Date(Date.parse(iso + 'T12:00:00Z') + dias * 86400000).toISOString().slice(0, 10);
  function intervaloAgenda({ periodo, data }, agora = new Date()) {
    if (data) {
      const [dia, mes, ano] = data.split('/');
      const iso = [ano, mes.padStart(2, '0'), dia.padStart(2, '0')].join('-');
      if (!AssistenteDocumentalAmplo.dataValida(iso)) throw new Error('Informe uma data válida no formato dia/mês/ano.');
      return { inicio: iso, fim: iso };
    }
    const hoje = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(agora);
    if (periodo === 'amanha') return { inicio: somarDias(hoje, 1), fim: somarDias(hoje, 1) };
    if (periodo === 'hoje') return { inicio: hoje, fim: hoje };
    if (periodo === 'semana') {
      const dia = new Date(hoje + 'T12:00:00Z').getUTCDay();
      const inicio = somarDias(hoje, -((dia + 6) % 7));
      return { inicio, fim: somarDias(inicio, 6) };
    }
    return { inicio: hoje, fim: somarDias(hoje, 30) };
  }

  function responderAgenda(eventos, { inicio, fim }) {
    const periodo = dataBR(inicio) + (fim === inicio ? '' : ' a ' + dataBR(fim));
    const linhas = eventos.slice(0, 8).map(e => [
      dataBR(e.data),
      e.hora_inicio?.slice(0, 5),
      e.titulo,
      e.local
    ].filter(Boolean).join(' · '));
    const texto = linhas.length ? ['Agenda de ' + periodo, ...linhas].join('\n')
      : 'Não há compromissos cadastrados para ' + periodo + '.';
    return { texto, fonte: 'Agenda da escola', link: 'agenda.html' };
  }

  return Object.freeze({ classificar, localizar, responderServidor, consultarFicha, responderAluno, dadosParaDocumento, turmaDoAluno, intervaloAgenda, responderAgenda });
})();
