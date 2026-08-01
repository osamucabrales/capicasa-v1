'use strict'

/* CapiCasa — interface. Animacao, microfone, balao de fala e ajustes. */

const SPRITES = {
  parada: '../../assets/capivara.png',
  trabalhando: '../../assets/capivara.png',
  ouvindo: '../../assets/escrevendo.png',
  pesquisando: '../../assets/pesquisando.png',
  codando: '../../assets/codando.png',
  falando: '../../assets/capivara.png',
  dormindo: '../../assets/capivara.png',
}

const $ = (id) => document.getElementById(id)

const bicho = $('bicho')
const balao = $('balao')
const texto = $('texto')
const confirmacao = $('confirmacao')
const zzz = $('zzz')
const ondas = $('ondas')
const microfone = $('microfone')
const barra = $('barra')
const entrada = $('entrada')
const ajustes = $('ajustes')
const acoes = $('acoes')

let spriteAtivo = $('sprite-a')
let spriteReserva = $('sprite-b')
let estadoAtual = 'parada'
let idConfirmacao = null
let sumirBalao = null
let ultimaFala = ''
let balaoFixo = false
let mouseEmCima = false

// ------------------------------------------------------------ animacao

function mudarEstado (estado) {
  if (!SPRITES[estado]) estado = 'trabalhando'
  if (estado === estadoAtual) return

  const arquivo = SPRITES[estado]
  if (spriteAtivo.getAttribute('src') !== arquivo) {
    spriteReserva.src = arquivo
    spriteReserva.classList.remove('oculto')
    spriteAtivo.classList.add('oculto')
    const t = spriteAtivo
    spriteAtivo = spriteReserva
    spriteReserva = t
  }

  bicho.className = estado
  estadoAtual = estado
  zzz.classList.toggle('escondido', estado !== 'dormindo')
}

/**
 * O balao some sozinho em 3 segundos para nao tampar a tela. O que ela disse
 * fica guardado: passar o mouse na capivara traz de volta, e some de novo
 * quando o mouse sai. Confirmacao e diferente — essa fica ate voce responder.
 */
const SEGUNDOS_NA_TELA = 3

function mostrar (msg, { confirmar = false } = {}) {
  if (!ajustes.classList.contains('escondido')) fecharAjustes()

  ultimaFala = msg
  balaoFixo = confirmar

  texto.textContent = msg
  balao.classList.remove('escondido')
  confirmacao.classList.toggle('escondido', !confirmar)
  balao.scrollTop = 0

  clearTimeout(sumirBalao)
  if (!confirmar) sumirBalao = setTimeout(esconderBalao, SEGUNDOS_NA_TELA * 1000)
}

function esconderBalao () {
  if (balaoFixo || mouseEmCima) return
  balao.classList.add('escondido')
}

/** Traz de volta o que ela acabou de dizer, sem timer enquanto o mouse fica. */
function reexibirBalao () {
  if (!ultimaFala || !balao.classList.contains('escondido')) return
  if (!ajustes.classList.contains('escondido')) return
  texto.textContent = ultimaFala
  confirmacao.classList.toggle('escondido', !balaoFixo)
  balao.classList.remove('escondido')
  clearTimeout(sumirBalao)
}

// ------------------------------------------------------------ microfone

let mudo = false          // como no Meet: ela escuta sempre, a nao ser que esteja mudo
let recorder = null
let analisador = null
let medidor = null
let enviarProximo = false

async function prepararMicrofone () {
  if (recorder) return true

  let fluxo
  try {
    fluxo = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    })
  } catch {
    mostrar('Nao consegui abrir o microfone. Libera pra mim em Ajustes do Sistema, Privacidade, Microfone.')
    return false
  }

  const ctx = new AudioContext()
  ctx.createMediaStreamSource(fluxo).connect((analisador = ctx.createAnalyser()))
  analisador.fftSize = 1024

  recorder = new MediaRecorder(fluxo, { mimeType: 'audio/webm;codecs=opus' })
  let pedacos = []

  recorder.ondataavailable = (e) => { if (e.data.size) pedacos.push(e.data) }
  recorder.onstop = () => {
    const blob = new Blob(pedacos, { type: 'audio/webm' })
    pedacos = []
    if (!mudo) recorder.start()
    if (enviarProximo && blob.size > 3000) enviarFala(blob)
    enviarProximo = false
  }

  vigiarVoz()
  return true
}

