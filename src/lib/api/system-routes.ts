import { jsonResponse } from '../http';
import type { RouteDef } from './types';

const APP_VERSION = process.env.APP_VERSION ?? '1.0.0';

export const systemRoutes: RouteDef[] = [
  {
    method: 'GET',
    path: '/api/status',
    public: true,
    handler: async () =>
      jsonResponse({
        status: 'ok',
        version: APP_VERSION,
        uptimeSeconds: Math.round(process.uptime()),
      }),
  },
];
