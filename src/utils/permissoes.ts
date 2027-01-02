import type { PerfilUsuario } from '../types';

/**
 * Ferramentas do painel que o Administrador libera pessoa a pessoa. As chaves são as mesmas do backend
 * (backend/src/utils/permissoes.ts) e ficam gravadas no banco: não renomear.
 */
export const MODULOS = [
  { chave: 'GASTOS', rotulo: 'Gastos', descricao: 'Dashboard de despesas, categorias e exportação.' },
  { chave: 'PRECO_VENDA', rotulo: 'Preço de venda', descricao: 'Avaliação de preços e busca de produtos no Trier.' },
  { chave: 'CALENDARIO_COMPRAS', rotulo: 'Calendário de compras', descricao: 'Planejamento de compras.' },
  { chave: 'CRITICA_PEDIDO', rotulo: 'Crítica de pedido', descricao: 'Compara cota de preço com o Trier.' },
  { chave: 'CONCILIADOR', rotulo: 'Conciliador Trier', descricao: 'Conciliação financeira (Trier × PaggPix/Stone/Cielo).' },
  { chave: 'ESTOQUE', rotulo: 'Estoque parado', descricao: 'Produtos parados, ranking, plano de ação e sincronização com o Trier.' },
  { chave: 'FISCAL', rotulo: 'Monitor Fiscal', descricao: 'Notas de entrada (SEFAZ), envio de XML e manifestação.' },
  { chave: 'FUNCIONARIOS', rotulo: 'Funcionários', descricao: 'Cadastro de funcionários e redefinição de PIN.' },
  { chave: 'PONTO', rotulo: 'Ponto', descricao: 'Controle de ponto da equipe.' },
  { chave: 'ESCALAS', rotulo: 'Escalas', descricao: 'Geração e edição de escalas de trabalho.' },
  { chave: 'AUDITORIA', rotulo: 'Auditoria', descricao: 'Registro de quem fez o quê no sistema.' },
  { chave: 'METAS', rotulo: 'Metas e Premiações', descricao: 'Metas de venda, comissão, prêmios e fechamento do mês (mostra valores de pagamento).' },
] as const;

export type ModuloChave = (typeof MODULOS)[number]['chave'];
export const CHAVES_MODULOS: ModuloChave[] = MODULOS.map((m) => m.chave);

/** Ferramentas com valores de pagamento: nem o gerente "sem lista" vê; o Administrador precisa marcar a pessoa. */
const SO_COM_LIBERACAO: ModuloChave[] = ['METAS'];
export const MODULOS_PADRAO_GERENTE: ModuloChave[] = CHAVES_MODULOS.filter((chave) => !SO_COM_LIBERACAO.includes(chave));

interface PessoaDaSessao {
  perfil: PerfilUsuario;
  modulos?: string[];
}

/**
 * Sessões salvas antes das permissões existirem não trazem `modulos`. Até a tela atualizar os dados (acontece logo
 * ao abrir), gerente e administrador valem como antes (tudo) e funcionário como nada. Quem decide de verdade é
 * sempre o backend, a cada requisição: isto só esconde menu e tela.
 */
export function modulosDaSessao(pessoa: PessoaDaSessao | null | undefined): string[] {
  if (!pessoa) return [];
  if (pessoa.perfil === 'ADMIN') return [...CHAVES_MODULOS];
  if (pessoa.modulos) return pessoa.modulos;
  return pessoa.perfil === 'GERENTE' ? [...MODULOS_PADRAO_GERENTE] : [];
}

export const podeUsarModulo = (pessoa: PessoaDaSessao | null | undefined, modulo: ModuloChave): boolean => modulosDaSessao(pessoa).includes(modulo);

export const temAcessoAoPainel = (pessoa: PessoaDaSessao | null | undefined): boolean => modulosDaSessao(pessoa).length > 0;

/** Telas de entrada de cada ferramenta (relativas a `/:orgSlug/gerente`), na ordem em que aparecem no menu. */
const ENTRADA_DO_MODULO: Record<ModuloChave, string> = {
  GASTOS: '',
  PRECO_VENDA: '/preco-de-venda',
  CALENDARIO_COMPRAS: '/calendario-compras',
  CRITICA_PEDIDO: '/critica-pedido',
  CONCILIADOR: '/conciliador',
  ESTOQUE: '/estoque',
  FISCAL: '/fiscal',
  FUNCIONARIOS: '/funcionarios',
  PONTO: '/ponto',
  ESCALAS: '/escalas',
  AUDITORIA: '/auditoria',
  METAS: '/metas',
};

/** Para onde mandar quem abriu uma tela que não pode ver: a primeira ferramenta liberada a ele. */
export function primeiraTelaDoPainel(orgSlug: string, pessoa: PessoaDaSessao | null | undefined): string | null {
  const modulos = modulosDaSessao(pessoa);
  const primeiro = CHAVES_MODULOS.find((chave) => modulos.includes(chave));
  return primeiro ? `/${orgSlug}/gerente${ENTRADA_DO_MODULO[primeiro]}` : null;
}

/** Resumo curto para a lista de pessoas. */
export function resumoDeAcesso(perfil: PerfilUsuario, permissoes: string[] | null | undefined): string {
  if (perfil === 'ADMIN') return 'Todas as ferramentas';
  if (permissoes == null) return perfil === 'GERENTE' ? 'Padrão de gerente' : 'Nenhuma';
  if (permissoes.length === 0) return 'Nenhuma';
  if (permissoes.length === CHAVES_MODULOS.length) return 'Todas as ferramentas';
  return permissoes.length === 1 ? MODULOS.find((m) => m.chave === permissoes[0])?.rotulo ?? '1 ferramenta' : `${permissoes.length} ferramentas`;
}
