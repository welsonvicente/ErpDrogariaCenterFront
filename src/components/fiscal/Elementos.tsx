import type { ReactNode } from 'react';
import type { Nivel } from '../../types/fiscal';
import { ROTULO_NIVEL } from '../../utils/fiscalFormat';

/** Bolinha + texto: o estado nunca depende só da cor (daltonismo, impressão). */
export function Selo({ nivel, texto }: { nivel: Nivel | 'neutro'; texto?: string }) {
  return <span className={`fis-selo fis-selo-${nivel}`}>{texto ?? (nivel === 'neutro' ? '—' : ROTULO_NIVEL[nivel])}</span>;
}

export function Kpi({ titulo, valor, apoio, nivel = 'verde', aoClicar }: { titulo: string; valor: ReactNode; apoio?: ReactNode; nivel?: Nivel; aoClicar?: () => void }) {
  const corpo = (
    <>
      <span className="fis-kpi-titulo">{titulo}</span>
      <strong className="fis-kpi-valor">{valor}</strong>
      {apoio ? <span className="fis-kpi-apoio">{apoio}</span> : null}
    </>
  );
  if (aoClicar) {
    return (
      <button type="button" className={`card fis-kpi fis-kpi-${nivel} clicavel`} onClick={aoClicar}>
        {corpo}
      </button>
    );
  }
  return <div className={`card fis-kpi fis-kpi-${nivel}`}>{corpo}</div>;
}

export function Alerta({ nivel, children }: { nivel: Nivel; children: ReactNode }) {
  return (
    <div className={`fis-alerta fis-alerta-${nivel}`} role={nivel === 'vermelho' ? 'alert' : 'status'}>
      {children}
    </div>
  );
}
