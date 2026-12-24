/** @type {import('next').NextConfig} */
const dev = process.env.NODE_ENV !== 'production'

export default {
  output: 'export',
  images: { unoptimized: true },
  trailingSlash: true,
  // *.dev.js files (the local save endpoint) only exist while running `npm run dev`.
  pageExtensions: dev ? ['dev.js', 'js', 'jsx'] : ['js', 'jsx'],
}
