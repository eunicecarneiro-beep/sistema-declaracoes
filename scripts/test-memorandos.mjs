import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const ctx = vm.createContext({ TextEncoder, TextDecoder, document: { getElementById: () => null }, window: {}, App: {} });
for (const arquivo of ['redacao-livre.js', 'assistente-documental.js', 'documentos-servidores.js']) {
  vm.runInContext(readFileSync(new URL('../js/' + arquivo, import.meta.url), 'utf8'), ctx, { filename: arquivo });
}
const preparar = vm.runInContext('AssistenteDocumentalLocal.preparar', ctx);
const catalogo = vm.runInContext('AssistenteDocumentalAmplo.modelos', ctx);

const funcionarios = [
  { id: 'teste-1', nome: 'Ana Exemplo Teste', matricula: 'TESTE-01', cargo: 'Auxiliar de Secretaria', setor: 'Administrativo' },
  { id: 'teste-2', nome: 'Laura Exemplo Teste', matricula: 'TESTE-02', cargo: 'PEB I', setor: 'Pedagógico' },
  { id: 'teste-3', nome: 'Lívia Exemplo Teste', matricula: 'TESTE-03', cargo: 'PEB I', setor: 'Pedagógico' }
];

const casos = [
  ['memo-materiais', 'pedindo 10 resmas de papel A4 e 4 caixas de canetas, porque o estoque está baixo.',
    ['10 resmas de papel A4 e 4 caixas de canetas', 'estoque está baixo'], /^Solicitamos\b/i],
  ['memo-equipamentos', 'solicitando 12 carteiras para a turma do 4º ano B, porque 8 estão danificadas.',
    ['12 carteiras', '4º ano B', '8 estão danificadas'], /^Solicitamos\b/i],
  ['memo-manutencao', 'pedindo para consertar o telhado do refeitório, porque entrou água durante a chuva.',
    ['reparo do telhado do refeitório', 'entrou água durante a chuva'], /^Solicitamos\b/i],
  ['memo-informatica', 'pedindo o conserto de 2 computadores da secretaria, porque deixaram de ligar.',
    ['2 computadores da secretaria', 'deixaram de ligar'], /^Solicitamos\b/i],
  ['memo-alimentacao', 'pedindo o envio de 25 kg de feijão para a merenda, porque a entrega desta semana não chegou.',
    ['25 kg de feijão', 'entrega desta semana não chegou'], /^Solicitamos\b/i],
  ['memo-agua', 'solicitando o restabelecimento do abastecimento de água, porque o reservatório está vazio.',
    ['abastecimento de água', 'reservatório está vazio'], /^Solicitamos\b/i],
  ['memo-seguranca', 'pedindo reforço de vigilância no portão principal das 12h às 13h, porque esse é o horário da saída.',
    ['portão principal das 12h às 13h', 'horário da saída'], /^Solicitamos\b/i],
  ['memo-acessibilidade', 'solicitando a adaptação da entrada com uma rampa de acessibilidade para permitir o acesso de cadeirantes.',
    ['rampa de acessibilidade', 'acesso de cadeirantes'], /^Solicitamos\b/i],
  ['memo-formacao', 'pedindo formação para 18 professores sobre avaliação diagnóstica, porque a equipe precisa alinhar os critérios.',
    ['18 professores', 'avaliação diagnóstica', 'alinhar os critérios'], /^Solicitamos\b/i],
  ['memo-remanejamento', 'solicitando o remanejamento da servidora Ana Exemplo Teste da secretaria para o apoio administrativo a partir de 23/12/2026, porque o setor está sem atendimento à tarde.',
    ['Ana Exemplo Teste', 'apoio administrativo', '23/12/2026', 'sem atendimento à tarde'], /^Solicitamos\b/i],
  ['memo-carga-horaria', 'solicitando a alteração da carga horária da servidora Ana Exemplo Teste de 30 para 40 horas semanais a partir de 23/12/2026.',
    ['Ana Exemplo Teste', 'de 30 para 40 horas semanais', '23/12/2026'], /^Solicitamos\b/i],
  ['memo-abono', 'pedindo a análise do abono de ponto da servidora Ana Exemplo Teste em 10/12/2026, conforme o comprovante anexado.',
    ['análise do abono de ponto', '10/12/2026', 'comprovante anexado'], /^Solicitamos\b/i],
  ['memo-documentacao', 'pedindo a emissão da certidão de tempo de serviço da servidora Ana Exemplo Teste para instruir o processo 100/2026.',
    ['certidão de tempo de serviço', 'processo 100/2026'], /^Solicitamos\b/i],
  ['memo-recursos', 'solicitando recursos de R$ 1.200,00 para a compra de 3 estantes para a biblioteca, pois os livros estão sem espaço.',
    ['R$ 1.200,00', '3 estantes', 'os livros estão sem espaço'], /^Solicitamos\b/i],
  ['memo-projeto-escolar', 'pedindo apoio logístico ao projeto Feira de Leitura em 18/12/2026, pois os trabalhos ficarão expostos no pátio.',
    ['Feira de Leitura', '18/12/2026', 'expostos no pátio'], /^Solicitamos\b/i],
  ['memo-inclusao', 'pedindo avaliação da necessidade de auxiliar de docência para atendimento de inclusão na turma 2º ano B.',
    ['auxiliar de docência', '2º ano B'], /^Solicitamos\b/i],
  ['memo-busca-ativa', 'solicitando busca ativa de 3 estudantes do 5º ano A após 7 faltas consecutivas, pois as famílias ainda não responderam.',
    ['3 estudantes', '7 faltas consecutivas', 'famílias ainda não responderam'], /^Solicitamos\b/i],
  ['memo-encaminhamento', 'para a Coordenação de Pessoal, encaminhando a relação de 12 servidores e os quadros de frequência de novembro.',
    ['relação de 12 servidores', 'quadros de frequência de novembro'], /^Encaminhamos\b/i],
  ['memo-resposta', 'à Coordenação Pedagógica respondendo ao Ofício nº 17/2026. A reunião ocorreu em 10/12/2026 às 14h e teve 8 participantes.',
    ['Ofício nº 17/2026', '10/12/2026 às 14h', '8 participantes'], /^Em resposta\b/i],
  ['memo-informacao', 'para a Coordenação Geral informando que faltou água no bloco B na manhã de 15/12/2026. As aulas foram mantidas em outra ala.',
    ['faltou água no bloco B', '15/12/2026', 'As aulas foram mantidas em outra ala'], /^Informamos\b/i],
  ['memo-prestacao', 'prestando contas de 2 caixas de material de limpeza entregues em 05/12/2026. Restou 1 caixa no estoque.',
    ['2 caixas de material de limpeza', '05/12/2026', 'Restou 1 caixa no estoque'], /^Prestamos contas\b/i],
  ['memo-livre', 'registrando que o livro de protocolos será reorganizado em ordem cronológica pela equipe da secretaria.',
    ['livro de protocolos será reorganizado em ordem cronológica'], /^Registramos\b/i],
  ['memo-renovacao', 'solicitando a renovação do contrato da servidora Ana Exemplo Teste a partir do dia 23/12/2026 por mais 1 ano.',
    ['Ana Exemplo Teste', '23/12/2026', '22/12/2027', 'atividades administrativas'], /^Solicitamos\b/i],
  ['legado:prorrogacao', 'solicitando a prorrogação do contrato da servidora Ana Exemplo Teste a partir de 22/12/2026 por mais um ano.',
    ['Ana Exemplo Teste', '22/12/2026 a 21/12/2027', 'atividades administrativas'], /^Solicitamos\b/i],
  ['legado:substituicao', 'solicitando substituir a servidora Laura Exemplo Teste por Lívia Exemplo Teste de 08/12/2026 a 17/12/2026 durante licença para tratamento de saúde, porque precisamos manter o atendimento da turma.',
    ['Laura Exemplo Teste', 'Lívia Exemplo Teste', '08/12/2026 a 17/12/2026', 'manter o atendimento da turma'], /^Solicitamos\b/i],
  ['legado:contratacao', 'solicitando a contratação de 1 auxiliar de secretaria para repor uma vaga, porque precisamos manter o atendimento às famílias.',
    ['auxiliar de secretaria', '1', 'manter o atendimento às famílias'], /^Solicitamos\b/i],
  ['legado:calendario', 'pedindo alteração do calendário escolar para mudar o sábado letivo de 12/12/2026 para 19/12/2026, por causa da indisponibilidade do espaço.',
    ['12/12/2026', '19/12/2026', 'indisponibilidade do espaço'], /^Solicitamos\b/i],
  ['legado:transporte', 'solicitando ônibus para visita escolar de 35 alunos do 5º ano ao Museu de Ciências no dia 17/12/2026, saindo às 07h30 e voltando às 11h20, porque haverá uma atividade sobre biodiversidade.',
    ['35', '5º ano', 'Museu de Ciências', '17/12/2026', '07:30', '11:20', 'biodiversidade'], /^Solicitamos\b/i],
  ['legado:zeladoria', 'solicitando 2 serventes para apoio na limpeza da quadra, porque haverá uso pela comunidade escolar.',
    ['2', 'limpeza da quadra', 'uso pela comunidade escolar'], /^Solicitamos\b/i],
  ['legado:estagio', 'solicitando parecer sobre estágio da servidora Ana Exemplo Teste na Universidade Exemplo, porque o estágio é obrigatório para o curso.',
    ['Ana Exemplo Teste', 'Universidade Exemplo', 'obrigatório para o curso'], /^Solicitamos\b/i],
  ['legado:avanco', 'solicitando parecer de avanço de nível do estudante Pedro Exemplo Teste, da turma do 4º ano B, porque a equipe pedagógica identificou a necessidade de avaliação.',
    ['Pedro Exemplo Teste', '4º ano B', 'necessidade de avaliação'], /^Solicitamos\b/i]
];

