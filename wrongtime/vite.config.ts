import { defineConfig, type Plugin } from 'vite';
import { ORDER, pageCopy, zonePath, type ZoneKey } from './src/zones';

function fillTemplate(html: string, key: ZoneKey): string {
  const copy = pageCopy(key);
  return html.replace(/{{(\w+)}}/g, (_, name: string) => {
    const value = copy[name];
    if (value === undefined) throw new Error('Unknown placeholder: ' + name);
    return value;
  });
}

// index.html is a template: one prerendered page per zone, so each has the right
// copy before main.ts runs (and if it never does).
function zonePages(): Plugin {
  return {
    name: 'zone-pages',
    enforce: 'post',
    transformIndexHtml(html, ctx) {
      if (!ctx.server) return html;
      const key = ORDER.find((k) => ctx.originalUrl?.startsWith(zonePath(k)) && k !== 'pacific');
      return fillTemplate(html, key ?? 'pacific');
    },
    generateBundle(_, bundle) {
      const page = bundle['index.html'];
      if (page?.type !== 'asset') throw new Error('index.html missing from bundle');
      const template = String(page.source);
      page.source = fillTemplate(template, 'pacific');
      for (const key of ORDER) {
        this.emitFile({
          type: 'asset',
          fileName: `${key}/index.html`,
          source: fillTemplate(template, key)
        });
      }
    }
  };
}

export default defineConfig({ plugins: [zonePages()] });
