import { useCallback, useEffect, useState } from 'react';
import { mensagemDeErroPonto, pontoService, type ColaboradorPonto, type MetodoPonto } from '../../services/pontoService';
import { CadastroDigitalModal } from './CadastroDigitalModal';
import { CadastroRostoModal } from './CadastroRostoModal';

const ROTULO_METODO: Record<MetodoPonto, string> = { FACIAL: '🙂 Rosto', DIGITAL: '👆 Digital' };

function dataCurta(iso: string | null) {
  return iso ? new Date(iso).toLocaleDateString('pt-BR') : '';
}

/** Escolha do método e consentimento de uma pessoa — o "cadastro de escolha" feito pelo gestor. */
function ConfigurarColaboradorModal({ pessoa, onFechar, onSalvo }: { pessoa: ColaboradorPonto; onFechar: () => void; onSalvo: () => void }) {
  const [metodo, setMetodo] = useState<MetodoPonto>(pessoa.config?.metodo ?? 'FACIAL');
  const [ativo, setAtivo] = useState(pessoa.config?.ativo ?? true);
  const [consentimento, setConsentimento] = useState(!!pessoa.config?.consentimentoEm);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');

  const jaTinha = !!pessoa.config?.consentimentoEm;
  const trocouMetodo = !!pessoa.config && pessoa.config.metodo !== metodo && pessoa.biometria.cadastrada;

  async function salvar() {
    if (jaTinha && !consentimento && !window.confirm(`Desmarcar o consentimento apaga a biometria cadastrada de ${pessoa.nome}. Continuar?`)) return;
    if (trocouMetodo && !window.confirm(`Trocar o método apaga a biometria atual de ${pessoa.nome}; ela precisará se cadastrar de novo. Continuar?`)) return;
    setSalvando(true);
    setErro('');
    try {
      await pontoService.configurarColaborador(pessoa.usuarioId, { metodo, ativo, consentimento: consentimento ? true : jaTinha ? false : undefined });
      onSalvo();
    } catch (e) {
      setErro(mensagemDeErroPonto(e));
      setSalvando(false);
    }
  }

  return (
    <div className="pt-modal-fundo" role="dialog" aria-modal="true" aria-label={`Ponto de ${pessoa.nome}`}>
      <div className="pt-modal">
        <h2>
          {pessoa.icone} {pessoa.nome} — ponto
        </h2>
        <fieldset className="pt-opcoes">
          <legend>Como {pessoa.nome} vai bater o ponto?</legend>
          <label className={`pt-opcao ${metodo === 'FACIAL' ? 'ativa' : ''}`}>
            <input type="radio" name="metodo" checked={metodo === 'FACIAL'} onChange={() => setMetodo('FACIAL')} />
            <span>
              <strong>🙂 Reconhecimento facial</strong>
              <small>A câmera do computador da loja reconhece o rosto. Funciona em qualquer aparelho com câmera.</small>
            </span>
          </label>
          <label className={`pt-opcao ${metodo === 'DIGITAL' ? 'ativa' : ''}`}>
            <input type="radio" name="metodo" checked={metodo === 'DIGITAL'} onChange={() => setMetodo('DIGITAL')} />
            <span>
              <strong>👆 Digital</strong>
              <small>Confirmada no celular da própria pessoa (ou chave de segurança com digital). O sistema nunca recebe a digital, só a confirmação.</small>
            </span>
          </label>
        </fieldset>

        <label className="pt-check">
          <input type="checkbox" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} /> Esta pessoa bate ponto
        </label>
        <label className="pt-check pt-consentimento">
          <input type="checkbox" checked={consentimento} onChange={(e) => setConsentimento(e.target.checked)} />
          <span>
            Informei {pessoa.nome} e ela <strong>autorizou o uso da biometria</strong> para o controle de ponto. É dado pessoal sensível (LGPD): guarde o termo assinado.
            {jaTinha && (
              <small>
                {' '}
                Registrado em {dataCurta(pessoa.config!.consentimentoEm)} por {pessoa.config!.consentimentoPorNome}.
              </small>
            )}
          </span>
        </label>

        {erro && (
          <p className="error-text" role="alert">
            {erro}
          </p>
        )}
        <div className="pt-modal-acoes">
          <button type="button" className="btn-ghost" onClick={onFechar}>
            Cancelar
          </button>
          <button type="button" className="btn-primary" onClick={() => void salvar()} disabled={salvando}>
            {salvando ? 'Salvando…' : 'Salvar'}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Quem bate ponto, por qual método, e o cadastro da biometria de cada um. */
export function PontoEquipe() {
  const [lista, setLista] = useState<ColaboradorPonto[] | null>(null);
  const [erro, setErro] = useState('');
  const [configurando, setConfigurando] = useState<ColaboradorPonto | null>(null);
  const [cadastrandoRosto, setCadastrandoRosto] = useState<ColaboradorPonto | null>(null);
  const [cadastrandoDigital, setCadastrandoDigital] = useState<ColaboradorPonto | null>(null);

  const carregar = useCallback(async () => {
    try {
      setLista(await pontoService.listarColaboradores());
      setErro('');
    } catch (e) {
      setErro(mensagemDeErroPonto(e));
    }
  }, []);
  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function remover(p: ColaboradorPonto) {
    if (!window.confirm(`Apagar a biometria cadastrada de ${p.nome}? Ela precisará se cadastrar de novo. O histórico de batidas é mantido.`)) return;
    try {
      await pontoService.removerBiometria(p.usuarioId);
      await carregar();
    } catch (e) {
      setErro(mensagemDeErroPonto(e));
    }
  }

  if (!lista) return <p className="pt-dica">{erro || 'Carregando…'}</p>;

  return (
    <section className="card pt-painel">
      <h2>Equipe e biometria</h2>
      <p className="pt-dica">Escolha, para cada pessoa, se ela bate o ponto pelo rosto ou pela digital, registre o consentimento e cadastre a biometria.</p>
      {erro && (
        <p className="error-text" role="alert">
          {erro}
        </p>
      )}
      <div className="pt-tabela-rolagem">
        <table className="data-table pt-tabela">
          <thead>
            <tr>
              <th>Pessoa</th>
              <th>Método</th>
              <th>Biometria</th>
              <th>Consentimento</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {lista.map((p) => (
              <tr key={p.usuarioId} className={p.config && !p.config.ativo ? 'pt-inativo' : ''}>
                <td>
                  <strong>
                    {p.icone} {p.nome}
                  </strong>
                  {p.codigo && <small className="pt-sub">código {p.codigo}</small>}
                </td>
                <td>{p.config ? ROTULO_METODO[p.config.metodo] + (p.config.ativo ? '' : ' · desligado') : <span className="pt-fraco">Não configurado</span>}</td>
                <td>{!p.config ? '—' : p.biometria.cadastrada ? <span className="pt-ok">✅ cadastrada</span> : <span className="pt-alerta">⚠️ falta cadastrar</span>}</td>
                <td>{p.config?.consentimentoEm ? `✅ ${dataCurta(p.config.consentimentoEm)}` : p.config ? <span className="pt-alerta">⚠️ falta</span> : '—'}</td>
                <td>
                  <div className="pt-acoes">
                    <button type="button" className="pt-mini" onClick={() => setConfigurando(p)}>
                      ⚙️ {p.config ? 'Alterar' : 'Configurar'}
                    </button>
                    {p.config?.consentimentoEm && p.config.metodo === 'FACIAL' && (
                      <button type="button" className="pt-mini pt-mini-principal" onClick={() => setCadastrandoRosto(p)}>
                        📸 {p.biometria.cadastrada ? 'Refazer rosto' : 'Cadastrar rosto'}
                      </button>
                    )}
                    {p.config?.consentimentoEm && p.config.metodo === 'DIGITAL' && (
                      <button type="button" className="pt-mini pt-mini-principal" onClick={() => setCadastrandoDigital(p)}>
                        👆 {p.biometria.cadastrada ? 'Outra digital' : 'Cadastrar digital'}
                      </button>
                    )}
                    {p.biometria.cadastrada && (
                      <button type="button" className="pt-mini pt-mini-perigo" onClick={() => void remover(p)} title="Apagar a biometria desta pessoa" aria-label={`Apagar a biometria de ${p.nome}`}>
                        🗑️
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {configurando && (
        <ConfigurarColaboradorModal
          pessoa={configurando}
          onFechar={() => setConfigurando(null)}
          onSalvo={() => {
            setConfigurando(null);
            void carregar();
          }}
        />
      )}
      {cadastrandoRosto && (
        <CadastroRostoModal
          colaborador={cadastrandoRosto}
          onFechar={() => setCadastrandoRosto(null)}
          onConcluido={() => {
            setCadastrandoRosto(null);
            void carregar();
          }}
        />
      )}
      {cadastrandoDigital && (
        <CadastroDigitalModal
          colaborador={cadastrandoDigital}
          onFechar={() => setCadastrandoDigital(null)}
          onConcluido={() => {
            setCadastrandoDigital(null);
            void carregar();
          }}
        />
      )}
    </section>
  );
}
