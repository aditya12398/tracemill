import { Dom } from '../../viewer/client/dom'

const KEY = 'process-theme'

/** Theme button resilient to SecurityError when opened from a restricted file:// origin. */
export class ReportThemeSwitch {
  static button(): HTMLElement {
    const chosen = ReportThemeSwitch.read()
    if (chosen !== null) ReportThemeSwitch.apply(chosen)
    let dark = chosen !== null
      ? chosen === 'dark'
      : typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches
    const button = Dom.el('button', { type: 'button', class: 'tm-hdr-btn tm-theme-btn', 'data-control': 'theme' })
    const label = (): void => {
      button.textContent = dark ? 'Light' : 'Dark'
      button.setAttribute('title', `Switch to the ${dark ? 'light' : 'dark'} theme`)
      button.setAttribute('aria-pressed', String(dark))
    }
    button.addEventListener('click', () => {
      dark = !dark
      const theme = dark ? 'dark' : 'light'
      ReportThemeSwitch.apply(theme)
      ReportThemeSwitch.write(theme)
      label()
    })
    label()
    return button
  }

  static setTheme(theme: 'system' | 'light' | 'dark'): void {
    if (theme === 'system') {
      try {
        localStorage.removeItem(KEY)
      } catch {
        /* ignore blocked storage */
      }
      document.documentElement?.removeAttribute('data-theme')
      return
    }
    ReportThemeSwitch.apply(theme)
    ReportThemeSwitch.write(theme)
  }

  private static read(): string | null {
    try {
      const value = typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY)
      return value === 'dark' || value === 'light' ? value : null
    } catch {
      return null
    }
  }

  private static write(theme: string): void {
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, theme)
    } catch {
      /* storage blocked: choice lasts for this visit */
    }
  }

  private static apply(theme: string): void {
    document.documentElement?.setAttribute('data-theme', theme)
  }
}
