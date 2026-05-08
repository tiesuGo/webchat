import { clerkMiddleware } from '@clerk/nextjs/server'

// The matcher config lives in middleware.ts, which is the file Next.js
// reads at build time. Keeping it there (and not here) gives the matcher
// a single source of truth.
export default clerkMiddleware()
