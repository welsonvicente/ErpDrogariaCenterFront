import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { abrirCamera } from '../../utils/ponto/rosto';

export type EstadoCamera = 'abrindo' | 'pronta' | 'erro';

/** Abre a câmera da frente enquanto `ativa` e solta ao sair (a luz da câmera apaga). */
export function useCamera(ativa: boolean) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [estado, setEstado] = useState<EstadoCamera>('abrindo');
  const [erro, setErro] = useState('');

  useEffect(() => {
    if (!ativa) return;
    let parar = false;
    let stream: MediaStream | null = null;
    setEstado('abrindo');
    setErro('');
    (async () => {
      try {
        stream = await abrirCamera();
        if (parar) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();
        setEstado('pronta');
      } catch (e) {
        if (parar) return;
        setErro(e instanceof Error ? e.message : 'Não foi possível abrir a câmera.');
        setEstado('erro');
      }
    })();
    return () => {
      parar = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [ativa]);

  return { videoRef, estado, erro };
}

interface Props {
  videoRef: RefObject<HTMLVideoElement | null>;
  estado: EstadoCamera;
  erro: string;
  /** Faixa de texto sobre o vídeo (instrução do momento). */
  legenda?: ReactNode;
  /** Cor da moldura: dá retorno visual (verde = deu certo, vermelho = deu errado). */
  situacao?: 'neutro' | 'ok' | 'erro';
}

/** Vídeo espelhado (como um espelho) numa moldura redonda, com a instrução por cima. */
export function CameraEspelhada({ videoRef, estado, erro, legenda, situacao = 'neutro' }: Props) {
  return (
    <div className={`pt-camera pt-camera-${situacao}`}>
      <video ref={videoRef} muted playsInline className="pt-camera-video" />
      {estado === 'abrindo' && <div className="pt-camera-aviso">Abrindo a câmera…</div>}
      {estado === 'erro' && <div className="pt-camera-aviso pt-camera-erro">{erro}</div>}
      {estado === 'pronta' && legenda && <div className="pt-camera-legenda">{legenda}</div>}
    </div>
  );
}