// Detector de voz: acompanha o ruido de fundo e dispara quando alguem fala.
function vigiarVoz () {
  const dados = new Float32Array(analisador.fftSize)
  let piso = 0.01
  let falando = false
  let ultimoSom = 0
  let inicio = performance.now()

  clearInterval(medidor)
  medidor = setInterval(() => {
    if (mudo || !recorder || recorder.state !== 'recording') return

    analisador.getFloatTimeDomainData(dados)
    let soma = 0
    for (let i = 0; i < dados.length; i++) soma += dados[i] * dados[i]
    const rms = Math.sqrt(soma / dados.length)

    const limiar = Math.max(piso * 2.6, 0.012)
    const agora = performance.now()

    if (rms > limiar) {
      if (!falando) { falando = true; mudarEstado('ouvindo') }
      ultimoSom = agora
    } else {
      piso = piso * 0.97 + rms * 0.03

      if (falando && agora - ultimoSom > 900) {
        falando = false
        enviarProximo = true
        inicio = agora
        recorder.stop()
      } else if (!falando && agora - inicio > 12000) {
        enviarProximo = false
        inicio = agora
        recorder.stop()
      }
    }
  }, 60)
}

async function enviarFala (blob) {
  mudarEstado('trabalhando')
  const r = await window.capi.transcrever(await blob.arrayBuffer())

  if (!r.ok) {
    if (r.erro === 'sem_transcritor') {
      mostrar('Ainda nao sei ouvir: falta instalar o Whisper local ou por a chave da OpenAI. Por ora, digita aqui embaixo.')
      definirMudo(true)
    } else {
      mostrar('Nao entendi o audio: ' + r.erro)
    }
    mudarEstado('parada')
    return
  }

  if (!r.texto) { mudarEstado('parada'); return }
  mostrar('“' + r.texto + '”')
  window.capi.conversar(r.texto)
}

async function definirMudo (valor) {
  const novo = typeof valor === 'boolean' ? valor : !mudo

  if (!novo) {
    const ok = await prepararMicrofone()
    if (!ok) return
    mudo = false
    if (recorder.state === 'inactive') recorder.start()
  } else {
    mudo = true
    if (recorder && recorder.state === 'recording') {
      enviarProximo = false
      recorder.stop()
    }
    mudarEstado('parada')
  }

  microfone.classList.toggle('mudo', mudo)
  microfone.classList.toggle('ativo', !mudo)
  microfone.title = mudo ? 'Mudo — clique para ela voltar a ouvir (⌘⇧C)' : 'Ela está ouvindo — clique para mutar (⌘⇧C)'
  barra.classList.toggle('mudo', mudo)
  ondas.classList.toggle('escondido', mudo)
}

// ------------------------------------------------------------ ajustes

/**
 * Cada assunto e uma pagina inteira, com botao de voltar — em vez de uma
 * listinha espremida. As opcoes sao desenhadas a partir do que o app
 * responde estar disponivel, entao nada aqui precisa saber de TTS.
 */

function irPara (pagina) {
  for (const p of ajustes.querySelectorAll('.pagina')) {
    p.classList.toggle('escondido', p.dataset.pagina !== pagina)
  }
  ajustes.scrollTop = 0
}

function desenharOpcoes (onde, opcoes, escolhida, aoEscolher) {
  onde.innerHTML = ''
  for (const o of opcoes) {
    const botao = document.createElement('button')
    botao.className = 'opcao' + (o.valor === escolhida ? ' marcada' : '') + (o.disponivel === false ? ' indisponivel' : '')
    botao.innerHTML = `<span class="marca"></span><span class="texto">
      <span class="titulo">${o.titulo}</span>
      <span class="sub">${o.sub || ''}</span></span>`
    botao.addEventListener('click', () => aoEscolher(o.valor))
    onde.appendChild(botao)
  }
}

async function abrirAjustes () {
  await recarregarAjustes()
  irPara('principal')
  balao.classList.add('escondido')
  await window.capi.altura(true)
  ajustes.classList.remove('escondido')
}

