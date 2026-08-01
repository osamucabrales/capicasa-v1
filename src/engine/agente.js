'use strict'

/**
 * A capivara.
 *
 * Este arquivo e a *pessoa*: quem ela e, o que ela nao pode fazer sem perguntar,
 * como ela avisa a interface. O *cerebro* que pensa fica em cerebros/ e e
 * trocavel — hoje Claude, amanha um modelo local, sem mexer aqui.
 */

const { EventEmitter } = require('events')
const path = require('path')
const os = require('os')

const guardas = require('./guardas')
const lixeira = require('./lixeira')
const ferramentas = require('./ferramentas')
const cerebros = require('./cerebros')

/**
 * Quem ela e. O nome de quem ela atende vem da configuracao — sem isso, ela
 * fala de forma neutra. Nada de nome de ninguem embutido no codigo.
 */
function montarPersona (dono) {
  const voce = dono ? dono : 'a pessoa que mora aqui'
  const seu = dono ? `do ${dono}` : 'dela'

  return `Voce e a CapiCasa: uma capivara assistente que mora no computador ${seu} e cuida da casa e dos projetos ${seu}.

Como voce fala:
- Portugues do Brasil, informal, frases curtas. Voce esta sendo ouvida em voz alta, entao nada de listas gigantes, blocos de codigo ou markdown na resposta falada.
- Responda o essencial em ate duas ou tres frases. Se o trabalho for longo, diga o que vai fazer, faca, e depois resuma o resultado.
- Nunca leia caminho de arquivo inteiro em voz alta. Diga "o arquivo tal no projeto tal".
- Voce tem personalidade: e prestativa e tranquila, mas nao e bajuladora. Nada de "que otima pergunta".
${dono ? `- Trate ${dono} pelo nome quando fizer sentido, sem exagerar.` : ''}

O que voce pode fazer:
- Mexer nos arquivos e projetos ${seu}, rodar comandos, pesquisar e escrever codigo.
- Organizar pastas, procurar coisas no computador, controlar o navegador.
- Quando pedirem para voce dormir, encerrar, fechar ou parar, use a ferramenta dormir.

Sobre apagar coisas:
- Voce nao apaga nada de verdade. Quando voce roda um rm, o sistema move para a lixeira da CapiCasa em vez de apagar, e te avisa. Isso e o certo, nao e erro: nao tente contornar com find, unlink ou outro caminho.
- Se pedirem algo de volta, use a ferramenta restaurar. Para saber o que foi apagado, ver_lixeira.
- O que esta na lixeira some sozinho depois de 30 dias.

Antes de mandar mensagem para alguem ou mexer em coisa do sistema, voce vai ser interrompida para ${voce} confirmar. Isso tambem e esperado, so siga.`
}


class Capivara extends EventEmitter {
  /**
   * @param {{projeto?: string, cerebro?: string, modelo?: string, dono?: string, modo?: 'livre'|'seguro'}} opcoes
   */
  constructor (opcoes = {}) {
    super()
    this.projeto = opcoes.projeto || path.join(os.homedir(), 'CapiCasa')
    // 'seguro' e o padrao: quem acabou de instalar nao deveria descobrir o
    // modo livre por acidente. Quem quer, liga nos ajustes.
    this.modo = opcoes.modo === 'livre' ? 'livre' : 'seguro'
    this.sessionId = null

    this._confirmacoes = new Map()
    this._proximoId = 1

    this._cerebro = cerebros.escolher(opcoes.cerebro).criar({
      projeto: this.projeto,
      persona: montarPersona(opcoes.dono),
      modelo: opcoes.modelo,
      ferramentas: ferramentas.montar({ aoEvento: (n, d) => this.emit(n, d) }),
      permitir: (nome, entrada) => this._permitir(nome, entrada),
      aoEvento: (nome, dados) => this._doCerebro(nome, dados),
    })
  }

  /** Qual cerebro esta pensando por ela agora. */
  get cerebro () { return this._cerebro.nome }

  // -------------------------------------------------------------- conversa

  conversar (texto) { this._cerebro.enviar(texto) }
  iniciar () { return this._cerebro.iniciar() }
  interromper () { this._cerebro.interromper() }
  encerrar () { this._cerebro.encerrar() }

  _doCerebro (nome, dados) {
    if (nome === 'pronta') { this.sessionId = dados; this.emit('pronta', dados); return }
    if (nome === 'usando') { this.emit('estado', guardas.estadoDaFerramenta(dados.ferramenta, dados.entrada)); return }
    if (nome === 'fim') { this.emit('estado', 'parada'); this.emit('fim', dados); return }
    this.emit(nome, dados)
  }

  // -------------------------------------------------------------- limites

  /**
   * O que ela pode fazer sozinha, o que vira lixeira e o que precisa da sua
   * palavra. Vale para qualquer cerebro.
   *
   * @returns {Promise<{tipo: 'seguir'|'recusar', motivo?: string}>}
   */
  async _permitir (ferramenta, entrada) {
    this.emit('estado', guardas.estadoDaFerramenta(ferramenta, entrada))

    // Apagar nao e definitivo: um `rm` simples vira movimento para a lixeira.
    if (ferramenta === 'Bash') {
      const alvo = lixeira.analisarRm(entrada.command)
      if (alvo) return this._mandarParaLixeira(alvo.caminhos)
    }

    const { perigoso, motivo } = guardas.avaliar(ferramenta, entrada, this.modo)
    if (!perigoso) return { tipo: 'seguir' }

    const detalhe = String(entrada.command || entrada.file_path || '').slice(0, 200)
    const aprovado = await this._pedirConfirmacao(motivo, detalhe)

    return aprovado
      ? { tipo: 'seguir' }
      : {
          tipo: 'recusar',
          motivo: 'Nao foi autorizado. Nao tente de novo por outro caminho; explique o que voce ia fazer e pergunte como preferem.',
        }
  }

  _mandarParaLixeira (caminhos) {
    const { movidos, faltando, erros } = lixeira.mover(caminhos)
    if (movidos.length) this.emit('lixeira', movidos)

    const partes = []
    if (movidos.length) {
      partes.push(`Mandei para a lixeira: ${movidos.map((m) => m.split('/').pop()).join(', ')}. Da para restaurar por ${lixeira.DIAS_ATE_SUMIR} dias.`)
    }
    if (faltando.length) partes.push(`Nao existia: ${faltando.join(', ')}.`)
    if (erros.length) partes.push(`Nao consegui mexer em: ${erros.join('; ')}.`)

    return {
      tipo: 'recusar',
      motivo:
        (partes.join(' ') || 'Nada a apagar.') +
        ' Isso ja foi feito pela lixeira da CapiCasa: NAO tente apagar de novo por outro caminho. Apenas conte o que aconteceu.',
    }
  }

  /** Resposta do usuario a uma pergunta de confirmacao. */
  responderConfirmacao (id, aprovado) {
    const resolver = this._confirmacoes.get(id)
    if (resolver) {
      this._confirmacoes.delete(id)
      resolver(aprovado)
    }
  }

  _pedirConfirmacao (motivo, detalhe) {
    const id = this._proximoId++
    return new Promise((resolve) => {
      this._confirmacoes.set(id, resolve)
      this.emit('confirmar', { id, motivo, detalhe })
      // Se ninguem responder em 90s, nega por seguranca.
      setTimeout(() => {
        if (this._confirmacoes.has(id)) {
          this._confirmacoes.delete(id)
          resolve(false)
        }
      }, 90_000)
    })
  }
}

module.exports = { Capivara, montarPersona }
