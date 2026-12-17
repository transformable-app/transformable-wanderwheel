export function inviteEmail(
  site: string,
  title: string,
  slug: string,
  trip: string,
  token: string,
  recipientEmail?: string,
  role: 'editor' | 'viewer' = 'viewer',
) {
  const link = new URL('/trips/' + encodeURIComponent(slug), site)
  link.searchParams.set('trip', trip)
  link.searchParams.set('invite', token)
  if (recipientEmail) link.searchParams.set('email', recipientEmail)
  const name = title.replace(/[\r\n]+/g, ' ')
  return {
    subject: (role === 'editor' ? 'Manage my trip with me: ' : 'Follow my trip: ') + name,
    text: [
      'Hi! I’m sharing my Wanderwheel trip, “' + name + '.”',
      role === 'editor'
        ? 'Sign in or create a free account to update the itinerary, stops, rides and photos with me.'
        : 'Open this link and sign in or create a free account to see the itinerary and logbook.',
      link.href,
      'This single-use link expires in 14 days. Please keep it private.',
    ].join('\n\n'),
  }
}
