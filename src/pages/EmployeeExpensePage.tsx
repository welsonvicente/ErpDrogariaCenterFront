import { BrandLogo } from '../components/BrandLogo';
import { DefinirPinGestorModal } from '../components/DefinirPinGestorModal';
import { TrocarPinModal } from '../components/TrocarPinModal';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { espelharSessaoParaGestor, lerSessao, removerSessaoFuncionarioEDerivadas } from '../services/api';
import { categoriaService } from '../services/categoriaService';
import { despesaService } from '../services/despesaService';
import { funcionarioService } from '../services/funcionarioService';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { FORMA_PAGAMENTO_LABEL, type Categoria, type Colega, type Despesa, type FormaPagamento } from '../types';
import { parseValorBr } from '../utils/money';
import { temAcessoAoPainel } from '../utils/permissoes';

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function fmtMoney(v: number) {
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function fmtHora(iso: string) {
  return new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

/** Cartazes é uma tela React compartilhada por funcionário e gerente. */
function urlFerramentaCartazes(orgSlug: string | undefined): string {
  return `/${orgSlug}/cartazes`;
}

/** Folgas também é uma tela React compartilhada, usando o papel da sessão atual. */
function urlFerramentaFolgas(orgSlug: string | undefined): string {
  return `/${orgSlug}/folgas`;
}

const FORMAS_PAGAMENTO: FormaPagamento[] = ['DINHEIRO', 'CARTAO_DEBITO', 'CARTAO_CREDITO', 'PIX', 'BOLETO', 'OUTRO'];

/** Fluxo do funcionário (já autenticado por código+PIN): escolher categoria e lançar o valor gasto, ou ver o que já lançou. */
export function EmployeeExpensePage() {
  const { usuario, logout, atualizarUsuarioLocal } = useAuth();
  const { orgSlug } = useParams<{ orgSlug: string }>();
  const navigate = useNavigate();

  const [aba, setAba] = useState<'lancar' | 'meus'>('lancar');
  const [definindoPinGestor, setDefinindoPinGestor] = useState(false);
  const [trocandoPin, setTrocandoPin] = useState(false);
  useDocumentTitle(aba === 'lancar' ? 'Lançar gasto' : 'Meus lançamentos');

  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [categoriaSelecionada, setCategoriaSelecionada] = useState<Categoria | null>(null);
  const [data, setData] = useState(todayStr());
  const [valor, setValor] = useState('');
  const [formaPagamento, setFormaPagamento] = useState<FormaPagamento>('DINHEIRO');
  const [descricao, setDescricao] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState('');

  const [colegas, setColegas] = useState<Colega[]>([]);
  const [beneficiarioId, setBeneficiarioId] = useState('');
  const precisaBeneficiario = !!categoriaSelecionada?.exigeBeneficiario;
  const [quantidade, setQuantidade] = useState('');
  const precisaQuantidade = !!categoriaSelecionada?.exigeQuantidade;

  const [meusLancamentos, setMeusLancamentos] = useState<Despesa[]>([]);
  const [carregandoMeus, setCarregandoMeus] = useState(false);
  const [paginaMeus, setPaginaMeus] = useState(1);
  const [totalPaginasMeus, setTotalPaginasMeus] = useState(1);
  const MEUS_LANCAMENTOS_POR_PAGINA = 20;

  useEffect(() => {
    if (!usuario) {
      navigate(`/${orgSlug}/funcionario`);
      return;
    }
    categoriaService.list().then(setCategorias);
    funcionarioService.listColegas().then(setColegas);
  }, [usuario, orgSlug, navigate]);

  useEffect(() => {
    if (!usuario || aba !== 'meus') return;
    setCarregandoMeus(true);
    despesaService
      .listMinhas({ page: paginaMeus, pageSize: MEUS_LANCAMENTOS_POR_PAGINA })
      .then((res) => {
        setMeusLancamentos(res.items);
        setTotalPaginasMeus(res.totalPages || 1);
      })
      .finally(() => setCarregandoMeus(false));
  }, [usuario, aba, paginaMeus]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 2500);
    return () => clearTimeout(timer);
  }, [toast]);

  if (!usuario) return null;

  function handleTrocarFuncionario() {
    // Derruba junto um eventual acesso ao painel do gerente aberto por esta
    // pessoa — o terminal é compartilhado (ver removerSessaoFuncionarioEDerivadas).
    removerSessaoFuncionarioEDerivadas();
    logout();
    navigate(`/${orgSlug}/funcionario`);
  }

  /**
   * Entra direto no painel do gerente, sem pedir login de novo: a permissão é do
   * usuário (o papel dele), e o token que ele já tem é o mesmo que o
   * backend vai conferir lá. Só falta espelhar a sessão pra área de gerente,
   * porque as duas áreas guardam sessões separadas (ver services/api.ts).
   *
   * Na primeira vez, antes de entrar, a pessoa define o PIN dela — não existe
   * PIN padrão pra esse acesso (ver DefinirPinGestorModal).
   */
  function entrarNoPainelGestor() {
    const sessao = lerSessao('funcionario');
    if (!sessao) {
      navigate(`/${orgSlug}/gerente/login`);
      return;
    }
    espelharSessaoParaGestor(sessao);
    navigate(`/${orgSlug}/gerente`);
  }

  function handleAbrirPainelGestor() {
    if (usuario?.pinForte) {
      entrarNoPainelGestor();
      return;
    }
    setDefinindoPinGestor(true);
  }

  function handleEscolherCategoria(cat: Categoria) {
    setError('');
    setBeneficiarioId('');
    setQuantidade('');
    setCategoriaSelecionada(cat);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!categoriaSelecionada) return;
    if (precisaBeneficiario && !beneficiarioId) {
      setError(
        precisaQuantidade
          ? 'Selecione o colaborador que irá receber essas vitaminas.'
          : 'Selecione o colaborador que vai receber o valor.',
      );
      return;
    }
    const quantidadeNumerica = Number(quantidade);
    if (precisaQuantidade && (!quantidadeNumerica || quantidadeNumerica <= 0)) {
      setError('Informe quantas unidades vai sacar.');
      return;
    }
    const valorNumerico = parseValorBr(valor);
    if (!valorNumerico || valorNumerico <= 0) {
      setError('Digite um valor válido (ex: 9,99 ou 1.234,56).');
      return;
    }
    setError('');
    setSaving(true);
    try {
      await despesaService.create({
        data,
        valor: valorNumerico,
        formaPagamento,
        descricao: descricao || undefined,
        categoriaId: categoriaSelecionada.id,
        beneficiarioId: precisaBeneficiario ? beneficiarioId : undefined,
        quantidade: precisaQuantidade ? quantidadeNumerica : undefined,
      });
      setToast('Gasto lançado com sucesso!');
      setCategoriaSelecionada(null);
      setValor('');
      setFormaPagamento('DINHEIRO');
      setDescricao('');
      setBeneficiarioId('');
      setQuantidade('');
      setData(todayStr());
    } catch {
      setError('Não foi possível lançar o gasto. Tente novamente.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="page">
      <div className="brand-header"><BrandLogo /></div>
      <div className="page-header">
        <div>
          <h1>
            Olá, {usuario.nome.split(' ')[0]} {usuario.icone}
          </h1>
          <p>{aba === 'lancar' ? 'Selecione a categoria do gasto' : 'Gastos que você já lançou'}</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <Link className="btn-ghost" to={urlFerramentaCartazes(orgSlug)}>
            🖼️ Cartazes e panfletos
          </Link>
          <Link className="btn-ghost" to={`/${orgSlug}/funcionario/escala`}>
            🗓️ Minha escala
          </Link>
          <Link className="btn-ghost" to={urlFerramentaFolgas(orgSlug)}>
            📅 Folgas
          </Link>
          {temAcessoAoPainel(usuario) && (
            <button className="btn-ghost" onClick={handleAbrirPainelGestor}>
              🔐 Painel do Gerente
            </button>
          )}
          <button className="btn-ghost" onClick={() => setTrocandoPin(true)}>
            🔑 Trocar meu PIN
          </button>
          <button className="btn-ghost" onClick={handleTrocarFuncionario}>
            Trocar funcionário
          </button>
        </div>
      </div>

      <div className="nav-tabs">
        <a
          href="#lancar"
          className={aba === 'lancar' ? 'active' : ''}
          onClick={(e) => {
            e.preventDefault();
            setAba('lancar');
          }}
        >
          Lançar gasto
        </a>
        <a
          href="#meus"
          className={aba === 'meus' ? 'active' : ''}
          onClick={(e) => {
            e.preventDefault();
            setPaginaMeus(1);
            setAba('meus');
          }}
        >
          Meus lançamentos
        </a>
      </div>

      {aba === 'lancar' &&
        (!categoriaSelecionada ? (
          <div className="cat-grid">
            {categorias.map((cat) => (
              <button
                key={cat.id}
                type="button"
                className="card cat-card"
                onClick={() => handleEscolherCategoria(cat)}
              >
                <div className="icon-badge">{cat.icone}</div>
                <div className="cname">{cat.nome}</div>
              </button>
            ))}
          </div>
        ) : (
          <div className="card" style={{ maxWidth: 420, margin: '0 auto', padding: 28 }}>
            <h3 style={{ marginTop: 0, color: 'var(--teal-deep)' }}>
              {categoriaSelecionada.icone} {categoriaSelecionada.nome}
            </h3>
            <form onSubmit={handleSubmit}>
              <div className="field">
                <label htmlFor="data">Data</label>
                <input id="data" type="date" value={data} onChange={(e) => setData(e.target.value)} required />
              </div>
              {/* Unidades antes do valor: na retirada de vitaminas a pessoa conta
                  o que tirou da prateleira e só depois soma o total. */}
              {precisaQuantidade && (
                <div className="field">
                  <label htmlFor="quantidade">Quantas vai sacar (unidades)?</label>
                  <input
                    id="quantidade"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    step={1}
                    placeholder="0"
                    value={quantidade}
                    onChange={(e) => setQuantidade(e.target.value.replace(/\D/g, ''))}
                    required
                  />
                </div>
              )}
              <div className="field">
                <label htmlFor="valor">{precisaQuantidade ? 'Valor total (R$)' : 'Valor (R$)'}</label>
                <input
                  id="valor"
                  type="text"
                  inputMode="decimal"
                  placeholder="0,00"
                  value={valor}
                  onChange={(e) => setValor(e.target.value)}
                  required
                />
              </div>
              {precisaBeneficiario && (
                <div className="field">
                  <label htmlFor="beneficiario">
                    {precisaQuantidade
                      ? 'Colaborador que irá receber essas vitaminas'
                      : 'Colaborador que vai receber o valor'}
                  </label>
                  <select
                    id="beneficiario"
                    value={beneficiarioId}
                    onChange={(e) => setBeneficiarioId(e.target.value)}
                    required
                  >
                    <option value="">Selecione...</option>
                    {colegas.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.icone} {c.nome}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="field">
                <label htmlFor="formaPagamento">Forma de pagamento</label>
                <select
                  id="formaPagamento"
                  value={formaPagamento}
                  onChange={(e) => setFormaPagamento(e.target.value as FormaPagamento)}
                >
                  {FORMAS_PAGAMENTO.map((fp) => (
                    <option key={fp} value={fp}>
                      {FORMA_PAGAMENTO_LABEL[fp]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="descricao">Descrição (opcional)</label>
                <textarea
                  id="descricao"
                  rows={3}
                  value={descricao}
                  onChange={(e) => setDescricao(e.target.value)}
                />
              </div>
              <p className="error-text">{error}</p>
              <div style={{ display: 'flex', gap: 10 }}>
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => {
                    setCategoriaSelecionada(null);
                    setBeneficiarioId('');
                  }}
                >
                  Voltar
                </button>
                <button className="btn-primary" style={{ flex: 1 }} type="submit" disabled={saving}>
                  {saving ? 'Salvando...' : 'Lançar gasto'}
                </button>
              </div>
            </form>
          </div>
        ))}

      {aba === 'meus' && (
        <div className="card" style={{ padding: 20, overflowX: 'auto' }}>
          {carregandoMeus ? (
            <p>Carregando...</p>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Horário</th>
                  <th>Categoria</th>
                  <th>Recebeu</th>
                  <th>Unid.</th>
                  <th>Forma de pagamento</th>
                  <th>Descrição</th>
                  <th>Valor</th>
                </tr>
              </thead>
              <tbody>
                {meusLancamentos.map((despesa) => (
                  <tr key={despesa.id}>
                    <td>{new Date(despesa.data + 'T00:00:00').toLocaleDateString('pt-BR')}</td>
                    <td>{fmtHora(despesa.criadoEm)}</td>
                    <td>
                      {despesa.categoria.icone} {despesa.categoria.nome}
                    </td>
                    <td>{despesa.beneficiario ? `${despesa.beneficiario.icone} ${despesa.beneficiario.nome}` : '—'}</td>
                    <td>{despesa.quantidade ?? '—'}</td>
                    <td>{FORMA_PAGAMENTO_LABEL[despesa.formaPagamento]}</td>
                    <td>{despesa.descricao ?? '—'}</td>
                    <td>{fmtMoney(Number(despesa.valor))}</td>
                  </tr>
                ))}
                {meusLancamentos.length === 0 && (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', color: 'var(--ink-soft)' }}>
                      Você ainda não lançou nenhum gasto.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
          {!carregandoMeus && totalPaginasMeus > 1 && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, marginTop: 14 }}>
              <button
                type="button"
                className="btn-ghost"
                style={{ width: 'auto' }}
                disabled={paginaMeus <= 1}
                onClick={() => setPaginaMeus((p) => p - 1)}
              >
                ◀ Anterior
              </button>
              <span style={{ fontSize: 13, color: 'var(--ink-soft)' }}>
                Página {paginaMeus} de {totalPaginasMeus}
              </span>
              <button
                type="button"
                className="btn-ghost"
                style={{ width: 'auto' }}
                disabled={paginaMeus >= totalPaginasMeus}
                onClick={() => setPaginaMeus((p) => p + 1)}
              >
                Próxima ▶
              </button>
            </div>
          )}
          <p style={{ fontSize: 12.5, color: 'var(--ink-soft)', marginTop: 14, marginBottom: 0 }}>
            Só o gerente pode editar ou excluir um lançamento.
          </p>
        </div>
      )}

      {trocandoPin && (
        <TrocarPinModal
          ehGestao={temAcessoAoPainel(usuario)}
          onClose={() => setTrocandoPin(false)}
          onTrocado={() => {
            setTrocandoPin(false);
            setToast('PIN trocado! Use o novo PIN no próximo login.');
          }}
        />
      )}

      {definindoPinGestor && (
        <DefinirPinGestorModal
          onClose={() => setDefinindoPinGestor(false)}
          onDefinido={() => {
            setDefinindoPinGestor(false);
            // O PIN mudou, mas o token continua valendo — só o estado local
            // precisa saber que o acesso ao painel está liberado agora.
            atualizarUsuarioLocal({ pinForte: true });
            entrarNoPainelGestor();
          }}
        />
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
