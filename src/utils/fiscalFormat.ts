import type { Nivel, SituacaoEmail, SituacaoManifestacao, SituacaoNota } from '../types/fiscal';

/** 14 dígitos → 00.000.000/0000-00. */
export function fmtCnpj(valor: string | null | undefined): string {
  const d = (valor ?? '').replace(/\D/g, '');
  return d.length === 14 ? d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') : (valor ?? '—');
}

/** Chave de acesso em grupos de 4, para ler e conferir. */
export function fmtChave(chave: string): string {
  return chave.replace(/(\d{4})(?=\d)/g, '$1 ');
}

/** Data e hora no fuso da loja (Recife), sempre — a hora da SEFAZ não pode depender do relógio de quem olha. */
export function fmtDataHoraRecife(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('pt-BR', { timeZone: 'America/Recife', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function fmtDataRecife(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('pt-BR', { timeZone: 'America/Recife' });
}

export const ROTULO_SITUACAO: Record<SituacaoNota, string> = { AUTORIZADA: 'Autorizada', CANCELADA: 'Cancelada', DENEGADA: 'Denegada' };

export const ROTULO_MANIFESTACAO: Record<SituacaoManifestacao, string> = {
  SEM_MANIFESTACAO: 'Sem manifestação',
  CIENCIA: 'Ciência da operação',
  CONFIRMACAO: 'Operação confirmada',
  DESCONHECIMENTO: 'Operação desconhecida',
  NAO_REALIZADA: 'Operação não realizada',
};

export const ROTULO_TIPO_MANIFESTACAO: Record<'CIENCIA' | 'CONFIRMACAO' | 'DESCONHECIMENTO' | 'NAO_REALIZADA', string> = {
  CIENCIA: 'Ciência da operação',
  CONFIRMACAO: 'Confirmação da operação',
  DESCONHECIMENTO: 'Desconhecimento da operação',
  NAO_REALIZADA: 'Operação não realizada',
};

export const ROTULO_TIPO_EMAIL: Record<'XML' | 'AVISO' | 'TRIER', string> = { XML: 'XML + DANFE', AVISO: 'Aviso (resumo)', TRIER: 'XML para o Trier' };

export const ROTULO_EMAIL: Record<SituacaoEmail, string> = {
  PENDENTE: 'Pendente',
  PROCESSANDO: 'Processando',
  ENVIADO: 'Enviado',
  FALHOU: 'Falhou',
  REENVIO_SOLICITADO: 'Reenvio solicitado',
  DISPENSADO: 'Dispensado',
};

export const ROTULO_NIVEL: Record<Nivel, string> = { verde: 'Tudo certo', amarelo: 'Atenção', vermelho: 'Problema' };

export const NIVEL_EMAIL: Record<SituacaoEmail, Nivel | 'neutro'> = { PENDENTE: 'amarelo', PROCESSANDO: 'amarelo', ENVIADO: 'verde', FALHOU: 'vermelho', REENVIO_SOLICITADO: 'amarelo', DISPENSADO: 'neutro' };

export const ROTULO_ORIGEM_ENVIO: Record<'AGENDADO' | 'RETENTATIVA' | 'MANUAL' | 'IMEDIATO', string> = {
  AGENDADO: 'Lote agendado',
  RETENTATIVA: 'Nova tentativa automática',
  MANUAL: 'Envio manual',
  IMEDIATO: 'Imediato (por nota)',
};
export const ROTULO_MODO_ENVIO: Record<'IMEDIATO' | 'LOTE', string> = { IMEDIATO: 'Imediato', LOTE: 'Em lote' };

export function fmtBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
export const NIVEL_NOTA: Record<SituacaoNota, Nivel> = { AUTORIZADA: 'verde', CANCELADA: 'vermelho', DENEGADA: 'vermelho' };

export const ROTULO_CSTAT: Record<number, string> = {
  137: 'Nenhum documento novo',
  138: 'Documentos localizados',
  656: 'Consumo indevido — SEFAZ bloqueou',
};

/** Rótulo curto de cada código da SEFAZ que o sistema entende; os outros mostram o texto que a SEFAZ mandou. */
export function rotuloCstat(cstat: number | null, motivo?: string | null): string {
  if (cstat === null) return '—';
  const base = ROTULO_CSTAT[cstat];
  return base ? `${cstat} — ${base}` : `${cstat}${motivo ? ` — ${motivo}` : ''}`;
}
