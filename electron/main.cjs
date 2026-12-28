const { app, BrowserWindow, dialog, globalShortcut, ipcMain, net } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const { createLanServer, isValidLibraryDir, getLanIps } = require('./lanServer.cjs')

let mainWindow = null
let lanServer = null
let clickThrough = false

function getConfigPath() {
  return path.join(app.getPath('userData'), 'refboard-config.json')
}

function loadConfig() {
  try {
    const fp = getConfigPath()
    if (fs.existsSync(fp)) {
      return JSON.parse(fs.readFileSync(fp, 'utf-8'))
    }
  } catch {
    // ignore corrupt config
  }
  return { libraryPath: '', customFolders: [] }
}

function saveConfig(cfg) {
  try {
    fs.mkdirSync(path.dirname(getConfigPath()), { recursive: true })
    fs.writeFileSync(getConfigPath(), JSON.stringify(cfg, null, 2), 'utf-8')
  } catch {
    // ignore
  }
}

function detectLibraryPath(savedPath) {
  const portableDir = process.env.PORTABLE_EXECUTABLE_DIR || ''
  const candidates = [
    savedPath,
    process.env.REFBOARD_LIBRARY_DIR,
    portableDir ? path.resolve(portableDir, 'library-data') : '',
    portableDir ? path.resolve(portableDir, '..', 'library-data') : '',
    path.resolve(__dirname, '..', 'library-data'),
    path.resolve(path.dirname(process.execPath), 'library-data'),
    path.resolve(process.cwd(), 'library-data'),
  ].filter(Boolean)

  for (const dir of candidates) {
    if (isValidLibraryDir(dir)) return path.resolve(dir)
  }
  return ''
}

function getServerInfoPayload(cfg) {
  const libPath = detectLibraryPath(cfg.libraryPath)
  const folders = (cfg.customFolders || [])
    .filter((p) => fs.existsSync(p))
    .map((p, index) => ({
      index,
      name: path.basename(p) || p,
      path: p,
    }))
  return {
    port: lanServer ? lanServer.getPort() : 4789,
    lanIps: getLanIps(),
    hasLocalLibrary: Boolean(libPath),
    hasOnlineProxy: true,
    libraryPath: libPath,
    customFolders: folders,
  }
}

async function createWindow() {
  const cfg = loadConfig()
  const distDir = path.resolve(__dirname, '..', 'dist')
  const boardsFilePath = path.join(app.getPath('userData'), 'lan-boards.json')

  lanServer = createLanServer({
    distDir,
    boardsFilePath,
    syncDir: path.join(app.getPath('userData'), 'lan-sync'),
    getLibraryPath: () => detectLibraryPath(loadConfig().libraryPath),
    getCustomFolders: () => (loadConfig().customFolders || []).filter((p) => fs.existsSync(p)),
    mode: 'electron',
    preferredPort: 4789,
    fetcher: (url, opts) => net.fetch(url, opts),
  })

  const port = await lanServer.listen()

  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 420,
    minHeight: 360,
    frame: false,
    title: 'NekoRef',
    icon: path.join(__dirname, '..', 'build', 'icon.ico'),
    backgroundColor: '#121215',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show()
  })

  mainWindow.on('maximize', () => mainWindow?.webContents.send('window:maximized', true))
  mainWindow.on('unmaximize', () => mainWindow?.webContents.send('window:maximized', false))

  const isDev = Boolean(process.env.VITE_DEV_SERVER_URL)
  if (isDev) {
    await mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL)
  } else {
    await mainWindow.loadURL(`http://127.0.0.1:${port}/`)
  }

  // Emergency escape shortcut for click-through mode
  globalShortcut.register('CommandOrControl+Shift+T', () => {
    if (clickThrough && mainWindow) {
      clickThrough = false
      mainWindow.setIgnoreMouseEvents(false)
      mainWindow.webContents.send('window:clickThroughChanged', false)
    }
  })

  // IPC handlers
  ipcMain.handle('window:setAlwaysOnTop', (_evt, flag) => {
    if (!mainWindow) return false
    const on = Boolean(flag)
    mainWindow.setAlwaysOnTop(on, on ? 'screen-saver' : 'normal')
    return mainWindow.isAlwaysOnTop()
  })

  ipcMain.handle('window:setOpacity', (_evt, value) => {
    if (!mainWindow) return 1
    const clamped = Math.max(0.25, Math.min(1, Number(value) || 1))
    mainWindow.setOpacity(clamped)
    return clamped
  })

  ipcMain.handle('window:setClickThrough', (_evt, flag) => {
    if (!mainWindow) return false
    clickThrough = Boolean(flag)
    mainWindow.setIgnoreMouseEvents(clickThrough, { forward: true })
    return clickThrough
  })

  ipcMain.handle('window:minimize', () => mainWindow?.minimize())
  ipcMain.handle('window:maximize', () => {
    if (!mainWindow) return false
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize()
      return false
    }
    mainWindow.maximize()
    return true
  })
  ipcMain.handle('window:close', () => mainWindow?.close())

  ipcMain.handle('app:getServerInfo', () => getServerInfoPayload(loadConfig()))

  ipcMain.handle('dialog:pickLibraryDir', async () => {
    if (!mainWindow) return { ok: false }
    const result = await dialog.showOpenDialog(mainWindow, {
      title: '选择 ai-pose-gallery-zh 离线图库目录（需包含 data/ 与 thumbs/）',
      properties: ['openDirectory'],
    })
    if (result.canceled || !result.filePaths[0]) return { ok: false }
    const picked = result.filePaths[0]
    if (!isValidLibraryDir(picked)) {
      return { ok: false, message: '该目录未找到 data/pose-zh.json 或 thumbs/ 文件夹' }
    }
    const nextCfg = { ...loadConfig(), libraryPath: picked }
    saveConfig(nextCfg)
    return { ok: true, libraryPath: picked, hasLocalLibrary: true }
  })

  ipcMain.handle('dialog:addCustomFolder', async () => {
    if (!mainWindow) return { ok: false }
    const result = await dialog.showOpenDialog(mainWindow, {
      title: '添加个人参考图片文件夹',
      properties: ['openDirectory'],
    })
    if (result.canceled || !result.filePaths[0]) return { ok: false }
    const picked = path.resolve(result.filePaths[0])
    const current = loadConfig()
    const list = Array.from(new Set([...(current.customFolders || []), picked]))
    const nextCfg = { ...current, customFolders: list }
    saveConfig(nextCfg)
    return { ok: true, customFolders: getServerInfoPayload(nextCfg).customFolders }
  })

  ipcMain.handle('dialog:removeCustomFolder', (_evt, idx) => {
    const current = loadConfig()
    const list = (current.customFolders || []).filter((_p, i) => i !== Number(idx))
    const nextCfg = { ...current, customFolders: list }
    saveConfig(nextCfg)
    return { ok: true, customFolders: getServerInfoPayload(nextCfg).customFolders }
  })

  void cfg
}

app.whenReady().then(() => {
  void createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) void createWindow()
  })
})

app.on('will-quit', () => {
  globalShortcut.unregisterAll()
  if (lanServer) {
    lanServer.close().catch(() => undefined)
  }
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
