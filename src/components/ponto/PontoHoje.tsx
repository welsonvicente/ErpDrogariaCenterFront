import { useCallback, useEffect, useState } from 'react';
import { formatarMinutos, mensagemDeErroPonto, pontoService, ROTULO_TIPO, type PessoaHoje } from '../../services/pontoService';
import { formatarDia } from '../../utils/ponto/formatar';
import { FotoDaBatida } from './FotoDaBatida';

/** O dia de hoje: cada pessoa habilitada, o que já bateu e a última batida. Atualiza sozinho a cada 30 s. */
export function PontoHoje() {
  const [dados, setDados] = useState<{ dia: string; pessoas: PessoaHoje[] } | null>(null);
  const [erro, setErro] = useState('');
  const [foto, setFoto] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    try {
      setDados(await pontoService.hoje());
      setErro('');
    } catch (e) {
      setErro(mensagemDeErroPonto(e));
    }
  }, []);
  useEffect(() => {
    void carregar();
    const intervalo = window.setInterval(() => void carregar(), 30000);
    return () => window.clearInterval(intervalo);
  }, [carregar]);

  if (!dados) return <p className="pt-dica">{erro || 'Carregando…'}</p>;
  const bateram = dados.pessoas.filter((p) => p.batidas.length > 0).length;

  return (
    <section className="card pt-painel">
      <div className="pt-titulo">
        <h2>Hoje — {formatarDia(dados.dia)}</h2>
        <span className="pt-selo">
          {bateram} de {dados.pessoas.length} já bateram
        </span>
      </div>
      {erro && (
        <p className="error-text" role="alert">
          {erro}
        </p>
      )}
      {dados.pessoas.length === 0 ? (
        <p className="pt-dica">Ninguém está habilitado ainda. Vá em “Equipe” para escolher rosto ou digital e cadastrar a biometria.</p>
      ) : (
        <ul className="pt-hoje">
          {dados.pessoas.map((p) => {
            const validas = p.batidas.filter((b) => !b.cancelada);
            return (
              <li key={p.usuarioId} className={`pt-hoje-item ${validas.length === 0 ? 'sem' : ''}`}>
                <div className="pt-hoje-nome">
                  <span className="pt-avatar">{p.icone}</span>
                  <div>
                    <strong>{p.nome}</strong>
                    <small>{p.ultima ? `${ROTULO_TIPO[p.ultima.tipo]} às ${p.ultima.hora}` : 'Ainda não bateu o ponto'}</small>
                  </div>
                </div>
                <div className="pt-hoje-batidas">
                  {p.batidas.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      className={`pt-chip ${b.cancelada ? 'cancelada' : ''}`}
                      title={`${ROTULO_TIPO[b.tipo]} · NSR ${b.nsr}${b.temFoto ? ' · ver foto' : ''}`}
                      onClick={() => b.temFoto && setFoto(b.id)}
                      disabled={!b.temFoto}
                    >
                      {b.hora} {b.temFoto && '📷'}
                    </button>
                  ))}
                </div>
                <div className="pt-hoje-horas">
                  <strong>{formatarMinutos(p.minutos)}</strong>
                  {p.incompleto && validas.length > 0 && <small className="pt-alerta">em andamento / incompleto</small>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {foto && <FotoDaBatida id={foto} onFechar={() => setFoto(null)} />}
    </section>
  );
}
