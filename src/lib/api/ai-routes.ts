import { z } from 'zod';
import { jsonResponse, readJsonBody, unauthorized } from '../http';
import { parseQuickEntry } from '../llm';
import type { Ctx, RouteDef } from './types';

const parseSchema = z.object({
  text: z
    .string({ required_error: '说一句话吧' })
    .trim()
    .min(1, '说一句话吧')
    .max(200, '一句话最多 200 个字'),
});

export const aiRoutes: RouteDef[] = [
  {
    method: 'POST',
    path: '/api/ai/parse',
    handler: async (ctx: Ctx) => {
      if (!ctx.user) throw unauthorized();
      const body = parseSchema.parse(await readJsonBody(ctx.request));
      const result = await parseQuickEntry(ctx.db, ctx.user.id, body.text);
      return jsonResponse(result);
    },
  },
];
