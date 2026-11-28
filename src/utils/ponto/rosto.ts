import type * as FaceApi from '@vladmandic/face-api';
import { DetectorDeProva, estaDeFrente, type Ponto, type ProvaDeVida } from './prova';

/**
 * Ponte com o reconhecimento facial que roda NO NAVEGADOR (face-api + TensorFlow.js). A biblioteca e os
 * modelos (~7 MB) só são baixados quando alguém abre uma tela que precisa de câmera. O que sai daqui para o
 * servidor é só uma lista de 128 números (o "descritor") e uma foto pequena — nunca o vídeo.
 */

type Biblioteca = typeof FaceApi;

const PASTA_DOS_MODELOS = '/modelos-face';
let carregando: Promise<Biblioteca> | null = null;

/** Baixa a biblioteca e os 3 modelos (detector, pontos do rosto, reconhecimento). Só faz isso uma vez. */
export function carregarReconhecimento(): Promise<Biblioteca> {
  if (!carregando) {
    carregando = (async () => {
      const faceapi = (await import('@vladmandic/face-api')) as Biblioteca;
      // Os tipos da biblioteca não expõem o backend do TensorFlow.js, mas ele existe em tempo de execução.
      const tf = faceapi.tf as unknown as { setBackend(nome: string): Promise<boolean>; ready(): Promise<void> };
      await tf.setBackend('webgl').catch(() => tf.setBackend('cpu'));
      await tf.ready();
      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri(PASTA_DOS_MODELOS),
        faceapi.nets.faceLandmark68Net.loadFromUri(PASTA_DOS_MODELOS),
        faceapi.nets.faceRecognitionNet.loadFromUri(PASTA_DOS_MODELOS),
      ]);
      return faceapi;
    })().catch((erro) => {
      carregando = null; // deixa tentar de novo (rede ruim na primeira vez)
      throw erro;
    });
  }
  return carregando;
}

export interface QuadroDoRosto {
  pontos: Ponto[];
  /** Largura do rosto em relação à largura do vídeo (0–1): quanto maior, mais perto da câmera. */
  tamanho: number;
  confianca: number;
}

const opcoes = (faceapi: Biblioteca) => new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.5 });

/** Acha UM rosto no quadro atual do vídeo (null se não há ou há mais de um) e devolve os pontos dele. */
export async function lerQuadro(video: HTMLVideoElement): Promise<QuadroDoRosto | null> {
  const faceapi = await carregarReconhecimento();
  const rostos = await faceapi.detectAllFaces(video, opcoes(faceapi)).withFaceLandmarks();
  if (rostos.length !== 1) return null; // ninguém, ou mais de uma pessoa na frente da câmera
  const [rosto] = rostos;
  return {
    pontos: rosto.landmarks.positions.map((p) => ({ x: p.x, y: p.y })),
    tamanho: rosto.detection.box.width / (video.videoWidth || 1),
    confianca: rosto.detection.score,
  };
}

/** Lê o rosto do quadro atual e devolve o descritor (128 números), ou null se o quadro não serve. */
export async function lerDescritor(video: HTMLVideoElement): Promise<number[] | null> {
  const faceapi = await carregarReconhecimento();
  const rostos = await faceapi.detectAllFaces(video, opcoes(faceapi)).withFaceLandmarks().withFaceDescriptors();
  if (rostos.length !== 1) return null;
  const [rosto] = rostos;
  const pontos = rosto.landmarks.positions.map((p) => ({ x: p.x, y: p.y }));
  if (rosto.detection.score < 0.6 || !estaDeFrente(pontos)) return null;
  return Array.from(rosto.descriptor);
}

const dormir = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export interface ResultadoDaProva {
  ok: boolean;
  motivo?: 'TEMPO' | 'CANCELADO';
}

/** Roda a prova de vida: lê quadros até a pessoa fazer o movimento pedido (ou o tempo acabar). */
export async function executarProva(video: HTMLVideoElement, prova: ProvaDeVida, opcoesDaProva: { tempoMs?: number; cancelado?: () => boolean } = {}): Promise<ResultadoDaProva> {
  const detector = new DetectorDeProva(prova);
  const fim = Date.now() + (opcoesDaProva.tempoMs ?? 12000);
  while (Date.now() < fim) {
    if (opcoesDaProva.cancelado?.()) return { ok: false, motivo: 'CANCELADO' };
    const quadro = await lerQuadro(video);
    if (quadro && detector.atualizar(quadro.pontos)) return { ok: true };
    await dormir(40);
  }
  return { ok: false, motivo: 'TEMPO' };
}

/** Tenta ler um descritor bom (de frente, nítido) por alguns segundos. */
export async function esperarDescritor(video: HTMLVideoElement, opcoesDaLeitura: { tempoMs?: number; cancelado?: () => boolean } = {}): Promise<number[] | null> {
  const fim = Date.now() + (opcoesDaLeitura.tempoMs ?? 8000);
  while (Date.now() < fim) {
    if (opcoesDaLeitura.cancelado?.()) return null;
    const descritor = await lerDescritor(video);
    if (descritor) return descritor;
    await dormir(80);
  }
  return null;
}

/** Foto pequena (JPEG, até 320 px) do quadro atual — o suficiente para o gestor reconhecer a pessoa. */
export function tirarFoto(video: HTMLVideoElement): string {
  const largura = Math.min(320, video.videoWidth || 320);
  const altura = Math.round(largura * ((video.videoHeight || 240) / (video.videoWidth || 320)));
  const tela = document.createElement('canvas');
  tela.width = largura;
  tela.height = altura;
  tela.getContext('2d')?.drawImage(video, 0, 0, largura, altura);
  return tela.toDataURL('image/jpeg', 0.6);
}

/** Pede a câmera da frente. Erros comuns (sem câmera, permissão negada) viram mensagens claras. */
export async function abrirCamera(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('Este navegador não deixa usar a câmera. Abra o sistema pelo endereço seguro (https) no Chrome ou no Edge.');
  }
  try {
    return await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
  } catch (erro) {
    const nome = (erro as DOMException).name;
    if (nome === 'NotAllowedError') throw new Error('A câmera está bloqueada. Permita o uso da câmera para este site no navegador.');
    if (nome === 'NotFoundError') throw new Error('Nenhuma câmera foi encontrada neste aparelho.');
    throw new Error('Não foi possível abrir a câmera.');
  }
}
