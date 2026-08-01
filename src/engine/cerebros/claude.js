'use strict'

/**
 * Cerebro: Claude (via Claude Agent SDK).
 *
 * Cumpre o contrato descrito em cerebros/README.md. Toda a parte que sabe o que
 * e MCP, hook e permissao do Claude fica aqui dentro — o resto do app so conhece
 * `enviar`, `interromper` e `encerrar`.
 *
 * Vantagem deste cerebro: mexe em arquivos, roda comandos, pesquisa e escreve
 * codigo de verdade. Precisa de internet e do CLI autenticado.
 */

const { query, createSdkMcpServer, tool } = require('@anthropic-ai/claude-agent-sdk')
const { z } = require('zod')
const fs = require('fs')
const os = require('os')
const path = require('path')

const NOME = 'claude'

/**
 * Onde mora o comando `claude`.
 *
 * Um app aberto pelo Finder herda um PATH minimo (/usr/bin:/bin:/usr/sbin:/sbin)
 * — sem homebrew, sem ~/.local/bin. Procurar "claude" pelo nome funciona no
 * terminal e falha no duplo clique, que e justamente como o app vai ser aberto.
 * Por isso a busca e por caminho absoluto.
 */
function acharClaude () {
  if (process.env.CAPICASA_CLI && fs.existsSync(process.env.CAPICASA_CLI)) {
    return process.env.CAPICASA_CLI
  }

  const casa = os.homedir()
  const candidatos = [
    path.join(casa, '.local', 'bin', 'claude'),
    path.join(casa, '.claude', 'local', 'claude'),
    '/opt/homebrew/bin/claude',
    '/usr/local/bin/claude',
    '/usr/bin/claude',
    path.join(casa, '.bun', 'bin', 'claude'),
    path.join(casa, '.volta', 'bin', 'claude'),
  ]
  return candidatos.find((c) => fs.existsSync(c)) || null
}

/** O que dizer quando nao da para pensar. Em voz alta, sem jargao. */
const SEM_CLAUDE =
  'Nao achei o Claude Code aqui no computador — e ele que me faz pensar. ' +
  'Abre o Terminal, roda claude, faz o login uma vez, e me chama de novo.'

/**
 * Traduz uma ferramenta neutra para o formato do SDK.
 */
function paraMcp (ferramenta) {
  const forma = {}
  for (const [nome, def] of Object.entries(ferramenta.parametros || {})) {
    let campo = def.tipo === 'number' ? z.number() : def.tipo === 'boolean' ? z.boolean() : z.string()
    campo = campo.describe(def.descricao || '')
    forma[nome] = def.obrigatorio ? campo : campo.optional()
  }

  return tool(ferramenta.nome, ferramenta.descricao, forma, async (args) => {
    const texto = await ferramenta.executar(args || {})
    return { content: [{ type: 'text', text: String(texto ?? '') }] }
  })
}

/**
 * @param {object} cfg
 * @param {string} cfg.projeto      pasta onde ela trabalha
 * @param {string} cfg.persona      quem ela e, em texto
 * @param {Array}  cfg.ferramentas  lista neutra (ver ferramentas.js)
 * @param {Function} cfg.permitir   async (nomeDaFerramenta, entrada) => decisao
 * @param {Function} cfg.aoEvento   (nome, dados) => void
 * @param {string} [cfg.modelo]
 */
function criar ({ projeto, persona, ferramentas, permitir, aoEvento, modelo = 'claude-opus-5' }) {
  const fila = []
  let acordar = null
  let encerrado = false
  let sessionId = null
  let stream = null

  async function * entrada () {
    while (!encerrado) {
      if (!fila.length) {
        await new Promise((r) => { acordar = r })
        continue
      }
      yield {
        type: 'user',
        message: { role: 'user', content: fila.shift() },
        parent_tool_use_id: null,
        session_id: sessionId || '',
      }
    }
  }

  /** O hook do SDK: pergunta ao app o que fazer com cada ferramenta. */
  async function preToolUse (input) {
    const decisao = await permitir(input.tool_name, input.tool_input || {})

    if (decisao.tipo === 'seguir') {
      return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'allow' } }
    }

    return {
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: decisao.motivo,
      },
    }
  }

  return {
    nome: NOME,

    enviar (texto) {
      if (!texto || !texto.trim()) return
      fila.push(texto.trim())
      if (acordar) { const r = acordar; acordar = null; r() }
    },

    async iniciar () {
      // O SDK lanca de forma sincrona quando nao acha o binario. Se isso
      // escapar, a janela abre, a capivara anima, e nada mais acontece —
      // sem uma palavra para o usuario. Entao a criacao entra no try.
      try {
        stream = query({
          prompt: entrada(),
          options: {
            cwd: projeto,
            model: modelo,
            systemPrompt: { type: 'preset', preset: 'claude_code', append: persona },
            settingSources: ['user', 'project', 'local'],
            permissionMode: 'bypassPermissions',
            allowDangerouslySkipPermissions: true,
            includePartialMessages: false,
            executable: 'node',
            pathToClaudeCodeExecutable: acharClaude() || undefined,
            mcpServers: {
              capicasa: createSdkMcpServer({
                name: 'capicasa',
                version: '1.0.0',
                tools: ferramentas.map(paraMcp),
              }),
            },
            hooks: { PreToolUse: [{ hooks: [preToolUse] }] },
          },
        })
      } catch (erro) {
        const semBinario = /binary|not found|ENOENT/i.test(erro.message || '')
        aoEvento('fala', semBinario ? SEM_CLAUDE : `Nao consegui acordar: ${erro.message}`)
        aoEvento('erro', erro)
        return
      }

      try {
        for await (const msg of stream) {
          if (msg.type === 'system' && msg.subtype === 'init') {
            sessionId = msg.session_id
            aoEvento('pronta', sessionId)
            continue
          }

          if (msg.type === 'assistant') {
            const blocos = msg.message?.content || []
            const texto = blocos.filter((b) => b.type === 'text').map((b) => b.text).join(' ').trim()
            if (texto) aoEvento('fala', texto)
            const usou = blocos.find((b) => b.type === 'tool_use')
            if (usou) aoEvento('usando', { ferramenta: usou.name, entrada: usou.input })
            continue
          }

          if (msg.type === 'result') aoEvento('fim', msg)
        }
      } catch (erro) {
        const semBinario = /binary|not found|ENOENT/i.test(erro.message || '')
        const semLogin = /not logged in|authenticate|oauth/i.test(erro.message || '')
        aoEvento('fala',
          semBinario ? SEM_CLAUDE
          : semLogin ? 'Preciso que voce faca login no Claude Code: abre o Terminal, roda claude e digita barra login.'
          : `Deu ruim aqui: ${erro.message}`)
        aoEvento('erro', erro)
      }
    },

    interromper () {
      if (stream?.interrupt) stream.interrupt().catch(() => {})
    },

    encerrar () {
      encerrado = true
      if (acordar) { acordar(); acordar = null }
      this.interromper()
    },
  }
}

module.exports = { nome: NOME, criar, acharClaude }
