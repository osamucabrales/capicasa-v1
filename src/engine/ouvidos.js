'use strict'

/**
 * Os ouvidos da CapiCasa.
 *
 * O audio e capturado no app (o Electron cuida da permissao de microfone do
 * macOS) e chega aqui como webm. Este modulo so transcreve.
 *
 * Dois caminhos, escolhidos sozinhos:
 *  1. `local`  — whisper.cpp rodando no proprio Mac. Offline, de graca, e a sua
 *                voz nao sai de casa. No M1 o modelo small transcreve uma frase
 *                em menos de um segundo.
 *  2. `openai` — a API do Whisper. Nao precisa instalar nada, mas cobra por
 *                minuto e manda o audio para fora.
 */

const { spawn, execFileSync } = require('child_process')
const fs = require('fs')
const os = require('os')
const path = require('path')

const CONFIG = path.join(os.homedir(), '.capicasa', 'config.json')
const PASTA_MODELOS = path.join(os.homedir(), '.capicasa', 'whisper')

function lerConfig () {
  try { return JSON.parse(fs.readFileSync(CONFIG, 'utf8')) } catch { return {} }
}

function chave () {
  return lerConfig().openai_api_key || process.env.OPENAI_API_KEY || null
}

function achar (nomes) {
  for (const n of nomes) {
    try { return execFileSync('which', [n], { encoding: 'utf8' }).trim() } catch {}
  }
  return null
}

/** whisper.cpp instalado e com um modelo baixado? */
function acharWhisperLocal () {
  const binario = achar(['whisper-cli', 'whisper-cpp', 'main'])
  if (!binario) return null

  let modelos = []
  try {
    modelos = fs.readdirSync(PASTA_MODELOS).filter((f) => f.endsWith('.bin'))
  } catch { return null }
  if (!modelos.length) return null

  // Do maior para o menor: quanto maior, melhor entende portugues.
  const ordem = ['large', 'medium', 'small', 'base', 'tiny']
  modelos.sort((a, b) => ordem.findIndex((o) => a.includes(o)) - ordem.findIndex((o) => b.includes(o)))
  return { binario, modelo: path.join(PASTA_MODELOS, modelos[0]) }
}

function provedor () {
  const forcado = lerConfig().provedor_escuta
  const local = acharWhisperLocal()
  if (forcado === 'local') return local ? { tipo: 'local', ...local } : null
  if (forcado === 'openai') return chave() ? { tipo: 'openai' } : null
  if (local) return { tipo: 'local', ...local }
  if (chave()) return { tipo: 'openai' }
  return null
}

/**
 * @param {Buffer} audio trecho de fala em webm/opus
 * @returns {Promise<string>} o que foi dito, ou '' se nao deu para entender
 */
async function transcrever (audio) {
  const p = provedor()
  if (!p) throw new Error('sem_transcritor')
  return p.tipo === 'local' ? transcreverLocal(audio, p) : transcreverOpenai(audio)
}

/** whisper.cpp so aceita wav 16 kHz mono, entao o ffmpeg converte antes. */
async function transcreverLocal (audio, { binario, modelo }) {
  const base = path.join(os.tmpdir(), `capicasa-${Date.now()}`)
  const webm = base + '.webm'
  const wav = base + '.wav'
  fs.writeFileSync(webm, audio)

  try {
    await rodar('ffmpeg', ['-y', '-i', webm, '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', wav])
    const saida = await rodar(binario, [
      '-m', modelo,
      '-f', wav,
      '-l', 'pt',
      '-np', '-nt',          // sem barra de progresso, sem marcacao de tempo
      '-t', '4',             // 4 threads: o M1 da conta e sobra folga para o resto
      '--no-prints',
    ])
    return limpar(saida)
  } finally {
    fs.promises.unlink(webm).catch(() => {})
    fs.promises.unlink(wav).catch(() => {})
  }
}

async function transcreverOpenai (audio) {
  const k = chave()
  if (!k) throw new Error('sem_transcritor')

  const form = new FormData()
  form.append('file', new Blob([audio], { type: 'audio/webm' }), 'fala.webm')
  form.append('model', 'whisper-1')
  form.append('language', 'pt')
  form.append('prompt', 'Conversa em portugues do Brasil com uma assistente chamada CapiCasa.')

  const resposta = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${k}` },
    body: form,
  })
  if (!resposta.ok) {
    throw new Error(`whisper ${resposta.status}: ${(await resposta.text().catch(() => '')).slice(0, 160)}`)
  }
  const { text } = await resposta.json()
  return limpar(text || '')
}

function rodar (cmd, args) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args)
    let saida = ''
    let erro = ''
    p.stdout.on('data', (d) => { saida += d })
    p.stderr.on('data', (d) => { erro += d })
    p.on('error', reject)
    p.on('close', (codigo) => (codigo === 0 ? resolve(saida) : reject(new Error(erro.slice(-200) || `codigo ${codigo}`))))
  })
}

/**
 * O Whisper preenche silencio com alucinacoes conhecidas ("Legendas pela
 * comunidade", "Obrigado por assistir"). Isso corta esses casos.
 */
const RUIDO = [
  /^(legendas?|subtitles?)\b/i,
  /obrigad[oa] por assistir/i,
  /^(ah|eh|hum|hmm|uh|oh)[\s.!?]*$/i,
  /^(tchau|amem|fim)[\s.!?]*$/i,
  /^[\s.,!?…]*$/,
]

function limpar (texto) {
  const t = String(texto).replace(/\[[^\]]*\]|\([^)]*musica[^)]*\)/gi, '').trim()
  if (t.length < 2) return ''
  if (RUIDO.some((re) => re.test(t))) return ''
  return t
}

/** Para a interface avisar o que esta valendo. */
function situacao () {
  const p = provedor()
  if (!p) return { pronto: false, descricao: 'nada configurado' }
  if (p.tipo === 'local') return { pronto: true, descricao: `local (${path.basename(p.modelo)})` }
  return { pronto: true, descricao: 'nuvem (Whisper da OpenAI)' }
}

/** As opcoes da pagina "Ouvidos", com o que esta disponivel nesta maquina. */
function opcoes () {
  const local = acharWhisperLocal()
  const k = Boolean(chave())

  return [
    {
      valor: 'auto',
      titulo: 'Melhor disponivel',
      sub: 'Ela escolhe sozinha entre o que estiver instalado',
    },
    {
      valor: 'local',
      titulo: 'Whisper local',
      sub: local
        ? `Offline, de graca. ${path.basename(local.modelo)}`
        : 'Offline, de graca. Rode instalar-voz-local.sh',
      disponivel: Boolean(local),
    },
    {
      valor: 'openai',
      titulo: 'Whisper da OpenAI',
      sub: k ? 'Precisa de internet. Cobra por minuto' : 'Falta a chave na configuracao',
      disponivel: k,
    },
  ]
}

module.exports = { transcrever, situacao, opcoes, temChave: () => Boolean(provedor()), acharWhisperLocal }
