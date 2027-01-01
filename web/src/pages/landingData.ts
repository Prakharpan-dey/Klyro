/** What the home page shows people can do, each leading to the tool that does it. */

/**
 * Real runs, in Chrome on 1 January 2027, of files made for the purpose:
 * a 12 megapixel photo (4,103,006 bytes in, 51,190 out), four A4 scans at 200 DPI
 * joined with Merge (3,264,394 in, 434,254 out) and 15 seconds of 1080p video
 * (117,245,463 in, 10,164,031 out).
 */
export const results = [
  {
    file: 'photo.jpg',
    what: 'Compressed for a form',
    size: '50 KB',
    was: '3.9 MB',
    limit: '50 KB',
    to: '/tools/image-compress?kb=50',
  },
  {
    file: 'marksheets.pdf',
    what: 'Four scans joined, then compressed',
    size: '424 KB',
    was: '3.1 MB',
    limit: '500 KB',
    to: '/tools/pdf-compress?kb=500',
  },
  {
    file: 'clip.mp4',
    what: '15 seconds, still 1080p',
    size: '9.7 MB',
    was: '112 MB',
    limit: '10 MB',
    to: '/tools/video-compress?mb=10',
  },
]

export const jobs = [
  {
    title: 'Exam form photo',
    what: 'Exactly 3.5 × 4.5 cm, 300 DPI',
    to: '/tools/image-resize?cm=3.5x4.5',
  },
  { title: 'Photo under 50 KB', what: 'For upload limits', to: '/tools/image-compress?kb=50' },
  {
    title: 'Signature under 20 KB',
    what: 'From a photo or a scan',
    to: '/tools/image-compress?kb=20',
  },
  { title: 'PDF under 200 KB', what: 'Best for a few pages', to: '/tools/pdf-compress?kb=200' },
  { title: 'Sign a PDF', what: 'Draw it, type it or use a photo', to: '/tools/pdf-esign' },
  { title: 'Word to PDF', what: 'In English and Hindi', to: '/tools/docx-to-pdf' },
  { title: 'Video under 10 MB', what: 'For email and chat', to: '/tools/video-compress?mb=10' },
  {
    title: 'Remove a photo’s location',
    what: 'And see what else it records',
    to: '/tools/image-exif',
  },
]
