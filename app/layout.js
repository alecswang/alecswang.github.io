import './globals.css'

export const metadata = {
  metadataBase: new URL('https://alecswang.github.io'),
  title: 'Alex Wang',
  description: 'Alex Wang: open questions, working assumptions, and writing.',
  icons: { icon: '/favicon.png', apple: '/apple-touch-icon.png' },
}

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <main className="page">{children}</main>
      </body>
    </html>
  )
}
