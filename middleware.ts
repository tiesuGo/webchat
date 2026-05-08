// Next.js auto-registers middleware from the file literally named `middleware.ts`/`.js`.
// The steering asks for `proxy.ts` to hold the middleware, so the default export
// is re-exported from ./proxy. The `config` object, however, is declared here as
// a literal so Next's build-time static middleware-config extraction is guaranteed
// to see it (it may not follow the extraction through a re-exported binding).
export { default } from './proxy';

export const config = {
  matcher: [
    '/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)',
    '/(api|trpc)(.*)',
  ],
};
