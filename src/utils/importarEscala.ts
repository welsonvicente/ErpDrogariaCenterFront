/**
 * Lê a planilha de escala no modelo da loja. Quem manda é a aba "Horários" (uma coluna por pessoa, um dia por linha);
 * a aba "Escala por dia", quando existe, diz quem faz entrega, quem cobre quem e serve para conferir as folgas.
 * Tudo aqui é puro: recebe as linhas e devolve os turnos, sem ler arquivo nem falar com o servidor.
 */

export interface AbaDaPlanilha {
  nome: string;
  linhas: unknown[][];
}

export type TipoImportado = 'TRABALHO' | 'FOLGA' | 'AUSENCIA';
export type SetorImportado = 'BALCAO' | 'ENTREGAS';

export interface TurnoImportado {
  nome: string;
  data: string;
  tipo: TipoImportado;
  inicio: string | null;
  fim: string | null;
  intervaloInicio: string | null;
  intervaloFim: string | null;
  setor: SetorImportado | null;
  /** Nome (como na planilha) de quem está sendo coberto. */
  cobre: string | null;
  observacao: string | null;
}

export interface PeriodoImportado {
  aba: string;
  inicio: string;
  fim: string;
  nomes: string[];
  turnos: TurnoImportado[];
  /** Coisas que não bateram na planilha; não impedem a importação. */
  avisos: string[];
}

export interface PlanilhaLida {
  periodos: PeriodoImportado[];
  /** Problemas que deixaram alguma parte de fora. */
  erros: string[];
}

const semAcento = (v: unknown) =>
  String(v ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();

const br = (iso: string) => iso.split('-').reverse().slice(0, 2).join('/');

/** Data da célula: número de série do Excel, Date ou "dd/mm/aaaa". */
export function dataDaCelula(v: unknown): string | null {
  if (typeof v === 'number' && v > 20000 && v < 80000) return new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86400000).toISOString().slice(0, 10);
  if (v instanceof Date && !Number.isNaN(v.getTime())) return new Date(v.getTime() + 12 * 3600000).toISOString().slice(0, 10);
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(v ?? '').trim());
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null;
}

const HORA = /^([01]?\d|2[0-3])[:h]([0-5]\d)$/i;
const hora = (v: string) => {
  const m = HORA.exec(v.trim());
  return m ? `${m[1].padStart(2, '0')}:${m[2]}` : null;
};

type Celula = Pick<TurnoImportado, 'tipo' | 'inicio' | 'fim' | 'intervaloInicio' | 'intervaloFim' | 'observacao'>;
const semHorario = { inicio: null, fim: null, intervaloInicio: null, intervaloFim: null };

/** "07:00–12:00 13:00–16:24", "07:00–13:00", "Folga", "Férias"… `null` = não deu para entender. */
export function lerCelula(v: unknown): Celula | null {
  const texto = String(v ?? '').trim();
  const limpo = semAcento(texto);
  if (limpo === 'folga' || limpo === 'f' || limpo === 'fc') return { tipo: 'FOLGA', ...semHorario, observacao: null };
  if (/^(ferias|atestado|afastad|afastamento|licenca|ausencia|ausente)/.test(limpo)) return { tipo: 'AUSENCIA', ...semHorario, observacao: texto };
  const faixas = [...texto.matchAll(/(\d{1,2}[:h]\d{2})\s*(?:[-–—]|a|às|as)\s*(\d{1,2}[:h]\d{2})/gi)].map((m) => [hora(m[1]), hora(m[2])]);
  if (faixas.length < 1 || faixas.length > 2 || faixas.some(([a, b]) => !a || !b || a >= b)) return null;
  const [primeira, segunda] = faixas as string[][];
  if (segunda && segunda[0] < primeira[1]) return null;
  return {
    tipo: 'TRABALHO',
    inicio: primeira[0],
    fim: (segunda ?? primeira)[1],
    // duas faixas coladas (sem vão) não são intervalo
    intervaloInicio: segunda && segunda[0] > primeira[1] ? primeira[1] : null,
    intervaloFim: segunda && segunda[0] > primeira[1] ? segunda[0] : null,
    observacao: null,
  };
}

/** Os nomes citados num texto como "Plantão: Deuzinha e Kátia" ou "Rinaldo, Shakira e João". */
function nomesCitados(texto: unknown, nomes: string[]): string[] {
  const t = ` ${semAcento(texto).replace(/[^a-z0-9]+/g, ' ')} `;
  return nomes.filter((n) => t.includes(` ${semAcento(n)} `));
}

interface DiaPorFuncao {
  entregadores: string[];
  folgas: string[];
  observacao: string;
}

