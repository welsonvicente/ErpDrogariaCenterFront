import { describe, expect, it } from 'vitest';
import { aberturaDosOlhos, DetectorDeProva, estaDeFrente, giroDaCabeca, razaoDoOlho, type Ponto } from './prova';

/** Os 68 pontos de um rosto sintético: só importam os olhos (36–47) e as laterais/nariz (0, 16, 30). */
function rosto({ olhoAberto = 0.3, giroNariz = 0 }: { olhoAberto?: number; giroNariz?: number } = {}): Ponto[] {
  const pontos: Ponto[] = Array.from({ length: 68 }, () => ({ x: 100, y: 100 }));
  pontos[0] = { x: 0, y: 100 };
  pontos[16] = { x: 200, y: 100 };
  // `giroNariz` (−1..+1, já na escala da tela espelhada): o nariz anda para o lado oposto no eixo bruto.
  pontos[30] = { x: 100 - giroNariz * 100, y: 120 };
  const olho = (cx: number) => {
    const altura = 30 * olhoAberto; // largura 30 → razão = altura/largura
    return [
      { x: cx - 15, y: 80 },
      { x: cx - 5, y: 80 - altura / 2 },
      { x: cx + 5, y: 80 - altura / 2 },
      { x: cx + 15, y: 80 },
      { x: cx + 5, y: 80 + altura / 2 },
      { x: cx - 5, y: 80 + altura / 2 },
    ];
  };
  olho(60).forEach((p, i) => (pontos[36 + i] = p));
  olho(140).forEach((p, i) => (pontos[42 + i] = p));
  return pontos;
}

describe('contas do rosto', () => {
  it('razão do olho: aberto ≈ 0,3, fechado perto de 0', () => {
    expect(razaoDoOlho(rosto({ olhoAberto: 0.3 }).slice(36, 42))).toBeCloseTo(0.3, 2);
    expect(aberturaDosOlhos(rosto({ olhoAberto: 0.1 }))).toBeCloseTo(0.1, 2);
  });

  it('giro da cabeça: 0 de frente; negativo para a esquerda da tela; positivo para a direita', () => {
    expect(giroDaCabeca(rosto())).toBeCloseTo(0, 5);
    expect(giroDaCabeca(rosto({ giroNariz: -0.5 }))).toBeLessThan(-0.4);
    expect(giroDaCabeca(rosto({ giroNariz: 0.5 }))).toBeGreaterThan(0.4);
    expect(estaDeFrente(rosto({ giroNariz: 0.05 }))).toBe(true);
    expect(estaDeFrente(rosto({ giroNariz: 0.6 }))).toBe(false);
  });
});

describe('prova de vida', () => {
  it('piscar: precisa ver o olho aberto, fechado e aberto de novo — olho parado não passa', () => {
    const d = new DetectorDeProva('PISCAR');
    for (let i = 0; i < 20; i += 1) expect(d.atualizar(rosto({ olhoAberto: 0.3 }))).toBe(false); // foto parada
    expect(d.atualizar(rosto({ olhoAberto: 0.1 }))).toBe(false); // fechou
    expect(d.atualizar(rosto({ olhoAberto: 0.3 }))).toBe(true); // abriu: piscou
    expect(d.atualizar(rosto({ olhoAberto: 0.1 }))).toBe(true); // depois de pronto, continua pronto
  });

  it('piscar: começar com o olho fechado não conta', () => {
    const d = new DetectorDeProva('PISCAR');
    expect(d.atualizar(rosto({ olhoAberto: 0.1 }))).toBe(false);
    expect(d.atualizar(rosto({ olhoAberto: 0.3 }))).toBe(false); // viu aberto
    expect(d.atualizar(rosto({ olhoAberto: 0.1 }))).toBe(false); // fechou
    expect(d.atualizar(rosto({ olhoAberto: 0.3 }))).toBe(true);
  });

  it('virar para a esquerda: de frente e depois virado para o lado certo', () => {
    const d = new DetectorDeProva('VIRAR_ESQUERDA');
    expect(d.atualizar(rosto({ giroNariz: 0 }))).toBe(false);
    expect(d.atualizar(rosto({ giroNariz: 0.6 }))).toBe(false); // virou para o lado ERRADO
    expect(d.atualizar(rosto({ giroNariz: -0.3 }))).toBe(false); // meio caminho
    expect(d.atualizar(rosto({ giroNariz: -0.6 }))).toBe(true);
  });

  it('virar para a direita; e já começar virado não passa', () => {
    const d = new DetectorDeProva('VIRAR_DIREITA');
    expect(d.atualizar(rosto({ giroNariz: 0.7 }))).toBe(false); // não começou de frente
    expect(d.atualizar(rosto({ giroNariz: 0.7 }))).toBe(false);
    expect(d.atualizar(rosto({ giroNariz: 0 }))).toBe(false);
    expect(d.atualizar(rosto({ giroNariz: 0.7 }))).toBe(true);
  });
});
