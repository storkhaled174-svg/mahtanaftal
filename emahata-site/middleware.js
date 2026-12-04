import {next} from '@vercel/functions';
import maintenance from './lib/maintenance.js';

// Deliberately covers every path, including static files and every API method.
export const config = {runtime:'nodejs', matcher:'/:path*'};
export default function middleware(request) {
  return maintenance.maintenanceGate(request) || next({headers:maintenance.privateHeaders});
}
