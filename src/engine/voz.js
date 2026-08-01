'use strict'

/**
 * A voz da CapiCasa.
 *
 * Ela escolhe sozinha a melhor voz disponivel, nesta ordem:
 *
 *  1. `neural`  — vozes Neural em pt-BR, de graca e sem cadastro (o mesmo motor
 *                 do "Ler em voz alta" do Edge). E a melhor de longe. Precisa
 *                 de internet.
 *  2. `openai`  — se houver chave configurada. Um pouco melhor de entonacao,
 *                 mas cobra por caractere.
 *  3. `piper`   — TTS neural offline, se estiver instalado.
 *  4. `sistema` — a voz embutida do macOS (`say`). Robotica, mas nunca falha:
 *                 e o plano B quando a internet cai.
 *
 * Para fixar uma, use "provedor_voz" no ~/.capicasa/config.json.
 */

const { spawn, execFileSync } = require('child_process')
const fs = require('fs')
const os = require('os')
const path = require('path')

const neural = require('./vozes/neural')

const CONFIG = path.join(os.homedir(), '.capicasa', 'config.json')
const PASTA_VOZ = path.join(os.homedir(), '.capicasa', 'voz')

function lerConfig () {
  try { return JSON.parse(fs.readFileSync(CONFIG, 'utf8')) } catch { return {} }
}

/**
 * Um app aberto pelo Finder herda um PATH minimo, sem homebrew. Por isso os
 * programas sao procurados por caminho absoluto, e nao pelo nome.
 */
function acharPrograma (nome, extras = []) {
  const candidatos = [
    `/usr/bin/${nome}`,
    `/bin/${nome}`,
    `/opt/homebrew/bin/${nome}`,
    `/usr/local/bin/${nome}`,
    ...extras,
  ]
  return candidatos.find((c) => fs.existsSync(c)) || nome
}

/** Procura o binario do Piper e um modelo de voz pt-BR baixado. */
function acharPiper () {
  const candidatos = [
    path.join(PASTA_VOZ, 'piper', 'piper'),
    '/opt/homebrew/bin/piper',
    '/usr/local/bin/piper',
  ]
  const binario = candidatos.find((c) => fs.existsSync(c))
  if (!binario) return null

  let modelos = []
  try {
    modelos = fs.readdirSync(PASTA_VOZ).filter((f) => f.endsWith('.onnx'))
  } catch { return null }
  if (!modelos.length) return null

  const preferida = modelos.find((m) => /(dora|female|f_|edresson)/i.test(m)) || modelos[0]
  return { binario, modelo: path.join(PASTA_VOZ, preferida) }
}

/** A melhor voz pt-BR instalada no macOS: Premium > Enhanced > compacta. */
function melhorVozSistema (preferida) {
  try {
    const saida = execFileSync(acharPrograma('say'), ['-v', '?'], { encoding: 'utf8' })
    const vozes = saida
      .split('\n')
      .filter((l) => /pt_BR/.test(l))
      .map((l) => l.split(/\s{2,}/)[0].trim())
      .filter(Boolean)

    if (preferida && vozes.includes(preferida)) return preferida
    return (
      vozes.find((v) => /premium/i.test(v)) ||
      vozes.find((v) => /enhanced/i.test(v)) ||
      vozes.find((v) => /luciana/i.test(v)) ||
      vozes[0] ||
      'Luciana'
    )
  } catch {
    return preferida || 'Luciana'
  }
}

class Voz {
  constructor () {
    this.tocando = null
    this._neural = null
    this.recarregar()
  }

  recarregar () {
    const cfg = lerConfig()
    this.chave = cfg.openai_api_key || process.env.OPENAI_API_KEY || null
    this.vozOpenai = cfg.voz_openai || 'shimmer'
    this.velocidade = cfg.velocidade || 1.05
    this.piper = acharPiper()
    this.vozSistema = melhorVozSistema(cfg.voz_sistema)

    // "neural:francisca" guarda o provedor e a voz numa escolha so.
    const escolhido = cfg.provedor_voz || ''
    const [provedor, qualVoz] = escolhido.split(':')

    if (provedor === 'neural') {
      this.provedor = 'neural'
      this.vozNeural = qualVoz || neural.PADRAO
    } else if (['openai', 'piper', 'sistema'].includes(provedor)) {
      this.provedor = provedor
    } else {
      this.provedor = 'neural'          // a melhor de graca, e o padrao
      this.vozNeural = neural.PADRAO
    }

    if (this.provedor === 'neural') {
      this._neural = new neural.VozNeural(this.vozNeural)
    }
  }

  descricao () {
    if (this.provedor === 'neural') return this._neural.descricao
    if (this.provedor === 'piper' && this.piper) return `local (Piper, ${path.basename(this.piper.modelo)})`
    if (this.provedor === 'openai') return `nuvem (OpenAI, voz ${this.vozOpenai})`
    return `macOS (${this.vozSistema})`
  }

  /** Corta a fala no meio, quando alguem comeca a falar por cima. */
  calar () {
    if (this.tocando) {
      this.tocando.kill('SIGTERM')
      this.tocando = null
    }
  }

