/** What a browser says about itself, taken apart. It can say anything it likes. */

export interface AgentFacts {
  browser: string
  version: string
  engine: string
  system: string
  device: string
  /** set for programs that say they are not a person's browser */
  bot?: string
  notes: string[]
}

type Rule = [test: RegExp, name: string]

/** The more particular come first: nearly all of them also say Chrome or Safari. */
const BROWSERS: Rule[] = [
  [/\bEdgA?(?:iOS)?\/([\d.]+)/, 'Microsoft Edge'],
  [/\bEdge\/([\d.]+)/, 'Microsoft Edge (old)'],
  [/\bOPR\/([\d.]+)|\bOPT\/([\d.]+)|\bOPiOS\/([\d.]+)/, 'Opera'],
  [/\bOpera Mini\/([\d.]+)/, 'Opera Mini'],
  [/\bSamsungBrowser\/([\d.]+)/, 'Samsung Internet'],
  [/\bYaBrowser\/([\d.]+)/, 'Yandex Browser'],
  [/\bVivaldi\/([\d.]+)/, 'Vivaldi'],
  [/\bUCBrowser\/([\d.]+)/, 'UC Browser'],
  [/\bDuckDuckGo\/([\d.]+)|\bDdg\/([\d.]+)/, 'DuckDuckGo'],
  [/\bMiuiBrowser\/([\d.]+)/, 'Mi Browser'],
  [/\bHuaweiBrowser\/([\d.]+)/, 'Huawei Browser'],
  [/\bSilk\/([\d.]+)/, 'Amazon Silk'],
  [/\bElectron\/([\d.]+)/, 'An Electron app'],
  [/\bInstagram ([\d.]+)/, 'Instagram app'],
  [/\bFBAV\/([\d.]+)/, 'Facebook app'],
  [/\bFocus\/([\d.]+)/, 'Firefox Focus'],
  [/\bFxiOS\/([\d.]+)|\bFirefox\/([\d.]+)/, 'Firefox'],
  [/\bCriOS\/([\d.]+)/, 'Chrome'],
  [/\bHeadlessChrome\/([\d.]+)/, 'Chrome without a window'],
  [/; wv\).*\bChrome\/([\d.]+)/, 'An Android app (WebView)'],
  [/\bChrome\/([\d.]+)/, 'Chrome'],
  [/\bVersion\/([\d.]+).*\bSafari\//, 'Safari'],
  [/\bMSIE ([\d.]+)|\bTrident\/.*rv:([\d.]+)/, 'Internet Explorer'],
  [/^Opera\/.*Version\/([\d.]+)|^Opera\/([\d.]+)/, 'Opera'],
]

