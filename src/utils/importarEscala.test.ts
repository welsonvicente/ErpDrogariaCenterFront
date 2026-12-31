import { describe, expect, it } from 'vitest';
import { deduzirCadastro, lerCelula, lerPlanilhaDeEscala, paraLembrar, sugerirPessoas } from './importarEscala';

// números de série do Excel: 46390 = 03/01/2027 (domingo)
const DOM = 46390;
const horarios = (nome: string) => ({
  nome,
  linhas: [
    ['Data', 'Dia', 'Deuzinha', 'João', 'Kátia'],
    [DOM, 'Domingo', '08:00–12:00 15:00–20:00', 'Folga', 'Folga'],
    [DOM + 1, 'Segunda', '07:00–13:00 14:00–16:24', '11:36–14:00 15:00–21:00', 'Férias'],
    [DOM + 2, 'Terça', 'Folga', '07:00-13:00', ''],
    ['', '', '', '', ''],
  ],
});
const porDia = (nome: string) => ({
  nome,
  linhas: [
    ['Data', 'Dia', 'Balcão manhã', 'Entregador manhã', 'Entregador tarde', 'Folgas', 'Observação'],
    [DOM, 'Domingo', 'Plantão: Deuzinha', '', 'Mesmo plantão', 'João e Kátia', ''],
    [DOM + 1, 'Segunda', 'Deuzinha', '', 'João', '', 'João cobre Deuzinha; Kátia inicia férias'],
    [DOM + 2, 'Terça', '', 'João', '', 'Deuzinha', 'Folga do domingo 03: Deuzinha'],
  ],
});

describe('lerCelula', () => {
  it('entende duas faixas (com intervalo), uma faixa, folga e férias', () => {
    expect(lerCelula('07:00–12:00 13:00–16:24')).toMatchObject({ tipo: 'TRABALHO', inicio: '07:00', fim: '16:24', intervaloInicio: '12:00', intervaloFim: '13:00' });
    expect(lerCelula('7h00 às 13h00')).toMatchObject({ tipo: 'TRABALHO', inicio: '07:00', fim: '13:00', intervaloInicio: null });
    expect(lerCelula('Folga')).toMatchObject({ tipo: 'FOLGA' });
    expect(lerCelula('Férias')).toMatchObject({ tipo: 'AUSENCIA', observacao: 'Férias' });
  });

  it('não chuta o que não entende', () => {
    for (const ruim of ['manhã', '13:00–07:00', '07:00–12:00 11:00–16:00', '25:00–26:00']) expect(lerCelula(ruim)).toBeNull();
  });
});

describe('lerPlanilhaDeEscala', () => {
  const lida = lerPlanilhaDeEscala([porDia('Escala por dia'), horarios('Horários')]);
  const turno = (nome: string, data: string) => lida.periodos[0].turnos.find((t) => t.nome === nome && t.data === data);

  it('lê o período e um turno por pessoa e dia preenchido', () => {
    expect(lida.erros).toEqual([]);
    expect(lida.periodos).toHaveLength(1);
    expect(lida.periodos[0]).toMatchObject({ inicio: '2027-01-03', fim: '2027-01-05', nomes: ['Deuzinha', 'João', 'Kátia'] });
    expect(lida.periodos[0].turnos).toHaveLength(8);
  });

  it('tira da aba "Escala por dia" quem faz entrega, quem cobre quem e a folga do domingo', () => {
    expect(turno('João', '2027-01-04')).toMatchObject({ setor: 'ENTREGAS', cobre: 'Deuzinha' });
    expect(turno('Deuzinha', '2027-01-04')).toMatchObject({ setor: 'BALCAO', cobre: null });
    expect(turno('Deuzinha', '2027-01-05')).toMatchObject({ tipo: 'FOLGA', setor: null, observacao: 'Folga do domingo 03' });
  });

  it('cada mês usa a sua aba parceira e sai em ordem', () => {
    const dois = lerPlanilhaDeEscala([{ nome: 'Fev - Horários', linhas: [['Data', 'Dia', 'Ana'], [46419, 'Seg', '07:00–13:00']] }, horarios('Horários'), porDia('Escala por dia')]);
    expect(dois.periodos.map((p) => p.aba)).toEqual(['Horários', 'Fev - Horários']);
    expect(dois.periodos[1].avisos[0]).toMatch(/Escala por dia/);
  });

  it('avisa o que ficou de fora em vez de inventar', () => {
    const ruim = lerPlanilhaDeEscala([{ nome: 'Horários', linhas: [['Data', 'Dia', 'Ana'], [DOM, 'Dom', 'talvez']] }]);
    expect(ruim.erros[0]).toContain('talvez');
    expect(lerPlanilhaDeEscala([{ nome: 'Planilha1', linhas: [['a']] }]).erros[0]).toMatch(/Horários/);
  });
});

describe('sugerirPessoas', () => {
  const pessoas = [
    { usuarioId: '1', nome: 'Deuzeni Maria da Silva' },
    { usuarioId: '2', nome: 'João Victor' },
    { usuarioId: '3', nome: 'Katia Rejane do Nascimento' },
    { usuarioId: '4', nome: 'Ewerton Gabriel Bento' },
    { usuarioId: '5', nome: 'Ana Silva' },
    { usuarioId: '6', nome: 'Ana Souza' },
  ];

  it('acha por nome, nome do meio e apelido; na dúvida deixa em branco', () => {
    expect(sugerirPessoas(['Deuzinha', 'João', 'Kátia', 'Gabriel', 'Ana', 'Wil'], pessoas)).toEqual({ Deuzinha: '1', João: '2', Kátia: '3', Gabriel: '4' });
  });

  it('o que foi escolhido da última vez vale mais', () => {
    expect(sugerirPessoas(['Wil', 'Ana'], pessoas, paraLembrar({ Wil: '4', Ana: '6' }))).toEqual({ Wil: '4', Ana: '6' });
  });
});

describe('deduzirCadastro', () => {
  const dia = (data: string, inicio: string, fim: string, setor: 'BALCAO' | 'ENTREGAS' = 'BALCAO') => ({ nome: 'X', data, tipo: 'TRABALHO' as const, inicio, fim, intervaloInicio: null, intervaloFim: null, setor, cobre: null, observacao: null });

  it('carga pelo dia comum (o plantão de domingo não infla) e setor onde mais aparece', () => {
    expect(deduzirCadastro([dia('2027-01-03', '07:00', '20:00'), dia('2027-01-04', '07:00', '15:24', 'ENTREGAS'), dia('2027-01-05', '07:00', '15:24', 'ENTREGAS'), dia('2027-01-06', '07:00', '15:24'), dia('2027-01-07', '07:00', '15:24', 'ENTREGAS')])).toEqual({
      cargo: 'Entregador',
      setorPrincipal: 'ENTREGAS',
      setoresExtras: ['BALCAO'],
      modelo: 'CINCO_DOIS',
      cargaSemanalMin: 2520,
    });
  });

  it('seis horas por dia vira estágio', () => {
    expect(deduzirCadastro([dia('2027-01-04', '07:00', '13:00')])).toMatchObject({ cargo: 'Estagiário', modelo: 'ESTAGIO', cargaSemanalMin: 1800 });
  });
});
