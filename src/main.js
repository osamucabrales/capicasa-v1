'use strict'

const { app, BrowserWindow, ipcMain, Tray, Menu, dialog, shell, nativeImage, systemPreferences } = require('electron')
const path = require('path')
const os = require('os')
const fs = require('fs')

const { Capivara } = require('./engine/agente')
const { Voz, opcoes: opcoesDeVoz } = require('./engine/voz')
const ouvidos = require('./engine/ouvidos')
const lixeira = require('./engine/lixeira')

const PASTA_CONFIG = path.join(os.homedir(), '.capicasa')
const CONFIG = path.join(PASTA_CONFIG, 'config.json')

let janela = null
let bandeja = null
let capivara = null
let voz = null
let escutando = false

// ---------------------------------------------------------------- config

function lerConfig () {
  try { return JSON.parse(fs.readFileSync(CONFIG, 'utf8')) } catch { return {} }
}

function salvarConfig (dados) {
  fs.mkdirSync(PASTA_CONFIG, { recursive: true })
  fs.writeFileSync(CONFIG, JSON.stringify({ ...lerConfig(), ...dados }, null, 2))
}

function projetoAtual () {
  return lerConfig().projeto || path.join(os.homedir(), 'CapiCasa')
}

// ---------------------------------------------------------------- janela

