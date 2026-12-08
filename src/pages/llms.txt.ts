import type { APIRoute } from 'astro';
import { getDirectory, site } from '../lib/content';
import {
  canonical,
  profilePath,
  neighborhoodPath,
  NEIGHBORHOODS,
} from '../lib/contracts';
const link = (name: string, path: string, note?: string) =>
  '- [' + name + '](' + canonical(path) + ')' + (note ? ': ' + note : '');
export const GET: APIRoute = async () => {
  const { agents } = await getDirectory();
  return new Response(
    [
      '# ' + site.name,
      '',
      '> Compare ' +
        agents.length +
        ' Cypress, TX realtors and teams side by side: specialties, neighborhoods served, HAR client ratings and recent sales, with a source for each fact.',
      '',
      '## Directory',
      '',
      link('Cypress TX realtor directory', '/'),
      '',
      '## Realtor profiles',
      '',
      ...agents.map((a) => link(a.name, profilePath(a), a.brokerage)),
      '',
      '## Neighborhoods',
      '',
      ...NEIGHBORHOODS.map((n) => link(n.name, neighborhoodPath(n))),
      '',
      '## About',
      '',
      link('How the guide works', '/about.html'),
      link('Terms', '/terms.html'),
      link('Privacy', '/privacy.html'),
      '',
    ].join('\n'),
    { headers: { 'Content-Type': 'text/plain; charset=utf-8' } },
  );
};
