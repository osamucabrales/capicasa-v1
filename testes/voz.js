const { VozNeural, escaparXml, paraPorcentagem } = require('../src/engine/vozes/neural')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { acharClaude } = require('../src/engine/cerebros/claude')
const { acharPrograma } = require('../src/engine/voz')

let falhas = 0
const ok = (c, m) => { console.log((c ? '  ok   ' : 'FALHA ') + m); if (!c) falhas++ }

console.log('--- escape de XML (o bug que derrubaria a fala) ---')
ok(escaparXml('pao & leite') === 'pao &amp; leite', 'e-comercial vira entidade')
ok(escaparXml('menor < 20') === 'menor &lt; 20', 'menor-que vira entidade')
ok(escaparXml('<b>oi</b>') === '&lt;b&gt;oi&lt;/b&gt;', 'tag html neutralizada')

console.log('\n--- velocidade ---')
ok(paraPorcentagem(1) === '+0%', '1.0 -> +0%')
ok(paraPorcentagem(1.05) === '+5%', '1.05 -> +5%')
ok(paraPorcentagem(0.8) === '-20%', '0.8 -> -20%')
ok(paraPorcentagem(9) === '+100%', 'valor absurdo e limitado')

;(async () => {
  console.log('\n--- sintese de verdade ---')
  const casos = [
    ['francisca', 'Oi! Sou a CapiCasa. Anotei café e pão na lista do mercado.'],
    ['thalita',   'Oi! Sou a CapiCasa. Anotei café e pão na lista do mercado.'],
  ]

  for (const [voz, frase] of casos) {
    const v = new VozNeural(voz)
    const t0 = Date.now()
    try {
      const audio = await v.sintetizar(frase, { velocidade: 1.05 })
      const ms = Date.now() - t0
      const arq = path.join(os.tmpdir(), `voz-${voz}.mp3`)
      fs.writeFileSync(arq, audio)
      ok(audio.length > 5000, `${voz}: ${audio.length} bytes em ${ms}ms -> ${arq}`)
    } catch (e) {
      ok(false, `${voz}: ${e.message}`)
    }
  }

  console.log('\n--- o caso que quebrava antes ---')
  const v = new VozNeural()
  try {
    const a = await v.sintetizar('Comprei pão & leite. A conta ficou < 30 reais, com <b>desconto</b>.')
    ok(a.length > 5000, `frase com & e < sintetizou (${a.length} bytes)`)
    fs.writeFileSync(path.join(os.tmpdir(), 'voz-simbolos.mp3'), a)
  } catch (e) {
    ok(false, 'frase com simbolos: ' + e.message)
  }

  console.log('\n--- fala seguida (a instancia e reaproveitada?) ---')
  const v2 = new VozNeural()
  const tempos = []
  for (let i = 0; i < 3; i++) {
    const t = Date.now()
    await v2.sintetizar(`Teste numero ${i + 1}.`)
    tempos.push(Date.now() - t)
  }
  console.log('       tempos:', tempos.map(t => t + 'ms').join(', '))
  ok(tempos[2] < tempos[0] + 400, 'as falas seguintes nao ficam mais lentas')

  console.log('\n--- o estado que a interface recebe (sem mock) ---')
  // Este bloco existe por causa de um bug real: o main.js chamava
  // voz.opcoes() na INSTANCIA, mas opcoes e funcao do MODULO. Os prints de
  // teste usam um preload de mentira, entao nada quebrava ate o app
  // empacotado abrir e a pagina de Voz morrer.
  const modulo = require('../src/engine/voz')
  const ouvidos = require('../src/engine/ouvidos')

  ok(typeof modulo.opcoes === 'function', 'opcoes e funcao do modulo de voz')
  ok(typeof new modulo.Voz().opcoes !== 'function', 'e NAO um metodo da instancia (era esse o bug)')
  ok(typeof ouvidos.opcoes === 'function', 'opcoes e funcao do modulo de ouvidos')

  const estado = {
    voz: new modulo.Voz().descricao(),
    vozes: modulo.opcoes(),
    escuta: ouvidos.situacao(),
    escutas: ouvidos.opcoes(),
  }
  ok(typeof estado.voz === 'string' && estado.voz.length > 3, 'a descricao da voz e texto: ' + estado.voz)
  ok(Array.isArray(estado.vozes) && estado.vozes.length >= 4, `${estado.vozes.length} vozes para a interface listar`)
  ok(estado.vozes.every((o) => o.valor && o.titulo), 'toda opcao de voz tem valor e titulo')
  ok(Array.isArray(estado.escutas) && estado.escutas.every((o) => o.valor && o.titulo), 'toda opcao de ouvido tem valor e titulo')
  ok(typeof estado.escuta.pronto === 'boolean', 'a situacao da escuta diz se esta pronta')

  console.log('\n--- programas achados com PATH minimo (app aberto pelo Finder) ---')
  ok(acharPrograma('say').startsWith('/'), 'say por caminho absoluto: ' + acharPrograma('say'))
  ok(acharPrograma('afplay').startsWith('/'), 'afplay por caminho absoluto')
  const c = acharClaude()
  ok(c === null || c.startsWith('/'), 'claude por caminho absoluto: ' + (c || 'nao instalado'))

  console.log(falhas ? `\n${falhas} FALHAS` : '\nTodos passaram')
  process.exit(falhas ? 1 : 0)
})()
