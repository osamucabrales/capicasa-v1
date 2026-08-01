'use strict'

/**
 * O que a capivara sabe fazer, descrito sem depender de cerebro nenhum.
 *
 * Cada cerebro (Claude hoje, um modelo local amanha) traduz esta lista para o
 * formato que ele entende — MCP, function calling, o que for. Nada aqui sabe
 * quem vai chamar.
 *
 * Uma ferramenta e:
 *   nome        identificador curto, em snake_case
 *   descricao   o que ela faz, escrito para o modelo ler e decidir usar
 *   parametros  { nome: { tipo, descricao, obrigatorio } }
 *   executar    async (args) => string   o que volta para o modelo
 */

const lixeira = require('./lixeira')

/**
 * @param {{aoEvento: (nome: string, dados?: any) => void}} ganchos
 *        Como a ferramenta avisa o resto do app (fechar a janela, trocar de pasta).
 * @returns {Array}
 */
function montar ({ aoEvento }) {
  return [
    {
      nome: 'dormir',
      descricao:
        'Encerra a CapiCasa. Use quando pedirem para voce dormir, encerrar, fechar o app ou parar de trabalhar.',
      parametros: {
        despedida: { tipo: 'string', descricao: 'Uma frase curta de despedida para falar antes de fechar.', obrigatorio: true },
      },
      async executar ({ despedida }) {
        aoEvento('dormir', despedida || 'Ate mais!')
        return 'Dormindo. Ate mais!'
      },
    },

    {
      nome: 'restaurar',
      descricao:
        'Traz de volta algo que foi para a lixeira. Use quando disserem que apagou sem querer ou pedir para desfazer.',
      parametros: {
        o_que: { tipo: 'string', descricao: 'Parte do nome ou do caminho do que querem de volta. Vazio traz o ultimo apagado.', obrigatorio: false },
      },
      async executar ({ o_que } = {}) {
        const r = lixeira.restaurar(o_que)
        if (!r.ok) return r.motivo || (r.erros || []).join('; ')
        const nomes = r.devolvidos.map((d) => d.split('/').pop()).join(', ')
        const sobra = r.erros?.length ? ` Nao deu para: ${r.erros.join('; ')}` : ''
        return `Devolvi para o lugar: ${nomes}.${sobra}`
      },
    },

    {
      nome: 'ver_lixeira',
      descricao: 'Mostra o que esta na lixeira e ha quantos dias. Use quando perguntarem o que foi apagado.',
      parametros: {},
      async executar () {
        const itens = lixeira.listar()
        if (!itens.length) return 'A lixeira esta vazia.'
        const linhas = itens.map((i) => `- ${i.nome} (de ${i.de}, ha ${i.dias} dia(s))`).join('\n')
        return `Na lixeira, some sozinho em ${lixeira.DIAS_ATE_SUMIR} dias:\n${linhas}`
      },
    },

    {
      nome: 'trocar_projeto',
      descricao: 'Passa a trabalhar em outra pasta de projeto.',
      parametros: {
        caminho: { tipo: 'string', descricao: 'Caminho absoluto da pasta do projeto.', obrigatorio: true },
      },
      async executar ({ caminho }) {
        aoEvento('projeto', caminho)
        return `Agora estou em ${caminho}. Vale a partir da proxima conversa.`
      },
    },
  ]
}

module.exports = { montar }
