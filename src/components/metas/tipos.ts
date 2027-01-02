import type { CampanhaNova, ItemPago, MudancaDeLinha } from '../../services/metasService';

/** Tudo o que muda o mês passa por aqui: a página grava e recarrega com a resposta do servidor. */
export interface Acoes {
  mes: (corpo: { premioLoja?: number | null; repetirPremioLoja?: boolean; vendaLojaManual?: number | null }) => Promise<boolean>;
  linha: (participanteId: string, corpo: MudancaDeLinha) => Promise<boolean>;
  aprovar: () => Promise<boolean>;
  reabrirMetas: () => Promise<boolean>;
  campanha: (id: string | null, corpo: CampanhaNova) => Promise<boolean>;
  removerCampanha: (id: string) => Promise<boolean>;
  pago: (participanteId: string, item: ItemPago | 'tudo', pago: boolean) => Promise<boolean>;
  fechar: () => Promise<boolean>;
  reabrirMes: (motivo: string) => Promise<boolean>;
}
