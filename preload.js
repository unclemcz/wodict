/**
 * The preload script runs before. It has access to web APIs
 * as well as Electron's renderer process modules and some
 * polyfilled Node.js functions.
 *
 * https://www.electronjs.org/docs/latest/tutorial/sandbox
 */

const { contextBridge, ipcRenderer } = require('electron/renderer')

contextBridge.exposeInMainWorld('electronAPI', {
  onUpdateText: (callback) => ipcRenderer.on('update-text', (_event, value) => callback(value)),
  // Update only the source text; useful when OCR is slow.
  onUpdateOriginText: (callback) => ipcRenderer.on('update-origin-text', (_event, value) => callback(value)),
  onEngineList: (callback) => ipcRenderer.on('enginelist', (_event, value) => callback(value)),
  onModelList: (callback) => ipcRenderer.on('modellist', (_event, value) => callback(value)),
  onWriteToClipboard: (callback) => ipcRenderer.on('write-to-clipboard', (_event, text) => callback(text)),
  changeEngine: (engine) => ipcRenderer.send('change-engine', engine),
  changeModel: (model) => ipcRenderer.send('change-model', model),
  changeOCR: (ocr) => ipcRenderer.send('change-ocr', ocr),
  onTranslator: (query) => ipcRenderer.invoke('translator',query), // Legacy, disabled.
  onTranslatorV2: (query) => ipcRenderer.send('translatorV2',query), // Renderer -> main; replaces translator.
  onConfig:()=>ipcRenderer.invoke('open-config'),
  onAbout:()=>ipcRenderer.send('open-about'),
  onAbort:()=>ipcRenderer.send('abort-translate'),
  getSources: () => ipcRenderer.invoke('get-sources'),
  captureScreen: (sourceId) =>ipcRenderer.send('capture-screen', sourceId),
  send: (channel, data) => ipcRenderer.send(channel, data),
  on: (channel, func) => ipcRenderer.on(channel, (event, ...args) => func(...args)),
})


