import type { GameEvent } from "../../../shared/company-events";
import type { CompanyState } from "../../../shared/company-state";
import type { CompanyEnv } from "../env";
import { syncGameEventBusiness } from "../features/business/service";
import { isGameEvent } from "../features/simulation/game-event";

export async function consumeCompanyEvents(batch: MessageBatch<GameEvent>, env: CompanyEnv): Promise<void> {
  for (const message of batch.messages) {
    const event = message.body;
    if (!isGameEvent(event)) {
      console.error("company.event.invalid", event);
      message.retry();
      continue;
    }
    try {
      const id = env.COMPANIES.idFromName(event.roomId);
      const company = env.COMPANIES.get(id);
      const response = await company.fetch(`https://company.internal/events?roomId=${encodeURIComponent(event.roomId)}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(event),
      });
      if (!response.ok) throw new Error(`Company event rejected: ${response.status}`);
      const result = await response.json<{ state?: CompanyState }>();
      const state = result.state ?? await (await company.fetch(`https://company.internal/snapshot?roomId=${encodeURIComponent(event.roomId)}`)).json<CompanyState>();
      const monitoringResponse = await env.MONITORING.fetch(`https://monitoring.internal/internal/rooms/${encodeURIComponent(event.roomId)}/events`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Monitoring-Internal-Token": env.MONITORING_INTERNAL_TOKEN },
        body: JSON.stringify({ event, state }),
      });
      if (!monitoringResponse.ok) throw new Error(`Monitoring event rejected: ${monitoringResponse.status}`);
      await syncGameEventBusiness(env.DB, event.roomId, event, state.services.map(({ id, status }) => ({ id, status })));
      message.ack();
    } catch (error) {
      console.error("company.event.processing_failed", { eventId: event.eventId, roomId: event.roomId, error });
      message.retry();
    }
  }
}