async function recarregarAjustes () {
  const cfg = await window.capi.lerConfig()
  const s = await window.capi.estadoInicial()

  $('projeto-atual').textContent = s.projeto.replace(/^.*\//, '') || s.projeto
  $('voz-atual').textContent = s.voz
  $('escuta-atual').textContent = s.escuta.descricao
  $('campo-dono').value = cfg.dono || ''
  $('sel-velocidade').value = cfg.velocidade || 1.05
  $('vel-valor').textContent = Number(cfg.velocidade || 1.05).toFixed(2)
  $('chk-sempre').checked = cfg.escutar_ao_abrir !== false
  $('chk-topo').checked = cfg.sempre_por_cima !== false

  const MODOS = [
    {
      valor: 'seguro',
      titulo: 'Ela pergunta antes',
      sub: 'Le e pesquisa sozinha, mas pede sua confirmacao para escrever arquivo ou rodar comando',
    },
    {
      valor: 'livre',
      titulo: 'Ela age sozinha',
      sub: 'Faz tudo sem pedir licenca. So o que e caro de desfazer para e pergunta',
    },
  ]
  $('modo-atual').textContent = cfg.modo === 'livre' ? 'Ela age sozinha' : 'Ela pergunta antes'
  desenharOpcoes($('opcoes-modo'), MODOS, cfg.modo === 'livre' ? 'livre' : 'seguro', async (valor) => {
    salvar('modo', valor)
    await recarregarAjustes()
    mostrar(valor === 'livre'
      ? 'Beleza, vou agir sozinha. Vale quando eu abrir de novo.'
      : 'Ok, vou te perguntar antes de mexer nas coisas. Vale quando eu abrir de novo.')
  })

  desenharOpcoes($('opcoes-voz'), s.vozes, cfg.provedor_voz || 'auto', async (valor) => {
    salvar('provedor_voz', valor === 'auto' ? null : valor)
    await recarregarAjustes()
  })
  $('voz-detalhe').textContent = `Falando agora com: ${s.voz}`

  desenharOpcoes($('opcoes-ouvidos'), s.escutas, cfg.provedor_escuta || 'auto', async (valor) => {
    salvar('provedor_escuta', valor === 'auto' ? null : valor)
    await recarregarAjustes()
  })
  $('escuta-detalhe').textContent = s.escuta.pronto
    ? `Ouvindo agora com: ${s.escuta.descricao}`
    : 'Ainda não sei ouvir — escolha uma opção disponível acima.'
}

function fecharAjustes () {
  ajustes.classList.add('escondido')
  irPara('principal')
  window.capi.altura(false)
}

function salvar (campo, valor) {
  window.capi.salvarConfig({ [campo]: valor })
}

$('btn-ajustes').addEventListener('click', abrirAjustes)
$('fechar-ajustes').addEventListener('click', fecharAjustes)
$('btn-fechar').addEventListener('click', () => window.capi.dormir())
$('btn-minimizar').addEventListener('click', () => window.capi.minimizar())

for (const b of ajustes.querySelectorAll('[data-abre]')) {
  b.addEventListener('click', () => irPara(b.dataset.abre))
}
for (const b of ajustes.querySelectorAll('.voltar')) {
  b.addEventListener('click', () => irPara('principal'))
}

$('btn-projeto').addEventListener('click', async () => {
  const novo = await window.capi.escolherProjeto()
  if (novo) $('projeto-atual').textContent = novo.replace(/^.*\//, '')
})

$('sel-velocidade').addEventListener('input', (e) => {
  $('vel-valor').textContent = Number(e.target.value).toFixed(2)
})
$('sel-velocidade').addEventListener('change', (e) => salvar('velocidade', Number(e.target.value)))

$('campo-dono').addEventListener('change', (e) => {
  const nome = e.target.value.trim()
  salvar('dono', nome || null)
  mostrar(nome ? `Combinado, vou te chamar de ${nome}. Vale na proxima vez que eu abrir.` : 'Ok, sem nome entao.')
})

$('chk-sempre').addEventListener('change', (e) => salvar('escutar_ao_abrir', e.target.checked))
$('chk-topo').addEventListener('change', (e) => {
  salvar('sempre_por_cima', e.target.checked)
  window.capi.semprePorCima(e.target.checked)
})

$('btn-pasta').addEventListener('click', () => window.capi.abrirPasta())
$('btn-config').addEventListener('click', () => window.capi.abrirConfig())

// ------------------------------------------------------------ arrastar

let arrastando = false
let ultimo = null
let inicioClique = 0
let andou = 0

bicho.addEventListener('mousedown', (e) => {
  if (e.target.closest('#acoes')) return
  arrastando = true
  andou = 0
  inicioClique = Date.now()
  ultimo = { x: e.screenX, y: e.screenY }
})

window.addEventListener('mousemove', (e) => {
  if (!arrastando) return
  const dx = e.screenX - ultimo.x
  const dy = e.screenY - ultimo.y
  andou += Math.abs(dx) + Math.abs(dy)
  window.capi.moverJanela(dx, dy)
  ultimo = { x: e.screenX, y: e.screenY }
})

window.addEventListener('mouseup', () => {
  // Clique curto e sem arrasto na capivara: abre e fecha o balao.
  if (arrastando && andou < 4 && Date.now() - inicioClique < 250) {
    balao.classList.toggle('escondido')
    fecharAjustes()
  }
  arrastando = false
})

// Deixa o mouse atravessar a janela onde ela e transparente.
const interativos = () => [bicho, balao, ajustes, barra, acoes]

window.addEventListener('mousemove', (e) => {
  if (arrastando) return
  const emCima = interativos().some((el) => {
    if (!el || el.classList.contains('escondido')) return false
    const r = el.getBoundingClientRect()
    if (!r.width) return false
    const folga = el === bicho ? 26 : 0   // folga para alcancar as bolinhas
    return e.clientX >= r.left - folga && e.clientX <= r.right + folga &&
           e.clientY >= r.top - folga && e.clientY <= r.bottom + folga
  })
  if (emCima !== mouseEmCima) {
    mouseEmCima = emCima
    if (emCima) reexibirBalao()
    else if (!balaoFixo) balao.classList.add('escondido')
  }

  window.capi.clickThrough(!emCima)
})

// ------------------------------------------------------------ teclado

entrada.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && entrada.value.trim()) {
    const t = entrada.value.trim()
    window.capi.conversar(t)
    mostrar('“' + t + '”')
    entrada.value = ''
    mudarEstado('trabalhando')
  }
  if (e.key === 'Escape') window.capi.interromper()
})

