import { startAuthentication } from '@simplewebauthn/browser';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { BrandLogo } from '../components/BrandLogo';
import { CameraEspelhada, useCamera } from '../components/ponto/Camera';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { aparelhoService, esquecerAparelho, lerTokenDoAparelho, mensagemDeErroPonto, ROTULO_TIPO, statusDoErro, type Comprovante, type SituacaoDoAparelho } from '../services/pontoService';
import { INSTRUCAO_DA_PROVA } from '../utils/ponto/prova';
import { carregarReconhecimento, esperarDescritor, executarProva, tirarFoto } from '../utils/ponto/rosto';
import '../ponto.css';

type Pessoa = SituacaoDoAparelho['colaboradores'][number];

/** Posição do aparelho, para lojas que exigem estar no local. Erros viram mensagens que a pessoa entende. */
function posicaoAtual(): Promise<{ latitude: number; longitude: number; precisao: number }> {
  return new Promise((resolver, rejeitar) => {
    if (!navigator.geolocation) return rejeitar(new Error('Este aparelho não informa a localização.'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolver({ latitude: p.coords.latitude, longitude: p.coords.longitude, precisao: p.coords.accuracy }),
      () => rejeitar(new Error('Não consegui a localização. Permita o acesso à localização neste navegador.')),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 },
    );
  });
}

