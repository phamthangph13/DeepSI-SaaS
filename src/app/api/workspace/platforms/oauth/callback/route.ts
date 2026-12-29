import { handlePlatformOAuthCallback } from '@/lib/platformOAuthCallback';

export async function GET(request: Request) {
  return handlePlatformOAuthCallback(request);
}
