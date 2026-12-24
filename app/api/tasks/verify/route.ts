export function GET() { return Response.json({error:'Integration disabled'},{status:410}); }
export const POST = GET;
