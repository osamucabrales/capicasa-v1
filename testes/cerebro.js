'use strict'

/**
 * Prova que a capivara nao depende do Claude para funcionar.
 *
 * Monta um cerebro de mentira que cumpre o contrato e verifica que a persona,
 * as ferramentas, a lixeira e a trava seguem valendo — que e exatamente o que
 * precisa continuar verdadeiro quando o cerebro local entrar no lugar.
 */

const fs = require('fs')
const os = require('os')
const path = require('path')

const cerebros = require('../src/engine/cerebros')
const ferramentas = require('../src/engine/ferramentas')

let falhas = 0
const ok = (cond, msg) => { console.log((cond ? '  ok   ' : 'FALHA ') + msg); if (!cond) falhas++ }

// ------------------------------------------------------------ o registro

console.log('--- cerebros registrados ---')
ok(cerebros.listar().includes('claude'), 'o Claude esta na lista')
ok(cerebros.PADRAO === 'claude', 'o padrao e o Claude')
ok(typeof cerebros.escolher('claude').criar === 'function', 'o Claude cumpre o contrato (criar)')

let erroBom = false
try { cerebros.escolher('inexistente') } catch (e) { erroBom = /nao existe/i.test(e.message) }
ok(erroBom, 'cerebro desconhecido falha com mensagem clara')

// ------------------------------------------------------------ ferramentas

console.log('\n--- ferramentas, sem cerebro nenhum ---')
const eventos = []
const lista = ferramentas.montar({ aoEvento: (n, d) => eventos.push([n, d]) })

ok(lista.length >= 4, `${lista.length} ferramentas montadas`)
for (const f of lista) {
  const valida = f.nome && f.descricao && typeof f.executar === 'function' && f.parametros
  ok(valida, `"${f.nome}" tem nome, descricao, parametros e executar`)
}

;(async () => {
  const dormir = lista.find((f) => f.nome === 'dormir')
  await dormir.executar({ despedida: 'Boa noite!' })
  ok(eventos.some(([n, d]) => n === 'dormir' && d === 'Boa noite!'), 'dormir avisa o app com a despedida')

  const trocar = lista.find((f) => f.nome === 'trocar_projeto')
  await trocar.executar({ caminho: '/tmp/x' })
  ok(eventos.some(([n, d]) => n === 'projeto' && d === '/tmp/x'), 'trocar_projeto avisa o app')

  const ver = lista.find((f) => f.nome === 'ver_lixeira')
  ok(typeof (await ver.executar({})) === 'string', 'ver_lixeira responde em texto')

  // -------------------------------------------------------- cerebro falso

  console.log('\n--- trocando o cerebro por um de mentira ---')

  // Um cerebro que so repete o que mandam e tenta apagar um arquivo.
  const falso = {
    nome: 'falso',
    criar ({ persona, ferramentas: fs_, permitir, aoEvento }) {
      return {
        nome: 'falso',
        _persona: persona,
        _ferramentas: fs_,
        _permitir: permitir,
        enviar (t) { aoEvento('fala', `ouvi: ${t}`) },
        async iniciar () { aoEvento('pronta', 'sessao-falsa') },
        interromper () {},
        encerrar () {},
      }
    },
  }

  // Injeta o cerebro falso no registro e monta a capivara com ele.
  const registro = require('../src/engine/cerebros')
  const escolherOriginal = registro.escolher
  registro.escolher = (n) => (n === 'falso' ? falso : escolherOriginal(n))

  delete require.cache[require.resolve('../src/engine/agente')]
  const { Capivara, montarPersona } = require('../src/engine/agente')
  const capi = new Capivara({ cerebro: 'falso', projeto: os.tmpdir(), dono: 'Fulano' })

  ok(capi.cerebro === 'falso', 'a capivara aceitou outro cerebro')

  const dentro = capi._cerebro
  ok(dentro._persona === montarPersona('Fulano'), 'a persona chegou igual ao cerebro novo')
  ok(dentro._persona.includes('Fulano'), 'a persona usa o nome configurado')
  ok(!montarPersona().match(/fulano|samuel/i), 'sem nome configurado, a persona nao cita ninguem')
  ok(dentro._ferramentas.length >= 4, 'as ferramentas chegaram ao cerebro novo')

  const falas = []
  capi.on('fala', (t) => falas.push(t))
  await capi.iniciar()
  capi.conversar('oi')
  ok(falas.includes('ouvi: oi'), 'a conversa atravessa o cerebro novo')

  // -------------------------------------------------------- limites valem

  console.log('\n--- a trava e a lixeira valem para qualquer cerebro ---')

  const livre = await dentro._permitir('Read', { file_path: '/tmp/a' })
  ok(livre.tipo === 'seguir', 'ler arquivo passa direto')

  const area = fs.mkdtempSync(path.join(os.tmpdir(), 'capicerebro-'))
  const alvo = path.join(area, 'some.txt')
  fs.writeFileSync(alvo, 'conteudo')

  const apagou = await dentro._permitir('Bash', { command: `rm -rf ${alvo}` })
  ok(apagou.tipo === 'recusar', 'o rm nao chega a rodar')
  ok(/lixeira/i.test(apagou.motivo), 'o motivo explica que foi para a lixeira')
  ok(!fs.existsSync(alvo), 'o arquivo saiu do lugar')

  const lixeira = require('../src/engine/lixeira')
  const voltou = lixeira.restaurar('some.txt')
  ok(voltou.ok && fs.existsSync(alvo), 'e da para trazer de volta')
  fs.rmSync(area, { recursive: true, force: true })

  console.log('\n--- modo seguro: o padrao de quem acabou de instalar ---')
  const g = require('../src/engine/guardas')
  ok(g.avaliar('Bash', { command: 'ls -la' }, 'seguro').perigoso === false, 'seguro: olhar arquivos passa')
  ok(g.avaliar('Bash', { command: 'git status' }, 'seguro').perigoso === false, 'seguro: git status passa')
  ok(g.avaliar('Bash', { command: 'npm run build' }, 'seguro').perigoso === true, 'seguro: rodar comando pergunta')
  ok(g.avaliar('Write', { file_path: '/tmp/x.md' }, 'seguro').perigoso === true, 'seguro: escrever arquivo pergunta')
  ok(g.avaliar('Write', { file_path: '/tmp/x.md' }, 'livre').perigoso === false, 'livre: escrever arquivo passa')
  ok(g.avaliar('Read', { file_path: '/tmp/x' }, 'seguro').perigoso === false, 'seguro: ler passa')

  const capiSegura = new Capivara({ cerebro: 'falso', projeto: os.tmpdir() })
  ok(capiSegura.modo === 'seguro', 'sem configurar nada, a capivara nasce no modo seguro')
  ok(new Capivara({ cerebro: 'falso', modo: 'livre' }).modo === 'livre', 'e da para pedir o modo livre')

  // confirmacao pendente: o comando perigoso espera resposta
  let pediu = null
  capi.on('confirmar', (c) => { pediu = c })
  const promessa = dentro._permitir('Bash', { command: 'sudo rm /etc/hosts' })
  await new Promise((r) => setTimeout(r, 20))
  ok(pediu && /administrador/i.test(pediu.motivo), 'comando com sudo para e pergunta')
  capi.responderConfirmacao(pediu.id, false)
  ok((await promessa).tipo === 'recusar', 'e um "nao" barra a acao')

  registro.escolher = escolherOriginal
  console.log(falhas ? `\n${falhas} FALHAS` : '\nTodos os testes passaram')
  process.exit(falhas ? 1 : 0)
})()
