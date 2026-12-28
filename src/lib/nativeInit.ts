import { Capacitor } from '@capacitor/core'
import { StatusBar, Style } from '@capacitor/status-bar'
import { App as CapApp } from '@capacitor/app'

type BackHandler = () => boolean

let backListenerRegistered = false
let lastBackExitTs = 0

export async function initNativeAndroid(
  onBack: BackHandler,
  notify: (text: string, kind?: 'info' | 'success' | 'error') => void
): Promise<void> {
  if (!Capacitor.isNativePlatform()) return

  try {
    await StatusBar.setStyle({ style: Style.Dark })
    await StatusBar.setBackgroundColor({ color: '#121215' })
  } catch {
    // ignore on platforms without StatusBar support
  }

  if (backListenerRegistered) return
  backListenerRegistered = true

  try {
    await CapApp.addListener('backButton', () => {
      const handled = onBack()
      if (handled) return
      const now = Date.now()
      if (now - lastBackExitTs < 2000) {
        CapApp.exitApp().catch(() => undefined)
      } else {
        lastBackExitTs = now
        notify('再按一次返回键退出 NekoRef', 'info')
      }
    })
  } catch {
    // ignore
  }
}
