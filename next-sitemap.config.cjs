function pickEnv(name) {
  if (typeof process === 'undefined') return undefined
  const value = Reflect.get(process.env, name)
  return typeof value === 'string' ? value.trim() : undefined
}

function getSiteUrl() {
  const server = pickEnv('SERVER_URL')
  const nextPublic = pickEnv('NEXT_PUBLIC_SERVER_URL')
  const vercel = pickEnv('VERCEL_PROJECT_PRODUCTION_URL')
  const raw =
    server ||
    nextPublic ||
    (vercel ? `https://${vercel}` : '') ||
    'http://localhost:3000'
  return raw.replace(/\/+$/, '') || 'http://localhost:3000'
}

const SITE_URL = getSiteUrl()

/** @type {import('next-sitemap').IConfig} */
module.exports = {
  siteUrl: SITE_URL,
  generateRobotsTxt: true,
  exclude: ['/posts-sitemap.xml', '/pages-sitemap.xml', '/*', '/posts/*'],
  robotsTxtOptions: {
    policies: [
      {
        userAgent: '*',
        disallow: '/admin/*',
      },
    ],
    additionalSitemaps: [`${SITE_URL}/pages-sitemap.xml`, `${SITE_URL}/posts-sitemap.xml`],
  },
}
