import app from "./app";
import type { CompanyEnv } from "./env";
import { CompanyObject } from "./durable-objects/company-object";
import { consumeCompanyEvents } from "./queues/consume-company-events";
import type { GameEvent } from "../../shared/company-events";

export { CompanyObject };

export default {
  fetch(request: Request, env: CompanyEnv, executionContext: ExecutionContext) {
    return app.fetch(request, env, executionContext);
  },
  queue(batch: MessageBatch<GameEvent>, env: CompanyEnv) {
    return consumeCompanyEvents(batch, env);
  },
};
