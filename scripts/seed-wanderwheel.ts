import { run } from './wanderwheel-demo'
if (
  !/^mongodb:\/\/127\.0\.0\.1:\d+\/ww_demo_\w+$/.test(process.env.DATABASE_URL ?? '') ||
  process.env.NODE_ENV === 'production'
)
  throw Error('Use a dedicated localhost ww_demo_ database')
await run()