function lerEscalaPorDia(aba: AbaDaPlanilha, nomes: string[]): Map<string, DiaPorFuncao> {
  const cabecalho = (aba.linhas[0] ?? []).map(semAcento);
  const colunasEntrega = cabecalho.flatMap((c, i) => (c.startsWith('entregador') ? [i] : []));
  const colunaFolgas = cabecalho.findIndex((c) => c.startsWith('folga'));
  const colunaObs = cabecalho.findIndex((c) => c.startsWith('observa'));
  const dias = new Map<string, DiaPorFuncao>();
  for (const linha of aba.linhas.slice(1)) {
    const data = dataDaCelula(linha[0]);
    if (!data) continue;
    dias.set(data, {
      entregadores: colunasEntrega.flatMap((i) => nomesCitados(linha[i], nomes)),
      folgas: colunaFolgas >= 0 ? nomesCitados(linha[colunaFolgas], nomes) : [],
      observacao: colunaObs >= 0 ? String(linha[colunaObs] ?? '').trim() : '',
    });
  }
  return dias;
}

const ehAbaDeHorarios = (aba: AbaDaPlanilha) => semAcento(aba.nome).includes('horario') && semAcento(aba.linhas[0]?.[0]) === 'data';
/** "Fev - Horários" anda junto com "Fev - Escala por dia"; "Horários" com "Escala por dia". */
const prefixo = (nome: string, fim: string) => semAcento(nome).replace(fim, '').replace(/[\s\-–—]+$/, '');

export function lerPlanilhaDeEscala(abas: AbaDaPlanilha[]): PlanilhaLida {
  const erros: string[] = [];
  const periodos: PeriodoImportado[] = [];

  for (const aba of abas.filter(ehAbaDeHorarios)) {
    const colunas = (aba.linhas[0] ?? []).map((v, i) => ({ nome: String(v ?? '').trim(), i })).filter((c) => c.i >= 2 && c.nome);
    const nomes = colunas.map((c) => c.nome);
    const repetido = nomes.find((n, i) => nomes.findIndex((o) => semAcento(o) === semAcento(n)) !== i);
    if (repetido) {
      erros.push(`Aba "${aba.nome}": o nome "${repetido}" aparece em duas colunas. Essa aba ficou de fora.`);
      continue;
    }

    const parceira = abas.find((a) => semAcento(a.nome).includes('escala por dia') && prefixo(a.nome, 'escala por dia') === prefixo(aba.nome, 'horarios'));
    const porDia = parceira ? lerEscalaPorDia(parceira, nomes) : new Map<string, DiaPorFuncao>();
    const turnos: TurnoImportado[] = [];
    const avisos: string[] = [];
    if (!parceira) avisos.push('Não achei a aba "Escala por dia" deste período: todos entram no balcão.');
    const datas = new Set<string>();

    for (const linha of aba.linhas.slice(1)) {
      const data = dataDaCelula(linha[0]);
      if (!data) continue;
      if (datas.has(data)) {
        erros.push(`Aba "${aba.nome}": o dia ${br(data)} está repetido. Só a primeira linha foi lida.`);
        continue;
      }
      datas.add(data);
      const dia = porDia.get(data);
      for (const { nome, i } of colunas) {
        const bruto = String(linha[i] ?? '').trim();
        if (!bruto) continue;
        const celula = lerCelula(bruto);
        if (!celula) {
          erros.push(`Aba "${aba.nome}", ${br(data)}, ${nome}: não entendi "${bruto}". Esse dia ficou em branco.`);
          continue;
        }
        const trabalha = celula.tipo === 'TRABALHO';
        if (trabalha && dia?.folgas.includes(nome)) avisos.push(`${br(data)}: ${nome} está na lista de folgas, mas tem horário. Valeu o horário.`);
        turnos.push({
          ...celula,
          nome,
          data,
          setor: trabalha ? (dia?.entregadores.includes(nome) ? 'ENTREGAS' : 'BALCAO') : null,
          cobre: null,
        });
      }

      // observações do dia: "João cobre Gabriel" e "Folga do domingo 10: Rinaldo"
      for (const trecho of (dia?.observacao ?? '').split(';')) {
        const cobertura = /^\s*(.+?)\s+cobre\s+(.+?)\s*$/i.exec(trecho);
        if (cobertura) {
          const [quem] = nomesCitados(cobertura[1], nomes);
          const [coberto] = nomesCitados(cobertura[2], nomes);
          const turno = turnos.find((t) => t.data === data && t.nome === quem && t.tipo === 'TRABALHO');
          if (turno && coberto && coberto !== quem) turno.cobre = coberto;
        }
        if (/folga do domingo/i.test(trecho)) {
          for (const nome of nomesCitados(trecho.split(':')[1] ?? '', nomes)) {
            const turno = turnos.find((t) => t.data === data && t.nome === nome && t.tipo === 'FOLGA');
            if (turno) turno.observacao = trecho.split(':')[0].trim();
          }
        }
      }
    }

    if (turnos.length === 0) continue;
    const ordenadas = [...datas].sort();
    periodos.push({ aba: aba.nome, inicio: ordenadas[0], fim: ordenadas[ordenadas.length - 1], nomes, turnos, avisos });
  }

  if (periodos.length === 0 && erros.length === 0) erros.push('Não achei nenhuma aba "Horários" com as colunas Data, Dia e um nome por coluna.');
  periodos.sort((a, b) => a.inicio.localeCompare(b.inicio));
  return { periodos, erros };
}

