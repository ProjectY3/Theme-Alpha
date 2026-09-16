import 'server-only';
import {providerGateway} from '@/lib/byod/provider-gateway';
export const dynamic='force-dynamic';
export const runtime='nodejs';
export function GET(request:Request){return providerGateway(request,{enabled:process.env.THEME_ALPHA_PROVIDER_ENABLED,backendUrl:process.env.THEME_ALPHA_PROVIDER_BACKEND_URL});}
export const HEAD=GET;
export const OPTIONS=GET;
export const POST=GET;
export const PUT=GET;
export const PATCH=GET;
export const DELETE=GET;
