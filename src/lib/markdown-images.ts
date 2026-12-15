import { fromMarkdown } from 'mdast-util-from-markdown';
import type { Root, RootContent, Image, Definition } from 'mdast';

export function walkMarkdown(node: Root | RootContent, visit: (node: RootContent) => void) {
  if (node.type !== 'root') visit(node);
  if ('children' in node) for (const child of node.children) walkMarkdown(child, visit);
}

export function parseMarkdownImages(content: string) {
  const tree = fromMarkdown(content);
  const definitions = new Map<string, Definition>();
  walkMarkdown(tree, (node) => {
    if (node.type === 'definition' && !definitions.has(node.identifier)) definitions.set(node.identifier, node);
  });
  const images: Image[] = [];
  function expand(node: Root | RootContent) {
    if (!('children' in node)) return;
    node.children = node.children.map((child) => {
      if (child.type === 'imageReference') {
        const definition = definitions.get(child.identifier);
        if (definition) {
          const image: Image = { type: 'image', alt: child.alt, title: definition.title, url: definition.url };
          images.push(image); return image;
        }
      }
      if (child.type === 'image') images.push(child);
      expand(child); return child;
    }) as typeof node.children;
  }
  expand(tree);
  return { tree, images };
}

export function referencedDraftIds(content: string) {
  return new Set(parseMarkdownImages(content).images.filter((image) => image.url.startsWith('draft-image:'))
    .map((image) => image.url.slice('draft-image:'.length)));
}
