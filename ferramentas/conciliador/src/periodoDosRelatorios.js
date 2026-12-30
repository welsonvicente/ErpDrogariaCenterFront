/**
 * De que período é um relatório já carregado, para saber se uma nova busca troca os dias ou só atualiza os mesmos.
 * Datas em aaaa-mm-dd.
 */
const paraIso = (data) => {
  const partes = /^(\d{2})\/(\d{2})\/(\d{2}|\d{4})$/.exec(String(data ?? '').trim())
  if (!partes) return ''
  return `${partes[3].length === 2 ? `20${partes[3]}` : partes[3]}-${partes[2]}-${partes[1]}`
}

export function periodoDoRelatorio(relatorio) {
  if (!relatorio) return null
  if (relatorio.periodo?.de && relatorio.periodo?.ate) return relatorio.periodo
  // buscas pela API salvas antes: o período está no nome ("Trier (API) 06/12/2026 a 07/12/2026")
  const doNome = /\(API\) (\d{2}\/\d{2}\/\d{4})(?: a (\d{2}\/\d{2}\/\d{4}))?$/.exec(relatorio.fileName ?? '')
  if (doNome) return { de: paraIso(doNome[1]), ate: paraIso(doNome[2] ?? doNome[1]) }
  // arquivo enviado à mão: do primeiro ao último dia que aparece nele
  const dias = (relatorio.rows ?? []).map((linha) => paraIso(linha.data)).filter(Boolean).sort()
  return dias.length ? { de: dias[0], ate: dias[dias.length - 1] } : null
}

/** Todos os relatórios que seriam trocados (os nulos não contam) são exatamente do período pedido. */
export function mesmoPeriodo(relatorios, de, ate) {
  return relatorios.filter(Boolean).every((relatorio) => {
    const periodo = periodoDoRelatorio(relatorio)
    return periodo?.de === de && periodo?.ate === ate
  })
}
