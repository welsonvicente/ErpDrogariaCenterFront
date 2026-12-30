/**
 * Filtros da Central de pendências. Os que ficam dentro de "Mais filtros" não aparecem com o painel fechado; por isso
 * não voltam ligados quando a tela é reaberta — senão o botão mostra "2" e a lista vem vazia sem explicar por quê.
 */
export const SEM_FILTROS_ESCONDIDOS = { caseType: 'all', channel: 'all', source: 'all', timeStart: '', timeEnd: '' }

/** O que volta do que foi salvo neste aparelho: a busca, o botão principal escolhido e o intervalo da simulação. */
export function estadoInicialDasPendencias(salvo, botoesPrincipais) {
  return {
    ...SEM_FILTROS_ESCONDIDOS,
    filter: botoesPrincipais.includes(salvo?.filter) ? salvo.filter : 'all',
    search: salvo?.search || '',
    splitWindow: salvo?.splitWindow,
  }
}
