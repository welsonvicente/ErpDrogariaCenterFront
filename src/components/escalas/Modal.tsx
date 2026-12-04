import { useEffect, type ReactNode } from 'react';

/** Janela sobre a página, fecha com Esc ou clicando fora. Usada por todo o módulo de escalas. */
export function Modal({ titulo, onFechar, children, largo = false }: { titulo: string; onFechar: () => void; children: ReactNode; largo?: boolean }) {
  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => e.key === 'Escape' && onFechar();
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  }, [onFechar]);

  return (
    <div className="es-modal-fundo" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onFechar()}>
      <div className={`es-modal ${largo ? 'es-modal-largo' : ''}`} role="dialog" aria-modal="true" aria-label={titulo}>
        <h2>{titulo}</h2>
        {children}
      </div>
    </div>
  );
}
