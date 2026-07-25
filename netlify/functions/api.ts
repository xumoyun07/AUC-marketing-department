import serverless from 'serverless-http';
import { setupApp } from '../../server';
import dotenv from 'dotenv';

dotenv.config();

let cachedHandler: any = null;

export const handler = async (event: any, context: any) => {
  if (!cachedHandler) {
    const app = await setupApp(true);
    cachedHandler = serverless(app, {
      request: (request: any) => {
        delete request.headers['x-forwarded-host'];
        return request;
      }
    });
  }

  return cachedHandler(event, context);
};
