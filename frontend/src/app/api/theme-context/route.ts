import { handleContextRequest } from '../../../lib/theme-context/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export function GET(request: Request) { return handleContextRequest(request); }
export function HEAD(request: Request) { return handleContextRequest(request); }
export function POST(request: Request) { return handleContextRequest(request); }
export function PUT(request: Request) { return handleContextRequest(request); }
export function PATCH(request: Request) { return handleContextRequest(request); }
export function DELETE(request: Request) { return handleContextRequest(request); }
export function OPTIONS(request: Request) { return handleContextRequest(request); }
