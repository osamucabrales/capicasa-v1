'use strict'

/**
 * A voz neural da CapiCasa — a melhor que existe de graca em portugues.
 *
 * Usa o mesmo motor do "Ler em voz alta" do Microsoft Edge (vozes Neural do
 * Azure). Nao precisa de chave nem de cadastro, mas precisa de internet.
 *
 * Duas coisas que a gente aprendeu testando e que estao tratadas aqui:
 *
 *  1. A biblioteca NAO escapa XML. Um "&" ou "<" no meio da frase derruba a
 *     sintese com "Stream closed before the synthesis completed". Como a
 *     capivara le texto que vem de qualquer lugar, isso aconteceria.
 *
 *  2. O servidor fecha a conexao depois de ~30s parado. A biblioteca reconecta
 *     sozinha, mas a primeira fala depois de um tempo em silencio custa mais
 *     ou menos um segundo a mais. Guardamos a instancia mesmo assim: numa
 *     conversa seguida, a diferenca e grande.
 */

const { MsEdgeTTS, OUTPUT_FORMAT } = require('msedge-tts')

const VOZES = {
  francisca: {
    id: 'pt-BR-FranciscaNeural',
    titulo: 'Francisca',
    sub: 'Feminina, calorosa e clara. A mais equilibrada',
  },
  thalita: {
    id: 'pt-BR-ThalitaMultilingualNeural',
    titulo: 'Thalita',
    sub: 'Feminina, mais jovem e casual',
  },
  antonio: {
    id: 'pt-BR-AntonioNeural',
    titulo: 'Antonio',
    sub: 'Masculina, grave e tranquila',
  },
}

const PADRAO = 'francisca'

/** Sem isso, um "&" ou "<" no texto derruba a sintese. */
function escaparXml (texto) {
  return String(texto)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

/** A velocidade vira o formato que o motor entende: "+10%" / "-15%". */
function paraPorcentagem (velocidade) {
  const pct = Math.round((Number(velocidade || 1) - 1) * 100)
  const limitado = Math.max(-50, Math.min(100, pct))
  return `${limitado >= 0 ? '+' : ''}${limitado}%`
}

class VozNeural {
  constructor (nomeDaVoz = PADRAO) {
    this.voz = VOZES[nomeDaVoz] ? nomeDaVoz : PADRAO
    this._tts = null
    this._vozCarregada = null
  }

  get identificador () { return VOZES[this.voz].id }
  get descricao () { return `neural (${VOZES[this.voz].titulo}, de graca)` }

  async _motor () {
    if (this._tts && this._vozCarregada === this.voz) return this._tts
    const tts = new MsEdgeTTS()
    await tts.setMetadata(this.identificador, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3)
    this._tts = tts
    this._vozCarregada = this.voz
    return tts
  }

  /**
   * @returns {Promise<Buffer>} o mp3 pronto para tocar
   */
  async sintetizar (texto, { velocidade = 1 } = {}) {
    const limpo = escaparXml(texto)
    if (!limpo.trim()) throw new Error('nada para falar')

    const tts = await this._motor()
    const { audioStream } = tts.toStream(limpo, { rate: paraPorcentagem(velocidade) })

    const pedacos = []
    return new Promise((resolve, reject) => {
      const falhar = (erro) => {
        this._tts = null   // conexao suja: a proxima tentativa comeca limpa
        reject(erro)
      }
      audioStream.on('data', (c) => pedacos.push(c))
      audioStream.on('error', falhar)
      audioStream.on('end', () => {
        const audio = Buffer.concat(pedacos)
        if (!audio.length) return falhar(new Error('o motor devolveu audio vazio'))
        resolve(audio)
      })
    })
  }
}

/** As vozes para a interface listar. */
function opcoes () {
  return Object.entries(VOZES).map(([valor, v]) => ({ valor, titulo: v.titulo, sub: v.sub }))
}

module.exports = { VozNeural, opcoes, escaparXml, paraPorcentagem, PADRAO, VOZES }
