import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const fonte = readFileSync(new URL('../js/assistente-escola.js', import.meta.url), 'utf8');
const escola = vm.runInNewContext(fonte + '\nAssistenteEscola');
const pessoa = { id: 'teste-1', nome: 'Ana Exemplo Teste', matricula: '111111', status: 'Ativo', cargo: 'Função fictícia' };

test('A consulta solicita os dados pessoais apenas para o servidor identificado', async () => {
  const consulta = escola.classificar('Qual o CPF e a data de nascimento da servidora Ana Exemplo Teste?');
  const resposta = await escola.consultarFicha(consulta, [pessoa], async (id, colunas) => {
    assert.equal(id, 'teste-1');
    assert.deepEqual([...colunas].sort(), ['cpf', 'data_nascimento']);
    return { cpf: '00000000000', data_nascimento: '1995-07-12' };
  });
  assert.match(resposta.texto, /CPF — 000\.000\.000-00/);
  assert.match(resposta.texto, /Data de nascimento — 12\/07\/1995/);
  const seguimento = escola.classificar('E quando ela foi admitida?', { anterior: resposta });
  const admissao = await escola.consultarFicha(seguimento, [pessoa], async (id, colunas) => {
    assert.equal(id, pessoa.id);
    assert.deepEqual([...colunas], ['data_admissao']);
    return { data_admissao: '2024-02-08' };
  });
  assert.match(admissao.texto, /Data de admissão — 08\/02\/2024/);
});

test('Homônimos aguardam identificação e consultas de alunos seguem outra rota', async () => {
  const homonimos = [pessoa, { id: 'teste-2', nome: 'Ana Outra Teste', matricula: '222222' }];
  const consulta = escola.classificar('Qual é o CPF da Ana?');
  const ambigua = await escola.consultarFicha(consulta, homonimos, () => assert.fail('Consulta sem identificação única'));
  assert.match(ambigua.texto, /mais de um servidor/);
  const identificada = escola.classificar('Matrícula 222222', { anterior: ambigua });
  const resultado = await escola.consultarFicha(identificada, homonimos, async id => {
    assert.equal(id, 'teste-2');
    return {};
  });
  assert.match(resultado.texto, /Sem informação no cadastro/);
  assert.equal(escola.classificar('Qual é o CPF da aluna Ana Exemplo Teste?', { anterior: resultado }).tipo, 'ajuda');
});

test('Ficha completa reúne os campos cadastrados e indica lacunas', async () => {
  const consulta = escola.classificar('Mostre a ficha completa da servidora Ana Exemplo Teste');
  const ficha = await escola.consultarFicha(consulta, [pessoa], async (id, colunas) => {
    assert.ok(colunas.includes('endereco') && colunas.includes('motivo_inatividade'));
    return { email: 'teste@example.invalid', data_inatividade: '2026-09-16' };
  });
  assert.match(ficha.texto, /CPF — Sem informação no cadastro/);
  assert.match(ficha.texto, /E-mail — teste@example\.invalid/);
  assert.match(ficha.texto, /Data de inativação — 16\/09\/2026/);
  assert.match(ficha.texto, /Situação no cadastro — Ativo/);
});
