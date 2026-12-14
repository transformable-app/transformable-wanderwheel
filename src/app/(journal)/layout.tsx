import '../(frontend)/globals.css'
import './journal.css'
export const metadata = {
  title: 'Wanderwheel · Trip Journal',
  description: 'Plan your road trip and log stops and rides.',
}
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="light">
      <body>{children}</body>
    </html>
  )
}
