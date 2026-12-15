// Checked
import { memo } from 'react';
import Markdown, { type Components } from 'react-markdown';
import { getVideoSource, safeResourceUrl } from '@/lib/challenge-media';

const mediaDimensions = (title?: string) => {
  const pair = title?.match(/^(\d{1,4})x(\d{1,4})$/);
  if (pair) {
    const width = Number(pair[1]);
    const height = Number(pair[2]);
    return width && height ? { width, height } : undefined;
  }
  const single = title?.match(/^(\d{2,4})$/);
  if (single) {
    const width = Number(single[1]);
    return width ? { width } : undefined;
  }
  return undefined;
};

const urlTransform = (url: string) => safeResourceUrl(url) ?? '';

const markdownComponents: Components = {
  a: ({ href, title, children }) => {
    if (!href) return <span>{children}</span>;
    const video = getVideoSource(href);
    const size = mediaDimensions(title);
    const mediaStyle = size ? { maxWidth: `${size.width}px` } : undefined;
    const frameStyle = size?.height ? { aspectRatio: `${size.width} / ${size.height}` } : undefined;
    if (video?.kind === 'video') return (
      <span className="description-media" style={mediaStyle}>
        <video controls playsInline preload="metadata" src={video.src} aria-label={String(children)} style={frameStyle} />
        <a href={href} target="_blank" rel="noopener noreferrer">{children} ↗</a>
      </span>
    );
    if (video?.kind === 'embed') return (
      <span className="description-media" style={mediaStyle}>
        <iframe src={video.src} title={String(children)} style={frameStyle} allow="fullscreen; picture-in-picture; encrypted-media" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" sandbox="allow-scripts allow-same-origin allow-presentation" />
        <a href={href} target="_blank" rel="noopener noreferrer">{children} ↗</a>
      </span>
    );
    return <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>;
  },
  img: ({ src, alt, title }) => {
    if (!src || typeof src !== 'string') return <span>{alt}</span>;
    const dimensions = mediaDimensions(title);
    return (
      // Challenge media can come from author-provided hosts and does not use the image optimizer.
      // eslint-disable-next-line @next/next/no-img-element
      <img src={src} alt={alt ?? ''} loading="lazy" decoding="async" {...dimensions} title={dimensions ? undefined : title} />
    );
  },
};

const ChallengeDescription = memo(function ChallengeDescription({ content, draftImages }: { content: string; draftImages?: Record<string, string> }) {
  return (
    <div className="challenge-description">
      <Markdown
        skipHtml
        urlTransform={(url) => draftImages && url.startsWith('draft-image:') && Object.hasOwn(draftImages, url) ? draftImages[url] : urlTransform(url)}
        components={markdownComponents}
      >{content}</Markdown>
    </div>
  );
});

export default ChallengeDescription;
