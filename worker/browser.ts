// Order matters: Chromium browsers also advertise Chrome and Safari.
// User agents cannot reliably distinguish browsers that intentionally mask themselves.
export function browserFromUserAgent(userAgent: string): string {
  if (!userAgent.trim()) return "Unknown"
  if (/bot|crawler|spider|slurp|facebookexternalhit/i.test(userAgent)) return "Bot / crawler"
  if (/Edg(?:e|A|iOS)?\//i.test(userAgent)) return "Microsoft Edge"
  if (/OPR\/|Opera|OPiOS\//i.test(userAgent)) return "Opera"
  if (/SamsungBrowser\//i.test(userAgent)) return "Samsung Internet"
  if (/Vivaldi\//i.test(userAgent)) return "Vivaldi"
  if (/Firefox\/|FxiOS\//i.test(userAgent)) return "Firefox"
  if (/; wv\)|\bVersion\/4\.0.*Chrome\//i.test(userAgent)) return "Android WebView"
  if (/Chrome\/|CriOS\//i.test(userAgent)) return "Chrome"
  if (/Version\/.*Safari\//i.test(userAgent)) return "Safari"
  if (/MSIE |Trident\//i.test(userAgent)) return "Internet Explorer"
  return "Other"
}
