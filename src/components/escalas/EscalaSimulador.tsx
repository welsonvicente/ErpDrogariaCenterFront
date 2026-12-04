import { useEffect, useState } from 'react';
import type { Escala, Indicadores } from '../../services/escalaService';
import { escalaService, mensagemDeErroEscala } from '../../services/escalaService';
import { fmtDataCompleta } from '../../utils/escalas';
import { EscalaLista } from './EscalaLista';

interface Linha {
  rotulo: string;
  a: number;
  b: number;
  /** menor é melhor? (faltas) ou maior é melhor (nenhuma — só neutro) */
  menorMelhor: boolean;
}

function linhasDe(a: Indicadores, b: Indicadores): Linha[] {
  return [
    { rotulo: 'Pessoas escaladas', a: a.pessoas, b: b.pessoas, menorMelhor: false },
    { rotulo: 'Horas trabalhadas', a: a.horasTrabalhadas, b: b.horasTrabalhadas, menorMelhor: false },
    { rotulo: 'Horas abaixo do mínimo', a: a.horasEmFalta, b: b.horasEmFalta, menorMelhor: true },
    { rotulo: 'Horas sem ninguém no setor', a: a.horasSemNinguem, b: b.horasSemNinguem, menorMelhor: true },
    { rotulo: 'Pessoa-horas que faltam', a: a.pessoaHorasFaltando, b: b.pessoaHorasFaltando, menorMelhor: true },
    { rotulo: 'Horas no mínimo (risco)', a: a.horasNoMinimo, b: b.horasNoMinimo, menorMelhor: true },
    { rotulo: 'Horas com reforço', a: a.horasDeReforco, b: b.horasDeReforco, menorMelhor: false },
    { rotulo: 'Horas com gente sobrando', a: a.horasComExcesso, b: b.horasComExcesso, menorMelhor: true },
    { rotulo: 'Conflitos graves', a: a.conflitos.erros, b: b.conflitos.erros, menorMelhor: true },
    { rotulo: 'Conflitos de atenção', a: a.conflitos.avisos, b: b.conflitos.avisos, menorMelhor: true },
  ];
}

/** Simulador: cenários separados da escala oficial (não notificam ninguém, nunca são publicados) e comparação lado a lado. */
export function EscalaSimulador({ onAbrir, versao }: { onAbrir: (id: string) => void; versao: number }) {
  const [sims, setSims] = useState<Escala[]>([]);
  const [oficiais, setOficiais] = useState<Escala[]>([]);
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [resultado, setResultado] = useState<{ a: Indicadores; b: Indicadores } | null>(null);
  const [erro, setErro] = useState('');
  const [comparando, setComparando] = useState(false);

  useEffect(() => {
    Promise.all([escalaService.listar({ simulacao: true }), escalaService.listar({ simulacao: false })])
      .then(([s, o]) => {
        setSims(s);
        setOficiais(o);
      })
      .catch(() => undefined);
  }, [versao]);

  const todas = [...sims, ...oficiais];

  async function comparar() {
    setErro('');
    setResultado(null);
    if (!a || !b || a === b) {
      setErro('Escolha duas escalas diferentes para comparar.');
      return;
    }
    setComparando(true);
    try {
      setResultado(await escalaService.comparar(a, b));
    } catch (e) {
      setErro(mensagemDeErroEscala(e));
    } finally {
      setComparando(false);
    }
  }

  return (
    <div className="es-painel">
      <p className="es-dica">
        Simulações são cópias de teste: você pode tirar alguém da equipe, mudar dias e ver o efeito na cobertura sem alterar a escala oficial nem avisar os colaboradores. Para usar uma simulação de verdade, abra e clique em “Usar como escala oficial”.
      </p>
      <EscalaLista simulacao onAbrir={onAbrir} versao={versao} />

      <h3>Comparar duas escalas</h3>
      <div className="es-filtros">
        <div className="field">
          <label htmlFor="cmp-a">Escala A</label>
          <select id="cmp-a" value={a} onChange={(e) => setA(e.target.value)}>
            <option value="">Escolha…</option>
            {todas.map((e) => (
              <option key={e.id} value={e.id}>
                {e.simulacao ? '[simulação] ' : ''}
                {e.nome} ({fmtDataCompleta(e.dataInicio)})
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="cmp-b">Escala B</label>
          <select id="cmp-b" value={b} onChange={(e) => setB(e.target.value)}>
            <option value="">Escolha…</option>
            {todas.map((e) => (
              <option key={e.id} value={e.id}>
                {e.simulacao ? '[simulação] ' : ''}
                {e.nome} ({fmtDataCompleta(e.dataInicio)})
              </option>
            ))}
          </select>
        </div>
        <button type="button" className="btn-primary" disabled={comparando} onClick={comparar}>
          {comparando ? 'Comparando…' : 'Comparar'}
        </button>
      </div>
      {erro && (
        <p className="es-erro" role="alert">
          {erro}
        </p>
      )}
      {resultado && (
        <div className="es-rolagem">
          <table className="es-tabela">
            <thead>
              <tr>
                <th>Indicador</th>
                <th className="num">A: {resultado.a.escala.nome}</th>
                <th className="num">B: {resultado.b.escala.nome}</th>
                <th className="num">Diferença (B − A)</th>
              </tr>
            </thead>
            <tbody>
              {linhasDe(resultado.a, resultado.b).map((l) => {
                const dif = Math.round((l.b - l.a) * 10) / 10;
                const melhor = dif === 0 ? '' : l.menorMelhor ? (dif < 0 ? 'ok' : 'ruim') : '';
                return (
                  <tr key={l.rotulo}>
                    <td>{l.rotulo}</td>
                    <td className="num">{l.a}</td>
                    <td className="num">{l.b}</td>
                    <td className="num" style={{ fontWeight: 700, color: melhor === 'ok' ? '#2f5a00' : melhor === 'ruim' ? '#b3141f' : undefined }}>
                      {dif > 0 ? `+${dif}` : dif}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {resultado && <p className="es-dica">Verde = B ficou melhor que A nesse indicador; vermelho = ficou pior. Períodos diferentes podem ter tamanhos diferentes, compare com cuidado.</p>}
    </div>
  );
}
