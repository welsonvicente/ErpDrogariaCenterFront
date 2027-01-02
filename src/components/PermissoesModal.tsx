import { useState } from 'react';
import { funcionarioService } from '../services/funcionarioService';
import type { Funcionario } from '../types';
import { PERFIL_LABEL } from '../types';
import { CHAVES_MODULOS, MODULOS, MODULOS_PADRAO_GERENTE } from '../utils/permissoes';

/**
 * O Administrador escolhe, ferramenta a ferramenta, o que cada pessoa abre. Sem lista (padrão), o gerente vê tudo e o
 * funcionário não vê nada do painel. Metas e Premiações só aparece para quem for marcado. Quem decide de verdade é o backend, a cada requisição; aqui só se grava a escolha.
 */
export function PermissoesModal({ pessoa, onClose, onSaved }: { pessoa: Funcionario; onClose: () => void; onSaved: (atualizado: Funcionario) => void }) {
  const inicial = pessoa.permissoes ?? (pessoa.perfil === 'GERENTE' ? MODULOS_PADRAO_GERENTE : []);
  const [marcados, setMarcados] = useState<string[]>(inicial);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const alternar = (chave: string) => setMarcados((atual) => (atual.includes(chave) ? atual.filter((c) => c !== chave) : [...atual, chave]));
  const eFuncionario = pessoa.perfil === 'FUNCIONARIO';
  const ganhaAcesso = eFuncionario && marcados.length > 0 && (pessoa.modulos?.length ?? 0) === 0;

  async function salvar(modulos: string[] | null) {
    setError('');
    setSaving(true);
    try {
      onSaved(await funcionarioService.definirPermissoes(pessoa.id, modulos));
    } catch (err: any) {
      setError(err?.response?.data?.message ?? 'Não foi possível salvar as ferramentas.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(23,60,58,0.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 }} onClick={onClose}>
      <div className="card" style={{ padding: 24, width: 460, maxWidth: '94vw', maxHeight: '90vh', overflow: 'auto' }} onClick={(e) => e.stopPropagation()} role="dialog" aria-label={`Ferramentas de ${pessoa.nome}`}>
        <h3 style={{ marginTop: 0 }}>
          Ferramentas — {pessoa.icone} {pessoa.nome}
        </h3>
        <p style={{ marginTop: 0, color: 'var(--muted, #5b6b6a)', fontSize: 14 }}>
          Marque o que {pessoa.nome} pode abrir. O que ficar desmarcado some do menu e é barrado pelo servidor. Papel atual: <strong>{PERFIL_LABEL[pessoa.perfil]}</strong>.
        </p>

        <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
          <button type="button" className="btn-ghost" onClick={() => setMarcados([...CHAVES_MODULOS])}>
            Marcar todas
          </button>
          <button type="button" className="btn-ghost" onClick={() => setMarcados([])}>
            Limpar
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {MODULOS.map((m) => (
            <label key={m.chave} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer' }}>
              <input type="checkbox" checked={marcados.includes(m.chave)} onChange={() => alternar(m.chave)} style={{ marginTop: 4 }} />
              <span>
                <strong>{m.rotulo}</strong>
                <br />
                <small style={{ color: 'var(--muted, #5b6b6a)' }}>{m.descricao}</small>
              </span>
            </label>
          ))}
        </div>

        {marcados.includes('FUNCIONARIOS') && (
          <p className="hint" style={{ marginTop: 12 }}>
            ⚠️ Quem tem <strong>Funcionários</strong> cria colaboradores e redefine PIN de quem tem as mesmas ferramentas ou menos. Não consegue dar ferramentas a ninguém: isso é só do Administrador.
          </p>
        )}
        {ganhaAcesso && (
          <p className="hint" style={{ marginTop: 12 }}>
            🔐 Para abrir o painel, {pessoa.nome} vai definir o próprio PIN de 6 ou mais dígitos no primeiro acesso (a tela pede sozinha).
          </p>
        )}
        {marcados.length === 0 && !eFuncionario && (
          <p className="hint" style={{ marginTop: 12 }}>
            Com nenhuma ferramenta, {pessoa.nome} continua como {PERFIL_LABEL[pessoa.perfil]} mas não abre nada do painel.
          </p>
        )}

        <p className="error-text">{error}</p>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button type="button" className="btn-ghost" onClick={onClose}>
            Cancelar
          </button>
          {pessoa.permissoes !== null && pessoa.permissoes !== undefined && (
            <button type="button" className="btn-ghost" disabled={saving} onClick={() => salvar(null)} title={pessoa.perfil === 'GERENTE' ? 'Gerente volta ao padrão (tudo, menos Metas e Premiações)' : 'Funcionário volta a não ver nenhuma'}>
              Voltar ao padrão
            </button>
          )}
          <button className="btn-primary" style={{ flex: 1 }} type="button" disabled={saving} onClick={() => salvar(marcados)}>
            {saving ? 'Salvando...' : 'Salvar'}
          </button>
        </div>
      </div>
    </div>
  );
}
