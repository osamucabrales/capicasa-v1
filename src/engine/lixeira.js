'use strict'

/**
 * A lixeira da CapiCasa.
 *
 * A capivara roda solta, e voce acaba autorizando as confirmacoes no automatico.
 * Entao apagar nao pode ser definitivo: todo `rm` que ela tenta rodar vira um
 * movimento para ca, com data e caminho de origem guardados. Depois de 30 dias
 * some sozinho.
 *
 * Restaurar e so devolver o arquivo para onde ele estava.
 */

const fs = require('fs')
const os = require('os')
const path = require('path')

const LIXEIRA = path.join(os.homedir(), '.capicasa', 'lixeira')
const INDICE = path.join(LIXEIRA, 'indice.json')
const DIAS_ATE_SUMIR = 30

// ---------------------------------------------------------------- indice

function lerIndice () {
  try { return JSON.parse(fs.readFileSync(INDICE, 'utf8')) } catch { return [] }
}

function salvarIndice (registros) {
  fs.mkdirSync(LIXEIRA, { recursive: true })
  fs.writeFileSync(INDICE, JSON.stringify(registros, null, 2))
}

function carimbo (data) {
  const p = (n) => String(n).padStart(2, '0')
  return `${data.getFullYear()}-${p(data.getMonth() + 1)}-${p(data.getDate())}_${p(data.getHours())}${p(data.getMinutes())}${p(data.getSeconds())}`
}

// ---------------------------------------------------------------- mover

/**
 * Manda caminhos para a lixeira, preservando de onde vieram.
 * @returns {{movidos: string[], faltando: string[], erros: string[]}}
 */
function mover (caminhos, agora = new Date()) {
  const registros = lerIndice()
  const movidos = []
  const faltando = []
  const erros = []

  for (const bruto of caminhos) {
    const origem = path.resolve(expandir(bruto))

    if (!fs.existsSync(origem)) { faltando.push(bruto); continue }

    // Guarda de seguranca: nunca engolir a casa inteira nem a propria lixeira.
    if (protegido(origem)) { erros.push(`${bruto}: pasta protegida`); continue }

    const pasta = path.join(LIXEIRA, carimbo(agora))
    fs.mkdirSync(pasta, { recursive: true })

    let destino = path.join(pasta, path.basename(origem))
    let n = 2
    while (fs.existsSync(destino)) {
      destino = path.join(pasta, `${path.basename(origem)} (${n++})`)
    }

    try {
      fs.renameSync(origem, destino)
    } catch (erro) {
      if (erro.code === 'EXDEV') {
        // Volume diferente: copia e apaga a origem.
        fs.cpSync(origem, destino, { recursive: true })
        fs.rmSync(origem, { recursive: true, force: true })
      } else {
        erros.push(`${bruto}: ${erro.message}`)
        continue
      }
    }

    registros.push({ origem, destino, quando: agora.toISOString() })
    movidos.push(origem)
  }

  if (movidos.length) salvarIndice(registros)
  return { movidos, faltando, erros }
}

function expandir (p) {
  return p.startsWith('~') ? path.join(os.homedir(), p.slice(1)) : p
}

/**
 * Pastas que nunca podem ir para a lixeira inteiras.
 *
 * Alem das pastas grandes do sistema, a pasta onde a capivara trabalha tambem
 * e intocavel — seja ela qual for. Apagar arquivos ali dentro e o trabalho
 * dela; engolir a pasta toda nao e.
 */
function protegido (alvo) {
  const casa = os.homedir()
  const intocaveis = [
    '/', casa,
    path.join(casa, '.capicasa'),
    path.join(casa, 'CapiCasa'),
    path.join(casa, 'Desktop'),
    path.join(casa, 'Documents'),
    path.join(casa, 'Downloads'),
    '/Applications', '/System', '/Library', '/usr', '/etc', '/var',
    pastaDeTrabalho(),
  ].filter(Boolean)

  return intocaveis.some((i) => path.resolve(i) === alvo) || alvo.startsWith(LIXEIRA)
}

/** A pasta configurada nos ajustes, se houver. */
function pastaDeTrabalho () {
  try {
    const cfg = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.capicasa', 'config.json'), 'utf8'))
    return cfg.projeto ? expandir(cfg.projeto) : null
  } catch {
    return null
  }
}

