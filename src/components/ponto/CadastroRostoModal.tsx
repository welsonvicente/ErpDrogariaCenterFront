import { useEffect, useRef, useState } from 'react';
import { mensagemDeErroPonto, pontoService, type ColaboradorPonto } from '../../services/pontoService';
import { carregarReconhecimento, esperarDescritor } from '../../utils/ponto/rosto';
import { CameraEspelhada, useCamera } from './Camera';

const AMOSTRAS = 5;
const DICAS = ['Olhe de frente para a câmera', 'Continue olhando de frente', 'Vire só um pouquinho o rosto', 'Volte a olhar de frente', 'Mais uma, quase lá'];

interface Props {
  colaborador: ColaboradorPonto;
  onFechar: () => void;
  onConcluido: () => void;
}

/**
 * O gestor cadastra o rosto na frente da câmera, com a pessoa ao lado: tira 5 leituras (de frente, com pequenas
 * variações) e só envia os números do rosto — nenhuma imagem vai para o servidor neste cadastro.
 */
export function CadastroRostoModal({ colaborador, onFechar, onConcluido }: Props) {
  const camera = useCamera(true);
  const [fase, setFase] = useState<'carregando' | 'pronto' | 'capturando' | 'enviando' | 'feito'>('carregando');
  const [feitas, setFeitas] = useState(0);
  const [erro, setErro] = useState('');
  const cancelado = useRef(false);

  useEffect(() => {
    cancelado.current = false;
    carregarReconhecimento()
      .then(() => !cancelado.current && setFase('pronto'))
      .catch(() => setErro('Não foi possível carregar o reconhecimento facial. Confira a conexão e tente de novo.'));
    return () => {
      cancelado.current = true;
    };
  }, []);

  async function capturar() {
    const video = camera.videoRef.current;
    if (!video) return;
    setErro('');
    setFeitas(0);
    setFase('capturando');
    const amostras: number[][] = [];
    while (amostras.length < AMOSTRAS) {
      const descritor = await esperarDescritor(video, { tempoMs: 8000, cancelado: () => cancelado.current });
      if (cancelado.current) return;
      if (!descritor) {
        setErro('Não consegui ver o rosto. Fique de frente, com boa luz, e só uma pessoa na imagem.');
        setFase('pronto');
        return;
      }
      amostras.push(descritor);
      setFeitas(amostras.length);
      await new Promise((r) => setTimeout(r, 700)); // um respiro entre as leituras, pra variarem um pouco
    }
    setFase('enviando');
    try {
      await pontoService.cadastrarRosto(colaborador.usuarioId, amostras);
      setFase('feito');
    } catch (e) {
      setErro(mensagemDeErroPonto(e));
      setFase('pronto');
    }
  }

  return (
    <div className="pt-modal-fundo" role="dialog" aria-modal="true" aria-label={`Cadastrar rosto de ${colaborador.nome}`}>
      <div className="pt-modal pt-modal-largo">
        <h2>Cadastrar rosto — {colaborador.nome}</h2>
        {fase === 'feito' ? (
          <>
            <p className="pt-ok">✅ Rosto cadastrado. {colaborador.nome} já pode bater o ponto.</p>
            <div className="pt-modal-acoes">
              <button type="button" className="btn-primary" onClick={onConcluido}>
                Concluir
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="pt-dica">Peça para {colaborador.nome} ficar de frente, com boa luz e sem óculos escuros ou boné. Só uma pessoa na imagem.</p>
            <CameraEspelhada
              {...camera}
              situacao={fase === 'capturando' ? 'ok' : 'neutro'}
              legenda={fase === 'capturando' ? `${DICAS[Math.min(feitas, DICAS.length - 1)]} (${feitas}/${AMOSTRAS})` : fase === 'enviando' ? 'Guardando…' : 'Pronto para capturar'}
            />
            {fase === 'carregando' && !erro && <p className="pt-dica">Carregando o reconhecimento facial (só na primeira vez)…</p>}
            {erro && (
              <p className="error-text" role="alert">
                {erro}
              </p>
            )}
            <div className="pt-modal-acoes">
              <button type="button" className="btn-ghost" onClick={onFechar}>
                Cancelar
              </button>
              <button type="button" className="btn-primary" onClick={() => void capturar()} disabled={fase !== 'pronto' || camera.estado !== 'pronta'}>
                {fase === 'capturando' ? 'Capturando…' : fase === 'enviando' ? 'Guardando…' : '📸 Capturar rosto'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
