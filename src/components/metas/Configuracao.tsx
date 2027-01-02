import { useCallback, useEffect, useState } from 'react';
import type { Funcao, Participante, ParticipanteNovo, Regras } from '../../services/metasService';
import { metasService, ROTULO_FUNCAO } from '../../services/metasService';
import { lerValor, mensagemDeErro } from './comum';

const NOVO: ParticipanteNovo = { nome: '', funcao: 'VENDEDOR', codigoVendedor: null, usuarioId: null, turno: 'MANHA', pctVerde: 0, pctOuro: 8, pctDiamante: 15, ativo: true };

const CAMPOS_REGRAS: [keyof Regras, string][] = [
  ['premioVerde', 'Prêmio Verde (R$)'],
  ['premioOuro', 'Prêmio Ouro (R$)'],
  ['premioDiamante', 'Prêmio Diamante (R$)'],
  ['bonusFaixa', 'A cada quanto acima da Diamante (R$)'],
  ['bonusValor', 'Soma de bônus (R$)'],
  ['feriasOuroPct', 'Férias: % das vendas na Ouro dos colegas'],
  ['feriasDiamantePct', 'Férias: % das vendas na Diamante dos colegas'],
  ['premioLojaFixo', 'Prêmio fixo da loja (vazio = digitar no mês)'],
];

