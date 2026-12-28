import { env } from "cloudflare:workers";
import { getChatGPTUser } from "../../../chatgpt-auth";
import { handle } from "../../../../service.mjs";
export const dynamic="force-dynamic";
async function dispatch(request:Request) {
  const creator=/\/(issue|overview|withdraw)\/?$/.test(new URL(request.url).pathname);
  const user=creator ? await getChatGPTUser() : null;
  return handle(request,env,user?.userId || null);
}
export const GET=dispatch;
export const POST=dispatch;
