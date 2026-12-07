import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Alerta, Selo } from '../../components/fiscal/Elementos';
import { useAuth } from '../../context/AuthContext';
import { arquivoParaBase64, fiscalService, mensagemDeErro } from '../../services/fiscalService';
import type { CertificadoStatus } from '../../types/fiscal';
import { fmtCnpj, fmtDataHoraRecife } from '../../utils/fiscalFormat';

const MAX_BYTES = 200_000;

export function FiscalCertificadoPage() {
  const { usuario } = useAuth();
  const ehAdmin = usuario?.perfil === 'ADMIN';
  const [cert, setCert] = useState<CertificadoStatus | null>(null);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [senha, setSenha] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const entradaArquivo = useRef<HTMLInputElement>(null);

  const carregar = useCallback(async () => {
    try {
      setCert(await fiscalService.certificado());
    } catch (e) {
      setErro(mensagemDeErro(e, 'Não foi possível consultar o certificado.'));
    }
  }, []);
  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!arquivo) return;
    setEnviando(true);
    setErro('');
    setAviso('');
    try {
      setCert(await fiscalService.enviarCertificado(await arquivoParaBase64(arquivo), senha));
      setAviso('Certificado guardado com segurança (cifrado). O arquivo e a senha não ficam neste navegador.');
    } catch (err) {
      setErro(mensagemDeErro(err, 'Não foi possível guardar o certificado.'));
    } finally {
      // a senha nunca fica na memória da tela além do necessário
      setSenha('');
      setArquivo(null);
      if (entradaArquivo.current) entradaArquivo.current.value = '';
      setEnviando(false);
    }
  }

  async function remover() {
    if (!window.confirm('Remover o certificado? A consulta à SEFAZ será desligada até um novo certificado ser enviado.')) return;
    setErro('');
    setAviso('');
    try {
      await fiscalService.removerCertificado();
      await carregar();
      setAviso('Certificado removido e consulta desligada.');
    } catch (err) {
      setErro(mensagemDeErro(err, 'Não foi possível remover.'));
    }
  }

  const nivel = !cert?.existe ? 'vermelho' : cert.situacao === 'VALIDO' ? 'verde' : cert.situacao === 'VENCE_EM_BREVE' ? 'amarelo' : 'vermelho';

  return (
    <>
      <div className="fis-topo">
        <div>
          <h1>Certificado digital (A1)</h1>
          <small>Usado só pelo servidor para consultar a SEFAZ. Nunca é mostrado nem baixado.</small>
        </div>
      </div>
      {erro ? <Alerta nivel="vermelho">{erro}</Alerta> : null}
      {aviso ? <Alerta nivel="verde">{aviso}</Alerta> : null}

      <div className="card fis-painel fis-cert">
        {!cert ? (
          <p className="fis-carregando">Consultando…</p>
        ) : cert.existe ? (
          <>
            <span className="fis-cert-titulo">{cert.titular}</span>
            <div>
              <Selo nivel={nivel} texto={cert.situacao === 'VALIDO' ? 'Válido' : cert.situacao === 'VENCE_EM_BREVE' ? `Vence em ${cert.diasParaVencer} dia(s)` : cert.situacao === 'VENCIDO' ? 'Vencido' : 'Ainda não vale'} />
            </div>
            <dl className="fis-dl">
              <dt>CNPJ do certificado</dt>
              <dd>{fmtCnpj(cert.cnpj)}</dd>
              <dt>Válido de</dt>
              <dd>{fmtDataHoraRecife(cert.validoDe)}</dd>
              <dt>Válido até</dt>
              <dd>{fmtDataHoraRecife(cert.validoAte)}</dd>
              <dt>Enviado por</dt>
              <dd>
                {cert.enviadoPor ?? '—'} em {fmtDataHoraRecife(cert.enviadoEm)}
              </dd>
            </dl>
            {ehAdmin ? (
              <div className="fis-linha-acoes">
                <button type="button" className="btn-ghost" onClick={() => void remover()}>
                  Remover certificado
                </button>
              </div>
            ) : null}
          </>
        ) : (
          <p>
            <b>Nenhum certificado cadastrado.</b> Sem ele o sistema não consegue consultar a SEFAZ.
          </p>
        )}
      </div>

      {ehAdmin ? (
        <form className="card fis-painel" onSubmit={(e) => void enviar(e)} autoComplete="off">
          <h2>{cert?.existe ? 'Substituir certificado' : 'Enviar certificado'}</h2>
          <div className="fis-form-grid">
            <label className="field">
              <span>Arquivo .pfx ou .p12</span>
              <input
                ref={entradaArquivo}
                type="file"
                accept=".pfx,.p12,application/x-pkcs12"
                onChange={(e) => {
                  const escolhido = e.target.files?.[0] ?? null;
                  if (escolhido && escolhido.size > MAX_BYTES) {
                    setErro('Esse arquivo é grande demais para um certificado A1.');
                    e.target.value = '';
                    setArquivo(null);
                    return;
                  }
                  setErro('');
                  setArquivo(escolhido);
                }}
              />
            </label>
            <label className="field">
              <span>Senha do certificado</span>
              <input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="new-password" />
            </label>
          </div>
          <div className="fis-linha-acoes">
            <button type="submit" className="btn-primary" disabled={enviando || !arquivo || !senha}>
              {enviando ? 'Enviando…' : 'Guardar certificado'}
            </button>
          </div>
          <p className="fis-dica">
            O arquivo e a senha são cifrados (AES-256-GCM) no servidor. Só administradores podem enviar ou remover o certificado. O sistema confere a senha,
            a validade e se o certificado é do CNPJ da empresa antes de guardar.
          </p>
        </form>
      ) : (
        <Alerta nivel="amarelo">Somente administradores podem enviar ou remover o certificado digital.</Alerta>
      )}
    </>
  );
}
