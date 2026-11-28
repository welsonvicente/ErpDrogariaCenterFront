/**
 * Contas da prova de vida (piscar / virar o rosto) a partir dos 68 pontos do rosto. Não depende da biblioteca
 * de visão nem da câmera: recebe só as coordenadas, então dá para testar de verdade.
 *
 * Observação sobre o lado: a pré-visualização da câmera é espelhada (como um espelho). "Esquerda" e "direita"
 * aqui são do que a pessoa VÊ na tela — o rosto que vai para a esquerda da tela é o que conta como esquerda.
 */

export interface Ponto {
  x: number;
  y: number;
}

export type ProvaDeVida = 'PISCAR' | 'VIRAR_ESQUERDA' | 'VIRAR_DIREITA';

export const INSTRUCAO_DA_PROVA: Record<ProvaDeVida, string> = {
  PISCAR: 'Pisque os olhos uma vez',
  VIRAR_ESQUERDA: 'Vire o rosto devagar para a ESQUERDA',
  VIRAR_DIREITA: 'Vire o rosto devagar para a DIREITA',
};

const dist = (a: Ponto, b: Ponto) => Math.hypot(a.x - b.x, a.y - b.y);

/** Razão de aspecto do olho (EAR): ~0,3 aberto, perto de 0,1 fechado. `olho` = os 6 pontos de um olho. */
export function razaoDoOlho(olho: Ponto[]): number {
  const largura = dist(olho[0], olho[3]);
  if (largura === 0) return 0;
  return (dist(olho[1], olho[5]) + dist(olho[2], olho[4])) / (2 * largura);
}

/** Média dos dois olhos, nos pontos 36–41 (olho direito da pessoa) e 42–47 (olho esquerdo). */
export function aberturaDosOlhos(pontos: Ponto[]): number {
  return (razaoDoOlho(pontos.slice(36, 42)) + razaoDoOlho(pontos.slice(42, 48))) / 2;
}

/**
 * Quanto a cabeça está virada: posição da ponta do nariz entre as laterais do rosto (pontos 0 e 16), de
 * −1 a +1, 0 = de frente. Negativo = virada para a esquerda DA TELA (já considerando o espelho).
 */
export function giroDaCabeca(pontos: Ponto[]): number {
  const esquerda = pontos[0];
  const direita = pontos[16];
  const largura = direita.x - esquerda.x;
  if (largura === 0) return 0;
  const centro = (esquerda.x + direita.x) / 2;
  const bruto = (pontos[30].x - centro) / largura;
  return -bruto * 2; // espelhado, e ×2 para a meia-largura virar a escala de ±1
}

/** Limites ajustados à mão: abaixo disto o olho conta como fechado; acima de "de frente" o rosto está reto. */
export const OLHO_FECHADO = 0.19;
export const OLHO_ABERTO = 0.23;
export const GIRO_DE_FRENTE = 0.2;
export const GIRO_VIRADO = 0.4;

/**
 * Acompanha a prova quadro a quadro: `atualizar` recebe os pontos de cada quadro e devolve true quando o
 * movimento pedido foi feito (olho aberto → fechado → aberto; ou de frente → virado para o lado certo).
 */
export class DetectorDeProva {
  private viuAberto = false;
  private fechou = false;
  private viuDeFrente = false;
  private pronto = false;

  readonly prova: ProvaDeVida;

  constructor(prova: ProvaDeVida) {
    this.prova = prova;
  }

  atualizar(pontos: Ponto[]): boolean {
    if (this.pronto) return true;

    if (this.prova === 'PISCAR') {
      const olhos = aberturaDosOlhos(pontos);
      if (!this.viuAberto) this.viuAberto = olhos >= OLHO_ABERTO; // começa com o olho aberto
      else if (!this.fechou) this.fechou = olhos <= OLHO_FECHADO; // fechou
      else if (olhos >= OLHO_ABERTO) this.pronto = true; // abriu de novo: piscou
      return this.pronto;
    }

    const giro = giroDaCabeca(pontos);
    const sentido = this.prova === 'VIRAR_ESQUERDA' ? -1 : 1;
    if (!this.viuDeFrente) this.viuDeFrente = Math.abs(giro) <= GIRO_DE_FRENTE; // começa de frente
    else if (giro * sentido >= GIRO_VIRADO) this.pronto = true; // virou para o lado pedido
    return this.pronto;
  }
}

/** O quadro serve para ler o rosto: de frente, para a pessoa não ser reconhecida de perfil. */
export const estaDeFrente = (pontos: Ponto[]) => Math.abs(giroDaCabeca(pontos)) <= GIRO_DE_FRENTE;
