import { clerkMiddleware } from "@clerk/nextjs/server";

// No route is protected here: admin pages and admin APIs check the session
// themselves (lib/auth.ts), so the Yemot phone webhook stays public.
export default clerkMiddleware();

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
