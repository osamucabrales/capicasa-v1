'use strict'

/**
 * Os cerebros disponiveis.
 *
 * Para plugar um novo (um modelo local, por exemplo), escreva o arquivo seguindo
 * o contrato do README daqui e adicione uma linha nesta lista. Nada mais no app
 * precisa mudar.
 */

const fs = require('fs')
const os = require('os')
const path = require('path')

const DISPONIVEIS = {
  claude: () => require('./claude'),
  // local: () => require('./local'),   <- e so descomentar quando existir
}

const PADRAO = 'claude'

/**
 * @param {string} [preferido] nome do cerebro; cai no config e depois no padrao
 */
function escolher (preferido) {
  const nome = preferido || doConfig() || PADRAO
  const carregar = DISPONIVEIS[nome]

  if (!carregar) {
    const conhecidos = Object.keys(DISPONIVEIS).join(', ')
    throw new Error(`Cerebro "${nome}" nao existe. Disponiveis: ${conhecidos}.`)
  }
  return carregar()
}

function doConfig () {
  try {
    const cfg = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.capicasa', 'config.json'), 'utf8'))
    return cfg.cerebro || null
  } catch {
    return null
  }
}

module.exports = { escolher, listar: () => Object.keys(DISPONIVEIS), PADRAO }
