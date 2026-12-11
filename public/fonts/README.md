# Korean fonts

These are the same WOFF2 files previously emitted by `next/font/google` for Noto Sans KR (weights 100–900) and Nanum Gothic Coding (weights 400 and 700). They are stored here so production builds do not contact Google Fonts.

`src/app/korean-fonts.css` preserves the original Unicode ranges, `font-display: swap`, weight ranges and fallback metrics. Browsers still load only the subsets needed by the page. Filenames contain the first 16 characters of each file's SHA-256 digest; `manifest.json` records the full digests and sizes.

Files are grouped by font family:

- `noto-sans-kr/`: Noto Sans KR subsets and `OFL-NotoSansKR.txt`.
- `nanum-gothic-coding/`: Nanum Gothic Coding subsets and `OFL-NanumGothicCoding.txt`.

Both families use the SIL Open Font License 1.1. Their original copyright and license notices are kept alongside each family's font files. Manifest paths are relative to this directory.

Upstream font definitions:

- https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@100..900&display=swap
- https://fonts.googleapis.com/css2?family=Nanum+Gothic+Coding:wght@400;700&display=swap

Keep the license notices when updating the files. Update the content hashes, manifest and CSS together; retain Unicode ranges so Korean subsets are not replaced by a single large font download.

NOTE: This may not be the ideal solution, but it's the best approach I could come up with for now. Rather than downloading the font files on every build, we clone them once and reuse them across subsequent builds.
