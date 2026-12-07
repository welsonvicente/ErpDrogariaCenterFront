import { Outlet } from 'react-router-dom';
import { ManagerLayout } from '../../components/ManagerLayout';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import '../../fiscal.css';

/**
 * Casca do Monitor Fiscal: notas fiscais de entrada que a SEFAZ distribui para o CNPJ da farmácia. O módulo só
 * LÊ e organiza documentos — não mexe em estoque nem em financeiro. O certificado digital nunca chega ao navegador.
 */
export function FiscalLayout() {
  useDocumentTitle('Monitor Fiscal');
  return (
    <ManagerLayout>
      <div className="fis-pagina">
        <Outlet />
      </div>
    </ManagerLayout>
  );
}
