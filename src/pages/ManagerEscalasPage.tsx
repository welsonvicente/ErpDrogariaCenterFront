import { useCallback, useEffect, useState } from 'react';
import { ManagerLayout } from '../components/ManagerLayout';
import { EscalaEditor } from '../components/escalas/EscalaEditor';
import { EscalaEquipe } from '../components/escalas/EscalaEquipe';
import { EscalaLista } from '../components/escalas/EscalaLista';
import { EscalaModelos } from '../components/escalas/EscalaModelos';
import { EscalaPainel } from '../components/escalas/EscalaPainel';
import { EscalaRegras } from '../components/escalas/EscalaRegras';
import { EscalaRelatorios } from '../components/escalas/EscalaRelatorios';
import { EscalaSimulador } from '../components/escalas/EscalaSimulador';
import { EscalaTrocasGestao } from '../components/escalas/EscalaTrocasGestao';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import type { ModeloTurno } from '../services/escalaService';
import { escalaService } from '../services/escalaService';
import '../escalas.css';

type Aba = 'painel' | 'escalas' | 'trocas' | 'equipe' | 'modelos' | 'regras' | 'simulador' | 'relatorios';

const ABAS: Array<{ id: Aba; rotulo: string }> = [
  { id: 'painel', rotulo: '📊 Painel' },
  { id: 'escalas', rotulo: '🗓️ Escalas' },
  { id: 'trocas', rotulo: '🔁 Trocas e pedidos' },
  { id: 'equipe', rotulo: '👥 Equipe' },
  { id: 'modelos', rotulo: '🕐 Modelos de turno' },
  { id: 'regras', rotulo: '⚙️ Regras' },
  { id: 'simulador', rotulo: '🧪 Simulador' },
  { id: 'relatorios', rotulo: '📈 Relatórios' },
];

/** Gestão → Equipe → Escalas: gera, confere, ajusta e publica as escalas; aprova trocas; simula cenários. */
export function ManagerEscalasPage() {
  useDocumentTitle('Escalas');
  const [aba, setAba] = useState<Aba>('painel');
  const [aberta, setAberta] = useState<string | null>(null);
  const [modelos, setModelos] = useState<ModeloTurno[]>([]);
  const [pendentes, setPendentes] = useState(0);
  /** Sobe a cada mudança para as listas recarregarem. */
  const [versao, setVersao] = useState(0);

  const recarregarModelos = useCallback(() => {
    escalaService
      .modelos()
      .then(setModelos)
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    recarregarModelos();
  }, [recarregarModelos]);

  useEffect(() => {
    escalaService
      .trocas('AGUARDANDO_APROVACAO')
      .then((l) => setPendentes(l.length))
      .catch(() => undefined);
  }, [versao]);

  const mudou = useCallback(() => setVersao((v) => v + 1), []);
  const irPara = (a: Aba) => {
    setAberta(null);
    setAba(a);
  };

  return (
    <ManagerLayout>
      <div className="es-pagina">
        <header className="es-cabecalho">
          <div>
            <p className="es-sobre">Equipe</p>
            <h1>Escalas</h1>
          </div>
        </header>

        <div className="es-abas" role="tablist" aria-label="Seções das escalas">
          {ABAS.map((a) => (
            <button key={a.id} type="button" role="tab" aria-selected={!aberta && aba === a.id} className={`es-aba ${!aberta && aba === a.id ? 'ativa' : ''}`} onClick={() => irPara(a.id)}>
              {a.rotulo}
              {a.id === 'trocas' && pendentes > 0 && <span className="es-contagem">{pendentes}</span>}
            </button>
          ))}
        </div>

        {aberta ? (
          <EscalaEditor id={aberta} modelos={modelos} onVoltar={() => setAberta(null)} onMudou={mudou} onAbrir={setAberta} />
        ) : (
          <>
            {aba === 'painel' && <EscalaPainel key={versao} onAbrir={setAberta} onIrPara={irPara} />}
            {aba === 'escalas' && <EscalaLista onAbrir={setAberta} versao={versao} />}
            {aba === 'trocas' && <EscalaTrocasGestao onMudou={mudou} />}
            {aba === 'equipe' && <EscalaEquipe onMudou={mudou} />}
            {aba === 'modelos' && <EscalaModelos onMudou={recarregarModelos} />}
            {aba === 'regras' && <EscalaRegras onMudou={mudou} />}
            {aba === 'simulador' && <EscalaSimulador onAbrir={setAberta} versao={versao} />}
            {aba === 'relatorios' && <EscalaRelatorios />}
          </>
        )}
      </div>
    </ManagerLayout>
  );
}
