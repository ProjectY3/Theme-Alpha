import 'server-only';
import {themeViewGateway} from '@/lib/byod/theme-view-server';
export const dynamic='force-dynamic';
export const runtime='nodejs';
export function GET(request:Request){return themeViewGateway(request,{enabled:process.env.THEME_ALPHA_PROVIDER_ENABLED,backendUrl:process.env.THEME_ALPHA_PROVIDER_BACKEND_URL});}
export const POST=GET;
export const PUT=GET;
export const PATCH=GET;
export const DELETE=GET;
