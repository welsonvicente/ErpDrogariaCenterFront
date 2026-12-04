import { useCallback, useEffect, useState } from 'react';
import type { Conflito, StatusTroca, Troca } from '../../services/escalaService';
import { ROTULO_STATUS_TROCA, ROTULO_TROCA, conflitosDoErro, escalaService, mensagemDeErroEscala } from '../../services/escalaService';
import { fmtDataCompleta } from '../../utils/escalas';
import { ListaDeConflitos } from './EscalaConflitos';
import { Modal } from './Modal';

const FILTROS: Array<[StatusTroca | '', string]> = [
  ['AGUARDANDO_APROVACAO', 'Esperando decisão'],
  ['AGUARDANDO_COLEGA', 'Esperando o colega'],
  ['APROVADA', 'Aprovadas'],
  ['RECUSADA', 'Recusadas'],
  ['CANCELADA', 'Canceladas'],
  ['', 'Todas'],
];

export function descricaoDaTroca(t: Troca): string {
  const quando = t.dataDestino ? `${fmtDataCompleta(t.dataOrigem)} ⇄ ${fmtDataCompleta(t.dataDestino)}` : fmtDataCompleta(t.dataOrigem);
  const horas = t.inicioDesejado && t.fimDesejado ? ` · quer ${t.inicioDesejado}–${t.fimDesejado}` : '';
  const com = t.destinatarioNome ? ` com ${t.destinatarioNome}` : '';
  return `${quando}${com}${horas}`;
}

/** Pedidos dos colaboradores: o gerente aprova ou recusa (a aprovação revalida a escala e avisa se criar conflitos). */
export function EscalaTrocasGestao({ onMudou }: { onMudou: () => void }) {
  const [filtro, setFiltro] = useState<StatusTroca | ''>('AGUARDANDO_APROVACAO');
  const [lista, setLista] = useState<Troca[] | null>(null);
  const [erro, setErro] = useState('');
  const [decidindo, setDecidindo] = useState<{ troca: Troca; aprovar: boolean } | null>(null);

  const carregar = useCallback(async () => {
    try {
      setLista(await escalaService.trocas(filtro || undefined));
      setErro('');
    } catch (e) {
      setErro(mensagemDeErroEscala(e));
    }
  }, [filtro]);
  useEffect(() => {
    setLista(null);
    void carregar();
  }, [carregar]);

  return (
    <div className="es-painel">
      <div className="es-linha">
        {FILTROS.map(([k, rotulo]) => (
          <button key={rotulo} type="button" className={`es-mini ${filtro === k ? 'es-mini-principal' : ''}`} onClick={() => setFiltro(k)}>
            {rotulo}
          </button>
        ))}
      </div>
      {erro && <p className="es-erro">{erro}</p>}
      {!lista && !erro && <p className="es-dica">Carregando…</p>}
      {lista && lista.length === 0 && <p className="es-dica">Nenhum pedido nesta lista.</p>}
      <div className="me-cards">
        {(lista ?? []).map((t) => (
          <div key={t.id} className={`me-pedido ${t.status === 'AGUARDANDO_APROVACAO' ? 'pendente' : ''}`}>
            <div className="es-linha">
              <strong>
                {ROTULO_TROCA[t.tipo]} — {t.solicitanteNome}
              </strong>
              <span className="es-selo">{ROTULO_STATUS_TROCA[t.status]}</span>
              <small style={{ color: 'var(--ink-soft)' }}>pedido em {new Date(t.criadoEm).toLocaleDateString('pt-BR')}</small>
            </div>
            <span>{descricaoDaTroca(t)}</span>
            {t.motivo && <small style={{ color: 'var(--ink-soft)' }}>Motivo: {t.motivo}</small>}
            {t.respostaColega && (
              <small style={{ color: 'var(--ink-soft)' }}>
                {t.destinatarioNome ?? 'Colega'} {t.respostaColega === 'ACEITOU' ? 'aceitou' : 'recusou'}.
              </small>
            )}
            {t.decididoPorNome && (
              <small style={{ color: 'var(--ink-soft)' }}>
                Decidido por {t.decididoPorNome}
                {t.decisaoMotivo ? `: ${t.decisaoMotivo}` : ''}
              </small>
            )}
            {t.status === 'AGUARDANDO_APROVACAO' && (
              <div className="es-linha">
                <button type="button" className="es-mini es-mini-principal" onClick={() => setDecidindo({ troca: t, aprovar: true })}>
                  Aprovar
                </button>
                <button type="button" className="es-mini es-mini-perigo" onClick={() => setDecidindo({ troca: t, aprovar: false })}>
                  Recusar
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      {decidindo && (
        <ModalDecisao
          troca={decidindo.troca}
          aprovar={decidindo.aprovar}
          onFechar={() => setDecidindo(null)}
          onFeito={async () => {
            setDecidindo(null);
            await carregar();
            onMudou();
          }}
        />
      )}
    </div>
  );
}

function ModalDecisao({ troca, aprovar, onFechar, onFeito }: { troca: Troca; aprovar: boolean; onFechar: () => void; onFeito: () => Promise<void> }) {
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState('');
  const [conflitos, setConflitos] = useState<Conflito[] | null>(null);
  const [salvando, setSalvando] = useState(false);

  async function enviar(confirmar: boolean) {
    setErro('');
    setSalvando(true);
    try {
      await escalaService.decidirTroca(troca.id, { aprovar, motivo: motivo.trim() || undefined, confirmarConflitos: confirmar });
      await onFeito();
    } catch (e) {
      const c = conflitosDoErro(e);
      if (c) setConflitos(c.conflitos);
      else setErro(mensagemDeErroEscala(e));
      setSalvando(false);
    }
  }

  return (
    <Modal titulo={`${aprovar ? 'Aprovar' : 'Recusar'}: ${ROTULO_TROCA[troca.tipo]} de ${troca.solicitanteNome}`} onFechar={onFechar} largo>
      <p className="es-dica">{descricaoDaTroca(troca)}</p>
      {troca.conflitos && troca.conflitos.length > 0 && !conflitos && (
        <div>
          <strong style={{ fontSize: 13 }}>Conferência feita quando o pedido foi criado</strong>
          <ListaDeConflitos conflitos={troca.conflitos} limite={8} />
        </div>
      )}
      {conflitos && (
        <div className="es-aviso-publicar">
          <p style={{ margin: '0 0 8px' }}>
            <strong>Aprovar cria conflitos na escala.</strong> Confira e decida se aprova mesmo assim.
          </p>
          <ListaDeConflitos conflitos={conflitos} limite={10} />
        </div>
      )}
      <div className="field">
        <label htmlFor="dec-motivo">{aprovar ? 'Observação (opcional)' : 'Motivo da recusa (aparece para o colaborador)'}</label>
        <input id="dec-motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={300} />
      </div>
      {erro && (
        <p className="es-erro" role="alert">
          {erro}
        </p>
      )}
      <div className="es-modal-acoes">
        <button type="button" className="btn-ghost" onClick={onFechar}>
          Cancelar
        </button>
        <button type="button" className="btn-primary" disabled={salvando} onClick={() => enviar(!!conflitos)}>
          {conflitos ? 'Aprovar mesmo assim' : aprovar ? 'Aprovar' : 'Recusar'}
        </button>
      </div>
    </Modal>
  );
}
