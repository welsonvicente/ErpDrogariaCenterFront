import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { ManagerLayout } from '../components/ManagerLayout';
import { PontoAparelhos } from '../components/ponto/PontoAparelhos';
import { PontoConfiguracao } from '../components/ponto/PontoConfig';
import { PontoEquipe } from '../components/ponto/PontoEquipe';
import { PontoEspelho } from '../components/ponto/PontoEspelho';
import { PontoHoje } from '../components/ponto/PontoHoje';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import '../ponto.css';

type Aba = 'hoje' | 'espelho' | 'equipe' | 'aparelhos' | 'regras';

const ABAS: Array<{ id: Aba; rotulo: string }> = [
  { id: 'hoje', rotulo: '📋 Hoje' },
  { id: 'espelho', rotulo: '🗓️ Espelho do mês' },
  { id: 'equipe', rotulo: '👥 Equipe e biometria' },
  { id: 'aparelhos', rotulo: '💻 Aparelhos' },
  { id: 'regras', rotulo: '⚙️ Regras' },
];

/** Gestão → Equipe → Ponto: quem bateu hoje, o espelho do mês, o cadastro de rosto/digital, os aparelhos e as regras. */
export function ManagerPontoPage() {
  useDocumentTitle('Controle de ponto');
  const { orgSlug = '' } = useParams<{ orgSlug: string }>();
  const [aba, setAba] = useState<Aba>('hoje');

  return (
    <ManagerLayout>
      <div className="pt-pagina">
        <header className="pt-cabecalho">
          <div>
            <p className="pt-sobre">Equipe</p>
            <h1>Controle de ponto</h1>
          </div>
        </header>
        <div className="pt-abas" role="tablist" aria-label="Seções do controle de ponto">
          {ABAS.map((a) => (
            <button key={a.id} type="button" role="tab" aria-selected={aba === a.id} className={`pt-aba ${aba === a.id ? 'ativa' : ''}`} onClick={() => setAba(a.id)}>
              {a.rotulo}
            </button>
          ))}
        </div>
        {aba === 'hoje' && <PontoHoje />}
        {aba === 'espelho' && <PontoEspelho />}
        {aba === 'equipe' && <PontoEquipe />}
        {aba === 'aparelhos' && <PontoAparelhos orgSlug={orgSlug} />}
        {aba === 'regras' && <PontoConfiguracao />}
      </div>
    </ManagerLayout>
  );
}
