import { ManagerLayout } from '../components/ManagerLayout';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

/**
 * Gestão → Conciliador Trier: o conciliador financeiro (vendas do Trier × recebimentos de PaggPix, Stone, Cielo e
 * fechamento de caixa), embutido na moldura do painel como o Preço de venda. O app vive em
 * `ferramentas/conciliador/` (código-fonte, com testes próprios) e é gerado em `public/gestao/conciliador/` por
 * `npm run build:conciliador`. A rota é protegida (só ADMIN/GERENTE); os relatórios são lidos e conciliados inteiros no
 * navegador — nada vai ao servidor — e o histórico fica no armazenamento local de quem usa.
 */
export function ManagerConciliadorPage() {
  useDocumentTitle('Conciliador Trier');
  return (
    <ManagerLayout>
      <div className="card ferramenta-embutida ferramenta-embutida--gestao">
        <iframe src="/gestao/conciliador/index.html" title="Conciliador Trier" />
      </div>
    </ManagerLayout>
  );
}
