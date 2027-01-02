import { describe, expect, it } from 'vitest';
import { CHAVES_MODULOS, modulosDaSessao, podeUsarModulo, primeiraTelaDoPainel, resumoDeAcesso, temAcessoAoPainel } from './permissoes';

describe('permissões por ferramenta (front)', () => {
  it('administrador abre tudo; gerente sem lista (padrão) também; funcionário sem lista, nada', () => {
    expect(modulosDaSessao({ perfil: 'ADMIN', modulos: ['GASTOS'] })).toEqual(CHAVES_MODULOS);
    // Metas e Premiações mostra pagamentos: gerente só vê se for marcado
    expect(modulosDaSessao({ perfil: 'GERENTE' })).toEqual(CHAVES_MODULOS.filter((c) => c !== 'METAS'));
    expect(podeUsarModulo({ perfil: 'GERENTE' }, 'METAS')).toBe(false);
    expect(modulosDaSessao({ perfil: 'FUNCIONARIO' })).toEqual([]);
    expect(modulosDaSessao(null)).toEqual([]);
  });

  it('a lista que o servidor mandou vale para gerente e funcionário', () => {
    expect(modulosDaSessao({ perfil: 'GERENTE', modulos: ['GASTOS'] })).toEqual(['GASTOS']);
    expect(podeUsarModulo({ perfil: 'GERENTE', modulos: ['GASTOS'] }, 'FISCAL')).toBe(false);
    expect(podeUsarModulo({ perfil: 'FUNCIONARIO', modulos: ['FISCAL'] }, 'FISCAL')).toBe(true);
    // gerente com lista vazia: continua gerente, mas não abre nada
    expect(temAcessoAoPainel({ perfil: 'GERENTE', modulos: [] })).toBe(false);
  });

  it('manda quem abriu uma tela proibida para a primeira ferramenta que tem', () => {
    expect(primeiraTelaDoPainel('farmacia', { perfil: 'FUNCIONARIO', modulos: ['FISCAL', 'ESTOQUE'] })).toBe('/farmacia/gerente/estoque');
    expect(primeiraTelaDoPainel('farmacia', { perfil: 'GERENTE', modulos: ['GASTOS'] })).toBe('/farmacia/gerente');
    expect(primeiraTelaDoPainel('farmacia', { perfil: 'FUNCIONARIO' })).toBeNull();
  });

  it('resume o acesso para a lista de pessoas', () => {
    expect(resumoDeAcesso('ADMIN', null)).toBe('Todas as ferramentas');
    expect(resumoDeAcesso('GERENTE', null)).toBe('Padrão de gerente');
    expect(resumoDeAcesso('FUNCIONARIO', null)).toBe('Nenhuma');
    expect(resumoDeAcesso('GERENTE', ['GASTOS'])).toBe('Gastos');
    expect(resumoDeAcesso('FUNCIONARIO', ['FISCAL', 'ESTOQUE'])).toBe('2 ferramentas');
    expect(resumoDeAcesso('GERENTE', [])).toBe('Nenhuma');
  });
});
