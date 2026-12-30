import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

/**
 * Confirmação desenhada na própria página, no lugar do `confirm()` do navegador: navegadores automatizados não
 * alcançam a caixinha nativa (ela é cancelada sozinha). `await confirmar(texto)` devolve true só no "Continuar".
 */
let mostrar = null
let pendente = null

function responder(resposta) {
  const atual = pendente
  if (!atual) return
  pendente = null
  mostrar?.(null)
  atual.resolver(resposta)
}

export function confirmar(mensagem) {
  if (!mostrar) return Promise.resolve(false)
  responder(false) // nunca ficam duas perguntas abertas: a anterior conta como cancelada
  return new Promise((resolver) => {
    pendente = { resolver }
    mostrar(mensagem)
  })
}

export const temConfirmacaoAberta = () => pendente !== null

/** Fica montado uma única vez, na raiz do app. */
export function JanelaDeConfirmacao() {
  const [mensagem, setMensagem] = useState(null)
  const cancelar = useRef(null)

  useEffect(() => {
    mostrar = setMensagem
    return () => { responder(false); mostrar = null }
  }, [])

  useEffect(() => {
    if (mensagem === null) return undefined
    const antes = document.activeElement
    cancelar.current?.focus()
    // Na captura: o Esc fecha só a confirmação, não a investigação que estiver por baixo.
    const fecharComEsc = (event) => {
      if (event.key !== 'Escape' && event.key !== 'Esc') return
      event.stopPropagation()
      responder(false)
    }
    window.addEventListener('keydown', fecharComEsc, true)
    return () => {
      window.removeEventListener('keydown', fecharComEsc, true)
      antes?.focus?.()
    }
  }, [mensagem])

  if (mensagem === null) return null
  return createPortal(
    <div className="confirma-fundo no-print" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) responder(false) }}>
      <section className="confirma-janela" role="alertdialog" aria-modal="true" aria-labelledby="confirma-titulo" aria-describedby="confirma-texto">
        <header><h3 id="confirma-titulo">Confirmação</h3><button type="button" className="confirma-fechar" onClick={() => responder(false)} aria-label="Fechar">×</button></header>
        <p id="confirma-texto">{mensagem}</p>
        <div className="confirma-botoes">
          <button type="button" ref={cancelar} className="confirma-cancelar" onClick={() => responder(false)}>Cancelar</button>
          <button type="button" className="confirma-continuar" onClick={() => responder(true)}>Continuar</button>
        </div>
      </section>
    </div>,
    document.body,
  )
}
