# Cérebros

A capivara é uma coisa; o cérebro que pensa por ela é outra. Este diretório guarda os
cérebros, e trocar de um para o outro é **escrever um arquivo e adicionar uma linha**.

| Cérebro | Situação | O que faz bem | O que exige |
|---|---|---|---|
| `claude.js` | ✅ em uso | mexe em arquivos, roda comandos, escreve código, pesquisa | internet + CLI autenticado |
| `local.js` | ⬜ quando você quiser | conversa, lembretes, comandos de casa — offline e sem custo | Ollama instalado |

## O contrato

Um cérebro exporta `nome` e `criar(cfg)`. O `criar` devolve um objeto com quatro métodos.

```js
criar({
  projeto,       // string  — a pasta onde ela trabalha
  persona,       // string  — quem ela é (vem pronto do agente.js)
  ferramentas,   // array   — o que ela sabe fazer (ver ../ferramentas.js)
  permitir,      // async (nomeDaFerramenta, entrada) => { tipo, motivo }
  aoEvento,      // (nome, dados) => void
  modelo,        // string  — opcional
})
// devolve:
{
  nome,          // string
  enviar(texto), // o usuario falou alguma coisa
  iniciar(),     // async: sobe e fica rodando até encerrar()
  interromper(), // para o que está fazendo, sem desligar
  encerrar(),    // desliga
}
```

### `permitir` — a trava, e ela não é opcional

Antes de **toda** ação, chame `permitir` e obedeça a resposta:

```js
const decisao = await permitir('Bash', { command: 'rm -rf ~/Casa/notas' })
// { tipo: 'seguir' }                    → pode executar
// { tipo: 'recusar', motivo: '...' }    → não execute; devolva o motivo ao modelo
```

É aí que mora a lixeira e a confirmação falada. Um cérebro que ignora o `permitir`
apaga as coisas do usuario de verdade. **Não pule esta parte.**

### `aoEvento` — como ela avisa a interface

| Evento | Quando | Dados |
|---|---|---|
| `pronta` | a sessão subiu | id da sessão |
| `fala` | ela tem algo a dizer | o texto |
| `usando` | começou a usar uma ferramenta | `{ ferramenta, entrada }` |
| `fim` | terminou a rodada | o resultado |
| `erro` | deu ruim | o erro |

## Escrevendo o cérebro local

Esboço do que `local.js` precisa fazer, usando Ollama:

```js
'use strict'
const NOME = 'local'

function criar ({ projeto, persona, ferramentas, permitir, aoEvento, modelo = 'llama3.2:3b' }) {
  const historico = [{ role: 'system', content: persona }]
  let encerrado = false

  return {
    nome: NOME,
    enviar (texto) { historico.push({ role: 'user', content: texto }); responder() },
    async iniciar () { aoEvento('pronta', 'local') },
    interromper () { /* aborte a requisição em curso */ },
    encerrar () { encerrado = true },
  }

  async function responder () {
    const r = await fetch('http://localhost:11434/api/chat', {
      method: 'POST',
      body: JSON.stringify({
        model: modelo,
        messages: historico,
        tools: ferramentas.map(paraOllama),   // traduza o formato neutro
        stream: false,
      }),
    })
    const { message } = await r.json()

    for (const chamada of message.tool_calls || []) {
      const f = ferramentas.find((x) => x.nome === chamada.function.name)
      const decisao = await permitir(f.nome, chamada.function.arguments)   // <- obrigatório
      const saida = decisao.tipo === 'seguir'
        ? await f.executar(chamada.function.arguments)
        : decisao.motivo
      historico.push({ role: 'tool', content: String(saida) })
    }

    if (message.content) aoEvento('fala', message.content)
    aoEvento('fim', {})
  }
}

module.exports = { nome: NOME, criar }
```

Depois é só:

1. Descomentar a linha `local` em [`index.js`](index.js)
2. Pôr `"cerebro": "local"` no `~/.capicasa/config.json`

Nada mais no app muda: a lixeira, a trava, a voz, os ouvidos e a carinha dela
continuam funcionando igual.

### O que esperar do modelo local

Um 3B conversa bem, anota lista e aciona comando de casa. Ele **não** vai mexer nos seus
projetos como o Claude faz — falta contexto longo e disciplina para editar arquivo sem
quebrar. A intenção é dividir: ver a arquitetura de três cérebros em
[docs/VISAO.md](../../../docs/VISAO.md).

Modelos que cabem num Mac M1 de 8 GB ou num Raspberry Pi 5:

| Modelo | Tamanho | Comentário |
|---|---|---|
| `llama3.2:3b` | ~2 GB | bom equilíbrio, português decente |
| `qwen2.5:3b` | ~2 GB | melhor em seguir instrução de ferramenta |
| `llama3.2:1b` | ~1,3 GB | rápido, para comando de casa e pouco mais |

## Um terceiro caminho: dividir por pergunta

Quando o `local.js` existir, o passo natural é um `roteador.js` — também um cérebro,
que recebe o pedido e decide sozinho quem responde: local para conversa e casa, Claude
para trabalho de verdade. Como ele cumpre o mesmo contrato, entra na lista igual aos
outros.
