import { Panel } from '@/components/console/Panel'
import { PAGE_SEO } from '@/lib/seo'
import { useDocumentMeta } from '@/hooks/useDocumentMeta'

const points = [
  {
    title: 'Files stay in the tab',
    body: 'Images and PDFs are read, processed and written inside your browser using Web Workers and canvas. There is no upload endpoint in this app.',
  },
  {
    title: 'Your files are not stored',
    body: 'Staged files live in memory for this tab only. Close the tab and they are gone. Output is only written when you press save. The one thing kept in your browser is the list of tools you pin, and only if you pin any.',
  },
  {
    title: 'Metadata is stripped',
    body: 'Re-encoded images drop EXIF blocks, including camera details and GPS location. Photo Privacy shows you what a picture is carrying and takes it out without touching a pixel.',
  },
  {
    title: 'Nothing is sent at all',
    body: 'The page makes no request beyond loading this site’s own files. The security policy forbids connecting anywhere else, so not even a file’s name or size can leave.',
  },
  {
    title: 'Camera and microphone, only when you ask',
    body: 'The Scan tool can use your camera and the audio recorder your microphone; nothing else here can. They start when you press start and stop when you leave the page. What they pick up stays in this tab until you save it.',
  },
  {
    title: 'No tracking',
    body: 'No analytics, no ads, and fonts are served from this site instead of a third-party CDN. Amazon Web Services, which hosts these pages, can keep the usual server logs: which page was asked for, when, and from which IP address. Your files are never part of them.',
  },
]

export function Privacy() {
  useDocumentMeta(PAGE_SEO['/privacy'])
  return (
    <div className="flex flex-col gap-3.5">
      <div className="max-w-[76ch] border-l border-line pl-5">
        <div className="label text-primary">Privacy model</div>
        <h1 className="mt-4 font-sans text-[30px] leading-tight font-medium tracking-[-0.025em]">
          What leaves your machine
        </h1>
        <p className="mt-3 font-sans text-[14.5px] leading-relaxed text-soft">
          Short answer: your files don&apos;t. Here is exactly how that works.
        </p>
      </div>
      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
        {points.map((p, i) => (
          <Panel key={p.title} label={`${String(i + 1).padStart(2, '0')} · ${p.title}`}>
            <p className="mt-3.5 font-sans text-[13.5px] leading-relaxed text-soft">{p.body}</p>
          </Panel>
        ))}
      </div>
    </div>
  )
}
