/**
 * The web app and the API are two Vercel projects. /api is proxied to the API, as Vite does in dev,
 * so the browser sees one origin: the session cookie and the CSRF check just work.
 * API_URL (Vercel project setting) is the API's address, e.g. https://my-api.vercel.app
 */
const api = process.env.API_URL?.replace(/\/+$/, '')
if (!api) throw new Error('Set API_URL in the Vercel project settings: the address of the API, e.g. https://my-api.vercel.app')

export const config = {
  framework: 'vite',
  rewrites: [
    { source: '/api/:path*', destination: `${api}/:path*` },
    { source: '/(.*)', destination: '/index.html' },
  ],
}
