import { useEffect, useState } from 'react';
import type { Escala, Indicadores, Setor, Troca } from '../../services/escalaService';
import { ROTULO_SETOR_CURTO, ROTULO_STATUS, SETORES, escalaService, mensagemDeErroEscala } from '../../services/escalaService';
import { fmtDataCompleta, hojeISO } from '../../utils/escalas';

interface Props {
  onAbrir: (id: string) => void;
  onIrPara: (aba: 'escalas' | 'trocas' | 'equipe' | 'simulador') => void;
}

/** Escolhe a escala que o gerente mais provavelmente quer ver agora: a publicada que cobre hoje, senão a próxima, senão a mais recente. */
export function escalaEmDestaque(escalas: Escala[], hoje: string): Escala | undefined {
  const oficiais = escalas.filter((e) => !e.simulacao && e.status !== 'ARQUIVADA');
  const publicadas = oficiais.filter((e) => e.status === 'PUBLICADA');
  return (
    publicadas.find((e) => e.dataInicio <= hoje && e.dataFim >= hoje) ??
    [...oficiais].filter((e) => e.dataFim >= hoje).sort((a, b) => a.dataInicio.localeCompare(b.dataInicio))[0] ??
    [...oficiais].sort((a, b) => b.dataFim.localeCompare(a.dataFim))[0]
  );
}

function Barra({ rotulo, valor, total, classe }: { rotulo: string; valor: number; total: number; classe?: string }) {
  const pct = total > 0 ? Math.min(100, Math.round((valor / total) * 100)) : 0;
  return (
    <div className="es-barra">
      <span>{rotulo}</span>
      <div className="es-barra-trilho" aria-hidden="true">
        <div className={`es-barra-valor ${classe ?? ''}`} style={{ width: `${pct}%` }} />
      </div>
      <small>{valor}h</small>
    </div>
  );
}

/** Visão rápida do gerente: situação da escala em destaque, cobertura por setor, trocas esperando decisão. */
export function EscalaPainel({ onAbrir, onIrPara }: Props) {
  const [escalas, setEscalas] = useState<Escala[] | null>(null);
  const [ind, setInd] = useState<Indicadores | null>(null);
  const [trocas, setTrocas] = useState<Troca[]>([]);
  const [erro, setErro] = useState('');

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const [lista, pend] = await Promise.all([escalaService.listar({ simulacao: false }), escalaService.trocas('AGUARDANDO_APROVACAO')]);
        if (!vivo) return;
        setEscalas(lista);
        setTrocas(pend);
        const foco = escalaEmDestaque(lista, hojeISO());
        if (foco) {
          const i = await escalaService.indicadores(foco.id);
          if (vivo) setInd(i);
        }
      } catch (e) {
        if (vivo) setErro(mensagemDeErroEscala(e));
      }
    })();
    return () => {
      vivo = false;
    };
  }, []);

  if (erro) return <p className="es-erro">{erro}</p>;
  if (!escalas) return <p className="es-dica">Carregando…</p>;

  const foco = escalaEmDestaque(escalas, hojeISO());
  const rascunhos = escalas.filter((e) => e.status === 'RASCUNHO').length;

  if (!foco) {
    return (
      <div className="es-painel">
        <p className="es-dica">Ainda não há nenhuma escala. Cadastre a equipe na aba “Equipe” e gere a primeira na aba “Escalas”.</p>
        <div className="es-linha">
          <button type="button" className="btn-primary" onClick={() => onIrPara('equipe')}>
            Configurar a equipe
          </button>
          <button type="button" className="btn-ghost" onClick={() => onIrPara('escalas')}>
            Gerar a primeira escala
          </button>
        </div>
      </div>
    );
  }

  const totalHoras = (s: Setor) => {
    const m = ind?.porSetor[s];
    return m ? m.horasEmFalta + m.horasNoMinimo + m.horasDeReforco + m.horasComExcesso : 0;
  };

  return (
    <div className="es-painel">
      <div className="es-titulo">
        <div>
          <p className="es-sobre">Escala em destaque</p>
          <h2 style={{ fontSize: 20 }}>{foco.nome}</h2>
          <p className="es-dica">
            {fmtDataCompleta(foco.dataInicio)} a {fmtDataCompleta(foco.dataFim)} · <span className={`es-selo ${foco.status.toLowerCase()}`}>{ROTULO_STATUS[foco.status]}</span>
          </p>
        </div>
        <button type="button" className="btn-primary" onClick={() => onAbrir(foco.id)}>
          Abrir escala
        </button>
      </div>

      {ind && (
        <>
          <div className="es-cartoes">
            <div className="es-cartao">
              <strong>{ind.pessoas}</strong>
              <span>pessoas escaladas</span>
            </div>
            <div className="es-cartao">
              <strong>{ind.horasTrabalhadas}h</strong>
              <span>horas no período</span>
            </div>
            <div className={`es-cartao ${ind.horasEmFalta > 0 ? 'alerta' : ''}`}>
              <strong>{ind.horasEmFalta}</strong>
              <span>horas com setor abaixo do mínimo</span>
            </div>
            <div className={`es-cartao ${ind.horasSemNinguem > 0 ? 'alerta' : ''}`}>
              <strong>{ind.horasSemNinguem}</strong>
              <span>horas sem ninguém em algum setor</span>
            </div>
            <div className={`es-cartao ${ind.conflitos.erros > 0 ? 'alerta' : ind.conflitos.avisos > 0 ? 'atencao' : ''}`}>
              <strong>{ind.conflitos.erros}</strong>
              <span>
                conflitos graves ({ind.conflitos.avisos} de atenção)
              </span>
            </div>
            <div className={`es-cartao ${trocas.length > 0 ? 'atencao' : ''}`}>
              <strong>{trocas.length}</strong>
              <span>pedidos esperando decisão</span>
            </div>
          </div>

          <div className="es-painel">
            <h3>Cobertura por setor (horas de funcionamento)</h3>
            {SETORES.map((s) => {
              const m = ind.porSetor[s];
              const total = totalHoras(s);
              return (
                <div key={s} className="es-painel" style={{ gap: 4 }}>
                  <strong style={{ fontSize: 13 }}>{ROTULO_SETOR_CURTO[s]}</strong>
                  <Barra rotulo="Faltando" valor={m.horasEmFalta} total={total} classe="ruim" />
                  <Barra rotulo="No mínimo" valor={m.horasNoMinimo} total={total} classe="meio" />
                  <Barra rotulo="Reforço" valor={m.horasDeReforco} total={total} />
                  <Barra rotulo="Sobrando" valor={m.horasComExcesso} total={total} />
                </div>
              );
            })}
            <p className="es-dica">Faltando = menos gente que o mínimo. No mínimo = qualquer ausência deixa o setor descoberto. Sobrando = mais gente que o necessário (dá para dar folga ou mover para outro setor).</p>
          </div>
        </>
      )}

      <div className="es-linha">
        {trocas.length > 0 && (
          <button type="button" className="btn-ghost" onClick={() => onIrPara('trocas')}>
            Ver {trocas.length} pedido(s) esperando decisão
          </button>
        )}
        {rascunhos > 0 && (
          <button type="button" className="btn-ghost" onClick={() => onIrPara('escalas')}>
            {rascunhos} rascunho(s) ainda não publicado(s)
          </button>
        )}
        <button type="button" className="btn-ghost" onClick={() => onIrPara('simulador')}>
          Testar um cenário no simulador
        </button>
      </div>
    </div>
  );
}