const BOTS: Rule[] = [
  [/Google-InspectionTool|Googlebot/i, 'Googlebot, Google Search'],
  [/AdsBot-Google|Mediapartners-Google/i, 'Google Ads'],
  [/bingbot|BingPreview/i, 'Bingbot, Microsoft Bing'],
  [/DuckDuckBot/i, 'DuckDuckBot'],
  [/YandexBot|Yandex\w*Bot/i, 'Yandex'],
  [/Baiduspider/i, 'Baidu'],
  [/Applebot/i, 'Applebot'],
  [/facebookexternalhit|meta-external/i, 'Facebook, for link previews'],
  [/Twitterbot/i, 'X (Twitter), for link previews'],
  [/LinkedInBot/i, 'LinkedIn, for link previews'],
  [/Slackbot/i, 'Slack, for link previews'],
  [/Discordbot/i, 'Discord, for link previews'],
  [/WhatsApp\//i, 'WhatsApp, for link previews'],
  [/TelegramBot/i, 'Telegram, for link previews'],
  [/GPTBot|ChatGPT-User|OAI-SearchBot/i, 'OpenAI'],
  [/PerplexityBot/i, 'Perplexity'],
  [/CCBot/i, 'Common Crawl'],
  [/AhrefsBot/i, 'Ahrefs'],
  [/SemrushBot/i, 'Semrush'],
  [/^curl\//i, 'curl'],
  [/^Wget\//i, 'Wget'],
  [/python-requests|python-urllib|aiohttp|python-httpx/i, 'A Python script'],
  [/^Go-http-client/i, 'A Go program'],
  [/^PostmanRuntime/i, 'Postman'],
  [/^okhttp\//i, 'An Android or Java app'],
  [/^axios\/|^node-fetch|^undici|^node$/i, 'A Node.js program'],
  [/^HTTPie\//i, 'HTTPie'],
  [/^Java\/|Apache-HttpClient/i, 'A Java program'],
  // a make of phone is called CUBOT
  [/(?!\bcubot\b)\b[\w-]*(?:bot|crawler|spider)\b/i, 'A program that reads websites'],
]

const WINDOWS: Record<string, string> = {
  '10.0': '10 or 11',
  '6.3': '8.1',
  '6.2': '8',
  '6.1': '7',
  '6.0': 'Vista',
  '5.1': 'XP',
}

function systemOf(text: string): string {
  const find = (pattern: RegExp) => pattern.exec(text)?.[1]?.replaceAll('_', '.')
  if (/iPad/.test(text)) return `iPadOS ${find(/OS ([\d_]+)/) ?? ''}`.trim()
  if (/iPhone|iPod/.test(text)) return `iOS ${find(/OS ([\d_]+)/) ?? ''}`.trim()
  if (/Windows Phone/.test(text)) return 'Windows Phone'
  const windows = find(/Windows NT ([\d.]+)/)
  if (windows) return `Windows ${WINDOWS[windows] ?? `(NT ${windows})`}`
  if (/Android/.test(text)) return `Android ${find(/Android ([\d.]+)/) ?? ''}`.trim()
  if (/CrOS/.test(text)) return 'ChromeOS'
  if (/Mac OS X|Macintosh/.test(text)) return `macOS ${find(/Mac OS X ([\d_.]+)/) ?? ''}`.trim()
  if (/HarmonyOS|OpenHarmony/.test(text)) return 'HarmonyOS'
  if (/Tizen/.test(text)) return 'Tizen'
  if (/Web0S|webOS/.test(text)) return 'webOS'
  if (/Ubuntu/.test(text)) return 'Ubuntu Linux'
  if (/Linux|X11/.test(text)) return 'Linux'
  return 'Not said'
}

function deviceOf(text: string): string {
  if (/iPad/.test(text)) return 'Tablet · iPad'
  if (/iPhone/.test(text)) return 'Phone · iPhone'
  if (/SMART-TV|SmartTV|GoogleTV|Apple ?TV|BRAVIA|Web0S|\bTV\b/i.test(text)) return 'Television'
  if (/PlayStation|Xbox|Nintendo/i.test(text)) return 'Games console'
  if (/Android/.test(text)) {
    const model = /Android [\d.]+; (?:[a-z]{2}-[a-z]{2}; )?([^;)]+?)(?: Build\/[^;)]*)?[;)]/i.exec(
      text,
    )?.[1]
    const kind = /Mobile/.test(text) ? 'Phone' : 'Tablet'
    // newer Chrome says K for every phone, to give less away
    return model && model !== 'K' && !/^(wv|Mobile|Tablet)$/.test(model)
      ? `${kind} · ${model}`
      : kind
  }
  if (/Mobile/.test(text)) return 'Phone'
  return /Windows|Macintosh|Linux|X11|CrOS/.test(text) ? 'Computer' : 'Not said'
}

export function readAgent(text: string): AgentFacts {
  const given = text.trim().replace(/^user-agent:\s*/i, '')
  if (!given) throw new Error('Paste a user agent first')
  const bot = BOTS.find(([test]) => test.test(given))?.[1]
  const found = BROWSERS.map(([test, name]) => ({ name, match: test.exec(given) })).find(
    ({ match }) => match,
  )
  const version = found?.match?.slice(1).find(Boolean) ?? ''
  const system = systemOf(given)
  const engine = /Trident|MSIE/.test(given)
    ? 'Trident'
    : /Edge\//.test(given)
      ? 'EdgeHTML'
      : /iPhone|iPad|iPod/.test(given)
        ? 'WebKit'
        : /Chrome\//.test(given)
          ? 'Blink'
          : /AppleWebKit/.test(given)
            ? 'WebKit'
            : /Gecko\/|Firefox\//.test(given)
              ? 'Gecko'
              : 'Not said'

  const notes: string[] = []
  if (system === 'Windows 10 or 11')
    notes.push('Windows 11 calls itself 10 here, so they look alike.')
  if (/Mac OS X 10[._]15([._]7)?\b/.test(given)) {
    notes.push('Browsers say macOS 10.15.7 on every newer version as well, and so does an iPad.')
  }
  if (/Android 10; K\)/.test(given)) {
    notes.push('Chrome says "Android 10; K" on every phone now, to give less away.')
  }
  if (bot) notes.push('Anyone can copy this text, so it does not prove who is asking.')
  return {
    browser: found?.name ?? (bot ? 'None' : 'Not one that is known here'),
    version,
    engine,
    system,
    device: bot && system === 'Not said' ? 'Program' : deviceOf(given),
    bot,
    notes,
  }
}
