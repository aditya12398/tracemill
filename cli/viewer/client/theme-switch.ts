import { Dom } from './dom'

const KEY = 'process-theme'

/** The header's Dark / Light button. Until it is used, the page follows the system. */
export class ThemeSwitch {
  static button(): HTMLElement {
    const chosen = ThemeSwitch.read()
    if (chosen !== null) ThemeSwitch.apply(chosen)
    let dark = chosen !== null ? chosen === 'dark' : typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches
    const button = Dom.el('button', { type: 'button', class: 'theme-switch', 'data-control': 'theme' })
    const label = (): void => {
      button.textContent = dark ? 'Light' : 'Dark'
      button.setAttribute('title', `Switch to the ${dark ? 'light' : 'dark'} theme`)
    }
    button.addEventListener('click', () => {
      dark = !dark
      const theme = dark ? 'dark' : 'light'
      ThemeSwitch.apply(theme)
      // a page opened from a file may be refused storage; the choice then lasts for this visit
      if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, theme)
      label()
    })
    label()
    return button
  }

  private static read(): string | null {
    const value = typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY)
    return value === 'dark' || value === 'light' ? value : null
  }

  private static apply(theme: string): void {
    document.documentElement?.setAttribute('data-theme', theme)
  }
}
