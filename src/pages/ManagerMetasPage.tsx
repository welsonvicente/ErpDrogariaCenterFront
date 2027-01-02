import { useCallback, useEffect, useRef, useState } from 'react';
import { ManagerLayout } from '../components/ManagerLayout';
import { Campanhas } from '../components/metas/Campanhas';
import { mensagemDeErro } from '../components/metas/comum';
import { Configuracao } from '../components/metas/Configuracao';
import { Fechamento } from '../components/metas/Fechamento';
import { MetasDoMes } from '../components/metas/MetasDoMes';
import { Painel } from '../components/metas/Painel';
import type { Acoes } from '../components/metas/tipos';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import type { Atualizacao, MesDeMetas } from '../services/metasService';
import { metasService } from '../services/metasService';
import '../metas.css';

type Aba = 'painel' | 'metas' | 'campanhas' | 'fechamento' | 'config';

const ABAS: [Aba, string][] = [
  ['painel', '📊 Painel'],
  ['metas', '🎯 Metas'],
  ['campanhas', '🏆 Campanhas'],
  ['fechamento', '💰 Fechamento'],
  ['config', '⚙️ Configuração'],
];

const mesAtual = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 7);

/** Gestão → Equipe → Metas e Premiações. */
export function ManagerMetasPage() {
  useDocumentTitle('Metas e Premiações');
  const [competencia, setCompetencia] = useState(mesAtual);
  const [aba, setAba] = useState<Aba>('painel');
  const [mes, setMes] = useState<MesDeMetas | null>(null);
  const [erro, setErro] = useState('');
  const [atualizacao, setAtualizacao] = useState<Atualizacao | null>(null);
  /** Descarta respostas de um mês que não está mais na tela. */
  const mesNaTela = useRef(competencia);
  mesNaTela.current = competencia;

  const receber = useCallback((novo: MesDeMetas) => {
    if (novo.competencia === mesNaTela.current) setMes(novo);
  }, []);

  const carregar = useCallback(() => {
    metasService
      .mes(competencia)
      .then(receber)
      .catch((e) => setErro(mensagemDeErro(e, 'Não foi possível carregar o mês.')));
  }, [competencia, receber]);

  useEffect(() => {
    setMes(null);
    setErro('');
    carregar();
  }, [carregar]);

  const rodando = atualizacao?.situacao === 'RODANDO';
  useEffect(() => {
    if (!rodando) return;
    const relogio = setInterval(() => {
      metasService
        .atualizacao()
        .then((a) => {
          setAtualizacao(a);
          if (a.situacao !== 'RODANDO') carregar();
        })
        .catch(() => undefined);
    }, 2000);
    return () => clearInterval(relogio);
  }, [rodando, carregar]);

  const gravar = async (acao: () => Promise<MesDeMetas>) => {
    setErro('');
    try {
      receber(await acao());
      return true;
    } catch (e) {
      setErro(mensagemDeErro(e, 'Não foi possível salvar.'));
      carregar();
      return false;
    }
  };

  const acoes: Acoes = {
    mes: (corpo) => gravar(() => metasService.salvarMes(competencia, corpo)),
    linha: (id, corpo) => gravar(() => metasService.salvarLinha(competencia, id, corpo)),
    aprovar: () => gravar(() => metasService.aprovar(competencia)),
    reabrirMetas: () => gravar(() => metasService.reabrirMetas(competencia)),
    campanha: (id, corpo) => gravar(() => metasService.salvarCampanha(competencia, id, corpo)),
    removerCampanha: (id) => gravar(() => metasService.removerCampanha(competencia, id)),
    pago: (id, item, pago) => gravar(() => metasService.marcarPago(competencia, id, item, pago)),
    fechar: () => gravar(() => metasService.fechar(competencia)),
    reabrirMes: (motivo) => gravar(() => metasService.reabrirMes(competencia, motivo)),
  };

  async function atualizar() {
    setErro('');
    try {
      setAtualizacao(await metasService.atualizar(competencia));
    } catch (e) {
      setErro(mensagemDeErro(e, 'Não foi possível ler o Trier.'));
    }
  }

  return (
    <ManagerLayout>
      <div className="mt-pagina">
        <header className="mt-cabecalho">
          <div className="mt-linha">
            <input type="month" aria-label="Mês" value={competencia} onChange={(e) => e.target.value && setCompetencia(e.target.value)} />
            <button type="button" className="mt-mini" disabled={rodando || mes?.status === 'FECHADO'} onClick={atualizar}>
              {rodando ? 'Lendo…' : '🔄 Atualizar do Trier'}
            </button>
          </div>
        </header>

        <p className="mt-dica">
          {rodando
            ? atualizacao!.etapa
            : mes?.atualizadoEm
              ? `Vendas do Trier lidas em ${new Date(mes.atualizadoEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}.`
              : 'As vendas deste mês ainda não foram lidas do Trier.'}
        </p>
        {atualizacao?.situacao === 'ERRO' && <p className="mt-erro">Não deu para ler o Trier: {atualizacao.erro} Os valores abaixo são da última leitura.</p>}
        {erro && (
          <p className="mt-erro" role="alert">
            {erro}
          </p>
        )}

        <div className="mt-abas" role="tablist">
          {ABAS.map(([id, rotulo]) => (
            <button key={id} type="button" role="tab" aria-selected={aba === id} className={`mt-aba ${aba === id ? 'ativa' : ''}`} onClick={() => setAba(id)}>
              {rotulo}
            </button>
          ))}
        </div>

        {aba === 'config' ? (
          <Configuracao aoMudar={carregar} />
        ) : !mes ? (
          <p className="mt-dica">Carregando…</p>
        ) : aba === 'painel' ? (
          <Painel mes={mes} acoes={acoes} />
        ) : aba === 'metas' ? (
          <MetasDoMes mes={mes} acoes={acoes} />
        ) : aba === 'campanhas' ? (
          <Campanhas mes={mes} acoes={acoes} />
        ) : (
          <Fechamento mes={mes} acoes={acoes} />
        )}
      </div>
    </ManagerLayout>
  );
}