function gerar(pedido, opcoes = {}) {
  return preparar({
    pedido, hoje: '2026-12-16', funcionarios,
    contexto: { tipo: 'declaracao', campos: { 'doc-data': '2026-12-16' } },
    ...opcoes
  });
}

for (const [indice, [modelo, pedido, trechos, abertura]] of casos.entries()) {
  test(modelo + ' gera uma minuta a partir de um pedido natural', () => {
    const numero = String(101 + indice);
    const plano = gerar('Faça um memorando nº ' + numero + ' ' + pedido);
    const corpo = plano.paragrafos.join('\n\n');
    assert.equal(plano.campos['doc-modelo-amplo'] || 'legado:' + plano.tipo, modelo, corpo);
    assert.equal(plano.campos['doc-numero'], numero);
    assert.match(corpo, abertura);
    for (const trecho of trechos) assert.ok(corpo.toLowerCase().includes(trecho.toLowerCase()), 'Faltou ' + trecho + '\n' + corpo);
    assert.doesNotMatch(corpo, /\[INFORMAR/);
  });
}

test('Todos os modelos de memorando do assistente têm um caso de uso', () => {
  const esperados = catalogo.filter(modelo => modelo.genero === 'memorando').map(modelo => modelo.id).sort();
  const testados = casos.map(([id]) => id).filter(id => id.startsWith('memo-')).sort();
  assert.deepEqual([...testados], [...esperados]);
});

test('O destinatário e a referência são extraídos sem concorrer com o número do memorando', () => {
  const plano = gerar('Faça o memorando nº 45 à Coordenação Pedagógica respondendo ao Ofício nº 17/2026. O relatório foi recebido.');
  assert.equal(plano.campos['doc-numero'], '45');
  assert.equal(plano.campos['doc-para'], 'Coordenação Pedagógica');
  assert.equal(plano.campos['doc-demanda'], 'Ofício nº 17/2026');
  assert.match(plano.paragrafos.join('\n'), /Em resposta ao Ofício nº 17\/2026, informamos que o relatório foi recebido\./);
});

test('Finalidade já incluída no pedido aparece uma vez no memorando', () => {
  const plano = gerar('Faça um memorando nº 12 solicitando a emissão de uma certidão para instruir o processo 100/2026.');
  assert.equal(plano.paragrafos.join('\n').split('100/2026').length - 1, 1);
});

test('O assunto do pedido define o modelo mesmo quando o destinatário tem outra função', () => {
  const plano = gerar('Faça um memorando nº 46 para o Setor de Manutenção para solicitar o conserto de 2 computadores da secretaria.');
  assert.equal(plano.campos['doc-para'], 'o Setor de Manutenção');
  assert.equal(plano.campos['doc-modelo-amplo'], 'memo-informatica');
  assert.match(plano.paragrafos[0], /^Solicitamos o conserto de 2 computadores/);
});

test('O transporte deixa pendentes os dados que o usuário ainda não forneceu', () => {
  const plano = gerar('Faça um memorando solicitando ônibus para visita escolar de 35 alunos ao Museu de Ciências no dia 17/12/2026.');
  assert.equal(plano.campos['doc-anos'] || '', '');
  assert.equal(plano.campos['doc-saida'] || '', '');
  assert.equal(plano.campos['doc-retorno'] || '', '');
  assert.ok(plano.perguntas.some(p => p.campo === 'doc-saida'));
  assert.ok(plano.perguntas.some(p => p.campo === 'doc-retorno'));
});
