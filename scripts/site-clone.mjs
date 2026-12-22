/*
 * Where the site is: a clone of hermez-agency/ponos-website, named by PONOS_SITE.
 *
 * The films and pictures of the site are taken on the real console, so the
 * scripts that take them live here and break with it — but what they write
 * belongs to the site, and is committed there.
 */

import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

export function siteClone() {
  const named = process.env.PONOS_SITE;
  if (!named || !existsSync(join(named, 'public'))) {
    throw new Error('PONOS_SITE must name a clone of hermez-agency/ponos-website, where this script writes');
  }
  return resolve(named);
}
