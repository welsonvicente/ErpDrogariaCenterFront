import { useEffect, useState } from 'react';
import { mensagemDeErroPonto, pontoService } from '../../services/pontoService';

/** A foto tirada na hora da batida (só o gestor vê). Baixa com o token e solta a URL ao fechar. */
export function FotoDaBatida({ id, onFechar }: { id: string; onFechar: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [erro, setErro] = useState('');

  useEffect(() => {
    let atual: string | null = null;
    let cancelado = false;
    pontoService
      .fotoDaBatida(id)
      .then((u) => {
        if (cancelado) URL.revokeObjectURL(u);
        else {
          atual = u;
          setUrl(u);
        }
      })
      .catch((e) => !cancelado && setErro(mensagemDeErroPonto(e, 'Não foi possível carregar a foto.')));
    return () => {
      cancelado = true;
      if (atual) URL.revokeObjectURL(atual);
    };
  }, [id]);

  return (
    <div className="pt-modal-fundo" role="dialog" aria-modal="true" aria-label="Foto da batida" onClick={onFechar}>
      <div className="pt-modal pt-modal-foto" onClick={(e) => e.stopPropagation()}>
        {erro ? <p className="error-text">{erro}</p> : url ? <img src={url} alt="Foto tirada na hora da batida" /> : <p className="pt-dica">Carregando…</p>}
        <div className="pt-modal-acoes">
          <button type="button" className="btn-ghost" onClick={onFechar}>
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}
