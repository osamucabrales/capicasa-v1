const fs = require('fs'), path = require('path'), os = require('os')
const lx = require('../src/engine/lixeira')

let falhas = 0
const ok = (cond, msg) => { console.log((cond ? '  ok   ' : 'FALHA ') + msg); if (!cond) falhas++ }

// --- parser: o que vira lixeira e o que continua pedindo confirmacao ---
console.log('--- reconhecimento de comandos ---')
const casos = [
  ['rm arquivo.txt', true],
  ['rm -rf ~/Casa/notas/antigas', true],
  ['rm -f a.txt b.txt "com espaco.txt"', true],
  ['rm -rf /', true],                                  // vira lixeira, e a protecao barra
  ['rm -rf x && echo pronto', false],                  // encadeado: trava normal
  ['rm $(find . -name "*.log")', false],               // substituicao: trava normal
  ['find . -name "*.tmp" -delete', false],             // nem e rm
  ['rm -rf x | tee log', false],                       // pipe
  ['rm --no-preserve-root -rf /', false],              // opcao exotica
  ['ls -la', false],
]
for (const [cmd, esperado] of casos) {
  ok(Boolean(lx.analisarRm(cmd)) === esperado, `${esperado ? 'lixeira ' : 'trava   '} ${cmd}`)
}

// --- ciclo de vida ---
console.log('\n--- apagar, listar, restaurar ---')
const area = fs.mkdtempSync(path.join(os.tmpdir(), 'capiteste-'))
const arq = path.join(area, 'importante.md')
const pasta = path.join(area, 'fotos')
fs.writeFileSync(arq, 'conteudo que nao pode sumir')
fs.mkdirSync(pasta); fs.writeFileSync(path.join(pasta, 'a.jpg'), 'foto')

const r1 = lx.mover([arq, pasta])
ok(r1.movidos.length === 2, 'moveu o arquivo e a pasta')
ok(!fs.existsSync(arq) && !fs.existsSync(pasta), 'sumiram do lugar de origem')
ok(fs.existsSync(r1.movidos.length ? lx.listar()[0] ? path.join(os.homedir(),'.capicasa','lixeira') : '' : ''), 'a lixeira existe')

const lista = lx.listar()
ok(lista.some(i => i.nome === 'importante.md'), 'o arquivo aparece na listagem')
ok(lista.some(i => i.nome === 'fotos'), 'a pasta aparece na listagem')

const r2 = lx.restaurar('importante')
ok(r2.ok && fs.existsSync(arq), 'restaurou o arquivo para o lugar exato')
ok(fs.readFileSync(arq, 'utf8') === 'conteudo que nao pode sumir', 'o conteudo voltou intacto')

const r3 = lx.restaurar('fotos')
ok(r3.ok && fs.existsSync(path.join(pasta, 'a.jpg')), 'restaurou a pasta com o conteudo dentro')

// --- protecoes ---
console.log('\n--- o que ela nao pode engolir ---')
for (const p of [os.homedir(), path.join(os.homedir(),'Desktop'), path.join(os.homedir(),'Documents'), '/', '/System']) {
  ok(lx.protegido(p), `protegido: ${p}`)
}

// A pasta onde ela trabalha tambem e intocavel, seja qual for.
const cfgPath = path.join(os.homedir(), '.capicasa', 'config.json')
let trabalho = null
try { trabalho = JSON.parse(fs.readFileSync(cfgPath, 'utf8')).projeto } catch {}
if (trabalho) {
  const expandido = trabalho.startsWith('~') ? path.join(os.homedir(), trabalho.slice(1)) : trabalho
  ok(lx.protegido(expandido), `protegido: a pasta de trabalho (${expandido.replace(os.homedir(), '~')})`)
  ok(!lx.protegido(path.join(expandido, 'notas', 'x.md')), 'mas um arquivo dentro dela pode ir')
} else {
  console.log('  --   sem pasta de trabalho configurada, pulei essa verificacao')
}

const r4 = lx.mover([os.homedir()])
ok(r4.movidos.length === 0 && r4.erros.length === 1, 'tentar apagar a pasta pessoal e barrado')
ok(fs.existsSync(os.homedir()), 'a pasta pessoal continua la')

// --- faxina dos 30 dias ---
console.log('\n--- faxina automatica ---')
const velho = path.join(area, 'antigo.txt')
fs.writeFileSync(velho, 'x')
lx.mover([velho], new Date(Date.now() - 40 * 86400000))
const antes = lx.listar(999).length
const removidos = lx.limparAntigos(30)
ok(removidos >= 1, `removeu ${removidos} item(ns) com mais de 30 dias`)
ok(lx.listar(999).length < antes, 'o indice encolheu')
ok(lx.listar(999).every(i => i.dias <= 30), 'so sobrou coisa recente')

fs.rmSync(area, { recursive: true, force: true })
console.log(falhas ? `\n${falhas} FALHAS` : '\nTodos os testes passaram')
process.exit(falhas ? 1 : 0)
