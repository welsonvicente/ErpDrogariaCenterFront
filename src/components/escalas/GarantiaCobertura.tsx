import type { CoberturaDia, Setor } from '../../services/escalaService';
import { ROTULO_SETOR_CURTO, SETORES } from '../../services/escalaService';
import { rotuloDia } from '../../utils/escalas';

export interface HorasSemNinguem {
  setor: Setor;
  /** Horas cheias, somadas no período, em que o setor aberto não tem ninguém. */
  horas: number;
  /** Dias distintos afetados. */
  dias: string[];
}

/** Horas em que a loja está aberta mas o setor está vazio (presentes = 0 com mínimo > 0). */
export function horasSemNinguem(cobertura: CoberturaDia[]): HorasSemNinguem[] {
  return SETORES.map((setor) => {
    const dias = new Set<string>();
    let horas = 0;
    for (const dia of cobertura) {
      for (const h of dia.porSetor[setor]) {
        if (h.minimo > 0 && h.presentes === 0) {
          horas++;
          dias.add(dia.data);
        }
      }
    }
    return { setor, horas, dias: [...dias].sort() };
  });
}

const TURNO_MEDIO_H = 7.33;

/** Faixa no topo da escala: confirma que Balcão, Entregas e WhatsApp têm alguém em todo o horário, ou diz onde falta. */
export function GarantiaCobertura({ cobertura, ocultarFalta = false }: { cobertura: CoberturaDia[]; ocultarFalta?: boolean }) {
  const lista = horasSemNinguem(cobertura);
  const faltas = lista.filter((l) => l.horas > 0);

  if (faltas.length === 0) {
    return (
      <p className="es-garantia ok" role="status">
        ✅ Cobertura garantida: Balcão, Entregas e WhatsApp têm ao menos uma pessoa em todo o horário de funcionamento.
      </p>
    );
  }
  // o painel de alertas já explica onde falta gente, com mais detalhe
  if (ocultarFalta) return null;
  return (
    <div className="es-garantia falta" role="alert">
      <strong>⚠️ Há horários sem ninguém no setor</strong>
      <ul>
        {faltas.map((f) => (
          <li key={f.setor}>
            <b>{ROTULO_SETOR_CURTO[f.setor]}</b>: {f.horas}h sem ninguém em {f.dias.length} dia(s) ({f.dias.slice(0, 3).map(rotuloDia).join(', ')}
            {f.dias.length > 3 ? '…' : ''}). Falta o equivalente a cerca de {Math.max(1, Math.ceil(f.horas / TURNO_MEDIO_H))} turno(s) de trabalho: cadastre mais gente nesse setor, libere um substituto ou ajuste folgas e férias.
          </li>
        ))}
      </ul>
    </div>
  );
}