// ------------------------------------------------------------- ligar nomes

export interface PessoaDoSistema {
  usuarioId: string;
  nome: string;
}

/**
 * Sugere quem é cada nome da planilha: o que foi escolhido da última vez; depois, uma palavra igual no nome; por fim,
 * o mesmo começo (apelido "Deuzinha" → "Deuzeni"). Na dúvida (dois candidatos) não escolhe.
 */
export function sugerirPessoas(nomes: string[], pessoas: PessoaDoSistema[], lembrados: Record<string, string> = {}): Record<string, string> {
  const palavras = pessoas.map((p) => ({ id: p.usuarioId, partes: semAcento(p.nome).split(/\s+/) }));
  const escolha: Record<string, string> = {};
  const usados = new Set<string>();
  const marcar = (nome: string, id: string) => {
    escolha[nome] = id;
    usados.add(id);
  };
  const tentar = (serve: (partes: string[], apelido: string) => boolean) => {
    for (const nome of nomes) {
      if (escolha[nome]) continue;
      const candidatos = palavras.filter((p) => !usados.has(p.id) && serve(p.partes, semAcento(nome)));
      if (candidatos.length === 1) marcar(nome, candidatos[0].id);
    }
  };
  for (const nome of nomes) {
    const id = lembrados[semAcento(nome)];
    if (id && !usados.has(id) && pessoas.some((p) => p.usuarioId === id)) marcar(nome, id);
  }
  tentar((partes, apelido) => partes[0] === apelido);
  tentar((partes, apelido) => partes.includes(apelido));
  tentar((partes, apelido) => apelido.length >= 4 && partes[0].startsWith(apelido.slice(0, 4)));
  return escolha;
}

/** O que guardar para a próxima planilha. */
export function paraLembrar(escolha: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(escolha).filter(([, id]) => id).map(([nome, id]) => [semAcento(nome), id]));
}

// ------------------------------------------------- cadastro de quem falta

const minutos = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3));

export const minutosDoTurno = (t: Pick<TurnoImportado, 'tipo' | 'inicio' | 'fim' | 'intervaloInicio' | 'intervaloFim'>) =>
  t.tipo !== 'TRABALHO' || !t.inicio || !t.fim ? 0 : minutos(t.fim) - minutos(t.inicio) - (t.intervaloInicio && t.intervaloFim ? minutos(t.intervaloFim) - minutos(t.intervaloInicio) : 0);

export interface CadastroDeduzido {
  cargo: string;
  setorPrincipal: SetorImportado;
  setoresExtras: SetorImportado[];
  modelo: 'CINCO_DOIS' | 'ESTAGIO';
  cargaSemanalMin: number;
}

/**
 * Cadastro na aba Equipe para quem ainda não está: tirado da própria planilha. Setor = onde mais aparece. Carga = o dia
 * comum (mediana de segunda a sábado) vezes 5; semana com plantão de domingo não conta, senão a carga sairia inflada.
 * Até 30h sem passar de 6h no dia = estágio.
 */
export function deduzirCadastro(turnos: TurnoImportado[]): CadastroDeduzido {
  const trabalho = turnos.filter((t) => t.tipo === 'TRABALHO')
  const entregas = trabalho.filter((t) => t.setor === 'ENTREGAS').length
  const dias = trabalho.filter((t) => new Date(`${t.data}T00:00:00Z`).getUTCDay() !== 0).map(minutosDoTurno).sort((a, b) => a - b)
  const carga = dias.length ? dias[Math.floor(dias.length / 2)] * 5 : 42 * 60
  const maiorDia = dias.length ? dias[dias.length - 1] : 0
  const estagio = carga <= 30 * 60 && maiorDia <= 6 * 60;
  const setorPrincipal: SetorImportado = entregas * 2 > trabalho.length ? 'ENTREGAS' : 'BALCAO';
  const outro: SetorImportado = setorPrincipal === 'ENTREGAS' ? 'BALCAO' : 'ENTREGAS';
  const usaOutro = setorPrincipal === 'ENTREGAS' ? trabalho.length > entregas : entregas > 0;
  return {
    cargo: estagio ? 'Estagiário' : setorPrincipal === 'ENTREGAS' ? 'Entregador' : 'Balconista',
    setorPrincipal,
    setoresExtras: usaOutro ? [outro] : [],
    modelo: estagio ? 'ESTAGIO' : 'CINCO_DOIS',
    cargaSemanalMin: Math.min(60 * 60, Math.max(60, carga)),
  };
}
