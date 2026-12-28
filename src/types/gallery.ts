export interface PoseItem {
  id: string
  体系: string
  姿势编号: string
  分类: string
  姿势名称: string
  角度: string
  缩略图: string
  原图: string
  检索: string
}

export interface PoseGroup {
  key: string
  system: string
  number: string
  name: string
  category: string
  items: PoseItem[]
  angles: Record<string, PoseItem>
}

export interface CostumeView {
  id: string
  label: string
  缩略图: string
  预览图: string
  原图: string
}

export interface CostumeItem {
  source?: 'charadb' | 'gia-anime' | 'shisei'
  views?: CostumeView[]
  selectedView?: string
  一级分类?: '现实' | '二次元'
  来源?: string
  来源地址?: string
  日文名称?: string
  敏感?: boolean
  id: string
  分类: string
  服装名称: string
  标签: string[]
  关键词: string
  缩略图: string
  预览图: string
  原图: string
  检索: string
}

export interface PortraitItem {
  id: string
  分区: string
  发长: string
  发型名称: string
  标题: string
  宽: number
  高: number
  字节数: number
  精选: boolean
  热门: boolean
  缩略图: string
  原图: string
  检索: string
}

export interface CharacterCardItem {
  id: string
  姓名: string
  性别: string
  年龄: string
  身高: string
  画风: string
  分类: string
  发型: string
  标题: string
  标签: string[]
  穿搭摘要: string
  色卡: string[]
  宽: number
  高: number
  字节数: number
  缩略图: string
  原图: string
  检索: string
}

export type GalleryTab = 'character' | 'pose' | 'costume' | 'portrait' | 'local'

export interface FavoriteRecord {
  key: string // `${tab}:${id}`
  tab: Exclude<GalleryTab, 'local'>
  id: string
  title: string
  subtitle: string
  thumb: string
  full: string
  palette?: string[]
  poseMeta?: {
    id: string
    thumb: string
    full: string
    useDepth: boolean
  }
  addedAt: number
}

export interface CustomLocalImage {
  id: string
  name: string
  folderName: string
  url: string
  size?: number
}

export interface UploadedLocalImage {
  id: string
  blobId: string
  name: string
  width: number
  height: number
  addedAt: number
  mimeType?: string
  size?: number
}

export interface CustomFolderInfo {
  index: number
  name: string
  path: string
}

export interface ServerStatus {
  ok: boolean
  mode: 'electron' | 'vite-dev' | 'standalone'
  port: number
  lanIps: string[]
  hasLocalLibrary: boolean
  hasOnlineProxy?: boolean
  libraryPath: string
  customFolders: CustomFolderInfo[]
}
