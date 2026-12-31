import { useState } from 'react';
import type { FolgaDaEscala } from '../../types/folgas';
import { diaSemana, formatarData, hojeIso } from '../../utils/folgas';

interface Props {
  /** `null` enquanto carrega. */
  folgas: FolgaDaEscala[] | null;
  erro: boolean;
}

const diaCurto = (data: string) => `${diaSemana(data).slice(0, 3)}, ${data.slice(8, 10)}/${data.slice(5, 7)}`;

function diaSeguinte(data: string) {
  const d = new Date(`${data}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

function somarMes(mes: string, quantos: number) {
  const [ano, m] = mes.split('-').map(Number);
  return new Date(Date.UTC(ano, m - 1 + quantos, 15)).toISOString().slice(0, 7);
}

function nomeDoMes(mes: string) {
  return new Date(`${mes}-15T12:00:00Z`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

/** Junta dias seguidos de férias/ausência da mesma pessoa numa linha só. */
function periodosDeAusencia(folgas: FolgaDaEscala[]) {
  const periodos: { usuarioId: string; nome: string; ferias: boolean; inicio: string; fim: string; publicada: boolean }[] = [];
  const ausencias = folgas.filter((f) => f.tipo === 'AUSENCIA').sort((a, b) => a.usuarioId.localeCompare(b.usuarioId) || a.data.localeCompare(b.data));
  for (const f of ausencias) {
    const ultimo = periodos[periodos.length - 1];
    if (ultimo && ultimo.usuarioId === f.usuarioId && ultimo.ferias === f.ferias && diaSeguinte(ultimo.fim) === f.data) {
      ultimo.fim = f.data;
      ultimo.publicada = ultimo.publicada && f.publicada;
    } else periodos.push({ usuarioId: f.usuarioId, nome: f.nome, ferias: f.ferias, inicio: f.data, fim: f.data, publicada: f.publicada });
  }
  return periodos.sort((a, b) => a.inicio.localeCompare(b.inicio) || a.nome.localeCompare(b.nome, 'pt-BR'));
}

function Situacao({ erro, carregando }: { erro: boolean; carregando: boolean }) {
  if (erro) return <div className="folgas-vazio">Não foi possível carregar as folgas da escala.</div>;
  return carregando ? <div className="folgas-vazio">Carregando a escala…</div> : null;
}

/** Visão do colaborador: as próximas folgas dele nas escalas publicadas. */
export function MinhasFolgasDaEscala({ folgas, erro }: Props) {
  const [todas, setTodas] = useState(false);
  const hoje = hojeIso();
  const proximas = (folgas ?? []).filter((f) => f.tipo === 'FOLGA' && f.data >= hoje);
  const ausencias = periodosDeAusencia(folgas ?? []).filter((p) => p.fim >= hoje);
  return (
    <div className="card folgas-panel folgas-escala">
      <h3>📅 Minhas folgas pela escala</h3>
      <p className="folgas-escala-dica">São as folgas da escala publicada. Não gastam o seu banco de folgas.</p>
      <Situacao erro={erro} carregando={folgas === null} />
      {ausencias.map((p) => <div className="folgas-escala-ausencia" key={p.inicio}>{p.ferias ? '🏖️ Férias' : 'Ausência'} de <strong>{formatarData(p.inicio)}</strong> a <strong>{formatarData(p.fim)}</strong></div>)}
      {folgas && !erro && !proximas.length && !ausencias.length && <div className="folgas-vazio">Nenhuma folga sua publicada na escala.</div>}
      <div className="folgas-escala-chips">
        {(todas ? proximas : proximas.slice(0, 10)).map((f) => <span key={f.data} className="folgas-escala-chip">{diaCurto(f.data)}</span>)}
      </div>
      {proximas.length > 10 && <button type="button" className="btn-link" onClick={() => setTodas(!todas)}>{todas ? 'Mostrar menos' : `Ver as ${proximas.length} folgas`}</button>}
    </div>
  );
}

/** Visão da gestão: quem folga em cada dia do mês, com o total por pessoa. */
export function FolgasDaEquipeNaEscala({ folgas, erro }: Props) {
  const [mesEscolhido, setMesEscolhido] = useState('');
  const [pessoa, setPessoa] = useState('');
  const hoje = hojeIso();
  // Abre no mês da próxima folga: na virada do mês o atual já acabou e pareceria vazio.
  const mes = mesEscolhido || folgas?.find((f) => f.data >= hoje)?.data.slice(0, 7) || hoje.slice(0, 7);

  const pessoas = [...new Map((folgas ?? []).map((f) => [f.usuarioId, f.nome])).entries()].sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'));
  const doMes = (folgas ?? []).filter((f) => f.data.startsWith(mes) && (!pessoa || f.usuarioId === pessoa));
  const dias = new Map<string, FolgaDaEscala[]>();
  for (const f of doMes) if (f.tipo === 'FOLGA') dias.set(f.data, [...(dias.get(f.data) ?? []), f]);
  const totais = pessoas.map(([id, nome]) => ({ id, nome, total: doMes.filter((f) => f.usuarioId === id && f.tipo === 'FOLGA').length })).filter((t) => t.total > 0);
  const ausencias = periodosDeAusencia(doMes);
  const temRascunho = doMes.some((f) => !f.publicada);

  return (
    <div className="card folgas-panel folgas-escala">
      <div className="folgas-escala-topo">
        <h3>📅 Folgas pela escala</h3>
        <div className="folgas-escala-mes">
          <button type="button" aria-label="Mês anterior" onClick={() => setMesEscolhido(somarMes(mes, -1))}>‹</button>
          <strong>{nomeDoMes(mes)}</strong>
          <button type="button" aria-label="Próximo mês" onClick={() => setMesEscolhido(somarMes(mes, 1))}>›</button>
        </div>
        <select aria-label="Filtrar colaborador" value={pessoa} onChange={(e) => setPessoa(e.target.value)}>
          <option value="">Toda a equipe</option>
          {pessoas.map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}
        </select>
      </div>
      <Situacao erro={erro} carregando={folgas === null} />
      {temRascunho && <p className="folgas-escala-rascunho">Os nomes com * são de escala ainda não publicada: o colaborador não vê.</p>}
      {folgas && !erro && !doMes.length && <div className="folgas-vazio">Nenhuma folga na escala neste mês.</div>}
      {totais.length > 0 && <p className="folgas-escala-totais">{totais.map((t) => <span key={t.id}>{t.nome}: <strong>{t.total}</strong></span>)}</p>}
      {ausencias.map((p) => <div className="folgas-escala-ausencia" key={`${p.usuarioId}-${p.inicio}`}><strong>{p.nome}{p.publicada ? '' : ' *'}</strong> · {p.ferias ? '🏖️ Férias' : 'Ausência'} de {formatarData(p.inicio)} a {formatarData(p.fim)}</div>)}
      {dias.size > 0 && (
        <div className="folgas-escala-dias">
          {[...dias.entries()].map(([data, lista]) => (
            <div className={`folgas-escala-dia${data < hoje ? ' passado' : ''}${data === hoje ? ' hoje' : ''}`} key={data}>
              <span>{diaCurto(data)}</span>
              <div className="folgas-escala-chips">{lista.map((f) => <span key={f.usuarioId} className="folgas-escala-chip">{f.nome}{f.publicada ? '' : ' *'}</span>)}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
