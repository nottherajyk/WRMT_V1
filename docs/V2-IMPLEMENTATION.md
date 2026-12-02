# Where Are My Tools 2.0.0 implementation report

The V2 toolbox adds 168 assigned entries across 11 groups. The application keeps its Vite and JavaScript architecture, Where Are My Tools branding, and existing hash routes. V2 uses the same registry, category pages, and global search as the original tools. The feature branch starts from committed `main` at `7e1eccb`, which includes the image enhancement and audio tools.

## Tool coverage

| Assigned group | Entries | Examples |
| --- | ---: | --- |
| Images | 32 | Annotations, conversions, batch editing, effects, and GIFs |
| Utilities | 25 | Dates, financial calculations, unit conversion, and barcodes |
| Developer | 32 | Request code generation, encoders, hashes, CSS, Git, and subnet math |
| Design | 11 | CSS styles, gradients, typography, and print dimensions |
| Media | 15 | Audio editing, synthesis, analysis, and GIF creation |
| Files | 9 | Renaming, inspection, comparison, and encryption |
| Business | 9 | Itemized PDFs, break-even, commission, and advertising metrics |
| Text | 16 | Unicode styling, extraction, case conversion, and encryption |
| Social | 2 | Captions and hashtags |
| Data | 15 | CSV inspection, cleaning, charts, and exports |
| Security | 2 | EXIF viewing and metadata removal |

[V2 toolbox manifest](v2-toolbox-manifest.json) records the route, implementation path, implementation status, reference URL, and reference status for each assigned slug. It records 167 implemented entries and one shared entry. Requests went to all 168 exact reference URLs. The review covered the descriptions returned by 56 pages. The other 112 URLs were unavailable through the reference lookup. Interactive option parity with Jellykit remains unverified. [Jellykit tool directory](https://jellykit.site/)

### Existing tool overlap

- GIF Maker and GIF Maker (Audio & Media) share one implementation and have separate category entry points.
- Audio Converter reuses the MP3 and WAV encoders from the existing MP4 to MP3 tool. Audio Converter handles browser-decodable audio, and MP4 to MP3 remains the video extraction workflow.
- Amount in Words adds currency and minor-unit wording alongside Numbers to Words. Case Converter adds sentence and programming naming styles alongside the single-purpose case tools.
- Batch Compress and Batch Crop export an archive and apply settings across multiple files. The existing image compressor and cropper remain the single-image workflows.
- Base64 handles UTF-8 text, binary files, and data URLs. The existing image-specific Base64 tools provide their original image workflows.
- Code to Image adds line numbers and syntax highlighting alongside Convert Text to Image. Audio Trimmer exports a WAV excerpt directly from an audio input.

## Universal Drop

Universal Drop is centered directly below the homepage title. It accepts a single dropped or chosen file, plus files and plain text exposed by the clipboard. Detection reads a bounded prefix and uses file signatures where practical, with MIME and extension hints. The box displays the selection and a curated set of compatible tools. Selecting a tool passes the file or text in memory to its normal input after the destination route renders. The tool still uses its own controls to run the operation.

The homepage offers ZIP inspection and hashing, plus Base64, file inspection, or code screenshots for JSON. ZIP extraction and a dedicated JSON editor are outside this release. PDF tools that load CDN code and transcription modes that send audio to a provider have privacy information before the user proceeds.

## Navigation and layout

The homepage exposes all 12 categories under Universal Drop. Category pages have a scoped filter and preserve the existing PDF workflow filters. Global search ranks exact names and slugs first, accepts terms in any order, and supports keyboard navigation and focus restoration. Desktop pages share a categorized navigation rail beside the content. The header holds search and theme controls, and smaller screens use the compact category menu. V2 input fields and results have solid surfaces in both themes.

## Compatibility

- GIF frame extraction requires browser support for GIF decoding through `ImageDecoder`. AVIF and audio inputs depend on available browser decoders. Audio Converter exports WAV or MP3.
- The EXIF viewer reads supported TIFF metadata blocks from JPEG, PNG, WebP, and TIFF files. EXIF Remover exports a fresh PNG from decoded pixels.
- Encryption, decryption, and hashing use Web Crypto on HTTPS or localhost. The encrypted format is shared by the WRMT text and file tools.
- Clipboard access varies by browser. If the Paste button cannot read the clipboard, the drop box offers keyboard paste and the file picker.
- V2 tool inputs are processed on-device. The [privacy page](../src/pages/privacy.js) describes site analytics, external resources, and legacy tools that contact other services.

## Verification

- `npm run build` passed. Vite reported a chunk-size advisory.
- Chromium exercised all 168 V2 forms and 73 legacy route renders. Checks included result actions, ten downloads, clipboard copy, GIF frame extraction, a known SHA-256 digest, malformed CSV feedback, and file and text encryption round trips.
- Universal Drop passed nine browser checks covering the first screen on desktop and mobile, picker, drag feedback and drop, clipboard image and text, keyboard paste, type detection, local handoff, permission denial, and unsupported files.
- The header passed at 11 widths from 320px to 1855px. Hashtag Formatter produced the expected output at three widths in both themes, with at least 4.5:1 text contrast in the tested form surfaces.
- The homepage category links, all-tools filter, PDF section filters, empty results, and small-screen browsing passed in Chromium.
