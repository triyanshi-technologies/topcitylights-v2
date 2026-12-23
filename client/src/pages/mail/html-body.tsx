import DOMPurify from 'dompurify'
import { ImageIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'

/**
 * HTML mail is written by strangers. DOMPurify removes scripts and forms, and the sandboxed frame
 * runs none and keeps the mail's styles off our page. Remote images tell the sender the mail was
 * opened, so they load only when asked.
 */
export function HtmlBody({ html, title }: { html: string; title: string }) {
  const { t } = useTranslation()
  const [images, setImages] = useState(false)
  const [height, setHeight] = useState(200)
  const clean = DOMPurify.sanitize(html, { FORBID_TAGS: ['form', 'input', 'button', 'textarea', 'select'] })
  const hasRemoteImages = /https?:\/\//i.test(clean) && /<img|url\(/i.test(clean)
  const policy = `default-src 'none'; style-src 'unsafe-inline'; img-src data:${images ? ' https:' : ''}`
  const page = `<!doctype html><meta http-equiv="Content-Security-Policy" content="${policy}"><base target="_blank"><style>body{margin:0;font:14px/1.6 Arial,sans-serif;overflow-wrap:anywhere}img{max-width:100%;height:auto}</style>${clean}`

  return (
    <div className="flex flex-col gap-3">
      {hasRemoteImages && !images && (
        <p className="flex flex-wrap items-center gap-2 rounded-lg bg-field px-3 py-2 text-sm">
          <ImageIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          {t('mail.imagesBlocked')}
          <Button variant="link" size="sm" onClick={() => setImages(true)}>
            {t('mail.showImages')}
          </Button>
        </p>
      )}
      <iframe
        // A changed policy needs a new document.
        key={String(images)}
        title={title}
        srcDoc={page}
        // No allow-scripts. Same origin only lets us read the height; links open in a normal new tab.
        sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
        referrerPolicy="no-referrer"
        onLoad={(e) => setHeight((e.currentTarget.contentDocument?.documentElement.scrollHeight ?? 400) + 8)}
        style={{ height }}
        className="w-full shrink-0 border-0"
      />
    </div>
  )
}
