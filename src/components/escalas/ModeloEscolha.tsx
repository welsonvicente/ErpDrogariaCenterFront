import type { ModeloEscala } from '../../services/escalaService';
import { MODELOS_ESCOLHA, ROTULO_MODELO } from '../../services/escalaService';

export const DESCRICAO_MODELO: Partial<Record<ModeloEscala, string>> = {
  CINCO_DOIS: '5 dias de trabalho e 2 de folga por semana, com a carga semanal do 5x2 definida nas Regras (hoje 42h = 8h24 por dia; com 40h seriam 8h por dia).',
  SEIS_UM: '6 dias de trabalho e 1 de folga por semana. Com 44h semanais dá 7h20 por dia, dentro da jornada normal.',
  DOZE_TRINTA_SEIS: '12h de trabalho e 36h de descanso. Só vale com acordo individual escrito ou convenção coletiva (CLT, art. 59-A).',
};

/** Lista de avisos de regra trabalhista (texto pronto), no mesmo visual de aviso do módulo. */
export function AvisosTrabalhistas({ avisos }: { avisos: string[] }) {
  if (avisos.length === 0) return null;
  return (
    <div className="es-aviso-modelo" role="alert">
      <strong>⚠️ Atenção às regras trabalhistas</strong>
      <ul>
        {avisos.map((a) => (
          <li key={a}>{a}</li>
        ))}
      </ul>
    </div>
  );
}

interface Props {
  id: string;
  rotulo: string;
  valor: ModeloEscala | '';
  onChange: (m: ModeloEscala | '') => void;
  /** Texto da opção vazia (ex.: "Como está no cadastro de cada colaborador"); sem ele a opção não aparece. */
  opcaoVazia?: string;
}

export function SeletorModelo({ id, rotulo, valor, onChange, opcaoVazia }: Props) {
  return (
    <div className="field">
      <label htmlFor={id}>{rotulo}</label>
      <select id={id} value={valor} onChange={(e) => onChange(e.target.value as ModeloEscala | '')}>
        {opcaoVazia !== undefined && <option value="">{opcaoVazia}</option>}
        {MODELOS_ESCOLHA.map((m) => (
          <option key={m} value={m}>
            {ROTULO_MODELO[m]}
          </option>
        ))}
      </select>
      {valor && <small className="es-dica">{DESCRICAO_MODELO[valor]}</small>}
    </div>
  );
}
