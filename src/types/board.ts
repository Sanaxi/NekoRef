export type GridMode = 'none' | 'thirds' | 'grid4' | 'grid8' | 'diagonal'

export type BoardBgMode = 'charcoal' | 'midgray' | 'light' | 'transparent'

export type CanvasTool = 'select' | 'pan' | 'eyedropper' | 'crop'

export interface CropRect {
  /** Normalized 0..1 offsets */
  x: number
  y: number
  w: number
  h: number
}

export interface PoseMeta {
  id: string
  thumb: string
  full: string
  useDepth: boolean
}

export interface ImageBoardItem {
  id: string
  type: 'image'
  src: string
  thumbSrc?: string
  label?: string
  x: number
  y: number
  width: number
  height: number
  naturalWidth: number
  naturalHeight: number
  rotation: number
  zIndex: number
  opacity: number
  flipH: boolean
  flipV: boolean
  grayscale: boolean
  gridMode: GridMode
  locked: boolean
  crop: CropRect
  palette?: string[]
  poseMeta?: PoseMeta
  localBlobId?: string
  sourceKey?: string
}

export interface NoteBoardItem {
  id: string
  type: 'note'
  text: string
  x: number
  y: number
  width: number
  height: number
  rotation: number
  zIndex: number
  color: string
  fontSize: number
  locked: boolean
}

export type CanvasItem = ImageBoardItem | NoteBoardItem

export interface CameraState {
  x: number
  y: number
  zoom: number
}

export interface BoardDocument {
  id: string
  name: string
  createdAt: number
  updatedAt: number
  bgMode: BoardBgMode
  globalGrayscale: boolean
  camera: CameraState
  items: CanvasItem[]
  swatches: string[]
}

export type AssetSourceMode = 'auto' | 'lan' | 'online'

export interface AppSettings {
  sourceMode: AssetSourceMode
  lanUrl: string
  sfwOnly: boolean
  defaultPoseDepth: boolean
  localLibraryPath?: string
  gdriveUrl?: string
  gdriveToken?: string
  lastSyncAt?: number
}

export const DEFAULT_SETTINGS: AppSettings = {
  sourceMode: 'auto',
  lanUrl: '',
  sfwOnly: true,
  defaultPoseDepth: false,
  gdriveUrl: '',
  gdriveToken: '',
}

export interface DragAssetPayload {
  kind: 'refboard-asset'
  label: string
  src: string
  thumbSrc?: string
  naturalWidth?: number
  naturalHeight?: number
  palette?: string[]
  poseMeta?: PoseMeta
  sourceKey?: string
}

export interface RefBridge {
  isElectron: true
  setAlwaysOnTop: (flag: boolean) => Promise<boolean>
  setOpacity: (opacity: number) => Promise<number>
  setClickThrough: (flag: boolean) => Promise<boolean>
  minimize: () => Promise<void>
  maximize: () => Promise<boolean>
  close: () => Promise<void>
  getServerInfo: () => Promise<{
    port: number
    lanIps: string[]
    hasLocalLibrary: boolean
    hasOnlineProxy?: boolean
    libraryPath: string
    customFolders: Array<{ index: number; name: string; path: string }>
  }>
  pickLibraryDir: () => Promise<{ ok: boolean; libraryPath?: string; hasLocalLibrary?: boolean; message?: string }>
  addCustomFolder: () => Promise<{ ok: boolean; customFolders?: Array<{ index: number; name: string; path: string }> }>
  removeCustomFolder: (index: number) => Promise<{ ok: boolean; customFolders?: Array<{ index: number; name: string; path: string }> }>
  onClickThroughChanged?: (cb: (enabled: boolean) => void) => () => void
  onWindowMaximized?: (cb: (isMax: boolean) => void) => () => void
}

declare global {
  interface Window {
    refBridge?: RefBridge
  }
}