  async falar (texto) {
    const limpo = prepararTexto(texto)
    if (!limpo) return
    this.calar()

    // Cada provedor cai no seguinte se falhar; a voz do sistema fecha a fila
    // porque ela funciona mesmo sem internet.
    const fila = {
      neural: ['neural', 'openai', 'sistema'],
      openai: ['openai', 'neural', 'sistema'],
      piper: ['piper', 'neural', 'sistema'],
      sistema: ['sistema'],
    }[this.provedor] || ['sistema']

    for (const p of fila) {
      try {
        if (p === 'neural' && this._neural) return await this._falarNeural(limpo)
        if (p === 'openai' && this.chave) return await this._falarOpenai(limpo)
        if (p === 'piper' && this.piper) return await this._falarPiper(limpo)
        if (p === 'sistema') return await this._falarSistema(limpo)
      } catch (erro) {
        console.error(`[voz] ${p} falhou (${erro.message}); tentando o proximo`)
      }
    }
  }

  async _falarNeural (texto) {
    const audio = await this._neural.sintetizar(texto, { velocidade: this.velocidade })
    return this._tocarBuffer(audio, 'mp3')
  }

  async _falarOpenai (texto) {
    const resposta = await fetch('https://api.openai.com/v1/audio/speech', {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.chave}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'gpt-4o-mini-tts',
        voice: this.vozOpenai,
        input: texto,
        speed: this.velocidade,
        instructions: 'Fale em portugues do Brasil, com tom caloroso, natural e tranquilo, como uma amiga conversando em casa.',
        response_format: 'mp3',
      }),
    })
    if (!resposta.ok) throw new Error(`${resposta.status}`)
    return this._tocarBuffer(Buffer.from(await resposta.arrayBuffer()), 'mp3')
  }

  _falarPiper (texto) {
    const wav = path.join(os.tmpdir(), `capicasa-${Date.now()}.wav`)
    return new Promise((resolve, reject) => {
      const p = spawn(this.piper.binario, ['--model', this.piper.modelo, '--output_file', wav])
      p.on('error', reject)
      p.stdin.write(texto)
      p.stdin.end()
      p.on('close', async (codigo) => {
        if (codigo !== 0 || !fs.existsSync(wav)) return reject(new Error('piper nao gerou audio'))
        await this._tocar(acharPrograma('afplay'), ['-r', String(this.velocidade), wav])
        fs.promises.unlink(wav).catch(() => {})
        resolve()
      })
    })
  }

  _falarSistema (texto) {
    return this._tocar(acharPrograma('say'), [
      '-v', this.vozSistema,
      '-r', String(Math.round(180 * this.velocidade)),
      texto,
    ])
  }

  async _tocarBuffer (audio, extensao) {
    const arquivo = path.join(os.tmpdir(), `capicasa-${Date.now()}.${extensao}`)
    fs.writeFileSync(arquivo, audio)
    try {
      await this._tocar(acharPrograma('afplay'), [arquivo])
    } finally {
      fs.promises.unlink(arquivo).catch(() => {})
    }
  }

  _tocar (cmd, args) {
    return new Promise((resolve, reject) => {
      const p = spawn(cmd, args, { stdio: 'ignore' })
      this.tocando = p
      p.on('error', reject)
      p.on('close', (codigo) => {
        if (this.tocando === p) this.tocando = null
        // Codigo diferente de zero e falha de verdade: sem isso, uma voz que
        // nao toca passa por sucesso e o usuario fica no silencio sem saber.
        if (codigo !== 0 && codigo !== null) return reject(new Error(`${path.basename(cmd)} saiu com ${codigo}`))
        resolve()
      })
    })
  }
}

/**
 * Tira do texto o que nao faz sentido em voz alta: markdown, blocos de codigo,
 * caminhos gigantes. O que sobra e o que a capivara realmente fala.
 */
function prepararTexto (texto) {
  if (!texto) return ''
  let t = String(texto)
  t = t.replace(/```[\s\S]*?```/g, ' (mandei o codigo na tela) ')
  t = t.replace(/`([^`]+)`/g, '$1')
  t = t.replace(/^#{1,6}\s*/gm, '')
  t = t.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/\*([^*]+)\*/g, '$1')
  t = t.replace(/^\s*[-*+]\s+/gm, ' ')
  t = t.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
  t = t.replace(/(\/[\w.\-]+){3,}/g, (m) => path.basename(m))
  t = t.replace(/\s+/g, ' ').trim()
  if (t.length > 700) {
    const corte = t.lastIndexOf('.', 700)
    t = t.slice(0, corte > 300 ? corte + 1 : 700)
  }
  return t
}

/**
 * A lista da pagina "Voz dela". O usuario escolhe uma VOZ, nao um "provedor" —
 * por isso as neurais aparecem uma a uma.
 */
function opcoes () {
  const cfg = lerConfig()
  const temChave = Boolean(cfg.openai_api_key || process.env.OPENAI_API_KEY)
  const piper = acharPiper()

  const lista = [
    { valor: 'auto', titulo: 'Melhor disponivel', sub: 'Ela escolhe sozinha — hoje, a Francisca' },
  ]

  for (const v of neural.opcoes()) {
    lista.push({
      valor: `neural:${v.valor}`,
      titulo: v.titulo,
      sub: `${v.sub}. De graca, precisa de internet`,
    })
  }

  lista.push({
    valor: 'sistema',
    titulo: `Voz do macOS (${melhorVozSistema(cfg.voz_sistema)})`,
    sub: 'Robotica, mas funciona sem internet',
  })

  if (piper) {
    lista.push({ valor: 'piper', titulo: 'Piper local', sub: `Offline. ${path.basename(piper.modelo)}` })
  }

  lista.push({
    valor: 'openai',
    titulo: 'OpenAI',
    sub: temChave ? 'Paga, um pouco mais expressiva' : 'Paga. Falta a chave na configuracao',
    disponivel: temChave,
  })

  return lista
}

module.exports = { Voz, prepararTexto, melhorVozSistema, acharPiper, acharPrograma, opcoes }
