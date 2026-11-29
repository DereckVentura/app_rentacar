import handler from "vinext/server/fetch-handler";
import { runWithConnectorBinding } from "../lib/connector-context";
import type { ConnectorBinding } from "../lib/connector-contract.mjs";
import { expireReservations, scheduleReservationNotices } from "../lib/reservation-lifecycle";
import { sendPendingPush } from "../lib/web-push";
import { sendNativePush } from "../lib/firebase-push";

async function deliverNotices(env:Cloudflare.Env) {
  if (!env.DB) return;
  const results = await Promise.allSettled([sendPendingPush(env.DB,env),sendNativePush(env.DB,env)]);
  for (const result of results) {
    if (result.status==='rejected') console.warn('AutoRent could not read the push queue.');
  }
}

function canGenerateNotice(request:Request) {
  if (!['POST','PATCH','PUT'].includes(request.method)) return false;
  const path=new URL(request.url).pathname.replace(/\/$/,'');
  return path==='/api/v1/reservations'||/^\/api\/v1\/(?:admin\/)?reservations\/\d+\/(?:cancel|change|receipt|validate|deny|review|paid|extend|checkout|return)$/.test(path);
}

const worker = {
  async scheduled(_event: ScheduledController, env: Cloudflare.Env, ctx:ExecutionContext) {
    if (!env.DB) throw new Error('AutoRent database binding is unavailable.');
    await expireReservations(env.DB);
    await scheduleReservationNotices(env.DB);
    ctx.waitUntil(deliverNotices(env));
    if(env.BUCKET){
      const queue=await env.DB.prepare('SELECT object_key FROM private_file_removals ORDER BY queued_at LIMIT 20').all<{object_key:string}>();
      for(const {object_key} of queue.results){
        await env.BUCKET.delete(object_key);
        await env.DB.prepare('DELETE FROM private_file_removals WHERE object_key=?').bind(object_key).run();
      }
    }
  },
  async fetch(request: Request, env: Cloudflare.Env, ctx: ExecutionContext<{ CONNECTORS?: ConnectorBinding }>) {
    let binding = ctx.props?.CONNECTORS;
    // Local preview emulates the same request-scoped capability. This branch and
    // the auxiliary service binding are absent from production builds.
    if (import.meta.env.DEV && !binding && env.CONNECTORS) {
      const preview = env.CONNECTORS;
      const expiresAt = Date.now() + 60_000;
      binding = {
        async getContext() {
          if (Date.now() >= expiresAt) return { status: "request_context_expired" };
          return preview.getContext?.() ?? { status: "binding_unavailable" };
        },
        async invoke(connectorId, actionName, args) {
          if (Date.now() >= expiresAt) {
            return { status: "request_context_expired", message: "This request has expired. Please try again." };
          }
          return preview.invoke(connectorId, actionName, args);
        },
      };
    }
    const response=await runWithConnectorBinding(binding, () => handler.fetch(request, env, ctx));
    if(response.ok&&canGenerateNotice(request))ctx.waitUntil(deliverNotices(env));
    return response;
  },
};

export default worker;
