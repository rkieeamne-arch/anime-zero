import type { IncomingMessage, ServerResponse } from 'http';
import { createApiApp } from '../server/createApiApp';

let appInstance: ReturnType<typeof createApiApp> | null = null;

function getApp() {
  if (!appInstance) {
    appInstance = createApiApp();
  }
  return appInstance;
}

export default function handler(req: IncomingMessage, res: ServerResponse) {
  return getApp()(req as any, res as any);
}
