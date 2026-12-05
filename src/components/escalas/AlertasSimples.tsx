import { useState } from 'react';
import type { Conflito, ResumoColaborador } from '../../services/escalaService';
import { construirAlertas, type AlertaSimples, type NivelAlerta } from '../../utils/escalasAlertas';

const ICONE: Record<NivelAlerta, string> = { grave: '⛔', atencao: '⚠️', info: 'ℹ️' };
const ROTULO: Record<NivelAlerta, string> = { grave: 'Precisa resolver', atencao: 'Vale conferir', info: 'Só para saber' };

function Cartao({ alerta }: { alerta: AlertaSimples }) {
  return (
    <details className={`es-alerta ${alerta.nivel}`}>
      <summary>
        <span aria-hidden="true">{ICONE[alerta.nivel]}</span> <strong>{alerta.titulo}</strong>
      </summary>
      <ul>
        {alerta.linhas.map((l, i) => (
          <li key={i}>{l}</li>
        ))}
      </ul>
      {alerta.dica && <p className="es-alerta-dica">💡 {alerta.dica}</p>}
    </details>
  );
}

interface Props {
  conflitos: Conflito[];
  colaboradores: ResumoColaborador[];
  /** Abre a aba com a lista técnica completa. */
  onVerTodos?: () => void;
}

/** O que precisa de atenção na escala, em poucas frases: no topo do editor, antes de publicar. */
export function AlertasSimples({ conflitos, colaboradores, onVerTodos }: Props) {
  const [verMenores, setVerMenores] = useState(false);
  const alertas = construirAlertas(conflitos, colaboradores);
  const importantes = alertas.filter((a) => a.nivel !== 'info');
  const menores = alertas.filter((a) => a.nivel === 'info');

  // sem nada a mostrar, a faixa verde de GarantiaCobertura (logo acima) já diz que está tudo certo
  if (alertas.length === 0) return null;

  return (
    <section className="es-alertas" aria-label="Pontos de atenção da escala">
      <header>
        <strong>{importantes.length > 0 ? `${importantes.length} ponto(s) para você olhar` : 'Só avisos menores'}</strong>
        {onVerTodos && (
          <button type="button" className="es-link" onClick={onVerTodos}>
            ver a lista completa
          </button>
        )}
      </header>
      {importantes.length === 0 && <p className="es-ok">Nenhum problema grave. 🎉</p>}
      {(['grave', 'atencao'] as NivelAlerta[]).map((nivel) => {
        const doNivel = importantes.filter((a) => a.nivel === nivel);
        if (doNivel.length === 0) return null;
        return (
          <div key={nivel} className="es-alertas-grupo">
            <small>{ROTULO[nivel]}</small>
            {doNivel.map((a) => (
              <Cartao key={a.id} alerta={a} />
            ))}
          </div>
        );
      })}
      {menores.length > 0 && (
        <div className="es-alertas-grupo">
          <button type="button" className="es-link" onClick={() => setVerMenores((v) => !v)} aria-expanded={verMenores}>
            {verMenores ? 'Esconder' : 'Mostrar'} {menores.length} aviso(s) menor(es)
          </button>
          {verMenores && menores.map((a) => <Cartao key={a.id} alerta={a} />)}
        </div>
      )}
    </section>
  );
}