function Relogio() {
  const [agora, setAgora] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setAgora(new Date()), 1000);
    return () => window.clearInterval(t);
  }, []);
  return (
    <div className="pt-relogio" aria-live="off">
      <strong>{agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</strong>
      <span>{agora.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' })}</span>
    </div>
  );
}

interface BatendoProps {
  token: string;
  pessoa: Pessoa;
  situacao: SituacaoDoAparelho;
  onFeito: (c: Comprovante) => void;
  onErro: (mensagem: string) => void;
  onCancelar: () => void;
}

/** Uma batida inteira, passo a passo: câmera → (rosto: prova de vida e leitura | digital: celular) → envio. */
function Batendo({ token, pessoa, situacao, onFeito, onErro, onCancelar }: BatendoProps) {
  const precisaCamera = pessoa.metodo === 'FACIAL' || situacao.exigeFoto;
  const camera = useCamera(precisaCamera);
  const [legenda, setLegenda] = useState('Preparando…');
  const [moldura, setMoldura] = useState<'neutro' | 'ok' | 'erro'>('neutro');
  const cancelado = useRef(false);
  const comecou = useRef(false);

  const pronta = !precisaCamera || camera.estado === 'pronta';

  useEffect(() => {
    if (precisaCamera && camera.estado === 'erro') onErro(camera.erro);
  }, [precisaCamera, camera.estado, camera.erro, onErro]);

  useEffect(() => {
    cancelado.current = false;
    return () => {
      cancelado.current = true;
    };
  }, []);

  useEffect(() => {
    if (!pronta || comecou.current) return;
    comecou.current = true;
    const video = camera.videoRef.current;
    const parou = () => cancelado.current;

    (async () => {
      try {
        let descritor: number[] | undefined;
        let provaFeita: string | undefined;
        let webauthn;

        if (pessoa.metodo === 'FACIAL') {
          setLegenda('Carregando o reconhecimento facial…');
          await carregarReconhecimento();
        }
        // O pedido de batida só abre agora: ele vale 2 minutos e não deve gastar esse prazo carregando a câmera.
        const pedido = await aparelhoService.iniciar(token, pessoa.usuarioId);
        const localAntes = situacao.exigeLocal ? posicaoAtual() : null;

        if (pedido.metodo === 'FACIAL') {
          if (!video) return;
          if (pedido.prova) {
            setLegenda(INSTRUCAO_DA_PROVA[pedido.prova]);
            const prova = await executarProva(video, pedido.prova, { cancelado: parou });
            if (parou()) return;
            if (!prova.ok) throw new Error('Não deu para ver o movimento. Tente de novo, de frente para a câmera e com boa luz.');
            provaFeita = pedido.prova;
          }
          setLegenda('Olhe para a câmera');
          const lido = await esperarDescritor(video, { cancelado: parou });
          if (parou()) return;
          if (!lido) throw new Error('Não consegui ver o seu rosto. Fique de frente, com boa luz, e só uma pessoa na imagem.');
          descritor = lido;
        } else {
          setLegenda('Confirme com a sua digital no celular');
          if (!pedido.webauthn) throw new Error('O pedido da digital veio incompleto. Tente de novo.');
          webauthn = await startAuthentication({ optionsJSON: pedido.webauthn });
        }
        if (parou()) return;

        setLegenda('Registrando…');
        const foto = video && situacao.exigeFoto ? tirarFoto(video) : undefined;
        const local = localAntes ? await localAntes : undefined;
        const comprovante = await aparelhoService.bater(token, { desafioId: pedido.desafioId, descritor, provaFeita, webauthn, foto, local });
        if (parou()) return;
        setMoldura('ok');
        onFeito(comprovante);
      } catch (e) {
        if (parou()) return;
        setMoldura('erro');
        const nome = (e as { name?: string })?.name;
        onErro(nome === 'NotAllowedError' || nome === 'AbortError' ? 'A digital não foi confirmada a tempo. Tente de novo.' : mensagemDeErroPonto(e));
      }
    })();
  }, [pronta, camera.videoRef, pessoa, situacao, token, onFeito, onErro]);

  return (
    <div className="pt-batendo">
      <h2>
        {pessoa.icone} {pessoa.nome}
      </h2>
      {precisaCamera ? (
        <CameraEspelhada {...camera} legenda={legenda} situacao={moldura} />
      ) : (
        <div className="pt-digital-espera" role="status">
          <span className="pt-digital-icone">👆</span>
          <strong>{legenda}</strong>
          <small>No computador, escolha “Usar um celular ou tablet” e leia o QR code com o seu celular.</small>
        </div>
      )}
      <button type="button" className="btn-ghost" onClick={onCancelar}>
        Cancelar
      </button>
    </div>
  );
}

/** A tela da loja: a equipe toca no próprio nome e bate o ponto por rosto ou digital. Exige um aparelho autorizado. */
export function PontoTerminalPage() {
  useDocumentTitle('Bater ponto');
  const { orgSlug = '' } = useParams<{ orgSlug: string }>();
  const [token, setToken] = useState(() => lerTokenDoAparelho(orgSlug));
  const [situacao, setSituacao] = useState<SituacaoDoAparelho | null>(null);
  const [erroGeral, setErroGeral] = useState('');
  const [etapa, setEtapa] = useState<{ tipo: 'LISTA' } | { tipo: 'BATENDO'; pessoa: Pessoa; tentativa: number } | { tipo: 'OK'; comprovante: Comprovante } | { tipo: 'ERRO'; pessoa: Pessoa; mensagem: string }>({ tipo: 'LISTA' });

  const carregar = useCallback(async () => {
    if (!token) return;
    try {
      setSituacao(await aparelhoService.situacao(token));
      setErroGeral('');
    } catch (e) {
      if (statusDoErro(e) === 401) setErroGeral('REVOGADO');
      else setErroGeral(mensagemDeErroPonto(e, 'Sem conexão com o servidor.'));
    }
  }, [token]);
  useEffect(() => {
    void carregar();
  }, [carregar]);

  // Depois de uma batida, volta sozinho para a lista (a pessoa já viu o comprovante).
  useEffect(() => {
    if (etapa.tipo !== 'OK') return;
    const t = window.setTimeout(() => {
      setEtapa({ tipo: 'LISTA' });
      void carregar();
    }, 9000);
    return () => window.clearTimeout(t);
  }, [etapa, carregar]);

  const aoFeito = useCallback((comprovante: Comprovante) => setEtapa({ tipo: 'OK', comprovante }), []);
  const pessoaAtual = etapa.tipo === 'BATENDO' ? etapa.pessoa : null;
  const aoErro = useCallback((mensagem: string) => pessoaAtual && setEtapa({ tipo: 'ERRO', pessoa: pessoaAtual, mensagem }), [pessoaAtual]);

  // ---- aparelho não autorizado
  if (!token || erroGeral === 'REVOGADO') {
    return (
      <div className="pt-terminal">
        <div className="card pt-terminal-caixa">
          <BrandLogo large />
          <h1>⏱️ Controle de ponto</h1>
          <p className="pt-alerta">{token ? 'Este aparelho foi desativado pelo gestor.' : 'Este aparelho ainda não está autorizado a registrar ponto.'}</p>
          <p className="pt-dica">
            O gestor precisa abrir <strong>Equipe → Ponto → Aparelhos</strong> neste computador e clicar em “Autorizar este aparelho”.
          </p>
          <div className="pt-modal-acoes">
            {token && (
              <button
                type="button"
                className="btn-ghost"
                onClick={() => {
                  esquecerAparelho(orgSlug);
                  setToken(null);
                  setErroGeral('');
                }}
              >
                Esquecer este aparelho
              </button>
            )}
            <Link className="btn-primary pt-link-botao" to={`/${orgSlug}/gerente/ponto`}>
              Abrir o painel do gestor
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="pt-terminal">
      <header className="pt-terminal-topo">
        <div>
          <BrandLogo />
          <p>{situacao ? `${situacao.organizacao} · ${situacao.terminal.nome}` : 'Controle de ponto'}</p>
        </div>
        <Relogio />
      </header>

      <main className="pt-terminal-corpo">
        {etapa.tipo === 'LISTA' && (
          <>
            <h1>Quem vai bater o ponto?</h1>
            {erroGeral && <p className="error-text" role="alert">{erroGeral}</p>}
            {!situacao ? (
              <p className="pt-dica">Carregando…</p>
            ) : situacao.colaboradores.length === 0 ? (
              <p className="pt-dica">Ninguém está habilitado ainda. O gestor precisa cadastrar o rosto ou a digital da equipe.</p>
            ) : (
              <ul className="pt-grade-pessoas">
                {situacao.colaboradores.map((p) => (
                  <li key={p.usuarioId}>
                    <button type="button" className="pt-pessoa" onClick={() => setEtapa({ tipo: 'BATENDO', pessoa: p, tentativa: 0 })}>
                      <span className="pt-pessoa-icone">{p.icone}</span>
                      <strong>{p.nome}</strong>
                      <small>{p.metodo === 'FACIAL' ? '🙂 rosto' : '👆 digital'}</small>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}

        {etapa.tipo === 'BATENDO' && situacao && (
          <Batendo key={`${etapa.pessoa.usuarioId}-${etapa.tentativa}`} token={token} pessoa={etapa.pessoa} situacao={situacao} onFeito={aoFeito} onErro={aoErro} onCancelar={() => setEtapa({ tipo: 'LISTA' })} />
        )}

        {etapa.tipo === 'ERRO' && (
          <div className="pt-resultado pt-resultado-erro" role="alert">
            <span className="pt-resultado-icone">⚠️</span>
            <h2>Não foi possível registrar</h2>
            <p>{etapa.mensagem}</p>
            <div className="pt-modal-acoes">
              <button type="button" className="btn-ghost" onClick={() => setEtapa({ tipo: 'LISTA' })}>
                Voltar
              </button>
              <button type="button" className="btn-primary" onClick={() => setEtapa({ tipo: 'BATENDO', pessoa: etapa.pessoa, tentativa: Date.now() })}>
                Tentar de novo
              </button>
            </div>
          </div>
        )}

        {etapa.tipo === 'OK' && (
          <div className="pt-resultado pt-resultado-ok pt-comprovante" role="status">
            <span className="pt-resultado-icone">✅</span>
            <h2>{ROTULO_TIPO[etapa.comprovante.tipo]} registrada</h2>
            <p className="pt-resultado-hora">{etapa.comprovante.hora}</p>
            <p>
              <strong>{etapa.comprovante.nome}</strong> · {etapa.comprovante.dia.split('-').reverse().join('/')}
            </p>
            <small>
              Comprovante nº {String(etapa.comprovante.nsr).padStart(6, '0')} · {etapa.comprovante.organizacao} · {etapa.comprovante.metodo === 'FACIAL' ? 'reconhecimento facial' : 'digital'}
            </small>
            <div className="pt-modal-acoes pt-nao-imprimir">
              <button type="button" className="btn-ghost" onClick={() => window.print()}>
                🖨️ Imprimir comprovante
              </button>
              <button type="button" className="btn-primary" onClick={() => setEtapa({ tipo: 'LISTA' })}>
                Pronto
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
