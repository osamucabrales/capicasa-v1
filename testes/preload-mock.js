'use strict'

/* Preload de teste: finge o motor para conferir a interface sem gastar sessao. */

const { contextBridge } = require('electron')

const ouvintes = {}
const guardar = (nome) => (fn) => { (ouvintes[nome] ||= []).push(fn) }

contextBridge.exposeInMainWorld('capi', {
  conversar: async () => {},
  transcrever: async () => ({ ok: true, texto: '' }),
  confirmar: async () => {},
  interromper: async () => {},
  dormir: async () => {},
  minimizar: async () => {},
  moverJanela: async () => {},
  clickThrough: async () => {},
  estadoInicial: async () => ({
    projeto: '/tmp/pasta-de-teste',
    escuta: { pronto: true, descricao: 'local (ggml-small.bin)' },
    escutas: [
      { valor: 'auto', titulo: 'Melhor disponivel', sub: 'Ela escolhe sozinha entre o que estiver instalado' },
      { valor: 'local', titulo: 'Whisper local', sub: 'Offline, de graca. ggml-small.bin' },
      { valor: 'openai', titulo: 'Whisper da OpenAI', sub: 'Falta a chave na configuracao', disponivel: false },
    ],
    voz: 'neural (Francisca, de graca)',
    vozes: [
      { valor: 'auto', titulo: 'Melhor disponivel', sub: 'Ela escolhe sozinha — hoje, a Francisca' },
      { valor: 'neural:francisca', titulo: 'Francisca', sub: 'Feminina, calorosa e clara. De graca, precisa de internet' },
      { valor: 'neural:thalita', titulo: 'Thalita', sub: 'Feminina, mais jovem e casual. De graca' },
      { valor: 'neural:antonio', titulo: 'Antonio', sub: 'Masculina, grave e tranquila. De graca' },
      { valor: 'sistema', titulo: 'Voz do macOS (Luciana)', sub: 'Robotica, mas funciona sem internet' },
      { valor: 'openai', titulo: 'OpenAI', sub: 'Paga. Falta a chave na configuracao', disponivel: false },
    ],
    escutarAoAbrir: false,   // no teste nao abrimos o microfone de verdade
    escutando: false,
  }),
  lerConfig: async () => ({
    projeto: '/tmp/pasta-de-teste',
    velocidade: 1.05,
    escutar_ao_abrir: true,
    modo: 'seguro',
    sempre_por_cima: true,
  }),
  salvarConfig: async () => {},
  escolherProjeto: async () => null,
  abrirPasta: async () => {},
  abrirConfig: async () => {},
  semprePorCima: async () => {},
  altura: async () => {},
  aoEstado: guardar('estado'),
  aoFalar: guardar('fala'),
  aoFalando: guardar('falando'),
  aoConfirmar: guardar('confirmar'),
  aoEscutar: guardar('escutar'),
})

// O teste dispara os eventos por aqui.
contextBridge.exposeInMainWorld('simular', (nome, valor) => {
  for (const fn of ouvintes[nome] || []) fn(valor)
})
