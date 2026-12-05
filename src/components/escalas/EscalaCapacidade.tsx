import { useEffect, useState } from 'react';
import type { CapacidadeEquipe, ModeloEscala, VeredictoCapacidade } from '../../services/escalaService';
import { ROTULO_SETOR_CURTO, escalaService, mensagemDeErroEscala } from '../../services/escalaService';
import { fmtDataCompleta, fmtMinutos } from '../../utils/escalas';

const SELO: Record<VeredictoCapacidade, { icone: string; rotulo: string }> = {
  FOLGADA: { icone: '✅', rotulo: 'Dá conta' },
  JUSTA: { icone: '⚠️', rotulo: 'Dá por pouco' },
  INSUFICIENTE: { icone: '⛔', rotulo: 'Não dá conta' },
};

interface Props {
  inicio: string;
  fim: string;
  modelo?: ModeloEscala | '';
  /** Abre já com os detalhes por setor aparecendo. */
  aberto?: boolean;
}

/** "A equipe dá conta?": diz, antes de gerar, se a equipe cadastrada cobre o que a loja exige no período. */
export function EscalaCapacidade({ inicio, fim, modelo, aberto = false }: Props) {
  const [dados, setDados] = useState<CapacidadeEquipe | null>(null);
  const [erro, setErro] = useState('');
  const [detalhes, setDetalhes] = useState(aberto);

  useEffect(() => {
    if (!inicio || !fim || fim < inicio) return;
    let vivo = true;
    // espera o gerente terminar de mexer nas datas antes de consultar
    const espera = setTimeout(() => {
      escalaService
        .capacidade(inicio, fim, modelo || undefined)
        .then((d) => vivo && (setDados(d), setErro('')))
        .catch((e) => vivo && (setErro(mensagemDeErroEscala(e)), setDados(null)));
    }, 350);
    return () => {
      vivo = false;
      clearTimeout(espera);
    };
  }, [inicio, fim, modelo]);

  if (erro) return <p className="es-dica">Não consegui conferir a equipe agora: {erro}</p>;
  if (!dados) return <p className="es-dica">Conferindo se a equipe dá conta…</p>;

  const selo = SELO[dados.veredicto];
  return (
    <section className={`es-capacidade ${dados.veredicto.toLowerCase()}`} aria-label="A equipe dá conta?">
      <header>
        <strong>
          <span aria-hidden="true">{selo.icone}</span> A equipe dá conta? {selo.rotulo}.
        </strong>
        <button type="button" className="es-link" onClick={() => setDetalhes((d) => !d)} aria-expanded={detalhes}>
          {detalhes ? 'esconder detalhes' : 'ver por setor'}
        </button>
      </header>
      <small className="es-dica">Conferido de {fmtDataCompleta(dados.inicio)} a {fmtDataCompleta(dados.fim)}.</small>
      <p>{dados.resumo}</p>
      {dados.pessoas > 0 && (
        <div className="es-capacidade-barra" role="img" aria-label={`A loja exige ${fmtMinutos(dados.demandaMin)}; a equipe entrega ${fmtMinutos(dados.capacidadeMin)}`}>
          <span style={{ width: `${Math.min(100, (dados.capacidadeMin / Math.max(1, dados.demandaMin)) * 100)}%` }} />
        </div>
      )}
      {detalhes && (
        <ul className="es-capacidade-setores">
          {dados.setores.map((s) => (
            <li key={s.setor} className={s.veredicto.toLowerCase()}>
              <span aria-hidden="true">{SELO[s.veredicto].icone}</span> <b>{ROTULO_SETOR_CURTO[s.setor]}</b>
              <span className="es-capacidade-num">
                {s.pessoas} pessoa(s) · precisa de {fmtMinutos(s.demandaMin)} · equipe entrega {fmtMinutos(s.capacidadeMin)}
              </span>
              <small>{s.mensagem}</small>
            </li>
          ))}
        </ul>
      )}
      {dados.observacoes.length > 0 && (
        <ul className="es-capacidade-obs">
          {dados.observacoes.map((o, i) => (
            <li key={i}>{o}</li>
          ))}
        </ul>
      )}
      <p className="es-dica">É uma conferência de capacidade: ela mostra se faltam horas ou pessoas, mas o encaixe exato dos horários só aparece depois de gerar.</p>
    </section>
  );
}