entrada.addEventListener('focus', () => barra.classList.add('fixa'))
entrada.addEventListener('blur', () => barra.classList.remove('fixa'))

microfone.addEventListener('click', () => definirMudo())

function responder (aprovado) {
  if (idConfirmacao !== null) window.capi.confirmar(idConfirmacao, aprovado)
  idConfirmacao = null
  balaoFixo = false
  ultimaFala = ''
  balao.classList.add('escondido')
}

$('sim').addEventListener('click', () => responder(true))
$('nao').addEventListener('click', () => responder(false))

// ------------------------------------------------------------ motor

window.capi.aoEstado((e) => { if (estadoAtual !== 'falando') mudarEstado(e) })
window.capi.aoFalar((t) => mostrar(t))
window.capi.aoFalando((sim) => mudarEstado(sim ? 'falando' : 'parada'))
window.capi.aoEscutar(() => definirMudo())

window.capi.aoConfirmar(({ id, motivo, detalhe }) => {
  idConfirmacao = id
  mostrar(`Posso ${motivo}?` + (detalhe ? `\n\n${detalhe}` : ''), { confirmar: true })
})

window.capi.estadoInicial().then(async (s) => {
  const onde = s.projeto.replace(/^.*\//, '')
  const lugar = onde === 'Casa' ? 'em casa' : `no ${onde}`

  if (s.escuta.pronto && s.escutarAoAbrir) {
    await definirMudo(false)
    mostrar(`Oi! To aqui ${lugar}, e ja to te ouvindo. Se quiser silencio, e so mutar.`)
  } else if (s.escuta.pronto) {
    await definirMudo(true)
    mostrar(`Oi! To aqui ${lugar}. Clica no microfone ou aperta ⌘⇧C pra eu te ouvir.`)
  } else {
    await definirMudo(true)
    mostrar(`Oi! To aqui ${lugar}. Ainda nao sei ouvir — roda o instalador da voz local. Por ora, digita aqui embaixo.`)
  }
})
