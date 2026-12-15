import '../(frontend)/globals.css'
import './journal.css'
export const metadata = {
  title: 'Wanderwheel · Trip Journal',
  description: 'Plan your road trip and log stops and rides.',
}
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `
          let journalTheme
          try { journalTheme = localStorage.getItem('wanderwheel-theme') } catch {}
          if (journalTheme === 'dark' || (journalTheme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches)) {
            document.documentElement.dataset.theme = 'dark'
          }
        `,
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  )
}
