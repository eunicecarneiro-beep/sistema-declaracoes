import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const ctx = vm.createContext({ TextEncoder, TextDecoder, document: { getElementById: () => null }, window: {}, App: {} });
for (const arquivo of ['redacao-livre.js', 'assistente-documental.js', 'documentos-servidores.js']) {
  vm.runInContext(readFileSync(new URL('../js/' + arquivo, import.meta.url), 'utf8'), ctx, { filename: arquivo });
}
const preparar = vm.runInContext('AssistenteDocumentalLocal.preparar', ctx);
const pessoa = { id: 'teste-1', nome: 'Ana Exemplo Teste', matricula: 'TESTE-01', cargo: 'Secretaria', setor: 'Administrativo' };
const gerar = (pedido, dados = {}) => preparar({
  pedido,
  hoje: '2026-12-16',
  contexto: { tipo: 'declaracao', campos: { 'doc-data': '2026-12-16' } },
  funcionarios: [pessoa],
  ...dados
});
const corpo = plano => plano.paragrafos.join('\n');

test('Pedido em linguagem natural calcula um ano de prorrogação e usa o setor administrativo', () => {
  const plano = gerar('Faça um memorando de numero 20 solicitando a prorrogação do contrato do servidor Ana Exemplo Teste a partir do dia 22/12/2026 por mais 1 ano');
  assert.equal(plano.tipo, 'prorrogacao');
  assert.equal(plano.campos['doc-numero'], '20');
  assert.equal(plano.campos['doc-inicio'], '2026-12-22');
  assert.equal(plano.campos['doc-fim'], '2027-12-21');
  assert.equal(plano.campos['doc-prazo'], '365');
  assert.match(corpo(plano), /22\/12\/2026 a 21\/12\/2027/);
  assert.match(corpo(plano), /assegurar a continuidade das atividades administrativas/i);
  assert.equal(plano.perguntas.some(q => ['doc-fim','doc-motivo'].includes(q.campo)), false);
});

test('Modelo preenchido por campos usa ano civil, dia bissexto e justificativa pedagógica', () => {
  const plano = gerar('Servidor: Ana Exemplo Teste\nData inicial: 29/02/2024\nPrazo: um ano', {
    modelo_escolhido: 'legado:prorrogacao',
    funcionarios: [{ ...pessoa, cargo: 'Professor', setor: 'Pedagógico' }]
  });
  assert.equal(plano.campos['doc-fim'], '2025-02-28');
  assert.match(corpo(plano), /assegurar a continuidade das atividades pedagógicas/i);
});

test('Prazo em mês termina no último dia quando o mês de destino é mais curto', () => {
  const plano = gerar('Faça um memorando de prorrogação do contrato de Ana Exemplo Teste por mais um mês a partir de 31/01/2027');
  assert.equal(plano.campos['doc-fim'], '2027-02-28');
  assert.doesNotMatch(plano.avisos.join(' '), /não calculei/i);
});

test('Mantém data final e justificativa que o usuário informou expressamente', () => {
  const plano = gerar('Memorando de prorrogação por mais um ano.\nServidor: Ana Exemplo Teste\nData inicial: 22/12/2026\nData final: 22/12/2027\nJustificativa: Atender ao planejamento específico da escola.');
  assert.equal(plano.campos['doc-fim'], '2027-12-22');
  assert.match(corpo(plano), /planejamento específico da escola/);
  assert.doesNotMatch(corpo(plano), /atividades administrativas/);
});

test('Complementar com alteração explícita de prazo recalcula o fim e conserva a justificativa', () => {
  const atual = gerar('Memorando de prorrogação do contrato de Ana Exemplo Teste por 30 dias a partir de 22/12/2026. Justificativa: manter a equipe.');
  const plano = gerar('Altere o prazo para dois anos', {
    acao: 'complementar',
    contexto: { tipo: atual.tipo, campos: atual.campos },
    principal_id: atual.principal_id,
    modelo_base: corpo(atual)
  });
  assert.equal(plano.campos['doc-inicio'], '2026-12-22');
  assert.equal(plano.campos['doc-fim'], '2028-12-21');
  assert.match(corpo(plano), /manter a equipe/i);
});

test('Renovação de contrato reconhece o prazo de calendário e o setor misto', () => {
  const plano = gerar('Faça um memorando solicitando a renovação do contrato da servidora Ana Exemplo Teste a partir de 22/12/2026 por mais um ano', {
    funcionarios: [{ ...pessoa, setor: 'Administrativo/Pedagógico' }]
  });
  assert.equal(plano.campos['doc-modelo-amplo'], 'memo-renovacao');
  assert.equal(plano.campos['doc-periodo-fim'], '2027-12-21');
  assert.match(corpo(plano), /atividades administrativas e pedagógicas/i);
});
