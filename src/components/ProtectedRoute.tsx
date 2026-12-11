import type { ReactNode } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { lerSessao } from '../services/api';
import { podeUsarModulo, primeiraTelaDoPainel, temAcessoAoPainel, type ModuloChave } from '../utils/permissoes';

/**
 * Bloqueia o acesso às telas do painel sem a ferramenta que as libera (escopado à
 * organização atual). O ADMIN abre tudo; gerente e funcionário abrem o que o ADMIN
 * liberou pra eles — não importa por qual porta entraram, se pela tela de senha ou
 * pela rápida do balcão (código+PIN). Sem `modulo`, basta ter alguma ferramenta.
 *
 * Isto é só a porta da interface — quem autoriza de verdade é o backend, que
 * reconfere a permissão no banco a cada requisição (`requireModulo`). Mexer no
 * localStorage pra forçar a tela a abrir não dá acesso a dado nenhum: as
 * chamadas voltam 403 e a tela fica vazia.
 */
export function ProtectedRoute({ children, modulo }: { children: ReactNode; modulo?: ModuloChave }) {
  const { usuario } = useAuth();
  const { orgSlug } = useParams<{ orgSlug: string }>();

  const podeAcessar = modulo ? podeUsarModulo(usuario, modulo) : temAcessoAoPainel(usuario);

  // Tem painel, mas não esta ferramenta: leva à primeira que ele tem em vez de uma tela vazia de 403.
  if (!podeAcessar && temAcessoAoPainel(usuario)) {
    const destino = primeiraTelaDoPainel(orgSlug ?? '', usuario);
    if (destino) return <Navigate to={destino} replace />;
  }

  if (!podeAcessar) {
    // Quem chegou aqui a partir do painel de funcionário (um gerente que entra
    // pelo balcão, por código+PIN)
    // volta pra tela dele, não pra um login de gerente que ele não tem como usar
    // — ele não tem e-mail nem senha. Decidir o destino aqui, e não no "Sair" do
    // ManagerLayout, evita uma corrida: limpar a sessão re-renderiza este guard,
    // e o redirect dele venceria qualquer navegação disparada junto.
    const sessaoFuncionario = lerSessao('funcionario');
    const voltaPraFuncionario = sessaoFuncionario?.orgSlug === orgSlug;

    return <Navigate to={voltaPraFuncionario ? `/${orgSlug}/funcionario/lancar` : `/${orgSlug}/gerente/login`} replace />;
  }
  return <>{children}</>;
}
