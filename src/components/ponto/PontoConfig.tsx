import { useEffect, useState } from 'react';
import { mensagemDeErroPonto, pontoService, type ConfigPonto } from '../../services/pontoService';

/** Regras da loja: o que cada batida exige (foto, prova de vida, local) e os limites do reconhecimento. */
export function PontoConfiguracao() {
  const [c, setC] = useState<ConfigPonto | null>(null);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    pontoService.obterConfig().then(setC).catch((e) => setErro(mensagemDeErroPonto(e)));
  }, []);

  if (!c) return <p className="pt-dica">{erro || 'Carregando…'}</p>;
  const mudar = <K extends keyof ConfigPonto>(campo: K, valor: ConfigPonto[K]) => setC((atual) => (atual ? { ...atual, [campo]: valor } : atual));

  function usarMinhaLocalizacao() {
    setErro('');
    navigator.geolocation.getCurrentPosition(
      (p) => {
        mudar('latitude', Number(p.coords.latitude.toFixed(6)));
        mudar('longitude', Number(p.coords.longitude.toFixed(6)));
        setAviso(`Localização capturada (precisão de ${Math.round(p.coords.accuracy)} m). Salve para valer.`);
      },
      () => setErro('Não consegui a localização. Permita o acesso à localização no navegador ou digite as coordenadas.'),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }

  async function salvar() {
    setSalvando(true);
    setErro('');
    setAviso('');
    try {
      setC(await pontoService.salvarConfig(c!));
      setAviso('Configuração salva.');
    } catch (e) {
      setErro(mensagemDeErroPonto(e));
    } finally {
      setSalvando(false);
    }
  }

  return (
    <section className="card pt-painel">
      <h2>Regras da loja</h2>

      <div className="pt-grade-config">
        <label className="pt-check">
          <input type="checkbox" checked={c.exigirFoto} onChange={(e) => mudar('exigirFoto', e.target.checked)} />
          <span>
            <strong>Guardar uma foto de cada batida</strong>
            <small>O gestor confere depois. A foto é pequena e só ele vê.</small>
          </span>
        </label>
        <label className="pt-check">
          <input type="checkbox" checked={c.exigirProvaDeVida} onChange={(e) => mudar('exigirProvaDeVida', e.target.checked)} />
          <span>
            <strong>Prova de vida no rosto</strong>
            <small>Pede para piscar ou virar o rosto, para uma foto impressa ou a tela de um celular não passar. Vale só para quem usa rosto.</small>
          </span>
        </label>
        <label className="pt-check">
          <input type="checkbox" checked={c.exigirLocal} onChange={(e) => mudar('exigirLocal', e.target.checked)} />
          <span>
            <strong>Exigir estar na loja</strong>
            <small>Só aceita a batida se o aparelho estiver dentro do raio abaixo. Computador sem GPS pode ser impreciso — o aparelho já autorizado também limita onde se bate ponto.</small>
          </span>
        </label>
      </div>

      {c.exigirLocal && (
        <div className="pt-filtros">
          <label className="field">
            <span>Latitude da loja</span>
            <input inputMode="decimal" value={c.latitude ?? ''} onChange={(e) => mudar('latitude', e.target.value === '' ? null : Number(e.target.value.replace(',', '.')))} />
          </label>
          <label className="field">
            <span>Longitude da loja</span>
            <input inputMode="decimal" value={c.longitude ?? ''} onChange={(e) => mudar('longitude', e.target.value === '' ? null : Number(e.target.value.replace(',', '.')))} />
          </label>
          <label className="field">
            <span>Raio (metros)</span>
            <input type="number" min={20} max={5000} value={c.raioMetros} onChange={(e) => mudar('raioMetros', Number(e.target.value))} />
          </label>
          <div className="pt-filtros-acoes">
            <button type="button" className="btn-ghost" onClick={usarMinhaLocalizacao}>
              📍 Usar minha localização agora
            </button>
          </div>
        </div>
      )}

      <div className="pt-filtros">
        <label className="field">
          <span>Rigor do reconhecimento ({c.limiteRosto.toFixed(2)})</span>
          <input type="range" min={0.35} max={0.65} step={0.01} value={c.limiteRosto} onChange={(e) => mudar('limiteRosto', Number(e.target.value))} />
          <small className="pt-dica">Mais para a esquerda = mais rigoroso (pode recusar a própria pessoa). Mais para a direita = mais flexível. 0,50 é o ponto de partida.</small>
        </label>
        <label className="field">
          <span>Intervalo mínimo entre batidas (segundos)</span>
          <input type="number" min={0} max={3600} value={c.intervaloMinimoSegundos} onChange={(e) => mudar('intervaloMinimoSegundos', Number(e.target.value))} />
        </label>
        <label className="field">
          <span>Fuso horário da loja</span>
          <input value={c.fusoHorario} onChange={(e) => mudar('fusoHorario', e.target.value)} />
        </label>
      </div>

      {erro && (
        <p className="error-text" role="alert">
          {erro}
        </p>
      )}
      {aviso && <p className="pt-ok">{aviso}</p>}
      <button type="button" className="btn-primary" onClick={() => void salvar()} disabled={salvando}>
        {salvando ? 'Salvando…' : '💾 Salvar regras'}
      </button>
    </section>
  );
}
