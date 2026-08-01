'use strict'

/**
 * Trava de seguranca da CapiCasa.
 *
 * A capivara roda em bypassPermissions: ela le, escreve e navega sem pedir
 * nada. Este modulo marca as poucas acoes que sao caras de desfazer, e essas
 * viram uma pergunta falada antes de acontecer.
 */

// Comandos de shell que apagam, sobrescrevem ou mandam coisa pra fora.
//
// A ordem importa: a primeira regra que casar e a que voce vai ouvir. As mais
// graves vem antes, para "sudo rm x" ser anunciado como comando de
// administrador, e nao como um apagar qualquer.
const PADROES_PERIGOSOS = [
  { re: /\bsudo\b/i, motivo: 'rodar comando como administrador' },
  { re: /\b(dd|mkfs|diskutil\s+(erase|reformat|partition))\b/i, motivo: 'formatar ou sobrescrever disco' },
  { re: /\brm\s+(-\w*\s+)*-\w*[rf]/i, motivo: 'apagar arquivos ou pastas' },
  { re: /\brm\s+/i, motivo: 'apagar arquivo' },
  { re: /\b(shred|srm)\b/i, motivo: 'apagar arquivo em definitivo' },
  { re: /\bmv\s+[^|]*\s+\/(?:Volumes|System|Library|usr|etc|var)\b/i, motivo: 'mover arquivo para uma pasta do sistema' },
  { re: /\bchmod\s+(-\w+\s+)*(777|-R)/i, motivo: 'mudar permissoes em massa' },
  { re: /\bchown\b/i, motivo: 'mudar dono de arquivos' },
  { re: /\bgit\s+push\b.*(--force|-f\b)/i, motivo: 'sobrescrever o historico remoto do git' },
  { re: /\bgit\s+(reset\s+--hard|clean\s+-\w*[fd])/i, motivo: 'descartar alteracoes nao salvas do git' },
  { re: /\bgit\s+(push|tag\s+-d|branch\s+-D)\b/i, motivo: 'alterar o repositorio remoto' },
  { re: /\b(npm|yarn|pnpm)\s+publish\b/i, motivo: 'publicar um pacote' },
  { re: /\b(shutdown|reboot|halt|killall)\b/i, motivo: 'desligar ou derrubar processos do sistema' },
  { re: /\bdefaults\s+(write|delete)\b/i, motivo: 'mudar configuracao do sistema' },
  { re: /\bcurl\b[^|]*\|\s*(sudo\s+)?(ba)?sh\b/i, motivo: 'baixar e executar um script da internet' },
  { re: />\s*\/dev\/(disk|rdisk)/i, motivo: 'escrever direto no disco' },
  { re: /\bcrontab\b|\blaunchctl\s+(load|unload|bootout)\b/i, motivo: 'mexer em tarefas agendadas do sistema' },
  { re: /\bgh\s+(pr\s+merge|release\s+create|repo\s+delete)\b/i, motivo: 'publicar algo no GitHub' },
]

// Automacoes do macOS que falam com o mundo externo.
const APPLESCRIPT_EXTERNO = [
  { re: /\bMessages\b/i, motivo: 'enviar mensagem pelo Mensagens' },
  { re: /\bMail\b/i, motivo: 'enviar e-mail' },
  { re: /\bWhatsApp\b/i, motivo: 'enviar mensagem no WhatsApp' },
  { re: /\b(delete|empty\s+trash|erase)\b/i, motivo: 'apagar itens pelo Finder' },
]

const FERRAMENTAS_LIVRES = new Set([
  'Read', 'Glob', 'Grep', 'WebSearch', 'WebFetch', 'TodoWrite', 'Task',
  'NotebookRead', 'BashOutput', 'ListMcpResources', 'ReadMcpResource',
])

// Comandos de shell que so olham, sem mudar nada. Passam mesmo no modo seguro.
const SO_LEITURA = /^\s*(ls|cat|head|tail|wc|file|stat|du|df|pwd|which|whoami|date|echo|grep|rg|find|fd|ps|env|uname|open\s+-R|git\s+(status|log|diff|show|branch|remote|config\s+--get))\b/i

/**
 * Decide se uma chamada de ferramenta precisa de confirmacao falada.
 *
 * @param {string} ferramenta
 * @param {object} entrada
 * @param {'livre'|'seguro'} modo
 *   `livre`  — ela age sozinha; so o que e caro de desfazer para e pergunta.
 *   `seguro` — ela pergunta antes de escrever ou rodar comando. E o padrao de
 *              quem acabou de instalar e ainda nao sabe o que ela faz.
 * @returns {{perigoso: boolean, motivo?: string}}
 */
function avaliar (ferramenta, entrada = {}, modo = 'livre') {
  if (FERRAMENTAS_LIVRES.has(ferramenta)) return { perigoso: false }

  if (ferramenta === 'Bash' || ferramenta === 'BashTool') {
    const cmd = String(entrada.command || '')
    for (const { re, motivo } of PADROES_PERIGOSOS) {
      if (re.test(cmd)) return { perigoso: true, motivo }
    }
    if (/\bosascript\b/i.test(cmd)) {
      for (const { re, motivo } of APPLESCRIPT_EXTERNO) {
        if (re.test(cmd)) return { perigoso: true, motivo }
      }
    }
    if (modo === 'seguro' && !SO_LEITURA.test(cmd)) {
      return { perigoso: true, motivo: `rodar o comando ${cmd.split(/\s+/)[0]}` }
    }
    return { perigoso: false }
  }

  // Escrever por cima de um arquivo do sistema ou de configuracao global.
  if (ferramenta === 'Write' || ferramenta === 'Edit' || ferramenta === 'NotebookEdit') {
    const alvo = String(entrada.file_path || entrada.notebook_path || '')
    if (/^\/(System|Library|usr|bin|sbin|etc|var)\//.test(alvo)) {
      return { perigoso: true, motivo: 'escrever em uma pasta do sistema' }
    }
    if (/\/\.(ssh|aws|gnupg)\//.test(alvo)) {
      return { perigoso: true, motivo: 'mexer nas suas chaves e credenciais' }
    }
    if (modo === 'seguro') {
      return { perigoso: true, motivo: `mexer no arquivo ${alvo.split('/').pop() || alvo}` }
    }
    return { perigoso: false }
  }

  // Ferramentas de MCP que mandam coisa pra fora (e-mail, mensagem, post).
  if (/^mcp__/.test(ferramenta)) {
    if (/(send|create_draft|post|publish|delete|archive|update)/i.test(ferramenta)) {
      return { perigoso: true, motivo: `usar ${ferramenta.split('__').pop()}` }
    }
    return { perigoso: false }
  }

  return { perigoso: false }
}

/**
 * Traduz a ferramenta em curso para o estado visual da capivara.
 */
function estadoDaFerramenta (ferramenta, entrada = {}) {
  if (/^(Read|Glob|Grep|WebSearch|WebFetch|NotebookRead)$/.test(ferramenta)) return 'pesquisando'
  if (/^(Edit|Write|NotebookEdit|MultiEdit)$/.test(ferramenta)) return 'codando'
  if (/^(Bash|BashOutput|KillShell)$/.test(ferramenta)) {
    const cmd = String(entrada.command || '')
    if (/\b(grep|find|ls|cat|which|ps|git\s+(log|status|diff))\b/.test(cmd)) return 'pesquisando'
    return 'codando'
  }
  return 'trabalhando'
}

module.exports = { avaliar, estadoDaFerramenta }
