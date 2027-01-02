import { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import type { ItemPago, MesDeMetas, PessoaDoMes } from '../../services/metasService';
import { CampoValor, dinheiro, nomeDoMes, numeroBr } from './comum';
import { gerarExcel, gerarPdf } from './impressao';
import type { Acoes } from './tipos';

function Item({ p, item, rotulo, valor, acoes }: { p: PessoaDoMes; item: ItemPago; rotulo: string; valor: number; acoes: Acoes }) {
  if (valor <= 0) return null;
  return (
    <tr>
      <td>{rotulo}</td>
      <td>{dinheiro(valor)}</td>
      <td>
        <label className="mt-marca">
          <input type="checkbox" checked={p.pagos.includes(item)} onChange={(e) => acoes.pago(p.id, item, e.target.checked)} />
          pago
        </label>
      </td>
    </tr>
  );
}

function Pessoa({ p, mes, acoes }: { p: PessoaDoMes; mes: MesDeMetas; acoes: Acoes }) {
  const aberto = mes.status === 'ABERTO';
  const [motivo, setMotivo] = useState(p.contribuicaoMotivo ?? '');
  const tudoPago = p.total > 0 && p.aPagar === 0;
  return (
    <article className="card mt-cartao">
      <header>
        <h3>
          {p.nome}
          {p.funcao === 'GESTOR' && <small> (gestor)</small>}
        </h3>
        <strong className="mt-total">{dinheiro(p.total)}</strong>
      </header>

      <table className="mt-tabela">
        <tbody>
          <Item p={p} item="comissao" rotulo="Comissão" valor={p.comissao ?? 0} acoes={acoes} />
          <Item p={p} item="premioMeta" rotulo={`Meta ${p.nivel?.toLowerCase() ?? ''}`} valor={p.premioMeta} acoes={acoes} />
          <Item p={p} item="bonus" rotulo="Bônus acima da Diamante" valor={p.bonus} acoes={acoes} />
          <Item p={p} item="campanhas" rotulo={p.campanhas.filter((c) => c.premio > 0).map((c) => `${c.nome} (${numeroBr(c.pontos)})`).join(', ')} valor={p.premioCampanhas} acoes={acoes} />
          <Item p={p} item="premioLoja" rotulo="Prêmio meta da loja" valor={p.premioLoja} acoes={acoes} />
          <Item p={p} item="contribuicao" rotulo={`Contribuição${p.contribuicaoMotivo ? `: ${p.contribuicaoMotivo}` : ''}`} valor={p.contribuicao} acoes={acoes} />
        </tbody>
      </table>

      {aberto && p.funcao === 'VENDEDOR' && (
        <div className="mt-form">
          <CampoValor rotulo="Base da comissão" valor={p.comissaoBase} aoGravar={(v) => acoes.linha(p.id, { comissaoBase: v })} />
          <CampoValor rotulo="Comissão (Trier)" valor={p.comissao} aoGravar={(v) => acoes.linha(p.id, { comissao: v })} placeholder="Falta" />
        </div>
      )}
      {aberto && (
        <details>
          <summary>Contribuição</summary>
          <label className="mt-campo">
            <span>Motivo (obrigatório)</span>
            <input value={motivo} maxLength={300} onChange={(e) => setMotivo(e.target.value)} onBlur={() => motivo !== (p.contribuicaoMotivo ?? '') && acoes.linha(p.id, { contribuicaoMotivo: motivo || null })} />
          </label>
          <CampoValor rotulo="Valor" valor={p.contribuicao || null} aoGravar={(v) => acoes.linha(p.id, { contribuicao: v, contribuicaoMotivo: motivo || null })} />
        </details>
      )}

      <div className="mt-linha mt-rodape">
        <span className="mt-dica">{tudoPago ? '✅ Tudo pago' : `Falta pagar ${dinheiro(p.aPagar)}`}</span>
        <span className="mt-linha">
          {p.total > 0 && (
            <button type="button" className="mt-mini" onClick={() => acoes.pago(p.id, 'tudo', !tudoPago)}>
              {tudoPago ? 'Desmarcar' : 'Marcar tudo pago'}
            </button>
          )}
          <button type="button" className="mt-mini" onClick={() => gerarPdf(mes, p.id)}>
            PDF
          </button>
        </span>
      </div>
    </article>
  );
}

export function Fechamento({ mes, acoes }: { mes: MesDeMetas; acoes: Acoes }) {
  const { usuario } = useAuth();
  const aberto = mes.status === 'ABERTO';
  const pessoas = mes.pessoas.filter((p) => p.noFechamento);
  // quem tem só contribuição a lançar (entregador) também precisa aparecer para digitar
  const semValor = aberto ? mes.pessoas.filter((p) => !p.noFechamento) : [];
  const temGestor = mes.pessoas.some((p) => p.funcao === 'GESTOR');
  const t = mes.totais;

  const fechar = () => window.confirm(`Fechar ${nomeDoMes(mes.competencia)}? Os valores ficam gravados e não mudam mais.`) && acoes.fechar();
  const reabrir = () => {
    const motivo = window.prompt('Motivo para reabrir o mês:');
    if (motivo) acoes.reabrirMes(motivo);
  };

  return (
    <div className="mt-coluna">
      <div className="card mt-cartao">
        <header>
          <h3>{aberto ? 'Fechamento' : `🔒 Fechado em ${new Date(mes.fechadoEm!).toLocaleDateString('pt-BR')}`}</h3>
          <strong className="mt-total">{dinheiro(t.total)}</strong>
        </header>
        <p className="mt-dica">
          Comissão {dinheiro(t.comissao)} · Prêmios {dinheiro(t.premioMeta)} · Bônus {dinheiro(t.bonus)} · Campanhas {dinheiro(t.campanhas)} · Loja {dinheiro(t.premioLoja)} · Contribuição {dinheiro(t.contribuicao)}
        </p>
        <p className="mt-dica">
          Pago {dinheiro(t.pago)} · Falta pagar <strong>{dinheiro(t.aPagar)}</strong>
        </p>
        {aberto && temGestor && (
          <div className="mt-form">
            <CampoValor rotulo="Prêmio da meta da loja (gestor)" valor={mes.premioLojaDigitado} aoGravar={(v) => acoes.mes({ premioLoja: v })} placeholder={mes.regras.premioLojaFixo !== null ? `Fixo: ${dinheiro(mes.regras.premioLojaFixo)}` : 'Em branco'} />
            <label className="mt-marca">
              <input
                type="checkbox"
                checked={mes.regras.premioLojaFixo !== null}
                disabled={mes.regras.premioLojaFixo === null && mes.premioLojaDigitado === null}
                onChange={(e) => acoes.mes({ repetirPremioLoja: e.target.checked })}
              />
              Repetir todo mês (pago quando a loja bate a meta)
            </label>
          </div>
        )}
        {aberto && mes.pendencias.length > 0 && (
          <ul className="mt-pendencias">
            {mes.pendencias.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        )}
        <div className="mt-linha">
          {aberto && (
            <button type="button" className="mt-mini mt-principal" disabled={mes.pendencias.length > 0 || !mes.metasAprovadasEm || !pessoas.length} onClick={fechar}>
              Fechar o mês
            </button>
          )}
          {!aberto && usuario?.perfil === 'ADMIN' && (
            <button type="button" className="mt-mini" onClick={reabrir}>
              Reabrir o mês
            </button>
          )}
          <button type="button" className="mt-mini" disabled={!pessoas.length} onClick={() => gerarPdf(mes)}>
            Imprimir (PDF)
          </button>
          <button type="button" className="mt-mini" disabled={!pessoas.length} onClick={() => gerarExcel(mes)}>
            Excel
          </button>
        </div>
        {aberto && !mes.metasAprovadasEm && <p className="mt-dica">Para fechar, aprove antes as metas na aba Metas.</p>}
      </div>

      <div className="mt-grade">
        {[...pessoas, ...semValor].map((p) => (
          <Pessoa key={`${p.id}-${mes.competencia}`} p={p} mes={mes} acoes={acoes} />
        ))}
      </div>
    </div>
  );
}
