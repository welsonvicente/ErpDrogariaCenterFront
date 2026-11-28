import { startRegistration } from '@simplewebauthn/browser';
import { useState } from 'react';
import { mensagemDeErroPonto, pontoService, type ColaboradorPonto } from '../../services/pontoService';

interface Props {
  colaborador: ColaboradorPonto;
  onFechar: () => void;
  onConcluido: () => void;
}

/**
 * Cadastro da digital via WebAuthn. A digital em si NUNCA chega ao sistema: o celular (ou a chave de segurança)
 * da pessoa a confere e só entrega uma assinatura. Por isso o cadastro é feito com o aparelho DELA: o navegador
 * mostra um QR code, ela o lê com o celular e confirma com a digital no próprio celular.
 */
export function CadastroDigitalModal({ colaborador, onFechar, onConcluido }: Props) {
  const [fase, setFase] = useState<'inicio' | 'aguardando' | 'feito'>('inicio');
  const [erro, setErro] = useState('');

  async function cadastrar() {
    setErro('');
    setFase('aguardando');
    try {
      const { desafioId, opcoes } = await pontoService.iniciarDigital(colaborador.usuarioId);
      const resposta = await startRegistration({ optionsJSON: opcoes });
      await pontoService.confirmarDigital(colaborador.usuarioId, desafioId, resposta);
      setFase('feito');
    } catch (e) {
      const nome = (e as { name?: string })?.name;
      if (nome === 'NotAllowedError' || nome === 'AbortError') setErro('O cadastro foi cancelado ou demorou demais. Tente de novo.');
      else if (nome === 'InvalidStateError') setErro('Este aparelho já está cadastrado para esta pessoa.');
      else setErro(mensagemDeErroPonto(e, 'Não foi possível cadastrar a digital neste navegador.'));
      setFase('inicio');
    }
  }

  return (
    <div className="pt-modal-fundo" role="dialog" aria-modal="true" aria-label={`Cadastrar digital de ${colaborador.nome}`}>
      <div className="pt-modal">
        <h2>Cadastrar digital — {colaborador.nome}</h2>
        {fase === 'feito' ? (
          <>
            <p className="pt-ok">✅ Digital cadastrada. Na hora de bater o ponto, {colaborador.nome} confirma com o celular.</p>
            <div className="pt-modal-acoes">
              <button type="button" className="btn-primary" onClick={onConcluido}>
                Concluir
              </button>
            </div>
          </>
        ) : (
          <>
            <ol className="pt-passos">
              <li>
                Com o <strong>celular de {colaborador.nome}</strong> em mãos, clique em “Cadastrar”.
              </li>
              <li>
                No navegador, escolha <strong>“Usar um celular ou tablet”</strong> e leia o QR code com a câmera do celular (o Bluetooth do computador precisa estar ligado).
              </li>
              <li>No celular, confirme com a <strong>digital</strong> (ou o rosto/PIN do celular).</li>
            </ol>
            <p className="pt-dica">Também funciona com uma chave de segurança USB que tenha leitor de digital.</p>
            {erro && (
              <p className="error-text" role="alert">
                {erro}
              </p>
            )}
            <div className="pt-modal-acoes">
              <button type="button" className="btn-ghost" onClick={onFechar}>
                Cancelar
              </button>
              <button type="button" className="btn-primary" onClick={() => void cadastrar()} disabled={fase === 'aguardando'}>
                {fase === 'aguardando' ? 'Aguardando o celular…' : '👆 Cadastrar'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
