import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { ModeloTurno } from '../../services/escalaService';
import { DIAS_SEMANA, escalaService, mensagemDeErroEscala } from '../../services/escalaService';
import { Modal } from './Modal';

type Rascunho = Omit<ModeloTurno, 'id'> & { id?: string };
const NOVO: Rascunho = { nome: '', inicio: '07:00', fim: '15:20', intervaloMin: 60, dias: [], ativo: true };

/** Modelos de turno (Manhã, Tarde, Domingo…): o gerador escolhe entre eles; o gerente também pode aplicá-los ao editar um dia. */
export function EscalaModelos({ onMudou }: { onMudou: () => void }) {
  const [lista, setLista] = useState<ModeloTurno[] | null>(null);
  const [erro, setErro] = useState('');
  const [editando, setEditando] = useState<Rascunho | null>(null);

  const carregar = useCallback(async () => {
    try {
      setLista(await escalaService.modelos());
      setErro('');
    } catch (e) {
      setErro(mensagemDeErroEscala(e));
    }
  }, []);
  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function remover(m: ModeloTurno) {
    if (!window.confirm(`Remover o modelo “${m.nome}”? Escalas já geradas não mudam.`)) return;
    try {
      await escalaService.removerModelo(m.id);
      await carregar();
      onMudou();
    } catch (e) {
      setErro(mensagemDeErroEscala(e));
    }
  }

  if (!lista && !erro) return <p className="es-dica">Carregando…</p>;

  return (
    <div className="es-painel">
      <div className="es-titulo">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxWidth: 640 }}>
        <p className="es-dica">
          Cada modelo é um horário de trabalho com o tempo de intervalo. “Dias” limita em quais dias da semana ele pode ser usado (vazio = todos). Na próxima geração o sistema passa a considerar as mudanças.
        </p>
        <p className="es-dica">
          <strong>Domingo:</strong> quando a loja abre em dois períodos (ex.: 08–12 e 15–20), todos que trabalham no domingo fazem o mesmo horário da loja, com o almoço no intervalo entre os períodos, qualquer que seja o horário da semana. Os modelos de domingo abaixo não são usados nesse caso. As horas a mais do domingo são descontadas dos outros dias da mesma semana.
        </p>
        </div>
        <button type="button" className="btn-primary" onClick={() => setEditando({ ...NOVO })}>
          Novo modelo
        </button>
      </div>
      {erro && <p className="es-erro">{erro}</p>}
      <div className="es-rolagem">
        <table className="es-tabela">
          <thead>
            <tr>
              <th>Nome</th>
              <th>Horário</th>
              <th className="num">Intervalo</th>
              <th>Dias</th>
              <th>Situação</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {(lista ?? []).map((m) => (
              <tr key={m.id} className={m.ativo ? '' : 'es-inativo'}>
                <td>
                  <strong>{m.nome}</strong>
                </td>
                <td>
                  {m.inicio} às {m.fim}
                </td>
                <td className="num">{m.intervaloMin} min</td>
                <td>{m.dias.length === 0 ? 'todos' : m.dias.map((d) => DIAS_SEMANA[d]).join(', ')}</td>
                <td>{m.ativo ? 'ativo' : 'desativado'}</td>
                <td className="num">
                  <div className="es-linha" style={{ justifyContent: 'flex-end' }}>
                    <button type="button" className="es-mini" onClick={() => setEditando({ ...m })}>
                      Editar
                    </button>
                    <button type="button" className="es-mini es-mini-perigo" onClick={() => remover(m)}>
                      Remover
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editando && (
        <ModalModelo
          modelo={editando}
          onFechar={() => setEditando(null)}
          onSalvo={async () => {
            setEditando(null);
            await carregar();
            onMudou();
          }}
        />
      )}
    </div>
  );
}

function ModalModelo({ modelo, onFechar, onSalvo }: { modelo: Rascunho; onFechar: () => void; onSalvo: () => Promise<void> }) {
  const [m, setM] = useState<Rascunho>(modelo);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    setSalvando(true);
    try {
      const corpo = { nome: m.nome.trim(), inicio: m.inicio, fim: m.fim, intervaloMin: m.intervaloMin, dias: m.dias, ativo: m.ativo };
      if (m.id) await escalaService.atualizarModelo(m.id, corpo);
      else await escalaService.criarModelo(corpo);
      await onSalvo();
    } catch (e2) {
      setErro(mensagemDeErroEscala(e2));
      setSalvando(false);
    }
  }

  return (
    <Modal titulo={m.id ? 'Editar modelo de turno' : 'Novo modelo de turno'} onFechar={onFechar}>
      <form onSubmit={salvar} className="es-painel">
        <div className="field">
          <label htmlFor="mt-nome">Nome</label>
          <input id="mt-nome" value={m.nome} onChange={(e) => setM({ ...m, nome: e.target.value })} maxLength={60} required placeholder="Ex.: Manhã" />
        </div>
        <div className="es-campos">
          <div className="field">
            <label htmlFor="mt-ini">Entrada</label>
            <input id="mt-ini" type="time" value={m.inicio} onChange={(e) => setM({ ...m, inicio: e.target.value })} required />
          </div>
          <div className="field">
            <label htmlFor="mt-fim">Saída</label>
            <input id="mt-fim" type="time" value={m.fim} onChange={(e) => setM({ ...m, fim: e.target.value })} required />
          </div>
          <div className="field">
            <label htmlFor="mt-int">Intervalo (min)</label>
            <input id="mt-int" type="number" min={0} max={300} step={5} value={m.intervaloMin} onChange={(e) => setM({ ...m, intervaloMin: Number(e.target.value) })} required />
          </div>
        </div>
        <div className="field">
          <label>Dias em que pode ser usado</label>
          <div className="es-dias-sel">
            {DIAS_SEMANA.map((d, i) => (
              <label key={d} className={m.dias.includes(i) ? 'ativo' : ''}>
                <input type="checkbox" checked={m.dias.includes(i)} onChange={() => setM({ ...m, dias: m.dias.includes(i) ? m.dias.filter((x) => x !== i) : [...m.dias, i].sort() })} />
                {d}
              </label>
            ))}
          </div>
        </div>
        <label className="es-check">
          <input type="checkbox" checked={m.ativo} onChange={(e) => setM({ ...m, ativo: e.target.checked })} />
          <span>Ativo</span>
        </label>
        {erro && (
          <p className="es-erro" role="alert">
            {erro}
          </p>
        )}
        <div className="es-modal-acoes">
          <button type="button" className="btn-ghost" onClick={onFechar}>
            Cancelar
          </button>
          <button type="submit" className="btn-primary" disabled={salvando}>
            {salvando ? 'Salvando…' : 'Salvar'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
