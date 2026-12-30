import { useEffect, useRef, useState } from 'react'

/** Copia o texto. A segunda forma cobre navegador sem a área de transferência nova (ou página sem https). */
async function copiarTexto(texto) {
  try {
    await navigator.clipboard.writeText(texto)
    return true
  } catch {
    const campo = document.createElement('textarea')
    campo.value = texto
    campo.setAttribute('readonly', '')
    campo.style.cssText = 'position:fixed;top:0;left:0;opacity:0'
    document.body.appendChild(campo)
    campo.select()
    campo.setSelectionRange(0, texto.length)
    let copiou = false
    try { copiou = document.execCommand('copy') } catch { copiou = false }
    campo.remove()
    return copiou
  }
}

/** Botão ao lado do número da venda. O clique não sobe: dentro de um cartão ou linha, copiar não abre nada. */
export default function CopiarNumero({ numero }) {
  const [resultado, setResultado] = useState('')
  const espera = useRef(0)
  useEffect(() => () => clearTimeout(espera.current), [])

  async function copiar(event) {
    event.stopPropagation()
    const copiou = await copiarTexto(numero)
    setResultado(copiou ? 'copiado' : 'falhou')
    clearTimeout(espera.current)
    espera.current = setTimeout(() => setResultado(''), 1800)
  }

  return <button type="button" className={`copiar-numero no-print ${resultado}`} onClick={copiar} aria-label={`Copiar número da venda ${numero}`} title="Copiar número da venda">
    {resultado === 'copiado' ? <span aria-hidden="true">✓ Copiado</span> : resultado === 'falhou' ? <span aria-hidden="true">Não copiou</span> : <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 0 1 2-2h9" /></svg>}
    <span className="copiar-aviso" role="status">{resultado === 'copiado' ? 'Número copiado' : resultado === 'falhou' ? 'Não foi possível copiar' : ''}</span>
  </button>
}
