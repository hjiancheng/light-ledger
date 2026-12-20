import { handleApiRequest } from '@/lib/api/router';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type ApiHandler = (request: Request) => Promise<Response>;

export const GET: ApiHandler = (request) => handleApiRequest(request);
export const POST: ApiHandler = (request) => handleApiRequest(request);
export const PATCH: ApiHandler = (request) => handleApiRequest(request);
export const PUT: ApiHandler = (request) => handleApiRequest(request);
export const DELETE: ApiHandler = (request) => handleApiRequest(request);
