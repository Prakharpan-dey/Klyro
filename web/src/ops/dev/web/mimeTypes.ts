export interface MimeType {
  type: string
  /** without dots, the usual one first */
  endings: string[]
  name: string
  /** other names for the same thing that are still seen */
  also?: string
}

/** type | endings | name | also */
const LIST = `
text/html | html htm | Web page
text/css | css | Stylesheet
text/javascript | js mjs cjs | JavaScript | application/javascript application/x-javascript
application/json | json map | JSON | text/json
application/ld+json | jsonld | Linked data in JSON
application/x-ndjson | ndjson jsonl | JSON Lines
application/manifest+json | webmanifest | Web app manifest
application/wasm | wasm | WebAssembly
text/plain | txt log text conf ini env | Plain text
text/markdown | md markdown | Markdown
text/csv | csv | Table, comma-separated
text/tab-separated-values | tsv tab | Table, tab-separated
text/calendar | ics | Calendar event
text/vcard | vcf | Contact card
text/vtt | vtt | Web subtitles
application/x-subrip | srt | Subtitles
application/xml | xml xsd | XML | text/xml
application/xslt+xml | xsl xslt | XML stylesheet
application/xhtml+xml | xhtml xht | XHTML
application/rss+xml | rss | RSS feed
application/atom+xml | atom | Atom feed
application/yaml | yaml yml | YAML | text/yaml application/x-yaml
application/toml | toml | TOML
application/sql | sql | SQL
application/graphql | gql graphql | GraphQL query
application/graphql-response+json | | An answer from a GraphQL server
text/x-python | py | Python script
application/x-sh | sh bash | Shell script
application/x-httpd-php | php | PHP script
text/x-java-source | java | Java source
text/x-c | c h cc cpp hpp | C or C++ source
text/x-go | go | Go source
text/x-rust | rs | Rust source
application/typescript | ts tsx | TypeScript
image/png | png | PNG picture
image/apng | apng | Animated PNG
image/jpeg | jpg jpeg jfif pjpeg | JPEG photo | image/jpg
image/gif | gif | GIF
image/webp | webp | WebP picture
image/avif | avif | AVIF picture
image/heic | heic | iPhone photo
image/heif | heif | HEIF picture
image/svg+xml | svg svgz | SVG drawing
image/x-icon | ico | Icon | image/vnd.microsoft.icon
image/bmp | bmp dib | Bitmap
image/tiff | tif tiff | TIFF picture
image/jxl | jxl | JPEG XL picture
image/vnd.adobe.photoshop | psd | Photoshop
image/vnd.dxf | dxf | CAD drawing
image/vnd.dwg | dwg | AutoCAD drawing
audio/mpeg | mp3 | MP3 | audio/mp3
audio/mp4 | m4a | M4A sound | audio/x-m4a
audio/aac | aac | AAC sound
audio/wav | wav | WAV sound | audio/x-wav audio/wave
audio/ogg | ogg oga opus | Ogg sound
audio/webm | weba | WebM sound
audio/flac | flac | FLAC sound | audio/x-flac
audio/midi | mid midi | MIDI | audio/x-midi
audio/amr | amr | Voice note
audio/aiff | aif aiff | AIFF sound | audio/x-aiff
video/mp4 | mp4 m4v | MP4 video
video/webm | webm | WebM video
video/ogg | ogv | Ogg video
video/quicktime | mov qt | QuickTime video
video/x-msvideo | avi | AVI video
video/x-matroska | mkv | Matroska video | video/matroska
video/mpeg | mpg mpeg | MPEG video
video/mp2t | ts m2ts mts | Video stream piece
video/3gpp | 3gp | Old phone video
video/x-ms-wmv | wmv | Windows video
video/x-flv | flv | Flash video
application/vnd.apple.mpegurl | m3u8 | Streaming playlist | application/x-mpegurl
application/dash+xml | mpd | Streaming playlist (DASH)
font/woff2 | woff2 | Web font
font/woff | woff | Web font (older) | application/font-woff
font/ttf | ttf | TrueType font | application/x-font-ttf
font/otf | otf | OpenType font
font/collection | ttc | Font collection
application/vnd.ms-fontobject | eot | Internet Explorer font
application/pdf | pdf | PDF
application/rtf | rtf | Rich text | text/rtf
application/epub+zip | epub | E-book
application/x-mobipocket-ebook | mobi | Old Kindle e-book
application/postscript | ps eps ai | PostScript
application/msword | doc dot | Word (old)
application/vnd.openxmlformats-officedocument.wordprocessingml.document | docx | Word
application/vnd.openxmlformats-officedocument.wordprocessingml.template | dotx | Word template
application/vnd.ms-excel | xls xlt | Excel (old)
application/vnd.openxmlformats-officedocument.spreadsheetml.sheet | xlsx | Excel
application/vnd.ms-excel.sheet.macroenabled.12 | xlsm | Excel with macros
application/vnd.ms-powerpoint | ppt pps | PowerPoint (old)
application/vnd.openxmlformats-officedocument.presentationml.presentation | pptx | PowerPoint
application/vnd.openxmlformats-officedocument.presentationml.slideshow | ppsx | PowerPoint show
application/vnd.oasis.opendocument.text | odt | OpenDocument text
application/vnd.oasis.opendocument.spreadsheet | ods | OpenDocument sheet
application/vnd.oasis.opendocument.presentation | odp | OpenDocument slides
application/vnd.ms-outlook | msg | Outlook message
message/rfc822 | eml mht mhtml | Email message
application/zip | zip | Zip archive | application/x-zip-compressed
application/gzip | gz tgz | Gzip archive | application/x-gzip
application/x-tar | tar | Tar archive
application/x-7z-compressed | 7z | 7-Zip archive
application/vnd.rar | rar | RAR archive | application/x-rar-compressed
application/x-bzip2 | bz2 | Bzip2 archive
application/x-xz | xz | XZ archive
application/zstd | zst | Zstandard archive
application/java-archive | jar war | Java program
application/vnd.android.package-archive | apk | Android app
application/x-apple-diskimage | dmg | Mac disk image
application/x-iso9660-image | iso | Disc image
application/vnd.microsoft.portable-executable | exe dll | Windows program | application/x-msdownload
application/x-msi | msi | Windows installer
application/vnd.debian.binary-package | deb | Debian package
application/x-rpm | rpm | RPM package
application/vnd.sqlite3 | sqlite sqlite3 db | SQLite database | application/x-sqlite3
application/vnd.apache.parquet | parquet | Parquet table
application/x-x509-ca-cert | crt cer der | Certificate
application/x-pem-file | pem key | Key or certificate as text
application/x-pkcs12 | p12 pfx | Certificate with its key
application/pgp-signature | asc sig | PGP signature
application/x-bittorrent | torrent | Torrent
application/geo+json | geojson | Map data in JSON
application/vnd.google-earth.kml+xml | kml | Google Earth places
application/gpx+xml | gpx | GPS track
model/gltf+json | gltf | 3D model (glTF)
model/gltf-binary | glb | 3D model (glTF, one file)
model/stl | stl | 3D model for printing
model/obj | obj | 3D model
application/x-www-form-urlencoded | | What a web form sends
multipart/form-data | | What a form with files sends
text/event-stream | | Live events from a server
application/problem+json | | An error from an API, in JSON
application/octet-stream | bin | Anything: just bytes
`

export const MIME_TYPES: MimeType[] = LIST.trim()
  .split('\n')
  .map((line) => {
    const [type, endings, name, also] = line.split('|').map((part) => part.trim())
    return { type, endings: endings ? endings.split(' ') : [], name, also: also || undefined }
  })

/** By ending, type or name. A whole file name works too. */
export function findMime(query: string): MimeType[] {
  const text = query.trim().toLowerCase()
  if (!text) return MIME_TYPES
  // report.final.pdf and .pdf both ask about pdf
  const ending = /^[^/]*\.([a-z\d]+)$/.exec(text)?.[1]
  const exact = MIME_TYPES.filter(({ endings }) => endings.includes(ending ?? text))
  if (ending) return exact
  const words = text.split(/\s+/)
  const rest = MIME_TYPES.filter((each) => {
    const all =
      `${each.type} ${each.also ?? ''} ${each.name} ${each.endings.join(' ')}`.toLowerCase()
    return !exact.includes(each) && words.every((word) => all.includes(word))
  })
  return [...exact, ...rest]
}