function criarJanela () {
  janela = new BrowserWindow({
    width: 340,
    height: 460,
    frame: false,
    transparent: true,
    hasShadow: false,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    focusable: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  janela.setAlwaysOnTop(true, 'floating')
  janela.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  janela.loadFile(path.join(__dirname, 'renderer', 'index.html'))

  posicionarNoCanto()

  // Sem barra de titulo: a janela nao rouba foco ao aparecer.
  janela.on('closed', () => { janela = null })
}

function posicionarNoCanto () {
  const { screen } = require('electron')
  const tela = screen.getPrimaryDisplay().workArea
  const [w, h] = janela.getSize()
  janela.setPosition(tela.x + tela.width - w - 24, tela.y + tela.height - h - 24)
}

// ---------------------------------------------------------------- bandeja

function criarBandeja () {
  const icone = nativeImage
    .createFromPath(path.join(__dirname, '..', 'assets', 'capivara.png'))
    .resize({ width: 18, height: 18 })
  icone.setTemplateImage(false)

  bandeja = new Tray(icone)
  atualizarMenu()
  bandeja.setToolTip('CapiCasa')

  // Clicar no icone traz a capivara de volta quando ela esta minimizada.
  bandeja.on('click', () => {
    if (janela?.isVisible()) janela.hide()
    else { janela?.show(); bandeja.setToolTip('CapiCasa') }
  })
}

function atualizarMenu () {
  const menu = Menu.buildFromTemplate([
    { label: `Projeto: ${path.basename(projetoAtual())}`, enabled: false },
    { label: 'Trocar de projeto…', click: escolherProjeto },
    { type: 'separator' },
    {
      label: 'Mudo / voltar a ouvir',
      accelerator: 'CommandOrControl+Shift+C',
      click: () => alternarEscuta(),
    },
    { label: 'Mostrar a capivara', click: () => janela?.show() },
    { label: 'Esconder', click: () => janela?.hide() },
    { type: 'separator' },
    { label: 'Abrir configuração…', click: abrirConfig },
    { label: 'Dormir (encerrar)', click: () => dormir('Ate mais!') },
  ])
  bandeja.setContextMenu(menu)
}

async function escolherProjeto () {
  const r = await dialog.showOpenDialog({
    title: 'Em qual pasta a capivara vai trabalhar?',
    defaultPath: projetoAtual(),
    properties: ['openDirectory', 'createDirectory'],
  })
  if (r.canceled || !r.filePaths[0]) return null
  salvarConfig({ projeto: r.filePaths[0] })
  atualizarMenu()
  await reiniciarCapivara()
  janela?.webContents.send('estado', 'trabalhando')
  falar(`Pronto, agora estou trabalhando em ${path.basename(r.filePaths[0])}.`)
  return r.filePaths[0]
}

function abrirConfig () {
  if (!fs.existsSync(CONFIG)) {
    salvarConfig({
      projeto: projetoAtual(),
      openai_api_key: '',
      voz: 'shimmer',
      voz_sistema: 'Luciana',
      velocidade: 1.05,
    })
  }
  shell.openPath(CONFIG)
}

// ---------------------------------------------------------------- capivara

async function reiniciarCapivara () {
  if (capivara) capivara.encerrar()
  const cfg = lerConfig()
  capivara = new Capivara({ projeto: projetoAtual(), dono: cfg.dono || '', modo: cfg.modo })

  capivara.on('estado', (e) => janela?.webContents.send('estado', e))
  capivara.on('fala', async (texto) => {
    janela?.webContents.send('fala', texto)
    await falar(texto)
  })
  capivara.on('confirmar', ({ id, motivo, detalhe }) => {
    janela?.webContents.send('confirmar', { id, motivo, detalhe })
    falar(`Posso ${motivo}?`)
  })
  capivara.on('dormir', (despedida) => dormir(despedida))
  capivara.on('lixeira', (itens) => console.log('[lixeira] guardado:', itens.join(', ')))
  capivara.on('projeto', (caminho) => {
    salvarConfig({ projeto: caminho })
    atualizarMenu()
  })
  capivara.on('erro', (erro) => {
    console.error('[capivara]', erro)
    janela?.webContents.send('fala', `Deu ruim aqui: ${erro.message}`)
  })

  capivara.iniciar().catch((e) => console.error('[capivara] parou:', e))
}

async function falar (texto) {
  janela?.webContents.send('falando', true)
  try { await voz.falar(texto) } finally {
    janela?.webContents.send('falando', false)
  }
}

async function dormir (despedida) {
  janela?.webContents.send('estado', 'dormindo')
  try { await voz.falar(despedida || 'Ate mais!') } catch {}
  capivara?.encerrar()
  setTimeout(() => app.quit(), 200)
}

/** O atalho e o menu so avisam a interface; quem manda no mudo e ela. */
function alternarEscuta () {
  janela?.webContents.send('escutar')
}

// ---------------------------------------------------------------- IPC

ipcMain.handle('conversar', (_e, texto) => {
  voz.calar()
  capivara?.conversar(texto)
})

ipcMain.handle('transcrever', async (_e, buffer) => {
  try {
    const texto = await ouvidos.transcrever(Buffer.from(buffer))
    return { ok: true, texto }
  } catch (erro) {
    return { ok: false, erro: erro.message }
  }
})

ipcMain.handle('confirmar', (_e, { id, aprovado }) => {
  capivara?.responderConfirmacao(id, aprovado)
  falar(aprovado ? 'Ok, fazendo.' : 'Beleza, deixei quieto.')
})

ipcMain.handle('interromper', () => {
  voz.calar()
  capivara?.interromper()
})

ipcMain.handle('dormir', () => dormir('Ate mais!'))

/** Minimizar nao para nada: ela some da tela e segue trabalhando na barra de menu. */
ipcMain.handle('minimizar', () => {
  janela?.hide()
  bandeja?.setToolTip('CapiCasa — clique para trazer de volta')
})

ipcMain.handle('estado-inicial', () => {
  voz.recarregar()
  return {
    projeto: projetoAtual(),
    escuta: ouvidos.situacao(),
    escutas: ouvidos.opcoes(),
    voz: voz.descricao(),
    vozes: opcoesDeVoz(),
    escutarAoAbrir: lerConfig().escutar_ao_abrir !== false,
    dono: lerConfig().dono || '',
    modo: lerConfig().modo === 'livre' ? 'livre' : 'seguro',
    escutando,
  }
})

ipcMain.handle('ler-config', () => lerConfig())

ipcMain.handle('salvar-config', (_e, dados) => {
  // null quer dizer "volta para o automatico": some com a chave.
  const atual = lerConfig()
  for (const [k, v] of Object.entries(dados)) {
    if (v === null) delete atual[k]
    else atual[k] = v
  }
  fs.mkdirSync(PASTA_CONFIG, { recursive: true })
  fs.writeFileSync(CONFIG, JSON.stringify(atual, null, 2))
  voz.recarregar()
})

ipcMain.handle('escolher-projeto', () => escolherProjeto())
ipcMain.handle('abrir-pasta', () => shell.openPath(projetoAtual()))
ipcMain.handle('abrir-config', () => abrirConfig())

ipcMain.handle('sempre-por-cima', (_e, ligado) => {
  janela?.setAlwaysOnTop(Boolean(ligado), 'floating')
})

const ALTURA_NORMAL = 460
const ALTURA_AJUSTES = 690

/** Cresce a janela para os ajustes caberem, sem a capivara sair do lugar. */
ipcMain.handle('altura', (_e, aberta) => {
  if (!janela) return
  const alvo = aberta ? ALTURA_AJUSTES : ALTURA_NORMAL
  const { x, y, width, height } = janela.getBounds()
  if (height === alvo) return
  janela.setBounds({ x, y: y + height - alvo, width, height: alvo })
})

ipcMain.handle('mover-janela', (_e, { dx, dy }) => {
  if (!janela) return
  const [x, y] = janela.getPosition()
  janela.setPosition(x + dx, y + dy)
})

ipcMain.handle('click-through', (_e, ligado) => {
  janela?.setIgnoreMouseEvents(ligado, { forward: true })
})

// ---------------------------------------------------------------- ciclo

app.whenReady().then(async () => {
  app.dock?.hide()

  // Faxina do que passou de 30 dias na lixeira.
  const limpos = lixeira.limparAntigos()
  if (limpos) console.log(`[lixeira] ${limpos} item(ns) antigos removidos`)

  voz = new Voz()
  criarJanela()
  criarBandeja()

  // Pede o microfone logo de cara para o macOS mostrar o alerta uma vez so.
  try { await systemPreferences.askForMediaAccess('microphone') } catch {}

  await reiniciarCapivara()

  const { globalShortcut } = require('electron')
  globalShortcut.register('CommandOrControl+Shift+C', () => alternarEscuta())
})

app.on('window-all-closed', (e) => e.preventDefault())
app.on('will-quit', () => {
  require('electron').globalShortcut.unregisterAll()
  capivara?.encerrar()
})
