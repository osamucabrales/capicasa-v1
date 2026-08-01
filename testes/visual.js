'use strict'

/* Abre a interface real, percorre os estados e salva um print de cada um. */

const { app, BrowserWindow } = require('electron')
const path = require('path')
const fs = require('fs')

const SAIDA = process.env.SAIDA || '/tmp/capicasa-prints'

const CENAS = [
  { nome: '1-parada', estado: 'parada', fala: 'Oi! To aqui em casa, e ja to te ouvindo. Se quiser silencio, e so mutar.', hover: true },
  { nome: '2-ouvindo', estado: 'ouvindo', fala: '“anota na lista do mercado: cafe e pao”', hover: true },
  { nome: '3-pesquisando', estado: 'pesquisando', fala: 'Procurando o que vence essa semana nas contas…', hover: true },
  { nome: '4-codando', estado: 'codando', fala: 'Anotei na lista. Mais alguma coisa?', hover: true },
  { nome: '5-mudo', estado: 'parada', mudo: true, hover: true },
  { nome: '6-ajustes', estado: 'parada', ajustes: true, hover: true },
  { nome: '6b-pagina-voz', estado: 'parada', ajustes: true, pagina: 'voz', hover: true },
  { nome: '6c-pagina-ouvidos', estado: 'parada', ajustes: true, pagina: 'ouvidos', hover: true },
  { nome: '7-confirmando', estado: 'parada', confirmar: { id: 1, motivo: 'apagar arquivos ou pastas', detalhe: 'rm -rf ~/Casa/notas/antigas' }, hover: true },
  { nome: '8-dormindo', estado: 'dormindo', fala: 'Boa noite! Vou dormir.', hover: false },
]

app.whenReady().then(async () => {
  fs.mkdirSync(SAIDA, { recursive: true })

  const win = new BrowserWindow({
    width: 340,
    height: 700,
    show: false,
    frame: false,
    transparent: true,
    paintWhenInitiallyHidden: true,
    webPreferences: { preload: path.join(__dirname, 'preload-mock.js'), contextIsolation: true },
  })

  await win.loadFile(path.join(__dirname, '..', 'src', 'renderer', 'index.html'))
  await espera(700)

  for (const cena of CENAS) {
    await win.webContents.executeJavaScript(`
      document.getElementById('palco').classList.toggle('demo-hover', ${Boolean(cena.hover)});
      simular('estado', ${JSON.stringify(cena.estado)});
      {
        const mic = document.getElementById('microfone');
        const barra = document.getElementById('barra');
        mic.classList.toggle('mudo', ${Boolean(cena.mudo)});
        mic.classList.toggle('ativo', ${!cena.mudo});
        barra.classList.toggle('mudo', ${Boolean(cena.mudo)});
      }
      ${cena.ajustes ? `abrirAjustes()${cena.pagina ? `.then(() => irPara(${JSON.stringify(cena.pagina)}))` : ''};` : ''}
      ${cena.confirmar ? `simular('confirmar', ${JSON.stringify(cena.confirmar)});` : ''}
      ${cena.fala ? `simular('fala', ${JSON.stringify(cena.fala)});` : ''}
      true;
    `)
    await espera(cena.ajustes ? 1400 : 600)
    const img = await win.webContents.capturePage()
    fs.writeFileSync(path.join(SAIDA, cena.nome + '.png'), img.toPNG())
    console.log('print:', cena.nome)
  }

  console.log('prints em', SAIDA)
  app.quit()
})

const espera = (ms) => new Promise((r) => setTimeout(r, ms))
