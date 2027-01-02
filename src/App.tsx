import { Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import './App.css';
import { FerramentaShell } from './components/FerramentaShell';
import { OrgLayout } from './components/OrgLayout';
import { useDocumentTitle } from './hooks/useDocumentTitle';
import { ProtectedRoute } from './components/ProtectedRoute';
import { UpdateBanner } from './components/UpdateBanner';
import { CartazesPage } from './pages/CartazesPage';
import { EmployeeCodePage } from './pages/EmployeeCodePage';
import { EmployeeExpensePage } from './pages/EmployeeExpensePage';
import { FolgasPage } from './pages/FolgasPage';
import { ManagerAuditoriaPage } from './pages/ManagerAuditoriaPage';
import { ManagerCategoriesPage } from './pages/ManagerCategoriesPage';
import { ManagerDashboardPage } from './pages/ManagerDashboardPage';
import { ManagerFuncionariosPage } from './pages/ManagerFuncionariosPage';
import { ManagerLoginPage } from './pages/ManagerLoginPage';
import { ManagerPrecoVendaPage } from './pages/ManagerPrecoVendaPage';
import { ManagerCalendarioComprasPage } from './pages/ManagerCalendarioComprasPage';
import { ManagerCriticaPedidoPage } from './pages/ManagerCriticaPedidoPage';
import { ManagerConciliadorPage } from './pages/ManagerConciliadorPage';
import { ManagerEscalasPage } from './pages/ManagerEscalasPage';
import { ManagerMetasPage } from './pages/ManagerMetasPage';
import { ManagerPontoPage } from './pages/ManagerPontoPage';
import { MinhaEscalaPage } from './pages/MinhaEscalaPage';
import { PontoTerminalPage } from './pages/PontoTerminalPage';
import { OrganizationLoginPage } from './pages/OrganizationLoginPage';
import { OrganizationRequiredPage } from './pages/OrganizationRequiredPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { RegisterOrganizationPage } from './pages/RegisterOrganizationPage';
import { SettingsPage } from './pages/SettingsPage';
import { FiscalCertificadoPage } from './pages/fiscal/FiscalCertificadoPage';
import { FiscalConfigPage } from './pages/fiscal/FiscalConfigPage';
import { FiscalEmailsPage } from './pages/fiscal/FiscalEmailsPage';
import { FiscalFornecedoresPage } from './pages/fiscal/FiscalFornecedoresPage';
import { FiscalLayout } from './pages/fiscal/FiscalLayout';
import { FiscalLogsPage } from './pages/fiscal/FiscalLogsPage';
import { FiscalManifestacaoPage } from './pages/fiscal/FiscalManifestacaoPage';
import { FiscalNotasPage } from './pages/fiscal/FiscalNotasPage';
import { FiscalVisaoGeralPage } from './pages/fiscal/FiscalVisaoGeralPage';
import { EstoqueAgrupamentoPage } from './pages/estoque/EstoqueAgrupamentoPage';
import { EstoqueConfigPage } from './pages/estoque/EstoqueConfigPage';
import { EstoqueDashboardPage } from './pages/estoque/EstoqueDashboardPage';
import { EstoqueHistoricoPage } from './pages/estoque/EstoqueHistoricoPage';
import { EstoqueImportarPage } from './pages/estoque/EstoqueImportarPage';
import { EstoqueLayout } from './pages/estoque/EstoqueLayout';
import { EstoquePlanoAcaoPage } from './pages/estoque/EstoquePlanoAcaoPage';
import { EstoqueProdutosPage } from './pages/estoque/EstoqueProdutosPage';
import { EstoqueRankingPage } from './pages/estoque/EstoqueRankingPage';
import { EstoqueSimuladorPage } from './pages/estoque/EstoqueSimuladorPage';

/**
 * Manda "/:orgSlug/gestor/<resto>" para "/:orgSlug/gerente/<resto>", preservando
 * o caminho e a query — assim um favorito antigo do dashboard cai no dashboard,
 * e não na porta da organização.
 */
function RedirecionaGestorParaGerente() {
  const { orgSlug } = useParams<{ orgSlug: string }>();
  const { pathname, search } = useLocation();
  const destino = pathname.replace(`/${orgSlug}/gestor`, `/${orgSlug}/gerente`);
  return <Navigate to={`${destino}${search}`} replace />;
}

/**
 * Ferramentas legadas mantidas apenas como referência/backup. Cartazes e
 * Folgas já possuem telas React nativas nas rotas usadas no dia a dia; hoje
 * esta casca atende somente a versão histórica de Cartazes em
 * "/cartazes/completo".
 *
 * Ficam sob a rota da organização como todo o resto ("/:orgSlug/folgas"), e
 * não soltas em "/tools/arquivo.html": o slug na URL é o que identifica o
 * inquilino em todo o sistema, e uma ferramenta que guarda dado por organização
 * não podia ser a exceção. Como um arquivo estático não vira rota do React, a
 * página é embutida aqui — mesma origem, então ela continua lendo a sessão do
 * localStorage exatamente como antes. A moldura (FerramentaShell) é a mesma
 * usada pela versão já reescrita, então a transição entre as duas não muda a
 * casca ao redor.
 */
function FerramentaEstatica({ arquivo, titulo }: { arquivo: string; titulo: string }) {
  useDocumentTitle(titulo);
  return (
    <FerramentaShell titulo={titulo}>
      <div className="card ferramenta-embutida ferramenta-embutida--painel">
        <iframe src={`/tools/${arquivo}`} title={titulo} />
      </div>
    </FerramentaShell>
  );
}

function App() {
  return (
    <>
      <UpdateBanner />
      <Routes>
        {/* Login geral: o gerente entra com e-mail+senha sem saber o slug da organização de antemão. */}
        <Route path="/" element={<OrganizationLoginPage />} />
        <Route path="/cadastro" element={<RegisterOrganizationPage />} />

        {/*
          Links sem o slug da empresa (por exemplo, "/funcionario") não podem
          cair em ":orgSlug": nesse caso a palavra "funcionario" seria lida
          como uma organização. Primeiro pedimos o contexto e então levamos ao
          login apropriado, preservando a rota de ferramentas solicitada.
        */}
        <Route path="funcionario/*" element={<OrganizationRequiredPage entrada="funcionario" />} />
        <Route path="gerente/*" element={<OrganizationRequiredPage entrada="gerente" />} />
        <Route path="gestor/*" element={<OrganizationRequiredPage entrada="gerente" />} />
        <Route path="cartazes/*" element={<OrganizationRequiredPage entrada="ferramenta" />} />
        <Route path="ponto/*" element={<OrganizationRequiredPage entrada="funcionario" />} />
        <Route path="folgas/*" element={<OrganizationRequiredPage entrada="ferramenta" />} />
        <Route path="ferramentas/*" element={<OrganizationRequiredPage entrada="ferramenta" />} />
        <Route path="configuracoes/*" element={<OrganizationRequiredPage entrada="gerente" />} />

        <Route path=":orgSlug" element={<OrgLayout />}>
          {/* Entrada pública do funcionário (terminal do balcão): pede código+PIN direto, sem tela intermediária. */}
          <Route index element={<EmployeeCodePage />} />
          <Route path="funcionario" element={<EmployeeCodePage />} />
          <Route path="funcionario/lancar" element={<EmployeeExpensePage />} />
          <Route path="funcionario/escala" element={<MinhaEscalaPage />} />

          {/* Ferramentas do balcão — usáveis por funcionário e por gerente. */}
          <Route path="cartazes" element={<CartazesPage />} />
          <Route
            path="cartazes/completo"
            element={<FerramentaEstatica arquivo="cartazes.html" titulo="Cartazes e panfletos (completo)" />}
          />
          <Route path="folgas" element={<FolgasPage />} />

          {/* Controle de ponto — a tela da loja (rosto/digital). Quem manda é o token do aparelho autorizado, não um login. */}
          <Route path="ponto" element={<PontoTerminalPage />} />

          {/* Login direto de gerente já sabendo o slug (atalho opcional) e o hub pós-login. */}
          <Route path="gerente/login" element={<ManagerLoginPage />} />
          {/* O hub de módulos sumiu: com o menu lateral, uma tela só pra listar
              "Gastos" era um clique a mais em toda entrada. Links antigos e o
              atalho "← Ferramentas" caem no painel. */}
          <Route path="ferramentas" element={<Navigate to="../gerente" replace />} />
          <Route
            path="configuracoes"
            element={
              <ProtectedRoute>
                <SettingsPage />
              </ProtectedRoute>
            }
          />

          {/* Módulo Gastos */}
          <Route
            path="gerente"
            element={
              <ProtectedRoute modulo="GASTOS">
                <ManagerDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="gerente/funcionarios"
            element={
              <ProtectedRoute modulo="FUNCIONARIOS">
                <ManagerFuncionariosPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="gerente/categorias"
            element={
              <ProtectedRoute modulo="GASTOS">
                <ManagerCategoriesPage />
              </ProtectedRoute>
            }
          />
          {/* Gestão — aplicativo de preço de venda (ferramenta estática embutida). */}
          <Route
            path="gerente/preco-de-venda"
            element={
              <ProtectedRoute modulo="PRECO_VENDA">
                <ManagerPrecoVendaPage />
              </ProtectedRoute>
            }
          />
          {/* Gestão — calendário de compras (ferramenta estática embutida, dados no servidor). */}
          <Route
            path="gerente/calendario-compras"
            element={
              <ProtectedRoute modulo="CALENDARIO_COMPRAS">
                <ManagerCalendarioComprasPage />
              </ProtectedRoute>
            }
          />
          {/* Inteligência de Estoque — produtos parados do Trier. O Provider fica no layout, então os dados sobrevivem à navegação entre as telas do módulo. */}
          <Route
            path="gerente/estoque"
            element={
              <ProtectedRoute modulo="ESTOQUE">
                <EstoqueLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<EstoqueDashboardPage />} />
            <Route path="importar" element={<EstoqueImportarPage />} />
            <Route path="produtos" element={<EstoqueProdutosPage />} />
            <Route path="ranking" element={<EstoqueRankingPage />} />
            <Route path="plano-de-acao" element={<EstoquePlanoAcaoPage />} />
            <Route path="laboratorios" element={<EstoqueAgrupamentoPage por="laboratorio" />} />
            <Route path="fornecedores" element={<EstoqueAgrupamentoPage por="fornecedor" />} />
            <Route path="simulador" element={<EstoqueSimuladorPage />} />
            <Route path="historico" element={<EstoqueHistoricoPage />} />
            <Route path="configuracoes" element={<EstoqueConfigPage />} />
          </Route>
          {/* Monitor Fiscal — NF-e de entrada consultadas na SEFAZ (certificado A1, XML, e-mails). Só lê e organiza documentos; não mexe em estoque nem financeiro. */}
          <Route
            path="gerente/fiscal"
            element={
              <ProtectedRoute modulo="FISCAL">
                <FiscalLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<FiscalVisaoGeralPage />} />
            <Route path="notas" element={<FiscalNotasPage />} />
            <Route path="fornecedores" element={<FiscalFornecedoresPage />} />
            <Route path="manifestacao" element={<FiscalManifestacaoPage />} />
            <Route path="emails" element={<FiscalEmailsPage />} />
            <Route path="certificado" element={<FiscalCertificadoPage />} />
            <Route path="configuracoes" element={<FiscalConfigPage />} />
            <Route path="logs" element={<FiscalLogsPage />} />
          </Route>
          {/* Equipe — controle de ponto: cadastro de rosto/digital, aparelhos, espelho e ajustes. */}
          <Route
            path="gerente/ponto"
            element={
              <ProtectedRoute modulo="PONTO">
                <ManagerPontoPage />
              </ProtectedRoute>
            }
          />
          {/* Equipe — gerador inteligente de escalas: gerar, conferir, publicar, trocas, simulador e relatórios. */}
          <Route
            path="gerente/escalas"
            element={
              <ProtectedRoute modulo="ESCALAS">
                <ManagerEscalasPage />
              </ProtectedRoute>
            }
          />
          {/* Equipe — metas de venda, prêmios e fechamento do mês. */}
          <Route
            path="gerente/metas"
            element={
              <ProtectedRoute modulo="METAS">
                <ManagerMetasPage />
              </ProtectedRoute>
            }
          />
          {/* Gestão — conciliador financeiro (Trier × PaggPix/Stone/Cielo): app embutido, tudo no navegador. */}
          <Route
            path="gerente/conciliador"
            element={
              <ProtectedRoute modulo="CONCILIADOR">
                <ManagerConciliadorPage />
              </ProtectedRoute>
            }
          />
          {/* Gestão — crítica de pedido: confere o pedido do CotaPreço contra o lançamento no Trier (tudo no navegador). */}
          <Route
            path="gerente/critica-pedido"
            element={
              <ProtectedRoute modulo="CRITICA_PEDIDO">
                <ManagerCriticaPedidoPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="gerente/auditoria"
            element={
              <ProtectedRoute modulo="AUDITORIA">
                <ManagerAuditoriaPage />
              </ProtectedRoute>
            }
          />
          {/*
            As telas de gerente moravam em "/gestor/..." antes do papel ser
            renomeado. Quem tem link salvo (ou o navegador autocompletando)
            continua caindo lá — sem isto, a rota não casa com nada e a pessoa vê
            uma página em branco, sem pista do que houve.
          */}
          <Route path="gestor/*" element={<RedirecionaGestorParaGerente />} />

          {/* Uma rota inválida da organização não pode cair no login por PIN. */}
          <Route path="*" element={<NotFoundPage />} />
        </Route>

        {/* Fora de uma organização, caminhos desconhecidos também recebem um erro claro. */}
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </>
  );
}

export default App;