function Formulario({ inicial, vendedores, aoSalvar, aoCancelar }: { inicial: Participante | null; vendedores: { codigo: number; nome: string }[]; aoSalvar: (p: ParticipanteNovo) => void; aoCancelar: () => void }) {
  const base = inicial ?? NOVO;
  const [f, setF] = useState({ ...base, codigo: base.codigoVendedor ? String(base.codigoVendedor) : '', verde: String(base.pctVerde), ouro: String(base.pctOuro), diamante: String(base.pctDiamante) });
  const mudar = (novo: Partial<typeof f>) => setF((atual) => ({ ...atual, ...novo }));
  const pct = (t: string) => Number(t.replace(',', '.')) || 0;

  return (
    <form
      className="card mt-cartao"
      onSubmit={(e) => {
        e.preventDefault();
        aoSalvar({
          nome: f.nome,
          funcao: f.funcao,
          codigoVendedor: Number(f.codigo) || null,
          usuarioId: f.usuarioId,
          turno: f.turno,
          pctVerde: pct(f.verde),
          pctOuro: pct(f.ouro),
          pctDiamante: pct(f.diamante),
          ativo: f.ativo,
        });
      }}
    >
      <h3>{inicial ? 'Editar pessoa' : 'Nova pessoa'}</h3>
      <div className="mt-form">
        {vendedores.length > 0 && (
          <label className="mt-campo mt-largo">
            <span>Vendedor do Trier</span>
            <select
              value={f.codigo}
              onChange={(e) => {
                const achado = vendedores.find((v) => String(v.codigo) === e.target.value);
                mudar({ codigo: e.target.value, nome: f.nome || achado?.nome || '' });
              }}
            >
              <option value="">Escolha…</option>
              {vendedores.map((v) => (
                <option key={v.codigo} value={v.codigo}>
                  {v.codigo} — {v.nome}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="mt-campo mt-largo">
          <span>Nome</span>
          <input required minLength={2} value={f.nome} onChange={(e) => mudar({ nome: e.target.value })} />
        </label>
        <label className="mt-campo">
          <span>Código no Trier</span>
          <input inputMode="numeric" value={f.codigo} onChange={(e) => mudar({ codigo: e.target.value.replace(/\D/g, '') })} />
        </label>
        <label className="mt-campo">
          <span>Função</span>
          <select value={f.funcao} onChange={(e) => mudar({ funcao: e.target.value as Funcao })}>
            {Object.entries(ROTULO_FUNCAO).map(([v, r]) => (
              <option key={v} value={v}>
                {r}
              </option>
            ))}
          </select>
        </label>
        <label className="mt-campo">
          <span>Turno</span>
          <select value={f.turno ?? ''} onChange={(e) => mudar({ turno: (e.target.value || null) as Participante['turno'] })}>
            <option value="">—</option>
            <option value="MANHA">Manhã</option>
            <option value="TARDE">Tarde</option>
          </select>
        </label>
        {f.funcao === 'VENDEDOR' && (
          <>
            <label className="mt-campo">
              <span>Verde +%</span>
              <input inputMode="decimal" value={f.verde} onChange={(e) => mudar({ verde: e.target.value })} />
            </label>
            <label className="mt-campo">
              <span>Ouro +%</span>
              <input inputMode="decimal" value={f.ouro} onChange={(e) => mudar({ ouro: e.target.value })} />
            </label>
            <label className="mt-campo">
              <span>Diamante +%</span>
              <input inputMode="decimal" value={f.diamante} onChange={(e) => mudar({ diamante: e.target.value })} />
            </label>
          </>
        )}
      </div>
      <label className="mt-marca">
        <input type="checkbox" checked={f.ativo} onChange={(e) => mudar({ ativo: e.target.checked })} />
        Ativo
      </label>
      <div className="mt-linha">
        <button type="submit" className="mt-mini mt-principal">
          Salvar
        </button>
        <button type="button" className="mt-mini" onClick={aoCancelar}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

export function Configuracao({ aoMudar }: { aoMudar: () => void }) {
  const [pessoas, setPessoas] = useState<Participante[]>([]);
  const [vendedores, setVendedores] = useState<{ codigo: number; nome: string }[]>([]);
  const [regras, setRegras] = useState<Record<keyof Regras, string> | null>(null);
  const [editando, setEditando] = useState<string | 'nova' | null>(null);
  const [aviso, setAviso] = useState('');
  const [erro, setErro] = useState('');

  const paraTexto = (r: Regras) => Object.fromEntries(CAMPOS_REGRAS.map(([k]) => [k, r[k] === null ? '' : String(r[k]).replace('.', ',')])) as Record<keyof Regras, string>;

  const carregar = useCallback(() => {
    Promise.all([metasService.participantes(), metasService.config()])
      .then(([p, r]) => {
        setPessoas(p);
        setRegras(paraTexto(r));
      })
      .catch((e) => setErro(mensagemDeErro(e, 'Não foi possível carregar.')));
  }, []);

  useEffect(() => {
    carregar();
    metasService.vendedoresTrier().then(setVendedores).catch(() => undefined);
  }, [carregar]);

  async function salvarPessoa(id: string | null, dados: ParticipanteNovo) {
    setErro('');
    try {
      await metasService.salvarParticipante(id, dados);
      setEditando(null);
      carregar();
      aoMudar();
    } catch (e) {
      setErro(mensagemDeErro(e, 'Não foi possível salvar.'));
    }
  }

  async function salvarRegras(e: React.FormEvent) {
    e.preventDefault();
    setErro('');
    setAviso('');
    const valores = Object.fromEntries(CAMPOS_REGRAS.map(([k]) => [k, lerValor(regras![k])]));
    if (CAMPOS_REGRAS.some(([k]) => valores[k] === undefined || (valores[k] === null && k !== 'premioLojaFixo'))) return setErro('Confira os valores digitados.');
    try {
      setRegras(paraTexto(await metasService.salvarConfig(valores as unknown as Regras)));
      setAviso('Valores salvos.');
      aoMudar();
    } catch (err) {
      setErro(mensagemDeErro(err, 'Não foi possível salvar.'));
    }
  }

  return (
    <div className="mt-coluna">
      {erro && <p className="mt-erro">{erro}</p>}
      <div className="card mt-cartao">
        <header>
          <h3>Equipe</h3>
          <button type="button" className="mt-mini mt-principal" onClick={() => setEditando('nova')}>
            + Pessoa
          </button>
        </header>
        <table className="mt-tabela">
          <tbody>
            {pessoas.map((p) => (
              <tr key={p.id} className={p.ativo ? '' : 'mt-fora'}>
                <td>
                  <strong>{p.nome}</strong>
                  <br />
                  <small>
                    {ROTULO_FUNCAO[p.funcao]}
                    {p.codigoVendedor ? ` · Trier ${p.codigoVendedor}` : ' · sem código do Trier'}
                    {p.turno ? ` · ${p.turno === 'MANHA' ? 'manhã' : 'tarde'}` : ''}
                    {p.ativo ? '' : ' · inativo'}
                  </small>
                </td>
                <td>
                  <button type="button" className="mt-mini" onClick={() => setEditando(p.id)}>
                    Editar
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!pessoas.length && <p className="mt-dica">Ninguém cadastrado ainda.</p>}
      </div>

      {editando !== null && (
        <Formulario key={editando} inicial={pessoas.find((p) => p.id === editando) ?? null} vendedores={vendedores} aoSalvar={(d) => salvarPessoa(editando === 'nova' ? null : editando, d)} aoCancelar={() => setEditando(null)} />
      )}

      {regras && (
        <form className="card mt-cartao" onSubmit={salvarRegras}>
          <h3>Valores e regras</h3>
          <div className="mt-form">
            {CAMPOS_REGRAS.map(([chave, rotulo]) => (
              <label key={chave} className="mt-campo">
                <span>{rotulo}</span>
                <input inputMode="decimal" value={regras[chave]} onChange={(e) => setRegras({ ...regras, [chave]: e.target.value })} />
              </label>
            ))}
          </div>
          <p className="mt-dica">Meses com metas aprovadas ou fechados ficam com os valores da época.</p>
          <div className="mt-linha">
            <button type="submit" className="mt-mini mt-principal">
              Salvar valores
            </button>
            {aviso && <span className="mt-ok">{aviso}</span>}
          </div>
        </form>
      )}
    </div>
  );
}