// ---------------------------------------------------------------- restaurar

/**
 * Devolve para o lugar de origem. O termo casa com parte do nome ou do caminho.
 * Sem termo, devolve o ultimo que entrou.
 */
function restaurar (termo) {
  const registros = lerIndice()
  if (!registros.length) return { ok: false, motivo: 'a lixeira esta vazia' }

  const candidatos = termo
    ? registros.filter((r) => r.origem.toLowerCase().includes(String(termo).toLowerCase()))
    : [registros[registros.length - 1]]

  if (!candidatos.length) return { ok: false, motivo: `nao achei nada com "${termo}" na lixeira` }

  const devolvidos = []
  const erros = []

  for (const reg of candidatos) {
    if (!fs.existsSync(reg.destino)) { erros.push(`${path.basename(reg.origem)}: ja nao esta mais na lixeira`); continue }
    if (fs.existsSync(reg.origem)) { erros.push(`${path.basename(reg.origem)}: ja existe um arquivo nesse lugar`); continue }

    try {
      fs.mkdirSync(path.dirname(reg.origem), { recursive: true })
      fs.renameSync(reg.destino, reg.origem)
      devolvidos.push(reg.origem)
    } catch (erro) {
      erros.push(`${path.basename(reg.origem)}: ${erro.message}`)
    }
  }

  salvarIndice(registros.filter((r) => !devolvidos.includes(r.origem)))
  return { ok: devolvidos.length > 0, devolvidos, erros }
}

/** O que esta na lixeira, do mais recente para o mais antigo. */
function listar (limite = 20) {
  return lerIndice()
    .slice()
    .reverse()
    .slice(0, limite)
    .map((r) => ({
      nome: path.basename(r.origem),
      de: path.dirname(r.origem).replace(os.homedir(), '~'),
      quando: r.quando,
      dias: Math.floor((Date.now() - new Date(r.quando)) / 86400000),
    }))
}

/** Faxina do que passou de 30 dias. Roda quando o app abre. */
function limparAntigos (dias = DIAS_ATE_SUMIR, agora = Date.now()) {
  const registros = lerIndice()
  const ficam = []
  let removidos = 0

  for (const r of registros) {
    if (agora - new Date(r.quando) > dias * 86400000) {
      try { fs.rmSync(r.destino, { recursive: true, force: true }) } catch {}
      removidos++
    } else {
      ficam.push(r)
    }
  }

  if (removidos) {
    salvarIndice(ficam)
    // varre pastas de data que ficaram vazias
    try {
      for (const d of fs.readdirSync(LIXEIRA)) {
        const p = path.join(LIXEIRA, d)
        if (fs.statSync(p).isDirectory() && !fs.readdirSync(p).length) fs.rmdirSync(p)
      }
    } catch {}
  }
  return removidos
}

// ---------------------------------------------------------------- parser

/**
 * Reconhece um `rm` simples o bastante para virar movimento seguro.
 *
 * Devolve null quando o comando tem pipe, encadeamento, substituicao ou
 * qualquer coisa que a gente nao consiga reescrever com seguranca — nesses
 * casos a trava normal assume e pergunta antes.
 */
function analisarRm (comando) {
  const cmd = String(comando).trim()

  if (/[|;&`]|\$\(|\|\||&&|>|</.test(cmd)) return null
  if (!/^rm\s/.test(cmd)) return null

  const partes = dividir(cmd).slice(1)
  const caminhos = []

  for (const parte of partes) {
    if (parte === '--') continue
    if (parte.startsWith('-')) {
      // aceita apenas as opcoes comuns; qualquer outra e sinal de comando exotico
      if (!/^-{1,2}[rRfvid]+$|^--(recursive|force|verbose|interactive|dir)$/.test(parte)) return null
      continue
    }
    caminhos.push(parte)
  }

  return caminhos.length ? { caminhos } : null
}

/** Divisao simples respeitando aspas. */
function dividir (linha) {
  const saida = []
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g
  let m
  while ((m = re.exec(linha))) saida.push(m[1] ?? m[2] ?? m[3])
  return saida
}

module.exports = {
  LIXEIRA,
  DIAS_ATE_SUMIR,
  mover,
  restaurar,
  listar,
  limparAntigos,
  analisarRm,
  protegido,
}
