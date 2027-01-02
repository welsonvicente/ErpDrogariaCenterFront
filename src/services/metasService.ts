import { api } from './api';

export type Funcao = 'VENDEDOR' | 'GESTOR' | 'ENTREGADOR';
export type Nivel = 'VERDE' | 'OURO' | 'DIAMANTE';
export type ItemPago = 'comissao' | 'premioMeta' | 'bonus' | 'campanhas' | 'premioLoja' | 'contribuicao';

export const ROTULO_FUNCAO: Record<Funcao, string> = { VENDEDOR: 'Vendedor', GESTOR: 'Gestor', ENTREGADOR: 'Entregador' };
export const ROTULO_NIVEL: Record<Nivel, string> = { VERDE: 'Verde', OURO: 'Ouro', DIAMANTE: 'Diamante' };

export interface Metas {
  verde: number;
  ouro: number;
  diamante: number;
}

export interface Regras {
  premioVerde: number;
  premioOuro: number;
  premioDiamante: number;
  bonusFaixa: number;
  bonusValor: number;
  feriasOuroPct: number;
  feriasDiamantePct: number;
  premioLojaFixo: number | null;
}

export interface Participante {
  id: string;
  nome: string;
  funcao: Funcao;
  codigoVendedor: number | null;
  usuarioId: string | null;
  turno: 'MANHA' | 'TARDE' | null;
  pctVerde: number;
  pctOuro: number;
  pctDiamante: number;
  ativo: boolean;
}
export type ParticipanteNovo = Omit<Participante, 'id'>;

export interface Proximo {
  nivel: Nivel;
  falta: number;
  porDia: number | null;
}

export interface PessoaDoMes {
  id: string;
  nome: string;
  funcao: Funcao;
  turno: 'MANHA' | 'TARDE' | null;
  codigoVendedor: number | null;
  ferias: boolean;
  meses: { competencia: string; valor: number | null; digitado: boolean; usar: boolean }[];
  base: number | null;
  baseManual: number | null;
  anoAnterior: number | null;
  pct: Metas;
  metas: Metas | null;
  sugestao: Metas | null;
  metaEditada: boolean;
  venda: number | null;
  vendaManual: number | null;
  nivel: Nivel | null;
  proximo: Proximo | null;
  comissaoBase: number | null;
  comissao: number | null;
  contribuicao: number;
  contribuicaoMotivo: string | null;
  premioMeta: number;
  excedente: number;
  bonus: number;
  campanhas: { id: string; nome: string; pontos: number; posicao: number; premio: number }[];
  premioCampanhas: number;
  premioLoja: number;
  total: number;
  noFechamento: boolean;
  pagos: ItemPago[];
  aPagar: number;
}

export interface Campanha {
  id: string;
  nome: string;
  inicio: string;
  fim: string;
  grupo: string;
  criterio: 'QUANTIDADE' | 'VALOR';
  premioPrimeiro: number;
  premioSegundo: number;
  segundoAposEmpate: boolean;
}
export type CampanhaNova = Omit<Campanha, 'id'>;

export interface CampanhaDoMes extends Campanha {
  produtosSemGrupo: number;
  ranking: { participanteId: string; nome: string; pontos: number; posicao: number; premio: number; produtos: { codigo: number; nome: string; quantidade: number; valor: number }[] }[];
}

export interface MesDeMetas {
  competencia: string;
  status: 'ABERTO' | 'FECHADO';
  fechadoEm: string | null;
  metasAprovadasEm: string | null;
  regras: Regras;
  premioLojaDigitado: number | null;
  vendaLojaManual: number | null;
  atualizadoEm: string | null;
  diasRestantes: number;
  mesesBase: { competencia: string; lido: boolean }[];
  mesAnoAnterior: string;
  loja: { venda: number | null; metas: Metas | null; nivel: Nivel | null; premio: number; anoAnterior: number | null; proximo: Proximo | null };
  pessoas: PessoaDoMes[];
  campanhas: CampanhaDoMes[];
  totais: { comissao: number; premioMeta: number; bonus: number; campanhas: number; premioLoja: number; contribuicao: number; total: number; pago: number; aPagar: number };
  pendencias: string[];
}

export type MudancaDeLinha = Partial<{
  base: Record<string, { usar?: boolean; valor?: number | null }>;
  baseManual: number | null;
  ferias: boolean;
  pctVerde: number | null;
  pctOuro: number | null;
  pctDiamante: number | null;
  metaVerde: number | null;
  metaOuro: number | null;
  metaDiamante: number | null;
  vendaManual: number | null;
  comissaoBase: number | null;
  comissao: number | null;
  contribuicao: number | null;
  contribuicaoMotivo: string | null;
}>;

export interface Atualizacao {
  situacao: 'OCIOSA' | 'RODANDO' | 'CONCLUIDA' | 'ERRO';
  etapa: string | null;
  erro: string | null;
}

const dados = <T>(p: Promise<{ data: T }>) => p.then((r) => r.data);
const mes = (competencia: string) => `/metas/meses/${competencia}`;

export const metasService = {
  config: () => dados<Regras>(api.get('/metas/config')),
  salvarConfig: (regras: Regras) => dados<Regras>(api.put('/metas/config', regras)),
  participantes: () => dados<Participante[]>(api.get('/metas/participantes')),
  salvarParticipante: (id: string | null, p: ParticipanteNovo) => dados<Participante>(id ? api.put(`/metas/participantes/${id}`, p) : api.post('/metas/participantes', p)),
  vendedoresTrier: () => dados<{ codigo: number; nome: string }[]>(api.get('/metas/vendedores-trier')),
  grupos: () => dados<string[]>(api.get('/metas/grupos')),

  mes: (c: string) => dados<MesDeMetas>(api.get(mes(c))),
  salvarMes: (c: string, corpo: { premioLoja?: number | null; repetirPremioLoja?: boolean; vendaLojaManual?: number | null }) => dados<MesDeMetas>(api.put(mes(c), corpo)),
  salvarLinha: (c: string, participanteId: string, corpo: MudancaDeLinha) => dados<MesDeMetas>(api.put(`${mes(c)}/linhas/${participanteId}`, corpo)),
  aprovar: (c: string) => dados<MesDeMetas>(api.post(`${mes(c)}/aprovar`)),
  reabrirMetas: (c: string) => dados<MesDeMetas>(api.post(`${mes(c)}/reabrir-metas`)),
  salvarCampanha: (c: string, id: string | null, corpo: CampanhaNova) => dados<MesDeMetas>(id ? api.put(`${mes(c)}/campanhas/${id}`, corpo) : api.post(`${mes(c)}/campanhas`, corpo)),
  removerCampanha: (c: string, id: string) => dados<MesDeMetas>(api.delete(`${mes(c)}/campanhas/${id}`)),
  marcarPago: (c: string, participanteId: string, item: ItemPago | 'tudo', pago: boolean) => dados<MesDeMetas>(api.put(`${mes(c)}/pagos`, { participanteId, item, pago })),
  fechar: (c: string) => dados<MesDeMetas>(api.post(`${mes(c)}/fechar`)),
  reabrirMes: (c: string, motivo: string) => dados<MesDeMetas>(api.post(`${mes(c)}/reabrir`, { motivo })),
  atualizar: (c: string) => dados<Atualizacao>(api.post(`${mes(c)}/atualizar`)),
  atualizacao: () => dados<Atualizacao>(api.get('/metas/atualizacao')),
};
