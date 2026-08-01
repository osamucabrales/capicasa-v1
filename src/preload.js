'use strict'

const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('capi', {
  // acoes
  conversar: (texto) => ipcRenderer.invoke('conversar', texto),
  transcrever: (buffer) => ipcRenderer.invoke('transcrever', buffer),
  confirmar: (id, aprovado) => ipcRenderer.invoke('confirmar', { id, aprovado }),
  interromper: () => ipcRenderer.invoke('interromper'),
  dormir: () => ipcRenderer.invoke('dormir'),
  minimizar: () => ipcRenderer.invoke('minimizar'),
  estadoInicial: () => ipcRenderer.invoke('estado-inicial'),
  moverJanela: (dx, dy) => ipcRenderer.invoke('mover-janela', { dx, dy }),
  clickThrough: (ligado) => ipcRenderer.invoke('click-through', ligado),

  // ajustes
  lerConfig: () => ipcRenderer.invoke('ler-config'),
  salvarConfig: (dados) => ipcRenderer.invoke('salvar-config', dados),
  escolherProjeto: () => ipcRenderer.invoke('escolher-projeto'),
  abrirPasta: () => ipcRenderer.invoke('abrir-pasta'),
  abrirConfig: () => ipcRenderer.invoke('abrir-config'),
  semprePorCima: (ligado) => ipcRenderer.invoke('sempre-por-cima', ligado),
  altura: (aberta) => ipcRenderer.invoke('altura', aberta),

  // avisos vindos do motor
  aoEstado: (fn) => ipcRenderer.on('estado', (_e, v) => fn(v)),
  aoFalar: (fn) => ipcRenderer.on('fala', (_e, v) => fn(v)),
  aoFalando: (fn) => ipcRenderer.on('falando', (_e, v) => fn(v)),
  aoConfirmar: (fn) => ipcRenderer.on('confirmar', (_e, v) => fn(v)),
  aoEscutar: (fn) => ipcRenderer.on('escutar', (_e, v) => fn(v)),
})
