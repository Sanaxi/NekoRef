const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('refBridge', {
  isElectron: true,
  setAlwaysOnTop: (flag) => ipcRenderer.invoke('window:setAlwaysOnTop', flag),
  setOpacity: (opacity) => ipcRenderer.invoke('window:setOpacity', opacity),
  setClickThrough: (flag) => ipcRenderer.invoke('window:setClickThrough', flag),
  minimize: () => ipcRenderer.invoke('window:minimize'),
  maximize: () => ipcRenderer.invoke('window:maximize'),
  close: () => ipcRenderer.invoke('window:close'),
  getServerInfo: () => ipcRenderer.invoke('app:getServerInfo'),
  pickLibraryDir: () => ipcRenderer.invoke('dialog:pickLibraryDir'),
  addCustomFolder: () => ipcRenderer.invoke('dialog:addCustomFolder'),
  removeCustomFolder: (index) => ipcRenderer.invoke('dialog:removeCustomFolder', index),
  onClickThroughChanged: (cb) => {
    const listener = (_evt, enabled) => cb(Boolean(enabled))
    ipcRenderer.on('window:clickThroughChanged', listener)
    return () => ipcRenderer.removeListener('window:clickThroughChanged', listener)
  },
  onWindowMaximized: (cb) => {
    const listener = (_evt, isMax) => cb(Boolean(isMax))
    ipcRenderer.on('window:maximized', listener)
    return () => ipcRenderer.removeListener('window:maximized', listener)
  },
})
