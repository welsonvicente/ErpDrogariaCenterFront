import { useState } from 'react';
import type { Conflito, Gravidade } from '../../services/escalaService';
import { GRAVIDADE_ROTULO } from '../../utils/escalas';

const CLASSE: Record<Gravidade, string> = { ERRO: 'erro', AVISO: 'aviso', INFO: 'info' };
const ICONE: Record<Gravidade, string> = { ERRO: '⛔', AVISO: '⚠️', INFO: 'ℹ️' };

export function ListaDeConflitos({ conflitos, limite }: { conflitos: Conflito[]; limite?: number }) {
  const itens = limite ? conflitos.slice(0, limite) : conflitos;
  return (
    <ul className="es-conflitos">
      {itens.map((c, i) => (
        <li key={`${c.tipo}-${c.data}-${c.usuarioId}-${c.deHora}-${i}`} className={`es-conflito ${CLASSE[c.gravidade]}`}>
          <span aria-hidden="true">{ICONE[c.gravidade]}</span>
          <span>
            <strong>{GRAVIDADE_ROTULO[c.gravidade]}:</strong> {c.mensagem}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Todos os conflitos da escala, agrupados por gravidade, com filtro. */
export function EscalaConflitos({ conflitos }: { conflitos: Conflito[] }) {
  const [filtro, setFiltro] = useState<Gravidade | ''>('');
  const lista = filtro ? conflitos.filter((c) => c.gravidade === filtro) : conflitos;
  const contar = (g: Gravidade) => conflitos.filter((c) => c.gravidade === g).length;

  return (
    <div className="es-painel">
      <div className="es-linha">
        <button type="button" className={`es-mini ${filtro === '' ? 'es-mini-principal' : ''}`} onClick={() => setFiltro('')}>
          Todos ({conflitos.length})
        </button>
        {(['ERRO', 'AVISO', 'INFO'] as Gravidade[]).map((g) => (
          <button key={g} type="button" className={`es-mini ${filtro === g ? 'es-mini-principal' : ''}`} onClick={() => setFiltro(g)}>
            {GRAVIDADE_ROTULO[g]} ({contar(g)})
          </button>
        ))}
      </div>
      {lista.length === 0 ? <p className="es-ok">Nada por aqui. 🎉</p> : <ListaDeConflitos conflitos={lista} />}
      <p className="es-dica">
        Graves (⛔) bloqueiam a publicação, a menos que você confirme conscientemente. Atenção (⚠️) e informações (ℹ️) não bloqueiam. As regras podem ser ajustadas na aba “Regras”.
      </p>
    </div>
  );
}
